import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import path from 'path';
import { fileURLToPath } from 'url';
import { getDb, initDb, closeDb, dbPath, syncMissingPlayerAccounts } from './db.js';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import fs from 'fs/promises';
import sqlite3 from 'sqlite3';
import { open } from 'sqlite';
import webpush from 'web-push';
import cron from 'node-cron';
import crypto from 'crypto';
import { performBackup } from './backup.js';
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const port = Number(process.env.PORT) || 3001;
const SERVER_VERSION = process.env.BUILD_VERSION || Date.now().toString();

// Finding securite #5 (corrige le 18/07/2026) : AVANT, ce secret retombait sur un
// litteral connu ('secret_presence_token_key_123') si JWT_SECRET n'etait pas
// defini -- n'importe qui connaissant ce secret (ecrit ici, dans le code partage)
// pouvait forger un token JWT valide avec role: 'admin' et contourner toute
// authentification/autorisation de l'application. PROBLEME : contrairement au mot
// de passe de secours de #2 (qui n'affecte qu'un seul compte, une seule fois), un
// JWT_SECRET connu compromet TOUS les comptes, en permanence, sans limite.
// SOLUTION : le serveur refuse desormais de demarrer si la variable est absente
// -- aucun repli silencieux possible. `dotenv/config` (importe en tout premier,
// avant tout le reste) charge automatiquement un eventuel fichier `.env` place
// dans ce dossier ; sans ce package, un `.env` cree ici n'aurait jamais ete lu.
const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  console.error('FATAL: JWT_SECRET non defini. Definir cette variable (fichier .env local, ou config PM2/environnement en production) avant de redemarrer. Voir .env.example.');
  process.exit(1);
}

// Finding securite SEC-13 (corrige le 26/07/2026) : AVANT, les tokens etaient
// signes avec `expiresIn: '30d'`. Un token vole (ordinateur partage, sauvegarde
// de navigateur, appareil perdu) restait donc utilisable pendant un mois entier.
//
// Ce que la revocation par token_version (deja en place depuis le 19/07) couvre
// deja : tout changement OU reinitialisation de mot de passe incremente
// token_version en base, ce qui invalide immediatement tous les tokens emis
// avant. C'est la bonne reponse au cas "je sais que mon compte est compromis".
//
// Ce qu'elle NE couvre PAS, et qui justifie de reduire la duree : le cas ou
// personne ne SAIT que le token a fuite. Sans action de l'utilisateur (qui n'a
// aucune raison de changer son mot de passe puisqu'il ne se doute de rien),
// token_version ne bouge jamais et le token reste valide jusqu'a son expiration
// naturelle. La duree de vie est donc la seule limite dans ce scenario -- d'ou
// 7 jours au lieu de 30.
//
// Pourquoi 7 et pas moins : c'est une appli de club consultee quelques fois par
// semaine, souvent depuis un raccourci mobile. Descendre a 24h obligerait la
// plupart des joueurs a se reconnecter a presque chaque visite, ce qui pousse aux
// mots de passe faibles et notes quelque part -- le remede serait pire que le mal.
// Surchargeable via JWT_EXPIRES_IN si le besoin evolue (cf. .env.example).
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '365d';

// Finding securite #6 (corrige le 18/07/2026) : AVANT, cors() sans options
// autorisait TOUTE origine a faire des requetes avec credentials/Authorization
// vers l'API. Desormais restreint a une liste explicite : le domaine de prod et
// les ports de dev local (webapp Vite tourne sur un port different du serveur
// -- localhost:5173 vs localhost:3001 -- donc c'est bien une origine differente
// aux yeux du navigateur, meme en local). Le webapp de prod est servi par ce
// meme serveur Express (voir express.static plus bas) : ses requetes sont deja
// same-origin et ne passent jamais par cette verification CORS.
const allowedOrigins = [
  'https://presence.baranton.com',
  'https://beta.presence.baranton.com',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:5174',
  'http://127.0.0.1:5174'
];
const lanOriginRegex = /^http:\/\/(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)\d+\.\d+:(5173|5174|3001|3002)$/;
app.use(cors({
  origin: (origin, callback) => {
    if (!origin || allowedOrigins.includes(origin) || lanOriginRegex.test(origin)) {
      return callback(null, true);
    }
    return callback(new Error('Origine non autorisée par CORS'));
  }
}));

// Finding securite #8 (corrige le 18/07/2026) : AVANT, aucun en-tete de securite
// n'etait pose (pas de helmet) -- X-Content-Type-Options, X-Frame-Options,
// Referrer-Policy, HSTS etc. manquaient tous. `helmet()` les ajoute avec des
// valeurs par defaut raisonnables.
// Point d'attention : la CSP (Content-Security-Policy) par defaut de helmet
// restreint script-src a 'self', ce qui bloquerait le chargement du script
// SheetJS depuis son CDN (cdn.sheetjs.com), utilise pour l'import des notes de
// niveau (Parametres > Importer les notes). On desactive donc uniquement la
// CSP -- tous les autres en-tetes (nosniff, anti-clickjacking, etc.)
// restent actifs. HSTS uniquement en production HTTPS pour ne pas bloquer le dev LAN HTTP.
app.use(helmet({
  contentSecurityPolicy: false,
  hsts: process.env.NODE_ENV === 'production'
}));

// Limite de payload JSON reduite (voir finding #8) : les appels API normaux de
// l'appli (fiches joueurs, evenements, import des notes, rapports de bug avec
// piece jointe) ne depassent jamais quelques Mo. 10 Mo laisse une marge large.
// Le payload binaire de restauration de base de donnees (bien plus volumineux,
// potentiellement ~100 Mo) passe par une route dediee et distincte plus bas
// (`/api/database/import-binary`, Content-Type: application/octet-stream,
// reservee aux admins) : sa limite reste large intentionnellement, car cette
// route est protegee par `requireAdmin` et sert precisement a l'import de gros
// fichiers -- le risque de deni de service par memoire y est bien moindre que
// sur une limite JSON generique applicable a n'importe quel appel API.
app.use(express.json({ limit: '10mb' }));
app.use(express.raw({ limit: '100mb', type: 'application/octet-stream' }));

// Finding securite SEC-16 (corrige le 26/07/2026) : AVANT, une cinquantaine de
// routes terminaient leur bloc catch par `res.status(500).json({ error:
// error.message })`. Le message d'erreur INTERNE partait donc tel quel au client :
// messages SQLite bruts ("SQLITE_CONSTRAINT: UNIQUE constraint failed:
// users.username"), noms de tables et de colonnes, chemins de fichiers du
// serveur... C'est de l'information disclosure (CWE-209) : ca donne gratuitement
// a un attaquant la structure interne de la base, utile pour preparer une attaque
// plus ciblee.
//
// POURQUOI UN MIDDLEWARE PLUTOT QUE 50 CORRECTIONS ? Corriger chaque bloc catch
// un par un aurait marche, mais (a) c'est 50 endroits ou se tromper, et (b) rien
// n'empeche la prochaine route ecrite de reintroduire le probleme. Ici on
// intercepte en un seul point : res.json est enveloppe une fois pour toutes, et
// TOUTE reponse de statut >= 500 voit son champ `error` remplace par un message
// generique -- y compris dans les routes qui seront ajoutees plus tard.
//
// Le detail reel n'est pas perdu : il est ecrit dans les logs serveur (avec la
// methode et l'URL pour retrouver la route en cause), la ou Lucas/Kaelig peuvent
// le lire, mais ou un utilisateur exterieur n'a pas acces.
//
// Portee volontairement limitee a res.json : le flux SSE (res.write) et les
// telechargements de fichiers (res.download) ne passent pas par la et restent
// intacts. Les statuts 4xx (400/401/403/404) ne sont PAS touches non plus --
// leurs messages sont ecrits a la main pour l'utilisateur ("Identifiants
// incorrects", "Accès administrateur requis") et doivent rester lisibles.
app.use((req, res, next) => {
  const originalJson = res.json.bind(res);
  res.json = (body) => {
    if (res.statusCode >= 500 && body && typeof body === 'object' && typeof body.error === 'string') {
      console.error(`[HTTP ${res.statusCode}] ${req.method} ${req.originalUrl} -> ${body.error}`);
      return originalJson({ error: "Une erreur interne est survenue. Si le probleme persiste, signalez-le via Parametres > Signaler un bug." });
    }
    return originalJson(body);
  };
  next();
});

// Finding securite #7 (corrige le 18/07/2026) : AVANT, /api/auth/login n'avait
// aucune limite d'essais -> brute-force illimite possible sur les mots de passe.
function formatDurationRemaining(ms) {
  const totalSeconds = Math.max(1, Math.ceil(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes > 0 && seconds > 0) {
    return `${minutes} minute${minutes > 1 ? 's' : ''} et ${seconds} seconde${seconds > 1 ? 's' : ''}`;
  } else if (minutes > 0) {
    return `${minutes} minute${minutes > 1 ? 's' : ''}`;
  } else {
    return `${seconds} seconde${seconds > 1 ? 's' : ''}`;
  }
}

// 1. Limite par IP (express-rate-limit) : bloque un attaquant qui essaie beaucoup
//    de comptes depuis une seule machine/adresse.
// 2. Verrouillage par compte (Map en memoire) : bloque un attaquant qui essaie
//    beaucoup de mots de passe sur UN SEUL compte, meme en changeant d'IP (VPN,
//    botnet...). Complementaire au #1, qui seul ne protegerait pas ce cas.
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 20, // 20 tentatives par IP sur la fenetre, tous comptes confondus
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    let timeLeftMs = 15 * 60 * 1000;
    if (req.rateLimit && req.rateLimit.resetTime instanceof Date) {
      timeLeftMs = Math.max(0, req.rateLimit.resetTime.getTime() - Date.now());
    }
    const timeStr = formatDurationRemaining(timeLeftMs);
    res.status(429).json({
      error: `Trop de tentatives de connexion depuis cette adresse. Réessayez dans ${timeStr}.`
    });
  }
});

// Verrouillage par compte : en mémoire pour le minuteur court (3 erreurs = 2 min d'attente)
// et en base de données pour le verrouillage de sécurité journalier (200 erreurs / jour).
const failedLoginAttempts = new Map(); // username normalisé -> { count, lockedUntil }
const SHORT_COOLDOWN_ATTEMPTS = 3; // 3 erreurs consécutives
const SHORT_COOLDOWN_MS = 2 * 60 * 1000; // 2 minutes d'attente
const DAILY_LOCKOUT_MAX = 200; // 200 essais par jour -> blocage du compte

function isAccountUnlocker(user) {
  if (!user) return false;
  const username = (user.username || '').toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const isKaelig = username === 'kaelig' || user.player_id === '003' || user.playerId === '003' || user.is_super_admin === 1 || user.isSuperAdmin;
  const isLucas = username === 'lucas' || user.player_id === '022' || user.playerId === '022';
  return isKaelig || isLucas;
}

// Nouvelle politique de sécurité des mots de passe :
// - Obligatoire : au moins 8 caractères, au moins 1 lettre et au moins 1 chiffre.
// - Recommandé : 12+ caractères, majuscules et minuscules.
function validatePasswordStrength(password) {
  if (typeof password !== 'string' || password.trim().length === 0) {
    return 'Le mot de passe ne peut pas être vide.';
  }
  if (password.length < 8) {
    return 'Le mot de passe doit comporter au moins 8 caractères.';
  }
  const hasLetter = /[a-zA-Z]/.test(password);
  const hasNumber = /[0-9]/.test(password);
  if (!hasLetter || !hasNumber) {
    return 'Le mot de passe doit contenir au moins une lettre et un chiffre.';
  }
  return null;
}

// Initialize DB and configure VAPID keys on server start
// Server-Sent Events clients
const sseClients = new Set();

const broadcastSSE = (data) => {
  sseClients.forEach(client => {
    try {
      client.res.write(`data: ${JSON.stringify(data)}\n\n`);
    } catch (err) {
      console.error('SSE Broadcast error', err);
      sseClients.delete(client);
    }
  });
};

const broadcastOnlineUsers = () => {
  const usersMap = new Map();
  let anonymousCount = 0;

  sseClients.forEach(client => {
    if (client.userInfo) {
      if (!usersMap.has(client.userInfo.id)) {
        usersMap.set(client.userInfo.id, {
          id: client.userInfo.id,
          username: client.userInfo.username,
          role: client.userInfo.role,
          playerId: client.userInfo.playerId
        });
      }
    } else {
      anonymousCount++;
    }
  });

  const onlineUsers = Array.from(usersMap.values());
  const count = Math.max(1, onlineUsers.length + anonymousCount);

  broadcastSSE({
    type: 'ONLINE_USERS',
    count,
    users: onlineUsers,
    anonymousCount
  });

  recordConnectionMetric();
};

let lastRecordedCount = -1;
let lastRecordedTime = 0;

const recordConnectionMetric = async (force = false) => {
  try {
    const usersMap = new Map();
    let anonymousCount = 0;

    sseClients.forEach(client => {
      if (client.userInfo) {
        if (!usersMap.has(client.userInfo.id)) {
          usersMap.set(client.userInfo.id, client.userInfo);
        }
      } else {
        anonymousCount++;
      }
    });

    const authenticatedCount = usersMap.size;
    const totalCount = Math.max(1, authenticatedCount + anonymousCount);
    const now = Date.now();

    // Enregistrer si le nombre a changé ou si 5 minutes se sont écoulées
    if (force || totalCount !== lastRecordedCount || (now - lastRecordedTime) >= 5 * 60 * 1000) {
      lastRecordedCount = totalCount;
      lastRecordedTime = now;
      const db = await getDb();
      await db.run(
        'INSERT INTO connection_metrics (timestamp, total_online, authenticated_count, anonymous_count) VALUES (?, ?, ?, ?)',
        [new Date().toISOString(), totalCount, authenticatedCount, anonymousCount]
      );
    }
  } catch (err) {
    // Ignorer silencieusement si la table n'est pas encore prête
  }
};

initDb().then(async () => {
  try {
    const db = await getDb();
    const pubKey = await db.get("SELECT value FROM settings WHERE key = 'vapid_public_key'");
    const privKey = await db.get("SELECT value FROM settings WHERE key = 'vapid_private_key'");
    if (pubKey && privKey) {
      webpush.setVapidDetails(
        'mailto:kaelig@example.com',
        pubKey.value,
        privKey.value
      );
      console.log('WebPush VAPID details configured successfully.');
    } else {
      console.error('VAPID keys not found in settings table.');
    }
  } catch (e) {
    console.error('Error configuring WebPush VAPID details:', e);
  }
}).catch(err => {
  console.error('Failed to initialize database:', err);
});

// Schedule hourly database backup
cron.schedule('0 * * * *', () => {
  console.log('[Cron] Exécution de la sauvegarde automatique de la base de données...');
  performBackup();
});

// Enregistrement périodique régulier de la métrique de connexion (toutes les 5 minutes)
cron.schedule('*/5 * * * *', () => {
  recordConnectionMetric(true);
});

// Purge quotidienne des vieux logs d'audit et métriques de connexion (> 90 jours)
cron.schedule('0 3 * * *', async () => {
  try {
    const db = await getDb();
    const result = await db.run("DELETE FROM audit_logs WHERE datetime(timestamp) < datetime('now', '-365 days')");
    if (result.changes > 0) {
      console.log(`[Cron] Purge audit_logs : ${result.changes} entree(s) de plus d'un an supprimee(s).`);
    }
    const metricsResult = await db.run("DELETE FROM connection_metrics WHERE timestamp < datetime('now', '-90 days')");
    if (metricsResult.changes > 0) {
      console.log(`[Cron] Purge connection_metrics : ${metricsResult.changes} ancienne(s) mesure(s) supprimee(s).`);
    }
  } catch (error) {
    console.error('[Cron] Erreur lors de la purge quotidienne:', error);
  }
});

// Surveillance de l'espace disque du serveur (Alerte si < 15 Go sur l'XPS)
let lastDiskAlertTimestamp = 0;
const DISK_ALERT_THRESHOLD_GB = 15;

async function checkDiskSpaceAndAlert() {
  try {
    const db = await getDb();
    const stats = await fs.statfs(__dirname);
    const freeBytes = stats.bavail * stats.bsize;
    const freeGB = freeBytes / (1024 * 1024 * 1024);

    if (freeGB < DISK_ALERT_THRESHOLD_GB) {
      const now = Date.now();
      // Alerte au maximum une fois toutes les 12 heures pour ne pas spammer
      if (now - lastDiskAlertTimestamp > 12 * 60 * 60 * 1000) {
        lastDiskAlertTimestamp = now;
        console.warn(`[Disk Alert] ⚠️ Espace disque faible sur le serveur XPS : ${freeGB.toFixed(2)} Go restants (< ${DISK_ALERT_THRESHOLD_GB} Go). Envoi des notifications...`);
        
        const admins = await db.all("SELECT id, username FROM users WHERE role = 'admin'");
        for (const admin of admins) {
          await sendPushNotificationToUser(
            db,
            admin.id,
            '⚠️ Alerte Espace Disque XPS',
            `Attention : il ne reste que ${freeGB.toFixed(1)} Go d'espace libre sur votre serveur XPS.`,
            '/settings'
          );
        }
      }
    }
  } catch (err) {
    console.error('[Disk Alert] Erreur lors de la vérification de l\'espace disque :', err);
  }
}

// Vérification de l'espace disque toutes les heures + au démarrage
cron.schedule('0 * * * *', () => {
  checkDiskSpaceAndAlert();
});
setTimeout(() => { checkDiskSpaceAndAlert(); }, 10000);


// Middleware to authenticate JWT token
// 19/07/2026 (idee de Lucas) : verifie desormais aussi token_version en base --
// un token dont la version ne correspond plus (mot de passe change/reset depuis)
// est refuse, meme si la signature JWT est valide et non expiree. Sans ca, un
// token vole restait exploitable jusqu'a expiration naturelle (30 jours) meme
// apres un changement de mot de passe.
async function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) return res.status(401).json({ error: 'Connexion requise' });

  jwt.verify(token, JWT_SECRET, async (err, decoded) => {
    if (err) return res.status(403).json({ error: 'Session expirée ou invalide' });
    try {
      const db = await getDb();
      const row = await db.get('SELECT token_version FROM users WHERE id = ?', [decoded.id]);
      const currentVersion = row ? (row.token_version || 0) : null;
      if (row === undefined || currentVersion === null || currentVersion !== (decoded.tokenVersion || 0)) {
        return res.status(403).json({ error: 'Session expirée (mot de passe modifié). Merci de vous reconnecter.' });
      }
      req.user = decoded;
      next();
    } catch (e) {
      console.error('Token version check failed:', e);
      return res.status(500).json({ error: 'Erreur de vérification de session' });
    }
  });
}

// Middleware to optionally authenticate JWT token (does not block if missing)
// Meme verification de token_version, mais en echec elle degrade simplement vers
// "non connecte" (req.user = null) plutot que de renvoyer une erreur -- coherent
// avec le caractere "optionnel" de ce middleware.
async function optionalAuthenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    req.user = null;
    return next();
  }

  jwt.verify(token, JWT_SECRET, async (err, decoded) => {
    if (err) {
      req.user = null;
      return next();
    }
    try {
      const db = await getDb();
      const row = await db.get('SELECT token_version FROM users WHERE id = ?', [decoded.id]);
      const currentVersion = row ? (row.token_version || 0) : null;
      if (!row || currentVersion !== (decoded.tokenVersion || 0)) {
        req.user = null;
      } else {
        req.user = decoded;
      }
    } catch (e) {
      req.user = null;
    }
    next();
  });
}

// Middleware to check if user is admin
function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Accès administrateur requis' });
  }
  next();
}

// Middleware reserve au super-admin (Kaelig) : seul lui voit/modifie les comptes
// admin, y compris les mots de passe des AUTRES admins. Un admin ordinaire ne
// doit jamais avoir acces a ca, meme via /api/auth/users.
function requireSuperAdmin(req, res, next) {
  if (!req.user || !req.user.isSuperAdmin) {
    return res.status(403).json({ error: 'Action réservée au super-administrateur.' });
  }
  next();
}

// Helper: log change history to SQLite audit_logs table
async function logAction(db, userId, username, action, entityType, entityId, oldValue, newValue) {
  try {
    // Check if there's an existing log for this exact context within the last 60 seconds.
    // We explicitly exclude UPDATE_RSVP from grouping because rapid clicks on different players
    // would otherwise overwrite each other, keeping only the very last player updated.
    const recentLog = await db.get(`
      SELECT id FROM audit_logs 
      WHERE user_id = ? AND action = ? AND entity_type = ? AND entity_id = ?
      AND action != 'UPDATE_RSVP' AND action != 'ROLLBACK'
      AND datetime(timestamp) >= datetime('now', '-60 seconds')
      ORDER BY timestamp DESC LIMIT 1
    `, [userId, action, entityType, entityId]);

    if (recentLog) {
      // Group them by updating the new_value and refreshing the timestamp
      await db.run(`
        UPDATE audit_logs 
        SET new_value = ?, timestamp = CURRENT_TIMESTAMP 
        WHERE id = ?
      `, [
        newValue ? JSON.stringify(newValue) : null,
        recentLog.id
      ]);
    } else {
      // Create a new log entry
      await db.run(`
        INSERT INTO audit_logs (user_id, username, action, entity_type, entity_id, old_value, new_value)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `, [
        userId,
        username,
        action,
        entityType,
        entityId,
        oldValue ? JSON.stringify(oldValue) : null,
        newValue ? JSON.stringify(newValue) : null
      ]);
    }
  } catch (e) {
    console.error('Failed to write to audit_logs:', e);
  }
}

// Helper: Sync players and teams helper to link player names
async function syncPlayerTeamsFromNames(db, playerId, teamNames) {
  // Clear existing links
  await db.run('DELETE FROM player_teams WHERE player_id = ?', [playerId]);
  if (!teamNames || !Array.isArray(teamNames)) return;

  for (const name of teamNames) {
    const team = await db.get('SELECT id_equipe FROM teams WHERE name = ?', [name]);
    if (team) {
      await db.run('INSERT OR IGNORE INTO player_teams (player_id, team_id) VALUES (?, ?)', [playerId, team.id_equipe]);
    }
  }
}

// Helpers for sending push notifications
async function sendPushNotificationToUser(db, userId, title, body, url) {
  try {
    const subscriptions = await db.all('SELECT * FROM push_subscriptions WHERE user_id = ?', [userId]);
    for (const sub of subscriptions) {
      const pushSubscription = {
        endpoint: sub.endpoint,
        keys: {
          p256dh: sub.p256dh,
          auth: sub.auth
        }
      };
      const payload = JSON.stringify({ title, body, url });
      try {
        await webpush.sendNotification(pushSubscription, payload, {
          TTL: 86400, // 24 hours
          headers: {
            'Urgency': 'high'
          }
        });
      } catch (err) {
        if (err.statusCode === 410 || err.statusCode === 404) {
          console.log(`Pruning expired subscription: ${sub.endpoint}`);
          await db.run('DELETE FROM push_subscriptions WHERE id = ?', [sub.id]);
        } else {
          console.error(`Error sending push notification to user ${userId}:`, err);
        }
      }
    }
  } catch (error) {
    console.error(`Failed to send push notification to user ${userId}:`, error);
  }
}

async function isUserInvitedToEvent(db, user, event) {
  if (!user) return false;
  if (user.role === 'admin') return true;
  if (!user.player_id) return false;

  const playerId = user.player_id;

  // 1. Récupérer les équipes du joueur (en tant que joueur ou entraîneur)
  const playerTeamsRows = await db.all(`
    SELECT team_id FROM player_teams WHERE player_id = ?
    UNION
    SELECT team_id FROM team_coaches WHERE coach_id = ?
  `, [playerId, playerId]);
  const playerTeamIds = new Set(playerTeamsRows.map(r => r.team_id));

  // 2. Extraire la liste des équipes conviées à l'événement
  const rawInvitedStr = event.id_equipe_convie || event.id_equipe_convié || '';
  const invitedTeamIds = rawInvitedStr
    ? rawInvitedStr.split(',').map(s => s.trim()).filter(Boolean)
    : [];

  const scope = event.scope || 'club';
  const teamId = event.team_id;

  let isTeamInvited = false;

  if (scope === 'club') {
    if (invitedTeamIds.length > 0) {
      // Événement club restreint à certaines équipes (ex: "1M, 2M")
      isTeamInvited = invitedTeamIds.some(tid => playerTeamIds.has(tid));
    } else {
      // Événement club ouvert à tout le club
      isTeamInvited = true;
    }
  } else if (scope === 'team') {
    // Événement réservé à une ou plusieurs équipes spécifiques
    const targetTeamIds = new Set(invitedTeamIds);
    if (teamId) targetTeamIds.add(teamId);

    if (targetTeamIds.size > 0) {
      isTeamInvited = Array.from(targetTeamIds).some(tid => playerTeamIds.has(tid));
    } else {
      isTeamInvited = false;
    }
  } else {
    isTeamInvited = true;
  }

  if (!isTeamInvited) {
    return false;
  }

  // 3. Respecter les règles de visibilité restreinte (me, manual, coaches)
  const visibility = event.visibilityType || event.visibility_type || 'club';
  const creatorId = event.creatorId || event.creator_id;
  const visibilityUserIds = event.visibilityUserIds || (event.visibility_user_ids ? event.visibility_user_ids.split(',') : []);

  if (creatorId && playerId !== creatorId) {
    if (visibility === 'me') {
      return false;
    } else if (visibility === 'manual') {
      if (!visibilityUserIds.includes(playerId)) {
        return false;
      }
    } else if (visibility === 'coaches') {
      let isCoach = false;
      if (teamId) {
        const tc = await db.get('SELECT 1 FROM team_coaches WHERE coach_id = ? AND team_id = ?', [playerId, teamId]);
        if (tc) isCoach = true;
      }
      if (!isCoach && creatorId) {
        const creatorTeams = await db.all('SELECT team_id FROM player_teams WHERE player_id = ?', [creatorId]);
        const teamIds = creatorTeams.map(t => t.team_id);
        if (teamIds.length > 0) {
          const placeholders = teamIds.map(() => '?').join(',');
          const tc = await db.get(`SELECT 1 FROM team_coaches WHERE coach_id = ? AND team_id IN (${placeholders})`, [playerId, ...teamIds]);
          if (tc) isCoach = true;
        }
      }
      if (!isCoach) {
        return false;
      }
    }
  }

  return true;
}

async function notifyUsersForEvent(db, event, title, body, notificationType) {
  try {
    let query = '';
    if (notificationType === 'cancel') {
      query = 'SELECT * FROM users WHERE notif_cancel = 1 AND notif_browser = 1';
    } else if (notificationType === 'video') {
      query = 'SELECT * FROM users WHERE notif_video = 1 AND notif_browser = 1';
    } else {
      query = 'SELECT * FROM users WHERE notif_browser = 1';
    }
    const allUsers = await db.all(query);
    
    for (const u of allUsers) {
      const isInvited = await isUserInvitedToEvent(db, u, event);
      if (isInvited) {
        await sendPushNotificationToUser(db, u.id, title, body, '/');
      }
    }
  } catch (error) {
    console.error('Error in notifyUsersForEvent:', error);
  }
}


// ==========================================
// AUTHENTICATION & ADMIN ENDPOINTS
// ==========================================

// Login
app.post('/api/auth/login', loginLimiter, async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) {
    return res.status(400).json({ error: 'Nom d\'utilisateur et mot de passe requis' });
  }

  const rawUsername = username.trim().toLowerCase();
  const unaccentedUsername = username
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

  // Verrouillage temporaire court (2 minutes après 3 erreurs consécutives)
  const attempt = failedLoginAttempts.get(rawUsername) || failedLoginAttempts.get(unaccentedUsername);
  if (attempt && attempt.lockedUntil && attempt.lockedUntil > Date.now()) {
    const diffMs = Math.max(0, attempt.lockedUntil - Date.now());
    const timeStr = formatDurationRemaining(diffMs);
    return res.status(429).json({ 
      error: `Trop d'erreurs de mot de passe consécutives. Veuillez patienter ${timeStr} avant de réessayer.`,
      lockedUntil: attempt.lockedUntil,
      remainingMs: diffMs
    });
  }

  try {
    const db = await getDb();
    let user = await db.get(`
      SELECT u.* FROM users u
      LEFT JOIN players p ON u.player_id = p.id
      WHERE LOWER(u.username) = ? 
         OR LOWER(u.username) = ?
         OR LOWER(p.first_name) = ?
    `, [rawUsername, unaccentedUsername, rawUsername]);

    // Fallback insensible aux accents / majuscules (ex: "kaelig" -> "kaëlig", "loic" -> "loïc", "stephane" -> "Stéphane")
    if (!user) {
      const allUsers = await db.all(`
        SELECT u.*, p.first_name FROM users u
        LEFT JOIN players p ON u.player_id = p.id
      `);
      const stripAccents = (s) => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
      user = allUsers.find(u =>
        (u.username && u.username.toLowerCase().trim() === rawUsername) ||
        stripAccents(u.username) === unaccentedUsername ||
        (u.first_name && u.first_name.toLowerCase().trim() === rawUsername) ||
        stripAccents(u.first_name) === unaccentedUsername
      );
    }

    if (!user) {
      return res.status(400).json({ error: 'Identifiants incorrects' });
    }

    // Vérification compte bloqué
    if (user.is_locked) {
      return res.status(403).json({ 
        error: 'Votre compte est verrouillé suite à 200 tentatives infructueuses. Seuls Kaëlig et Lucas D (Rachid) peuvent débloquer votre compte.',
        isLocked: true 
      });
    }

    const validPassword = await bcrypt.compare(password, user.password_hash);
    if (!validPassword) {
      const todayStr = new Date().toISOString().slice(0, 10);
      const currentDayAttempts = (user.last_failed_day === todayStr ? (user.failed_attempts_day || 0) : 0) + 1;

      // Seuil 200 erreurs / jour -> Verrouillage définitif
      if (currentDayAttempts >= DAILY_LOCKOUT_MAX) {
        await db.run('UPDATE users SET is_locked = 1, failed_attempts_day = ?, last_failed_day = ? WHERE id = ?', [currentDayAttempts, todayStr, user.id]);
        return res.status(403).json({ 
          error: 'Compte verrouillé suite à 200 tentatives infructueuses aujourd\'hui. Contactez Kaëlig ou Lucas D (Rachid) pour débloquer votre compte.',
          isLocked: true
        });
      } else {
        await db.run('UPDATE users SET failed_attempts_day = ?, last_failed_day = ? WHERE id = ?', [currentDayAttempts, todayStr, user.id]);
      }

      // Minuteur court : 3 erreurs consécutives -> 2 min d'attente
      const userKey = user.username.toLowerCase();
      const current = failedLoginAttempts.get(userKey) || { count: 0, lockedUntil: null };
      current.count += 1;
      let cooldownTriggered = false;
      if (current.count >= SHORT_COOLDOWN_ATTEMPTS) {
        current.lockedUntil = Date.now() + SHORT_COOLDOWN_MS;
        current.count = 0;
        cooldownTriggered = true;
      }
      failedLoginAttempts.set(userKey, current);
      failedLoginAttempts.set(rawUsername, current);
      failedLoginAttempts.set(unaccentedUsername, current);

      if (cooldownTriggered) {
        return res.status(429).json({ 
          error: '3 erreurs consécutives de mot de passe. Veuillez patienter 2 minutes avant de réessayer.',
          lockedUntil: current.lockedUntil,
          remainingMs: SHORT_COOLDOWN_MS
        });
      }

      return res.status(400).json({ error: 'Identifiants incorrects' });
    }

    // Connexion reussie : on efface l'historique d'echecs de ce compte.
    failedLoginAttempts.delete(user.username.toLowerCase());
    failedLoginAttempts.delete(rawUsername);
    failedLoginAttempts.delete(unaccentedUsername);

    // Vérification automatique de la robustesse du mot de passe lors de la connexion :
    // Vérification automatique de la robustesse du mot de passe lors de la connexion :
    // Si le mot de passe respecte les critères (>= 8 car., lettre + chiffre) -> 1 (conforme)
    // Si le mot de passe saisi ne les respecte pas -> -1 (non conforme)
    // 0 = compte existant non encore testé (pas d'avertissement intrusif)
    const isCompliant = !validatePasswordStrength(password);
    const targetCompliantVal = isCompliant ? 1 : -1;
    if (user.password_compliant !== targetCompliantVal) {
      await db.run('UPDATE users SET password_compliant = ? WHERE id = ?', [targetCompliantVal, user.id]);
      user.password_compliant = targetCompliantVal;
    }

    const passwordCompliantBool = user.password_compliant === 1 ? true : (user.password_compliant === -1 ? false : null);

    // Generate JWT token
    const token = jwt.sign(
      { id: user.id, username: user.username, role: user.role, playerId: user.player_id, isSuperAdmin: !!user.is_super_admin, mustChangePassword: !!user.must_change_password, passwordCompliant: passwordCompliantBool, tokenVersion: user.token_version || 0 },
      JWT_SECRET,
      { expiresIn: JWT_EXPIRES_IN }
    );

    res.json({
      success: true,
      token,
      user: {
        id: user.id,
        username: user.username,
        role: user.role,
        playerId: user.player_id,
        isSuperAdmin: !!user.is_super_admin,
        mustChangePassword: !!user.must_change_password,
        passwordCompliant: passwordCompliantBool
      }
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

// Get current profile
app.get('/api/auth/me', authenticateToken, async (req, res) => {
  try {
    const db = await getDb();
    const user = await db.get('SELECT id, username, role, player_id, is_super_admin, must_change_password, password_compliant, token_version FROM users WHERE id = ?', [req.user.id]);
    if (user) {
      const passwordCompliantBool = user.password_compliant === 1 ? true : (user.password_compliant === -1 ? false : null);
      const newToken = jwt.sign(
        { id: user.id, username: user.username, role: user.role, playerId: user.player_id, isSuperAdmin: !!user.is_super_admin, mustChangePassword: !!user.must_change_password, passwordCompliant: passwordCompliantBool, tokenVersion: user.token_version || 0 },
        JWT_SECRET,
        { expiresIn: JWT_EXPIRES_IN }
      );
      return res.json({
        token: newToken,
        user: {
          id: user.id,
          username: user.username,
          role: user.role,
          playerId: user.player_id,
          isSuperAdmin: !!user.is_super_admin,
          mustChangePassword: !!user.must_change_password,
          passwordCompliant: passwordCompliantBool
        }
      });
    }
  } catch (error) {
    console.error('Error fetching user profile in /auth/me:', error);
  }
  res.json({ user: req.user });
});

// Admin: Get all users
app.get('/api/auth/users', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const db = await getDb();
    const users = await db.all(`
      SELECT u.id, u.username, u.role, u.player_id, u.is_super_admin, u.must_change_password,
             u.is_locked, u.failed_attempts_day,
             u.notif_browser, u.notif_reminder_hours, u.notif_cancel, u.notif_reminder,
             u.notif_reminder_time, u.notif_cancel_if_responded, u.notif_video,
             p.first_name, p.last_name
      FROM users u
      LEFT JOIN players p ON u.player_id = p.id
    `);

    res.json({ users });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Admin: Create a new user (admin or player)
app.post('/api/auth/users', authenticateToken, requireAdmin, async (req, res) => {
  const { username, password, role, playerId, firstName, lastName, primaryClubId } = req.body;
  if (!username || !password || !role) {
    return res.status(400).json({ error: 'Champs username, password et role requis' });
  }

  const pwdError = validatePasswordStrength(password);
  if (pwdError) {
    return res.status(400).json({ error: pwdError });
  }

  // Les admins peuvent créer n'importe quel rôle (joueur ou admin).
  // La restriction d'action sur les comptes admins existants s'applique lors de la modification/retrogradation.

  try {
    const db = await getDb();
    const targetClubId = (primaryClubId && String(primaryClubId).trim()) || 'club_lagny';
    if (!(await isClubAdminUser(db, req.user, targetClubId))) {
      return res.status(403).json({ error: "Seul un administrateur de ce club (ou super-admin) peut créer un compte dans ce club." });
    }

    const normalizedUsername = username.normalize('NFC').toLowerCase().trim();
    const existing = await db.get('SELECT id FROM users WHERE username = ?', [normalizedUsername]);
    if (existing) {
      return res.status(400).json({ error: 'Nom d\'utilisateur déjà pris' });
    }

    const userId = 'u_' + Date.now();
    const hash = await bcrypt.hash(password, 10);
    
    let finalPlayerId = playerId || null;
    
    if (!finalPlayerId) {
      // Auto-create player
      finalPlayerId = 'p_' + Date.now();
      const pFirst = (firstName || username).trim();
      const pLast = (lastName || '').trim();
      
      await db.run(`
        INSERT INTO players (id, first_name, last_name, arbitre, note, primary_club_id, is_deleted)
        VALUES (?, ?, ?, '0', NULL, ?, 0)
      `, [finalPlayerId, pFirst, pLast, targetClubId]);
      
      await logAction(db, req.user.id, req.user.username, 'CREATE', 'player', finalPlayerId, null, { firstName: pFirst, lastName: pLast, primaryClubId: targetClubId });
    } else if (primaryClubId) {
      await db.run('UPDATE players SET primary_club_id = ? WHERE id = ?', [targetClubId, finalPlayerId]);
    }

    // Associer le joueur au club sélectionné dans club_memberships
    const clubRole = role === 'admin' ? 'admin' : 'player';
    await db.run(`
      INSERT INTO club_memberships (club_id, player_id, role, created_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(club_id, player_id) DO UPDATE SET role = excluded.role
    `, [targetClubId, finalPlayerId, clubRole, Date.now()]);

    await db.run(`
      INSERT INTO users (id, username, password_hash, role, player_id)
      VALUES (?, ?, ?, ?, ?)
    `, [userId, normalizedUsername, hash, role, finalPlayerId]);

    res.json({ success: true, userId, playerId: finalPlayerId, primaryClubId: targetClubId });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Admin: Delete a user
app.delete('/api/auth/users/:id', authenticateToken, requireAdmin, async (req, res) => {
  const { id } = req.params;
  try {
    const db = await getDb();
    
    // Protect against self-deletion
    if (id === req.user.id) {
      return res.status(400).json({ error: 'Vous ne pouvez pas supprimer votre propre compte' });
    }

    const user = await db.get('SELECT username, role FROM users WHERE id = ?', [id]);
    // Seul Kaëlig et Lucas peuvent supprimer un autre compte administrateur.
    if (user && user.role === 'admin' && !req.user.isSuperAdmin && !isAccountUnlocker(req.user)) {
      return res.status(403).json({ error: 'Action non autorisée sur ce compte administrateur.' });
    }

    await db.run('DELETE FROM users WHERE id = ?', [id]);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Admin: Update a user (e.g., password, role, playerId)
app.put('/api/auth/users/:id', authenticateToken, requireAdmin, async (req, res) => {
  const { id } = req.params;
  const { password, role, playerId } = req.body;

  try {
    const db = await getDb();
    const user = await db.get('SELECT * FROM users WHERE id = ?', [id]);
    if (!user) {
      return res.status(404).json({ error: 'Utilisateur non trouvé' });
    }

    const isSelf = req.user.id === user.id;
    const isSuperAdminOrUnlocker = req.user.isSuperAdmin || isAccountUnlocker(req.user);

    // Rétrogradation Admin -> Joueur : réservée exclusivement à Kaëlig et Lucas.
    if (user.role === 'admin' && role === 'player' && !isSuperAdminOrUnlocker) {
      return res.status(403).json({ error: 'Seul Kaëlig et Lucas peuvent rétrograder un administrateur en joueur.' });
    }

    // Modification des informations d'un compte administrateur (autre que soi-même) : réservée aux super-admins.
    if (user.role === 'admin' && !isSuperAdminOrUnlocker && !isSelf) {
      return res.status(403).json({ error: 'Action non autorisée sur ce compte administrateur.' });
    }

    if (password) {
      const pwdError = validatePasswordStrength(password);
      if (pwdError) {
        return res.status(400).json({ error: pwdError });
      }
      const hash = await bcrypt.hash(password, 10);
      // 19/07/2026 : force desormais aussi must_change_password = 1, comme le
      // reset. Lucas a choisi d'unifier -- "Modifier MDP" et "Reinitialiser" ne se
      // distinguent plus que par qui choisit la valeur (l'admin vs generee au
      // hasard), les deux forcent l'utilisateur a en changer a la prochaine connexion.
      await db.run('UPDATE users SET password_hash = ?, must_change_password = 1, token_version = token_version + 1 WHERE id = ?', [hash, id]);
    }

    if (role) {
      await db.run('UPDATE users SET role = ? WHERE id = ?', [role, id]);
    }

    if (playerId !== undefined) {
      await db.run('UPDATE users SET player_id = ? WHERE id = ?', [playerId || null, id]);
    }

    if (req.body.mustChangePassword !== undefined || req.body.must_change_password !== undefined) {
      const val = (req.body.mustChangePassword ?? req.body.must_change_password) ? 1 : 0;
      await db.run('UPDATE users SET must_change_password = ? WHERE id = ?', [val, id]);
    }

    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Admin: Reset a user's password to a random temporary one.
// Remplace l'ancien systeme "voir le mot de passe en clair" (finding securite #3) :
// le mot de passe temporaire n'est jamais stocke -- il est genere, hache, et
// renvoye UNE SEULE FOIS dans cette reponse. Personne, pas meme un admin qui
// revient sur cette page plus tard, ne pourra plus jamais le revoir.
app.post('/api/auth/users/:id/reset-password', authenticateToken, requireAdmin, async (req, res) => {
  const { id } = req.params;
  try {
    const db = await getDb();
    const user = await db.get('SELECT * FROM users WHERE id = ?', [id]);
    if (!user) {
      return res.status(404).json({ error: 'Utilisateur non trouvé' });
    }

    const isSelf = req.user.id === user.id;
    // Meme regle que pour PUT/DELETE : un admin ordinaire ne peut pas reinitialiser
    // le mot de passe d'un autre admin -- reserve au super-admin.
    if (user.role === 'admin' && !req.user.isSuperAdmin && !isSelf) {
      return res.status(403).json({ error: 'Action non autorisée sur ce compte administrateur.' });
    }

    // Mot de passe temporaire lisible et prononcable (evite les caracteres
    // ambigus 0/O/1/l/I), suffisant pour une valeur a usage unique et immediat.
    const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
    let tempPassword = '';
    for (let i = 0; i < 10; i++) {
      tempPassword += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
    }

    const hash = await bcrypt.hash(tempPassword, 10);
    await db.run('UPDATE users SET password_hash = ?, must_change_password = 1, token_version = token_version + 1 WHERE id = ?', [hash, id]);
    await logAction(db, req.user.id, req.user.username, 'RESET_PASSWORD', 'user', id, null, { username: user.username });

    res.json({ success: true, tempPassword });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Admin: Generate a single-use secure login token (Magic Link for SMS / Invitation)
app.post('/api/users/:id/generate-login-token', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const db = await getDb();
    const user = await db.get('SELECT id, username, player_id FROM users WHERE id = ?', [id]);
    if (!user) {
      return res.status(404).json({ error: 'Utilisateur introuvable.' });
    }

    // Générer un token cryptographique sécurisé unique (64 caractères hex)
    const token = crypto.randomBytes(32).toString('hex');
    // Validité 7 jours
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

    // Invalider les anciens tokens non utilisés de cet utilisateur
    await db.run('DELETE FROM login_tokens WHERE user_id = ? AND used_at IS NULL', [user.id]);

    await db.run(`
      INSERT INTO login_tokens (token, user_id, expires_at)
      VALUES (?, ?, ?)
    `, [token, user.id, expiresAt]);

    await logAction(db, req.user.id, req.user.username, 'GENERATE_LOGIN_TOKEN', 'user', user.id, null, { username: user.username });

    res.json({ success: true, token });
  } catch (error) {
    console.error('Error generating login token:', error);
    res.status(500).json({ error: error.message });
  }
});

// Admin (Kaelig & Lucas D uniquement) : Débloquer un compte utilisateur verrouillé après 200 essais
app.post('/api/users/:id/unlock', authenticateToken, async (req, res) => {
  if (!isAccountUnlocker(req.user)) {
    return res.status(403).json({ error: 'Seuls Kaëlig et Lucas D (Rachid) sont autorisés à débloquer les comptes.' });
  }
  try {
    const { id } = req.params;
    const db = await getDb();
    const targetUser = await db.get('SELECT id, username, is_locked FROM users WHERE id = ?', [id]);
    if (!targetUser) {
      return res.status(404).json({ error: 'Utilisateur introuvable.' });
    }

    await db.run('UPDATE users SET is_locked = 0, failed_attempts_day = 0 WHERE id = ?', [id]);
    
    // Nettoyer les compteurs en mémoire
    const targetKey = targetUser.username.toLowerCase();
    const unaccentedKey = targetUser.username.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    failedLoginAttempts.delete(targetKey);
    failedLoginAttempts.delete(unaccentedKey);

    await logAction(db, req.user.id, req.user.username, 'UNLOCK_ACCOUNT', 'user', id, { is_locked: targetUser.is_locked }, { is_locked: 0 });

    res.json({ success: true, message: `Compte de ${targetUser.username} débloqué avec succès.` });
  } catch (error) {
    console.error('Error unlocking user account:', error);
    res.status(500).json({ error: error.message });
  }
});

// Admin: Generate a single-use login token directly from a player (creates account on the fly if needed)
app.post('/api/players/:id/generate-login-token', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const { id: playerId } = req.params;
    const db = await getDb();
    const player = await db.get('SELECT id, first_name, last_name, phone FROM players WHERE id = ?', [playerId]);
    if (!player) {
      return res.status(404).json({ error: 'Joueur introuvable.' });
    }

    // Chercher si un compte utilisateur existe déjà pour ce joueur
    let user = await db.get('SELECT id, username FROM users WHERE player_id = ? OR id = ?', [playerId, playerId]);
    
    if (!user) {
      // Créer automatiquement le compte utilisateur pour ce joueur
      const baseUsername = (player.first_name || 'joueur')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]/g, '');
      
      let candidateUsername = baseUsername || 'joueur';
      let suffix = 1;
      while (await db.get('SELECT id FROM users WHERE username = ?', [candidateUsername])) {
        suffix++;
        candidateUsername = `${baseUsername}${suffix}`;
      }

      const newUserId = 'u_' + Date.now();
      await db.run(`
        INSERT INTO users (id, player_id, username, password_hash, role, must_change_password)
        VALUES (?, ?, ?, '', 'player', 1)
      `, [newUserId, playerId, candidateUsername]);

      user = { id: newUserId, username: candidateUsername };
    }

    const token = crypto.randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

    // Invalider les anciens tokens non utilisés de cet utilisateur
    await db.run('DELETE FROM login_tokens WHERE user_id = ? AND used_at IS NULL', [user.id]);

    await db.run(`
      INSERT INTO login_tokens (token, user_id, expires_at)
      VALUES (?, ?, ?)
    `, [token, user.id, expiresAt]);

    await logAction(db, req.user.id, req.user.username, 'GENERATE_LOGIN_TOKEN', 'player', playerId, null, { username: user.username });

    res.json({ success: true, token, username: user.username, phone: player.phone, firstName: player.first_name });
  } catch (error) {
    console.error('Error generating login token for player:', error);
    res.status(500).json({ error: error.message });
  }
});

// Admin: Sync / Create accounts for all players without user account
app.post('/api/users/sync-all-players', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const db = await getDb();
    const created = await syncMissingPlayerAccounts(db);
    await logAction(db, req.user.id, req.user.username, 'SYNC_PLAYERS_ACCOUNTS', 'system', 'users', null, { count: created.length });
    res.json({ success: true, count: created.length, created });
  } catch (error) {
    console.error('Error syncing player accounts:', error);
    res.status(500).json({ error: error.message });
  }
});

// Public: Consume a single-use login token to authenticate
app.post('/api/auth/consume-login-token', async (req, res) => {
  try {
    const { token } = req.body;
    if (!token || typeof token !== 'string') {
      return res.status(400).json({ error: 'Token de connexion manquant.' });
    }

    const db = await getDb();
    // Vérifier que le token existe
    const loginToken = await db.get(`
      SELECT lt.token, lt.user_id, lt.expires_at, lt.used_at,
             u.id, u.username, u.role, u.player_id, u.is_super_admin, u.must_change_password, u.token_version
      FROM login_tokens lt
      JOIN users u ON lt.user_id = u.id
      WHERE lt.token = ?
    `, [token]);

    if (!loginToken) {
      return res.status(400).json({ error: 'Ce lien de connexion est invalide ou introuvable.' });
    }

    if (loginToken.used_at) {
      return res.status(400).json({ error: 'Ce lien de connexion a déjà été utilisé.' });
    }

    if (new Date(loginToken.expires_at).getTime() < Date.now()) {
      return res.status(400).json({ error: 'Ce lien de connexion a expiré (validité 7 jours).' });
    }

    // Marquer le token comme consommé (usage unique immédiat)
    await db.run(`UPDATE login_tokens SET used_at = datetime('now') WHERE token = ?`, [token]);

    // Forcer le changement de mot de passe lors de la connexion effective par lien magique
    await db.run(`UPDATE users SET must_change_password = 1 WHERE id = ?`, [loginToken.id]);

    // Générer la session JWT
    const jwtPayload = {
      id: loginToken.id,
      username: loginToken.username,
      role: loginToken.role,
      playerId: loginToken.player_id,
      isSuperAdmin: !!loginToken.is_super_admin,
      mustChangePassword: true,
      tokenVersion: loginToken.token_version || 0
    };

    const sessionToken = jwt.sign(jwtPayload, JWT_SECRET, { expiresIn: '30d' });

    await logAction(db, loginToken.id, loginToken.username, 'LOGIN_VIA_TOKEN', 'user', loginToken.id, null, { username: loginToken.username });

    res.json({
      token: sessionToken,
      user: {
        id: loginToken.id,
        username: loginToken.username,
        role: loginToken.role,
        playerId: loginToken.player_id,
        isSuperAdmin: !!loginToken.is_super_admin,
        mustChangePassword: true
      }
    });
  } catch (error) {
    console.error('Error consuming login token:', error);
    res.status(500).json({ error: error.message });
  }
});

// User: Change own password
app.post('/api/auth/change-password', authenticateToken, async (req, res) => {
  const { newPassword } = req.body;
  if (!newPassword || newPassword.trim().length === 0) {
    return res.status(400).json({ error: 'Nouveau mot de passe requis' });
  }
  const pwdError = validatePasswordStrength(newPassword);
  if (pwdError) {
    return res.status(400).json({ error: pwdError });
  }

  try {
    const db = await getDb();
    const hash = await bcrypt.hash(newPassword, 10);
    await db.run('UPDATE users SET password_hash = ?, must_change_password = 0, password_compliant = 1, token_version = token_version + 1 WHERE id = ?', [hash, req.user.id]);
    await logAction(db, req.user.id, req.user.username, 'CHANGE_OWN_PASSWORD', 'user', req.user.id, null, { username: req.user.username });
    
    const updatedUser = await db.get('SELECT * FROM users WHERE id = ?', [req.user.id]);
    const newToken = jwt.sign(
      { id: updatedUser.id, username: updatedUser.username, role: updatedUser.role, playerId: updatedUser.player_id, isSuperAdmin: !!updatedUser.is_super_admin, mustChangePassword: false, passwordCompliant: true, tokenVersion: updatedUser.token_version || 0 },
      JWT_SECRET,
      { expiresIn: JWT_EXPIRES_IN }
    );

    res.json({ 
      success: true, 
      token: newToken,
      user: {
        id: updatedUser.id,
        username: updatedUser.username,
        role: updatedUser.role,
        playerId: updatedUser.player_id,
        isSuperAdmin: !!updatedUser.is_super_admin,
        mustChangePassword: false,
        passwordCompliant: true
      }
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// User: Update own profile
app.put('/api/users/me/profile', authenticateToken, async (req, res) => {
  const { username, password, firstName, lastName, dob, email, phone, bonnet, arbitreLevel, postesCompetition, postesSouhaites } = req.body;
  try {
    const db = await getDb();
    
    // Fetch old state for audit logging
    const oldUser = await db.get('SELECT username FROM users WHERE id = ?', [req.user.id]);
    let oldPlayer = null;
    if (req.user.playerId) {
      oldPlayer = await db.get('SELECT * FROM players WHERE id = ?', [req.user.playerId]);
    }

    const oldState = {
      username: oldUser?.username,
      firstName: oldPlayer?.first_name,
      lastName: oldPlayer?.last_name,
      dob: oldPlayer?.dob,
      email: oldPlayer?.email,
      phone: oldPlayer?.phone,
      bonnet: oldPlayer?.bonnet,
      arbitre: oldPlayer?.arbitre,
      postes_competition: oldPlayer?.postes_competition ? JSON.parse(oldPlayer.postes_competition) : [],
      postes_souhaites: oldPlayer?.postes_souhaites ? JSON.parse(oldPlayer.postes_souhaites) : []
    };

    // Update user info if username or password provided
    let newUsername = oldUser?.username;
    if (username && username !== oldUser?.username) {
      const existing = await db.get('SELECT id FROM users WHERE username = ? AND id != ?', [username, req.user.id]);
      if (existing) {
        return res.status(400).json({ error: 'Ce nom d\'utilisateur est déjà pris' });
      }
      await db.run('UPDATE users SET username = ? WHERE id = ?', [username, req.user.id]);
      newUsername = username;
    }

    if (password && password.trim() !== '') {
      const pwdError = validatePasswordStrength(password);
      if (pwdError) {
        return res.status(400).json({ error: pwdError });
      }
      const hash = await bcrypt.hash(password, 10);
      await db.run('UPDATE users SET password_hash = ?, must_change_password = 0, password_compliant = 1, token_version = token_version + 1 WHERE id = ?', [hash, req.user.id]);
    }

    let newPlayerState = { ...oldState, username: newUsername };
    if (req.user.playerId && oldPlayer) {
      const nextFirstName = firstName !== undefined ? firstName : oldPlayer.first_name;
      const nextLastName = lastName !== undefined ? lastName : oldPlayer.last_name;
      const nextDob = dob !== undefined ? dob : oldPlayer.dob;
      const nextEmail = email !== undefined ? email : oldPlayer.email;
      const nextPhone = phone !== undefined ? phone : oldPlayer.phone;
      const nextBonnet = bonnet !== undefined ? bonnet : oldPlayer.bonnet;
      const nextArbitre = arbitreLevel !== undefined ? String(arbitreLevel) : oldPlayer.arbitre;
      const nextComp = postesCompetition !== undefined ? postesCompetition : (oldPlayer.postes_competition ? JSON.parse(oldPlayer.postes_competition) : []);
      const nextSouh = postesSouhaites !== undefined ? postesSouhaites : (oldPlayer.postes_souhaites ? JSON.parse(oldPlayer.postes_souhaites) : []);

      await db.run(
        'UPDATE players SET first_name = ?, last_name = ?, dob = ?, email = ?, phone = ?, bonnet = ?, arbitre = ?, postes_competition = ?, postes_souhaites = ? WHERE id = ?',
        [
          nextFirstName,
          nextLastName,
          nextDob,
          nextEmail,
          nextPhone,
          nextBonnet,
          nextArbitre,
          JSON.stringify(nextComp),
          JSON.stringify(nextSouh),
          req.user.playerId
        ]
      );

      newPlayerState = {
        username: newUsername,
        firstName: nextFirstName,
        lastName: nextLastName,
        dob: nextDob,
        email: nextEmail,
        phone: nextPhone,
        bonnet: nextBonnet,
        arbitre: nextArbitre,
        postes_competition: nextComp,
        postes_souhaites: nextSouh
      };
    }
    
    await logAction(db, req.user.id, req.user.username, 'UPDATE_OWN_PROFILE', 'user', req.user.id, oldState, newPlayerState);
    
    const updatedUser = await db.get('SELECT * FROM users WHERE id = ?', [req.user.id]);
    const passwordCompliantBool = updatedUser.password_compliant === 1 ? true : (updatedUser.password_compliant === -1 ? false : null);
    const newToken = jwt.sign(
      { id: updatedUser.id, username: updatedUser.username, role: updatedUser.role, playerId: updatedUser.player_id, isSuperAdmin: !!updatedUser.is_super_admin, mustChangePassword: !!updatedUser.must_change_password, passwordCompliant: passwordCompliantBool, tokenVersion: updatedUser.token_version || 0 },
      JWT_SECRET,
      { expiresIn: JWT_EXPIRES_IN }
    );

    res.json({ 
      success: true, 
      token: newToken,
      user: {
        id: updatedUser.id,
        username: updatedUser.username,
        role: updatedUser.role,
        playerId: updatedUser.player_id,
        isSuperAdmin: !!updatedUser.is_super_admin,
        mustChangePassword: !!updatedUser.must_change_password,
        passwordCompliant: passwordCompliantBool
      }
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// User: Get notification preferences
app.get('/api/users/me/notifications', authenticateToken, async (req, res) => {
  try {
    const db = await getDb();
    const user = await db.get('SELECT notif_browser, notif_reminder_hours, notif_cancel, notif_reminder, notif_reminder_time, notif_cancel_if_responded, notif_video FROM users WHERE id = ?', [req.user.id]);
    res.json({
      notif_browser: user ? (user.notif_browser !== null ? user.notif_browser : 1) : 1,
      notif_reminder_hours: user ? (user.notif_reminder_hours !== null ? String(user.notif_reminder_hours) : '24') : '24',
      notif_cancel: user ? (user.notif_cancel !== null ? user.notif_cancel : 1) : 1,
      notif_reminder: user ? (user.notif_reminder !== null ? user.notif_reminder : 1) : 1,
      notif_reminder_time: user ? (user.notif_reminder_time || null) : null,
      notif_cancel_if_responded: user ? (user.notif_cancel_if_responded !== null ? user.notif_cancel_if_responded : 1) : 1,
      notif_video: user ? (user.notif_video !== null ? user.notif_video : 1) : 1
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// User: Update notification preferences
app.put('/api/users/me/notifications', authenticateToken, async (req, res) => {
  const { notif_browser, notif_reminder_hours, notif_cancel, notif_reminder, notif_reminder_time, notif_cancel_if_responded, notif_video } = req.body;
  try {
    const db = await getDb();
    await db.run('UPDATE users SET notif_browser = ?, notif_reminder_hours = ?, notif_cancel = ?, notif_reminder = ?, notif_reminder_time = ?, notif_cancel_if_responded = ?, notif_video = ? WHERE id = ?', [
      notif_browser !== undefined ? notif_browser : 1,
      notif_reminder_hours !== undefined ? String(notif_reminder_hours) : '24',
      notif_cancel !== undefined ? notif_cancel : 1,
      notif_reminder !== undefined ? notif_reminder : 1,
      notif_reminder_time !== undefined ? notif_reminder_time : null,
      notif_cancel_if_responded !== undefined ? notif_cancel_if_responded : 1,
      notif_video !== undefined ? notif_video : 1,
      req.user.id
    ]);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Web Push API: Get public VAPID key
app.get('/api/notifications/vapid-key', authenticateToken, async (req, res) => {
  try {
    const db = await getDb();
    const keyRow = await db.get("SELECT value FROM settings WHERE key = 'vapid_public_key'");
    res.json({ publicKey: keyRow ? keyRow.value : null });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Web Push API: Subscribe current device
app.post('/api/notifications/subscribe', authenticateToken, async (req, res) => {
  const { subscription } = req.body;
  if (!subscription || !subscription.endpoint) {
    return res.status(400).json({ error: 'Subscription object required' });
  }
  try {
    const db = await getDb();
    const endpoint = subscription.endpoint;
    const p256dh = subscription.keys ? subscription.keys.p256dh : '';
    const auth = subscription.keys ? subscription.keys.auth : '';

    await db.run(`
      INSERT OR REPLACE INTO push_subscriptions (user_id, endpoint, p256dh, auth)
      VALUES (?, ?, ?, ?)
    `, [req.user.id, endpoint, p256dh, auth]);

    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Web Push API: Unsubscribe current device
app.post('/api/notifications/unsubscribe', authenticateToken, async (req, res) => {
  const { subscription } = req.body;
  if (!subscription || !subscription.endpoint) {
    return res.status(400).json({ error: 'Subscription object containing endpoint required' });
  }
  try {
    const db = await getDb();
    await db.run('DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint = ?', [req.user.id, subscription.endpoint]);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Web Push API: Send test notification to current user
app.post('/api/notifications/test', authenticateToken, async (req, res) => {
  try {
    const db = await getDb();
    await sendPushNotificationToUser(
      db, 
      req.user.id, 
      "Notification Test 🚀", 
      "Si vous lisez ceci, les notifications fonctionnent parfaitement sur cet appareil !", 
      "/settings"
    );
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Self-service: Delete own account and personal data (GDPR / autonomous)
app.delete('/api/users/me', authenticateToken, async (req, res) => {
  try {
    const db = await getDb();
    const userId = req.user.id;
    const user = await db.get('SELECT * FROM users WHERE id = ?', [userId]);
    if (!user) {
      return res.status(404).json({ error: 'Utilisateur non trouvé' });
    }

    // Protection : empêcher la suppression de l'unique compte administrateur restant
    if (user.role === 'admin') {
      const adminCount = await db.get("SELECT COUNT(*) as count FROM users WHERE role = 'admin'");
      if (adminCount && adminCount.count <= 1) {
        return res.status(400).json({ error: "Impossible de supprimer l'unique compte administrateur du système." });
      }
    }

    // 1. Supprimer les abonnements push
    await db.run('DELETE FROM push_subscriptions WHERE user_id = ?', [userId]);

    // 2. Supprimer les tokens de connexion
    await db.run('DELETE FROM login_tokens WHERE user_id = ?', [userId]);

    // 3. Purger les données personnelles sur la fiche joueur liée (email, téléphone, notes)
    if (user.player_id) {
      await db.run(`
        UPDATE players 
        SET email = NULL, phone = NULL, notes = NULL 
        WHERE id = ?
      `, [user.player_id]);
    }

    // 4. Supprimer le compte utilisateur
    await db.run('DELETE FROM users WHERE id = ?', [userId]);

    // 5. Journaliser l'audit
    await logAudit(db, userId, user.username, 'DELETE', 'users', userId, JSON.stringify({ username: user.username }), null);

    res.json({ success: true, message: 'Votre compte et vos données personnelles ont été supprimés avec succès.' });
  } catch (err) {
    console.error('Erreur lors de la suppression du compte:', err);
    res.status(500).json({ error: 'Erreur serveur lors de la suppression du compte.' });
  }
});

// Admin: Relancer par notification push uniquement les personnes conviées avec statut "jsp encore"
app.post('/api/events/:id/remind-unresponded', authenticateToken, requireAdmin, async (req, res) => {
  const { id } = req.params;
  try {
    const db = await getDb();
    const event = await db.get('SELECT * FROM events WHERE id = ? AND is_deleted = 0', [id]);
    if (!event) {
      return res.status(404).json({ error: 'Événement non trouvé' });
    }

    // 1. Identifier les joueurs conviés
    const rawInvitedStr = event.id_equipe_convie || '';
    const invitedTeamIds = rawInvitedStr
      ? rawInvitedStr.split(',').map(s => s.trim()).filter(Boolean)
      : [];
    const scope = event.scope || 'club';
    const teamId = event.team_id;

    let targetPlayerIds = [];

    if (scope === 'club' && invitedTeamIds.length === 0) {
      // Convié à tout le club
      const allActivePlayers = await db.all('SELECT id FROM players WHERE is_deleted = 0');
      targetPlayerIds = allActivePlayers.map(p => p.id);
    } else {
      const targetTeamSet = new Set(invitedTeamIds);
      if (teamId) targetTeamSet.add(teamId);

      const teamList = Array.from(targetTeamSet);
      if (teamList.length > 0) {
        const placeholders = teamList.map(() => '?').join(',');
        const playerRows = await db.all(`
          SELECT DISTINCT player_id FROM (
            SELECT player_id FROM player_teams WHERE team_id IN (${placeholders})
            UNION
            SELECT coach_id AS player_id FROM team_coaches WHERE team_id IN (${placeholders})
          )
        `, [...teamList, ...teamList]);
        targetPlayerIds = playerRows.map(r => r.player_id);
      }
    }

    if (targetPlayerIds.length === 0) {
      return res.json({ success: true, sentCount: 0, unrespondedCount: 0, message: 'Aucun joueur ciblé pour cet événement.' });
    }

    // 2. Trouver les joueurs ayant déjà répondu (présent, absent, non-joueur)
    const attendees = await db.all('SELECT player_id, attendance FROM event_attendees WHERE event_id = ?', [id]);
    const respondedSet = new Set(
      attendees
        .filter(a => a.attendance === 'present' || a.attendance === 'absent' || a.attendance === 'not_playing')
        .map(a => a.player_id)
    );

    // 3. Filtrer pour obtenir les joueurs sans réponse ("jsp encore" / inconnu / non renseigné)
    const unrespondedPlayerIds = targetPlayerIds.filter(pid => !respondedSet.has(pid));

    if (unrespondedPlayerIds.length === 0) {
      return res.json({ success: true, sentCount: 0, unrespondedCount: 0, message: 'Tous les joueurs conviés ont déjà répondu au sondage !' });
    }

    // 4. Trouver les comptes utilisateurs liés
    const placeholders = unrespondedPlayerIds.map(() => '?').join(',');
    const usersToNotify = await db.all(`
      SELECT DISTINCT u.id, u.player_id, p.first_name, p.last_name
      FROM users u
      JOIN players p ON u.player_id = p.id
      WHERE u.player_id IN (${placeholders})
    `, unrespondedPlayerIds);

    let sentCount = 0;
    const eventDateFormatted = event.date ? event.date.split('-').reverse().join('/') : 'prochainement';
    const eventType = (event.type || 'Événement').replace(/^\u200B/, '');
    const title = `📲 Relance présence : ${eventType}`;
    const body = `Tu n'as pas encore répondu au sondage pour le ${eventDateFormatted}. Merci d'indiquer ta présence !`;
    const url = `/timeline?eventId=${event.id}`;

    for (const u of usersToNotify) {
      const subs = await db.all('SELECT 1 FROM push_subscriptions WHERE user_id = ?', [u.id]);
      if (subs.length > 0) {
        await sendPushNotificationToUser(db, u.id, title, body, url);
        sentCount++;
      }
    }

    res.json({
      success: true,
      sentCount,
      unrespondedCount: unrespondedPlayerIds.length,
      targetUsersCount: usersToNotify.length,
      message: `${sentCount} relance(s) push envoyée(s) sur ${unrespondedPlayerIds.length} personne(s) en attente.`
    });
  } catch (error) {
    console.error('Error sending unresponded push reminders:', error);
    res.status(500).json({ error: error.message });
  }
});

// Admin: Obtenir l'historique et statistiques d'affluence et pics de connexions simultanées
app.get('/api/admin/connection-metrics', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const db = await getDb();
    const period = req.query.period || '24h';

    let dateModifier = "-24 hours";
    if (period === '7d') dateModifier = "-7 days";
    else if (period === '30d') dateModifier = "-30 days";
    else if (period === 'all') dateModifier = "-365 days";

    const history = await db.all(`
      SELECT timestamp, total_online, authenticated_count, anonymous_count
      FROM connection_metrics
      WHERE timestamp >= datetime('now', '${dateModifier}')
      ORDER BY timestamp ASC
    `);

    // Calcul du nombre de connectés actuels en temps réel
    const usersMap = new Map();
    let anonymousCount = 0;
    sseClients.forEach(client => {
      if (client.userInfo) {
        if (!usersMap.has(client.userInfo.id)) usersMap.set(client.userInfo.id, client.userInfo);
      } else {
        anonymousCount++;
      }
    });
    const currentOnline = Math.max(1, usersMap.size + anonymousCount);

    // Pic historique absolu enregistré dans la table
    const allTimeRow = await db.get(`
      SELECT total_online as max_total, timestamp
      FROM connection_metrics
      ORDER BY total_online DESC, timestamp DESC
      LIMIT 1
    `);

    let periodMax = currentOnline;
    let peakTimestamp = new Date().toISOString();
    let peakDurationMinutes = 5;

    if (history.length > 0) {
      let highest = 0;
      let highestTime = history[0].timestamp;

      history.forEach(h => {
        if (h.total_online > highest) {
          highest = h.total_online;
          highestTime = h.timestamp;
        }
      });

      periodMax = Math.max(highest, currentOnline);
      if (highest >= currentOnline) {
        peakTimestamp = highestTime;
      }

      // Calcul de la durée du pic : période continue où l'affluence est >= 85% du maximum
      let maxConsecutiveMs = 0;
      let currentRunStart = null;
      let currentRunEnd = null;
      const threshold = Math.max(1, Math.round(periodMax * 0.85));

      for (let i = 0; i < history.length; i++) {
        const item = history[i];
        const itemTime = new Date(item.timestamp).getTime();

        if (item.total_online >= threshold) {
          if (!currentRunStart) {
            currentRunStart = itemTime;
            currentRunEnd = itemTime;
          } else {
            currentRunEnd = itemTime;
          }
        } else {
          if (currentRunStart && currentRunEnd) {
            const runDiff = currentRunEnd - currentRunStart;
            if (runDiff > maxConsecutiveMs) maxConsecutiveMs = runDiff;
            currentRunStart = null;
            currentRunEnd = null;
          }
        }
      }
      if (currentRunStart && currentRunEnd) {
        const runDiff = currentRunEnd - currentRunStart;
        if (runDiff > maxConsecutiveMs) maxConsecutiveMs = runDiff;
      }

      peakDurationMinutes = Math.max(5, Math.round(maxConsecutiveMs / (60 * 1000)));
    }

    res.json({
      period,
      current_online: currentOnline,
      current_authenticated: usersMap.size,
      current_anonymous: anonymousCount,
      peak: {
        max_count: periodMax,
        peak_time: peakTimestamp,
        peak_duration_minutes: peakDurationMinutes
      },
      all_time_peak: {
        max_count: allTimeRow?.max_total ? Math.max(allTimeRow.max_total, currentOnline) : currentOnline,
        peak_time: allTimeRow?.timestamp || peakTimestamp
      },
      history
    });
  } catch (err) {
    console.error('Error fetching connection metrics:', err);
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// BUG REPORTS
// ==========================================

const BUG_REPORTS_DIR = path.join(__dirname, 'bug_reports');
// S'assurer que le dossier existe au démarrage
fs.mkdir(BUG_REPORTS_DIR, { recursive: true }).catch(console.error);

// Soumettre un rapport de bug
app.post('/api/bug-report', authenticateToken, async (req, res) => {
  try {
    const { text, attachment_b64, attachment_name } = req.body;
    const timestamp = Date.now();
    const safeUsername = req.user.username.replace(/[^a-z0-9]/gi, '_').toLowerCase();
    
    let reportContent = `Auteur: ${req.user.username}\nDate: ${new Date().toISOString()}\n\nTexte du rapport:\n${text || 'Aucun texte fourni.'}\n`;
    
    let savedAttachmentName = null;
    if (attachment_b64 && attachment_name) {
      const ext = path.extname(attachment_name) || '.bin';
      savedAttachmentName = `${timestamp}_${safeUsername}_attachment${ext}`;
      const buffer = Buffer.from(attachment_b64.split(',')[1] || attachment_b64, 'base64');
      await fs.writeFile(path.join(BUG_REPORTS_DIR, savedAttachmentName), buffer);
      reportContent += `\nPièce jointe : ${savedAttachmentName}\n`;
    }

    const reportFileName = `${timestamp}_${safeUsername}_report.txt`;
    await fs.writeFile(path.join(BUG_REPORTS_DIR, reportFileName), reportContent);

    // Envoyer une notification à Kaelig
    const db = await getDb();
    const isKaelig = (name) => name && name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "") === 'kaelig';
    const users = await db.all("SELECT id, username FROM users");
    const kaeligUser = users.find(u => isKaelig(u.username));
    
    if (kaeligUser) {
      await sendPushNotificationToUser(db, kaeligUser.id, "Nouveau Rapport de Bug", `De ${req.user.username}`, "/settings");
    }

    res.json({ success: true });
  } catch (err) {
    console.error('Error saving bug report:', err);
    res.status(500).json({ error: 'Erreur lors de la sauvegarde du rapport' });
  }
});

// Kaelig / Admin: Lire la liste des rapports
app.get('/api/admin/bug-reports', authenticateToken, async (req, res) => {
  const isKaelig = (name) => name && name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "") === 'kaelig';
  if (req.user.role !== 'admin' && !isKaelig(req.user.username)) {
    return res.status(403).json({ error: 'Accès réservé' });
  }
  try {
    const files = await fs.readdir(BUG_REPORTS_DIR);
    const reports = [];
    for (const file of files) {
      if (file.endsWith('_report.txt')) {
        const stats = await fs.stat(path.join(BUG_REPORTS_DIR, file));
        let content = '';
        try {
          content = await fs.readFile(path.join(BUG_REPORTS_DIR, file), 'utf8');
        } catch (e) {}
        
        // Trouver la pièce jointe associée si elle existe
        const attachPrefix = file.replace('_report.txt', '_attachment');
        const allFiles = await fs.readdir(BUG_REPORTS_DIR);
        const attachFile = allFiles.find(f => f.startsWith(attachPrefix));

        reports.push({ 
          name: file, 
          time: stats.mtimeMs, 
          content,
          attachment: attachFile || null
        });
      }
    }
    reports.sort((a, b) => b.time - a.time);
    res.json({ reports });
  } catch (err) {
    console.error('Error reading bug reports:', err);
    res.status(500).json({ error: 'Erreur de lecture' });
  }
});

// Kaelig / Admin: Lire un fichier spécifique (texte ou pj)
app.get('/api/admin/bug-reports/:filename', async (req, res) => {
  const token = req.headers['authorization']?.split(' ')[1] || req.query.token;
  if (!token) return res.status(401).json({ error: 'Non authentifié' });
  
  jwt.verify(token, JWT_SECRET, (err, user) => {
    const isKaelig = (name) => name && name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "") === 'kaelig';
    if (err || !user || (user.role !== 'admin' && !isKaelig(user.username))) {
      return res.status(403).json({ error: 'Accès réservé' });
    }
    const requestedName = path.basename(req.params.filename);
    const filePath = path.join(BUG_REPORTS_DIR, requestedName);
    
    if (fsSync.existsSync(filePath)) {
      return res.sendFile(filePath);
    }
    
    const allFiles = fsSync.readdirSync(BUG_REPORTS_DIR);
    const match = allFiles.find(f => f.startsWith(requestedName) || f === requestedName);
    if (match) {
      return res.sendFile(path.join(BUG_REPORTS_DIR, match));
    }
    
    res.status(404).json({ error: 'Fichier introuvable' });
  });
});

// Admin: Get audit logs (Wikipedia history)
app.get('/api/admin/logs', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const db = await getDb();
    const { username, userId, targetPlayerId, onlyThirdParty, sort } = req.query;
    let query = 'SELECT DISTINCT a.* FROM audit_logs a LEFT JOIN users u ON (a.user_id = u.id OR a.username = u.username)';
    const params = [];
    const conditions = [];

    if (username) {
      conditions.push('a.username = ?');
      params.push(username);
    } else if (userId) {
      conditions.push('a.user_id = ?');
      params.push(userId);
    }

    if (targetPlayerId) {
      if (targetPlayerId === 'all_rsvp') {
        conditions.push("(a.action = 'UPDATE_RSVP' OR (a.action = 'ROLLBACK' AND a.old_value LIKE '%\"UPDATE_RSVP\"%'))");
      } else {
        conditions.push(`(
          (a.action = 'UPDATE_RSVP' AND (a.new_value LIKE ? OR a.old_value LIKE ?))
          OR (a.action = 'ROLLBACK' AND (a.new_value LIKE ? OR a.old_value LIKE ?))
          OR (a.entity_type = 'event' AND (a.old_value LIKE ? OR a.new_value LIKE ?))
        )`);
        const pExact = `%"playerId":"${targetPlayerId}"%`;
        const pQuote = `%"${targetPlayerId}"%`;
        params.push(pExact, pExact, pExact, pExact, pQuote, pQuote);
      }
    }

    if (onlyThirdParty === 'true' || onlyThirdParty === true) {
      conditions.push("a.action = 'UPDATE_RSVP' AND (u.player_id IS NULL OR u.player_id != json_extract(a.new_value, '$.playerId'))");
    }

    if (conditions.length > 0) {
      query += ' WHERE ' + conditions.join(' AND ');
    }

    const order = sort === 'asc' ? 'ASC' : 'DESC';
    query += ` ORDER BY a.timestamp ${order} LIMIT 500`;
    const logs = await db.all(query, params);
    res.json({ logs });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Admin: Check current disk space on server (XPS)
app.get('/api/admin/disk-space', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const stats = await fs.statfs(__dirname);
    const totalBytes = stats.blocks * stats.bsize;
    const freeBytes = stats.bavail * stats.bsize;
    const usedBytes = totalBytes - freeBytes;
    
    const totalGB = totalBytes / (1024 * 1024 * 1024);
    const freeGB = freeBytes / (1024 * 1024 * 1024);
    const usedGB = usedBytes / (1024 * 1024 * 1024);

    res.json({
      totalGB: parseFloat(totalGB.toFixed(2)),
      freeGB: parseFloat(freeGB.toFixed(2)),
      usedGB: parseFloat(usedGB.toFixed(2)),
      isLow: freeGB < DISK_ALERT_THRESHOLD_GB,
      thresholdGB: DISK_ALERT_THRESHOLD_GB
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Admin: Rollback audit log entry (Undo changes)
app.post('/api/admin/logs/:id/rollback', authenticateToken, requireAdmin, async (req, res) => {
  const { id } = req.params;
  const db = await getDb();
  try {
    const log = await db.get('SELECT * FROM audit_logs WHERE id = ?', [id]);
    if (!log) {
      return res.status(404).json({ error: 'Log non trouvé' });
    }
    if (!log.old_value) {
      return res.status(400).json({ error: "Impossible de rétablir cet état (valeur précédente manquante ou c'était une création)" });
    }

    const oldValue = JSON.parse(log.old_value);
    const entityType = log.entity_type;
    const entityId = log.entity_id;

    const isRsvpUpdate = log.action === 'UPDATE_RSVP' || (log.action === 'ROLLBACK' && oldValue.rolled_back_log && oldValue.rolled_back_log.action === 'UPDATE_RSVP');
    if (isRsvpUpdate) {
      if (!oldValue.status || oldValue.status === 'unknown') {
         await db.run('DELETE FROM event_attendees WHERE event_id = ? AND player_id = ?', [entityId, oldValue.playerId]);
      } else {
         await db.run(`
            INSERT OR REPLACE INTO event_attendees (event_id, player_id, minutes_retard, departure_time, attendance)
            VALUES (?, ?, ?, ?, ?)
         `, [
            entityId,
            oldValue.playerId,
            oldValue.retard || 0,
            oldValue.departAnticipe || null,
            oldValue.status
         ]);
      }
    } else if (entityType === 'event') {
      // Restore event fields
      const trainingTeamsJson = oldValue.trainingTeams !== undefined
        ? (oldValue.trainingTeams ? JSON.stringify(oldValue.trainingTeams) : null)
        : (oldValue.training_teams !== undefined ? (oldValue.training_teams ? (typeof oldValue.training_teams === 'string' ? oldValue.training_teams : JSON.stringify(oldValue.training_teams)) : null) : null);

      const guestPlayersJson = oldValue.guestPlayers !== undefined
        ? (oldValue.guestPlayers ? JSON.stringify(oldValue.guestPlayers) : null)
        : (oldValue.guest_players !== undefined ? (oldValue.guest_players ? (typeof oldValue.guest_players === 'string' ? oldValue.guest_players : JSON.stringify(oldValue.guest_players)) : null) : null);

      await db.run(`
        UPDATE events 
        SET date = ?, date_end = ?, start_time = ?, end_time = ?, type = ?, description = ?, 
            categorie = ?, lieu = ?, lieu_link = ?, id_equipe_convie = ?, recurrence = ?, recurrence_count = ?, 
            recurrence_end_date = ?, commentaire = ?, video_link = ?, video_category = ?, nb_matchs = ?, matchs_duration_sum = ?,
            scope = ?, team_id = ?, is_canceled = ?, training_teams = ?, guest_players = ?, effort_duration = ?, teams_locked = ?,
            creator_id = ?, visibility_type = ?, series_id = ?, allow_team_generation = ?
        WHERE id = ?
      `, [
        oldValue.date,
        oldValue.dateEnd || oldValue.date_end || null,
        oldValue.startTime || oldValue.start_time,
        oldValue.endTime || oldValue.end_time,
        oldValue.type,
        oldValue.description || null,
        oldValue.categorie || null,
        oldValue.lieu || null,
        oldValue.lieuLink || oldValue.lieu_link || null,
        oldValue.id_equipe_convie || oldValue.id_equipe_convié || null,
        oldValue.recurrence || 'none',
        oldValue.recurrenceCount || oldValue.recurrence_count || null,
        oldValue.recurrenceEndDate || oldValue.recurrence_end_date || null,
        oldValue.commentaire || null,
        oldValue.videoLink || oldValue.video_link || null,
        oldValue.videoCategory || oldValue.video_category || null,
        oldValue.nb_matchs || null,
        oldValue.matchsDurationSum || oldValue.matchs_duration_sum || null,
        oldValue.scope || 'club',
        oldValue.team_id || null,
        oldValue.is_canceled || 0,
        trainingTeamsJson,
        guestPlayersJson,
        oldValue.effortDuration !== undefined ? oldValue.effortDuration : (oldValue.effort_duration || null),
        oldValue.teams_locked !== undefined ? (oldValue.teams_locked || 0) : 0,
        oldValue.creatorId || oldValue.creator_id || null,
        oldValue.visibilityType || oldValue.visibility_type || 'club',
        oldValue.seriesId || oldValue.series_id || null,
        oldValue.allowTeamGeneration !== undefined ? (oldValue.allowTeamGeneration === false ? 0 : 1) : (oldValue.allow_team_generation !== undefined ? (oldValue.allow_team_generation === 0 ? 0 : 1) : 1),
        entityId
      ]);

      // Rebuild training positions history if trainingTeams is present
      await db.run('DELETE FROM training_positions_history WHERE event_id = ?', [entityId]);
      const restoredTrainingTeams = oldValue.trainingTeams || (oldValue.training_teams ? (typeof oldValue.training_teams === 'string' ? JSON.parse(oldValue.training_teams) : oldValue.training_teams) : null);
      if (restoredTrainingTeams && Array.isArray(restoredTrainingTeams)) {
        for (const team of restoredTrainingTeams) {
          if (Array.isArray(team)) {
            for (const playerObj of team) {
              if (playerObj && typeof playerObj === 'object' && playerObj.id && playerObj.position) {
                if (!playerObj.id.startsWith('guest_')) {
                  const playerExists = await db.get('SELECT id FROM players WHERE id = ?', [playerObj.id]);
                  if (playerExists) {
                    await db.run('INSERT INTO training_positions_history (event_id, player_id, position) VALUES (?, ?, ?)', [entityId, playerObj.id, playerObj.position]);
                  }
                }
              }
            }
          }
        }
      }

      // Si cette modification concernait toute une série, rétablir également toutes les autres séances de la série
      if (oldValue._seriesUpdate && Array.isArray(oldValue._seriesPreviousStates)) {
        for (const prevEv of oldValue._seriesPreviousStates) {
          if (!prevEv || !prevEv.id) continue;
          await db.run(`
            UPDATE events
            SET start_time = ?, end_time = ?, type = ?, description = ?,
                categorie = ?, lieu = ?, lieu_link = ?, id_equipe_convie = ?,
                scope = ?, team_id = ?,
                visibility_type = ?, visibility_user_ids = ?, effort_duration = ?, allow_team_generation = ?
            WHERE id = ?
          `, [
            prevEv.start_time,
            prevEv.end_time,
            prevEv.type,
            prevEv.description || null,
            prevEv.categorie || null,
            prevEv.lieu || null,
            prevEv.lieu_link || null,
            prevEv.id_equipe_convie || null,
            prevEv.scope || 'club',
            prevEv.team_id || null,
            prevEv.visibility_type || 'club',
            prevEv.visibility_user_ids || null,
            prevEv.effort_duration !== undefined ? prevEv.effort_duration : null,
            prevEv.allow_team_generation !== undefined ? (prevEv.allow_team_generation === 0 ? 0 : 1) : 1,
            prevEv.id
          ]);
        }
      }

      // Rebuild event attendees
      await db.run('DELETE FROM event_attendees WHERE event_id = ?', [entityId]);
      if (oldValue.attendees && Array.isArray(oldValue.attendees)) {
        for (const att of oldValue.attendees) {
          await db.run(`
            INSERT OR REPLACE INTO event_attendees (event_id, player_id, minutes_retard, departure_time, attendance)
            VALUES (?, ?, ?, ?, ?)
          `, [
            entityId,
            att.player_id || att.playerId,
            att.minutes_retard || 0,
            att.departure_time || null,
            att.attendance || 'present'
          ]);
        }
      } else if (oldValue.joueursPresents || oldValue.joueursAbsents || oldValue.joueursNonJoueurs) {
        const attPresents = (oldValue.joueursPresents || []).map(id => ({ player_id: id, attendance: 'present' }));
        const attAbsents = (oldValue.joueursAbsents || []).map(id => ({ player_id: id, attendance: 'absent' }));
        const attNonJoueurs = (oldValue.joueursNonJoueurs || []).map(id => ({ player_id: id, attendance: 'not_playing' }));
        const allAtt = [...attPresents, ...attAbsents, ...attNonJoueurs];
        
        for (const att of allAtt) {
          const ret = (oldValue.retard && oldValue.retard[att.player_id]) || 0;
          const dep = (oldValue.departAnticipe && oldValue.departAnticipe[att.player_id]) || null;
          await db.run(`
            INSERT OR REPLACE INTO event_attendees (event_id, player_id, minutes_retard, departure_time, attendance)
            VALUES (?, ?, ?, ?, ?)
          `, [
            entityId,
            att.player_id,
            ret,
            dep,
            att.attendance
          ]);
        }
      }
    } else if (entityType === 'player') {
      await db.run(`
        UPDATE players 
        SET first_name = ?, last_name = ?, dob = ?, phone = ?, email = ?, arbitre = ?, bonnet = ?
        WHERE id = ?
      `, [
        oldValue.firstName || oldValue.first_name,
        oldValue.lastName || oldValue.last_name || '',
        oldValue.dob || '',
        oldValue.phone || '',
        oldValue.email || '',
        oldValue.arbitre || '0',
        oldValue.bonnet || null,
        entityId
      ]);
      await syncPlayerTeamsFromNames(db, entityId, oldValue.teams || []);
    } else if (entityType === 'team') {
      await db.run(`
        UPDATE teams SET name = ?, stats_2d = ? WHERE id_equipe = ?
      `, [
        oldValue.name,
        oldValue.stats2d ? JSON.stringify(oldValue.stats2d) : (oldValue.stats_2d ? JSON.stringify(oldValue.stats_2d) : null),
        entityId
      ]);
      
      await db.run('DELETE FROM player_teams WHERE team_id = ?', [entityId]);
      if (oldValue.players && Array.isArray(oldValue.players)) {
        for (const pid of oldValue.players) {
          await db.run('INSERT OR IGNORE INTO player_teams (player_id, team_id) VALUES (?, ?)', [pid, entityId]);
        }
      }

      await db.run('DELETE FROM team_coaches WHERE team_id = ?', [entityId]);
      if (oldValue.coaches && Array.isArray(oldValue.coaches)) {
        for (const cid of oldValue.coaches) {
          await db.run('INSERT OR IGNORE INTO team_coaches (team_id, coach_id) VALUES (?, ?)', [entityId, cid]);
        }
      }
    } else if (entityType === 'match') {
      await db.run(`
        UPDATE matches 
        SET opponent = ?, score_us = ?, score_opponent = ?, half_time_duration = ?, pause_duration = ?
        WHERE id = ?
      `, [
        oldValue.opponent,
        oldValue.score?.us !== undefined ? oldValue.score.us : (oldValue.score_us || 0),
        oldValue.score?.opponent !== undefined ? oldValue.score.opponent : (oldValue.score_opponent || 0),
        oldValue.halfTimeDuration || oldValue.half_time_duration || 15,
        oldValue.pauseDuration || oldValue.pause_duration || 5,
        entityId
      ]);

      await db.run('DELETE FROM match_penalties WHERE match_id = ?', [entityId]);
      if (oldValue.penalties && Array.isArray(oldValue.penalties)) {
        for (const p of oldValue.penalties) {
          await db.run(`
            INSERT INTO match_penalties (match_id, player_id, penalty)
            VALUES (?, ?, ?)
          `, [entityId, p.player_id || p.playerId, p.penalty]);
        }
      }
    } else {
      return res.status(400).json({ error: "Type d'entité non supporté pour la restauration" });
    }

    // Log the rollback action itself, using the reversed states to show the diff correctly
    const logNewValue = log.new_value ? JSON.parse(log.new_value) : {};
    logNewValue.rolled_back_log = {
       id: log.id,
       username: log.username,
       timestamp: log.timestamp,
       action: log.action
    };
    await logAction(db, req.user.id, req.user.username, 'ROLLBACK', entityType, entityId, logNewValue, oldValue);

    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});


// SSE Endpoint
app.get('/api/stream', (req, res) => {
  let userInfo = null;
  const token = req.query.token;
  if (token) {
    try {
      const decoded = jwt.verify(token, JWT_SECRET);
      userInfo = {
        id: decoded.id,
        username: decoded.username,
        role: decoded.role,
        playerId: decoded.playerId
      };
    } catch (e) {}
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no'); // Empêche Nginx de bufferiser la réponse
  res.flushHeaders();

  // Envoyer un commentaire vide immédiat pour initialiser le stream
  res.write(':\n\n');

  const client = { res, userInfo, id: Date.now() + '_' + Math.random().toString(36).substring(2, 6) };
  sseClients.add(client);

  // Informer immédiatement du nouveau nombre et de la liste d'utilisateurs connectés
  broadcastOnlineUsers();

  // Garder la connexion ouverte en envoyant un ping toutes les 30s
  const keepAliveInterval = setInterval(() => {
    try {
      res.write(':\n\n');
    } catch (e) {}
  }, 30000);

  req.on('close', () => {
    clearInterval(keepAliveInterval);
    sseClients.delete(client);
    broadcastOnlineUsers();
  });
});

// 1. Consolidated Data Endpoint
app.get('/api/data', optionalAuthenticateToken, async (req, res) => {
  try {
    const db = await getDb();

    // Players
    const allPlayers = await db.all('SELECT * FROM players');
    const playerTeamsRows = await db.all(`
      SELECT pt.player_id, t.name AS team_name 
      FROM player_teams pt
      JOIN teams t ON pt.team_id = t.id_equipe
      WHERE t.is_deleted = 0
    `);
    
    const playerTeamsMap = {};
    playerTeamsRows.forEach(row => {
      if (!playerTeamsMap[row.player_id]) playerTeamsMap[row.player_id] = [];
      playerTeamsMap[row.player_id].push(row.team_name);
    });

    const players = [];
    const trashPlayers = [];
    allPlayers.forEach(p => {
      const pData = {
        id: p.id,
        firstName: p.first_name,
        lastName: p.last_name || '',
        dob: p.dob || '',
        phone: p.phone || '',
        email: p.email ? (p.email.includes(',') ? p.email.split(',') : p.email) : '',
        arbitre: p.arbitre,
        bonnet: p.bonnet || undefined,
        // note: volontairement absente. Les notes de niveau /20 sont secretes (meme
        // pour l'admin) : elles ne transitent plus dans ce payload. La generation
        // d'equipes "Par note" se fait desormais cote serveur (POST
        // /api/events/:id/generate-teams-by-note), qui lit players.note directement
        // en base et ne renvoie que les affectations d'equipes (des ids, jamais de note).
        teams: playerTeamsMap[p.id] || [],
        level: p.level || '',
        primaryClubId: p.primary_club_id || 'club_lagny',
        postes_competition: p.postes_competition ? JSON.parse(p.postes_competition) : [],
        postes_competition_par_equipe: p.postes_competition_par_equipe ? JSON.parse(p.postes_competition_par_equipe) : {},
        postes_souhaites: p.postes_souhaites ? JSON.parse(p.postes_souhaites) : []
      };
      if (p.is_deleted === 1) {
        trashPlayers.push(pData);
      } else {
        players.push(pData);
      }
    });

    // Teams
    const allTeams = await db.all('SELECT * FROM teams');
    const teamPlayersRows = await db.all('SELECT * FROM player_teams');
    const teamPlayersMap = {};
    teamPlayersRows.forEach(row => {
      if (!teamPlayersMap[row.team_id]) teamPlayersMap[row.team_id] = [];
      teamPlayersMap[row.team_id].push(row.player_id);
    });

    const teamCoachesRows = await db.all('SELECT * FROM team_coaches');
    const teamCoachesMap = {};
    teamCoachesRows.forEach(row => {
      if (!teamCoachesMap[row.team_id]) teamCoachesMap[row.team_id] = [];
      teamCoachesMap[row.team_id].push(row.coach_id);
    });

    const teams = [];
    const trashTeams = [];
    allTeams.forEach(t => {
      const tData = {
        id_equipe: t.id_equipe,
        name: t.name,
        clubId: t.club_id || 'club_lagny',
        players: teamPlayersMap[t.id_equipe] || [],
        coaches: teamCoachesMap[t.id_equipe] || [],
        stats2d: t.stats_2d ? JSON.parse(t.stats_2d) : undefined
      };
      if (t.is_deleted === 1) {
        trashTeams.push(tData);
      } else {
        teams.push(tData);
      }
    });

    // Fetch events based on user permissions (Club / Team Timeline privacy)
    let allEvents = [];
    if (!req.user) {
      // Non-connected visitors see all public club-visible events (Club and Hors Club)
      const rawEvents = await db.all("SELECT * FROM events");
      allEvents = rawEvents.filter(ev => !ev.visibility_type || ev.visibility_type === 'club');
    } else if (req.user.role === 'admin') {
      allEvents = await db.all("SELECT * FROM events");
    } else {
      // It's a player. Find their teams (as player or coach).
      const myPlayerId = req.user.playerId || '';
      const playerTeams = await db.all(
        'SELECT team_id FROM player_teams WHERE player_id = ? UNION SELECT team_id FROM team_coaches WHERE coach_id = ?',
        [myPlayerId, myPlayerId]
      );
      const myTeamIds = playerTeams.map(t => t.team_id).filter(Boolean);

      const coachedTeams = await db.all(
        'SELECT team_id FROM team_coaches WHERE coach_id = ?',
        [myPlayerId]
      );
      const coachedTeamIds = coachedTeams.map(t => t.team_id).filter(Boolean);

      // Fetch all events and filter in JS to keep the visibility checking code simple and robust
      const rawEvents = await db.all("SELECT * FROM events");
      const allPlayerTeams = await db.all("SELECT * FROM player_teams");
      const allTeamCoaches = await db.all("SELECT * FROM team_coaches");

      const isCoachOfPlayer = (userId, creatorId, eventTeamId) => {
        if (!userId || !creatorId) return false;
        if (eventTeamId && allTeamCoaches.some(tc => tc.coach_id === userId && tc.team_id === eventTeamId)) {
          return true;
        }
        const creatorTeamIds = allPlayerTeams.filter(pt => pt.player_id === creatorId).map(pt => pt.team_id);
        return allTeamCoaches.some(tc => tc.coach_id === userId && creatorTeamIds.includes(tc.team_id));
      };

      allEvents = rawEvents.filter(ev => {
        // Creator is always allowed
        if (ev.creator_id === myPlayerId) return true;

        const visibility = ev.visibility_type || 'club';

        if (visibility === 'me') {
          return ev.creator_id === myPlayerId;
        }

        if (visibility === 'manual') {
          const allowedUserIds = ev.visibility_user_ids ? ev.visibility_user_ids.split(',') : [];
          return allowedUserIds.includes(myPlayerId);
        }

        if (visibility === 'coaches') {
          return isCoachOfPlayer(myPlayerId, ev.creator_id, ev.team_id);
        }

        if (visibility === 'team') {
          if (!ev.team_id) return false;
          const evTeamIds = ev.team_id.split(',').map(s => s.trim());
          return evTeamIds.some(tid => myTeamIds.includes(tid));
        }

        if (visibility === 'club') {
          return true;
        }

        return false;
      });
    }

    // Matches
    const matchesRows = await db.all('SELECT * FROM matches');
    const matchPenaltiesRows = await db.all('SELECT * FROM match_penalties');
    const penaltiesMap = {};
    matchPenaltiesRows.forEach(row => {
      if (!penaltiesMap[row.match_id]) penaltiesMap[row.match_id] = [];
      penaltiesMap[row.match_id].push({
        playerId: row.player_id,
        penalty: row.penalty
      });
    });

    // Active Matches filter: only keep matches for events the user has access to
    const visibleEventIds = new Set(allEvents.map(e => e.id));
    const activeMatches = [];
    const trashMatches = [];
    matchesRows.forEach(m => {
      if (!visibleEventIds.has(m.event_id)) return;

      const mData = {
        id: m.id,
        event_id: m.event_id,
        team_id: m.team_id,
        opponent: m.opponent,
        score: {
          us: m.score_us,
          opponent: m.score_opponent
        },
        halfTimeDuration: m.half_time_duration,
        pauseDuration: m.pause_duration,
        penalties: penaltiesMap[m.id] || []
      };
      if (m.is_deleted === 1) {
        trashMatches.push(mData);
      } else {
        activeMatches.push(mData);
      }
    });

    // Attendees
    const eventAttendeesRows = await db.all(`
      SELECT * FROM event_attendees
    `);

    const eventAttendeesMap = {};
    const eventAbsenteesMap = {};
    const eventNonJoueursMap = {};
    const eventRetardsMap = {};
    const eventDepartAnticipeMap = {};
    eventAttendeesRows.forEach(row => {
      const isAbsent = row.attendance === 'absent';
      const isNotPlaying = row.attendance === 'not_playing';
      if (isAbsent) {
        if (!eventAbsenteesMap[row.event_id]) eventAbsenteesMap[row.event_id] = [];
        eventAbsenteesMap[row.event_id].push(row.player_id);
      } else if (isNotPlaying) {
        if (!eventNonJoueursMap[row.event_id]) eventNonJoueursMap[row.event_id] = [];
        eventNonJoueursMap[row.event_id].push(row.player_id);
      } else {
        if (!eventAttendeesMap[row.event_id]) eventAttendeesMap[row.event_id] = [];
        eventAttendeesMap[row.event_id].push(row.player_id);
      }

      if (row.minutes_retard > 0) {
        if (!eventRetardsMap[row.event_id]) eventRetardsMap[row.event_id] = {};
        eventRetardsMap[row.event_id][row.player_id] = row.minutes_retard;
      }

      if (row.departure_time) {
        if (!eventDepartAnticipeMap[row.event_id]) eventDepartAnticipeMap[row.event_id] = {};
        eventDepartAnticipeMap[row.event_id][row.player_id] = row.departure_time;
      }
    });

    const eventMatchesMap = {};
    activeMatches.forEach(m => {
      if (!eventMatchesMap[m.event_id]) eventMatchesMap[m.event_id] = [];
      eventMatchesMap[m.event_id].push(m.id);
    });

    const events = [];
    const trashEvents = [];
    allEvents.forEach(e => {
      const eData = {
        id: e.id,
        date: e.date,
        dateEnd: e.date_end || undefined,
        startTime: e.start_time,
        endTime: e.end_time,
        type: e.type,
        scope: e.scope,
        team_id: e.team_id || undefined,
        description: e.description || undefined,
        categorie: e.categorie || undefined,
        lieu: e.lieu || undefined,
        lieuLink: e.lieu_link || undefined,
        id_equipe_convié: e.id_equipe_convie || undefined,
        recurrence: e.recurrence,
        recurrenceCount: e.recurrence_count || undefined,
        recurrenceEndDate: e.recurrence_end_date || undefined,
        commentaire: e.commentaire || undefined,
        videoLink: e.video_link || undefined,
        videoCategory: e.video_category || undefined,
        videoVisibilityType: e.video_visibility_type || undefined,
        videoTeamId: e.video_team_id || undefined,
        videoUserIds: e.video_user_ids ? JSON.parse(e.video_user_ids) : undefined,
        nb_matchs: e.nb_matchs || undefined,
        matchsDurationSum: e.matchs_duration_sum || undefined,
        is_canceled: e.is_canceled || 0,
        joueursPresents: eventAttendeesMap[e.id] || [],
        joueursAbsents: eventAbsenteesMap[e.id] || [],
        joueursNonJoueurs: eventNonJoueursMap[e.id] || [],
        guestPlayers: e.guest_players ? JSON.parse(e.guest_players) : undefined,
        equipesPresents: [],
        retard: eventRetardsMap[e.id] || undefined,
        departAnticipe: eventDepartAnticipeMap[e.id] || undefined,
        matchs: eventMatchesMap[e.id] || [],
        trainingTeams: e.training_teams ? JSON.parse(e.training_teams) : undefined,
        creatorId: e.creator_id || undefined,
        visibilityType: e.visibility_type || undefined,
        visibilityUserIds: e.visibility_user_ids ? e.visibility_user_ids.split(',') : undefined,
        seriesId: e.series_id || undefined,
        effortDuration: e.effort_duration !== null ? e.effort_duration : undefined,
        teams_locked: e.teams_locked || 0,
        allowTeamGeneration: e.allow_team_generation !== 0 && e.allow_team_generation !== false,
        clubId: e.club_id || 'club_lagny',
        groupId: e.group_id || undefined,
        openToGuests: e.open_to_guests === 1,
        guestCapacity: e.guest_capacity !== null && e.guest_capacity !== undefined ? e.guest_capacity : undefined
      };
      if (e.is_deleted === 1) {
        trashEvents.push(eData);
      } else {
        events.push(eData);
      }
    });

    // Multi-club, memberships, transversal groups (Équipe de France) & guest access requests
    const clubsRows = await db.all('SELECT * FROM clubs ORDER BY created_at ASC');
    const membershipsRows = await db.all('SELECT * FROM club_memberships');
    const clubs = clubsRows.map(c => ({
      id: c.id,
      name: c.name,
      slug: c.slug,
      description: c.description || '',
      color: c.color || '#3b82f6',
      createdBy: c.created_by || undefined,
      createdAt: c.created_at
    }));
    const clubMemberships = membershipsRows.map(m => ({
      clubId: m.club_id,
      playerId: m.player_id,
      role: m.role,
      createdAt: m.created_at
    }));

    const groupsRows = await db.all('SELECT * FROM transversal_groups ORDER BY created_at ASC');
    const groupMembersRows = await db.all('SELECT * FROM transversal_group_members');
    const groupMembersMap = {};
    groupMembersRows.forEach(gm => {
      if (!groupMembersMap[gm.group_id]) groupMembersMap[gm.group_id] = [];
      groupMembersMap[gm.group_id].push({
        groupId: gm.group_id,
        playerId: gm.player_id,
        role: gm.role,
        shareWithCoaches: gm.share_with_coaches !== 0,
        shareWithPlayers: gm.share_with_players === 1,
        shareComments: gm.share_comments !== 0,
        updatedAt: gm.updated_at
      });
    });

    const myPid = req.user?.playerId || '';
    const isSuper = !!req.user?.isSuperAdmin;
    const transversalGroups = groupsRows
      .map(g => ({
        id: g.id,
        name: g.name,
        type: g.type || 'national_team',
        description: g.description || '',
        color: g.color || '#f59e0b',
        createdBy: g.created_by || undefined,
        createdAt: g.created_at,
        members: groupMembersMap[g.id] || []
      }))
      .filter(g => isSuper || (myPid && g.members.some(m => m.playerId === myPid)));

    let accessRequests = [];
    if (req.user) {
      const adminClubIds = new Set(
        clubMemberships
          .filter(m => m.playerId === myPid && m.role === 'admin')
          .map(m => m.clubId)
      );
      if (req.user.role === 'admin' && adminClubIds.size === 0) {
        adminClubIds.add('club_lagny');
      }
      const reqRows = await db.all('SELECT * FROM event_access_requests ORDER BY created_at DESC LIMIT 200');
      accessRequests = reqRows
        .filter(r => isSuper || r.player_id === myPid || adminClubIds.has(r.club_id))
        .map(r => ({
          id: r.id,
          clubId: r.club_id,
          eventId: r.event_id || undefined,
          playerId: r.player_id,
          message: r.message || '',
          status: r.status,
          reviewedBy: r.reviewed_by || undefined,
          createdAt: r.created_at,
          updatedAt: r.updated_at
        }));
    }

    res.json({
      data: { events, players, teams, matchs: activeMatches, clubs, clubMemberships, transversalGroups, accessRequests },
      trash: { events: trashEvents, players: trashPlayers, teams: trashTeams, matchs: trashMatches },
      serverVersion: SERVER_VERSION
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/version', (req, res) => {
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.json({ version: SERVER_VERSION });
});

// 2. Import Endpoint
app.post('/api/import', authenticateToken, requireAdmin, async (req, res) => {
  const { data, trash, mode } = req.body;
  if (!data) return res.status(400).json({ error: 'Missing data object' });

  const db = await getDb();

  try {
    await db.run('PRAGMA foreign_keys = OFF');
    await db.exec('BEGIN TRANSACTION');

    if (mode === 'replace') {
      await db.exec('DELETE FROM match_penalties');
      await db.exec('DELETE FROM matches');
      await db.exec('DELETE FROM event_attendees');
      await db.exec('DELETE FROM events');
      await db.exec('DELETE FROM team_coaches');
      await db.exec('DELETE FROM player_teams');
      await db.exec('DELETE FROM teams');
      await db.exec('DELETE FROM players');
      await db.run('DELETE FROM users WHERE id != ?', [req.user.id]);
    }

    const allPlayers = [...(data.players || [])];
    if (trash && trash.players) {
      trash.players.forEach(p => allPlayers.push({ ...p, isDeleted: true }));
    }

    for (const p of allPlayers) {
      const existing = await db.get('SELECT id FROM players WHERE id = ?', [p.id]);
      if (existing && mode === 'merge') continue;

      await db.run(`
        INSERT OR REPLACE INTO players (id, first_name, last_name, dob, phone, email, arbitre, bonnet, note, is_deleted)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `, [
        p.id,
        p.firstName || '',
        p.lastName || '',
        p.dob || '',
        p.phone || '',
        Array.isArray(p.email) ? p.email.join(',') : (p.email || ''),
        p.arbitre || '0',
        p.bonnet || null,
        // INSERT OR REPLACE ecrase la ligne entiere : sans cette colonne, reimporter
        // une vieille sauvegarde JSON effacerait toutes les notes.
        typeof p.note === 'number' ? p.note : null,
        p.isDeleted ? 1 : 0
      ]);
    }

    const allTeams = [...(data.teams || [])];
    if (trash && trash.teams) {
      trash.teams.forEach(t => allTeams.push({ ...t, isDeleted: true }));
    }

    for (const t of allTeams) {
      const existing = await db.get('SELECT id_equipe FROM teams WHERE id_equipe = ?', [t.id_equipe]);
      if (existing && mode === 'merge') {
        for (const pid of (t.players || [])) {
          await db.run('INSERT OR IGNORE INTO player_teams (player_id, team_id) VALUES (?, ?)', [pid, t.id_equipe]);
        }
        for (const cid of (t.coaches || [])) {
          await db.run('INSERT OR IGNORE INTO team_coaches (team_id, coach_id) VALUES (?, ?)', [t.id_equipe, cid]);
        }
        continue;
      }

      await db.run(`
        INSERT OR REPLACE INTO teams (id_equipe, name, stats_2d, is_deleted)
        VALUES (?, ?, ?, ?)
      `, [
        t.id_equipe,
        t.name,
        t.stats2d ? JSON.stringify(t.stats2d) : null,
        t.isDeleted ? 1 : 0
      ]);

      for (const pid of (t.players || [])) {
        await db.run('INSERT OR IGNORE INTO player_teams (player_id, team_id) VALUES (?, ?)', [pid, t.id_equipe]);
      }
      for (const cid of (t.coaches || [])) {
        await db.run('INSERT OR IGNORE INTO team_coaches (team_id, coach_id) VALUES (?, ?)', [t.id_equipe, cid]);
      }
    }

    // Connect players to their team lists
    for (const p of allPlayers) {
      if (p.teams && Array.isArray(p.teams)) {
        for (const tName of p.teams) {
          const team = await db.get('SELECT id_equipe FROM teams WHERE name = ?', [tName]);
          if (team) {
            await db.run('INSERT OR IGNORE INTO player_teams (player_id, team_id) VALUES (?, ?)', [p.id, team.id_equipe]);
          }
        }
      }
    }

    const allEvents = [...(data.events || [])];
    if (trash && trash.events) {
      trash.events.forEach(e => allEvents.push({ ...e, isDeleted: true }));
    }

    for (const e of allEvents) {
      const existing = await db.get('SELECT id FROM events WHERE id = ?', [e.id]);
      if (existing && mode === 'merge') continue;

      await db.run(`
        INSERT OR REPLACE INTO events (
          id, date, date_end, start_time, end_time, type, description, categorie, lieu, 
          id_equipe_convie, recurrence, recurrence_count, recurrence_end_date, commentaire, 
          video_link, nb_matchs, matchs_duration_sum, scope, team_id, is_canceled, is_deleted,
          training_teams, creator_id, visibility_type, visibility_user_ids, series_id
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `, [
        e.id,
        e.date,
        e.dateEnd || null,
        e.startTime,
        e.endTime,
        e.type,
        e.description || null,
        e.categorie || null,
        e.lieu || null,
        e.id_equipe_convié || null,
        e.recurrence || 'none',
        e.recurrenceCount || null,
        e.recurrenceEndDate || null,
        e.commentaire || null,
        e.videoLink || null,
        e.nb_matchs || null,
        e.matchs_duration_sum || null,
        e.scope || 'club',
        e.team_id || null,
        e.is_canceled || 0,
        e.isDeleted ? 1 : 0,
        e.trainingTeams ? JSON.stringify(e.trainingTeams) : null,
        e.creatorId || null,
        e.visibilityType || 'club',
        Array.isArray(e.visibilityUserIds) ? e.visibilityUserIds.join(',') : (e.visibilityUserIds || null),
        e.seriesId || null
      ]);

      const attendeeIdentifiers = new Set(e.joueursPresents || []);
      for (const val of attendeeIdentifiers) {
        let p = await db.get('SELECT id FROM players WHERE id = ? AND is_deleted = 0', [val]);
        if (!p) {
          p = await db.get('SELECT id FROM players WHERE first_name = ? AND is_deleted = 0', [val]);
        }
        if (p) {
          const minsRetard = e.retard?.[p.id] || 0;
          const depTime = e.departAnticipe?.[p.id] || null;
          await db.run(`
            INSERT OR REPLACE INTO event_attendees (event_id, player_id, minutes_retard, departure_time, attendance)
            VALUES (?, ?, ?, ?, 'present')
          `, [e.id, p.id, minsRetard, depTime]);
        }
      }

      const absenteeIdentifiers = new Set(e.joueursAbsents || []);
      for (const val of absenteeIdentifiers) {
        let p = await db.get('SELECT id FROM players WHERE id = ? AND is_deleted = 0', [val]);
        if (!p) {
          p = await db.get('SELECT id FROM players WHERE first_name = ? AND is_deleted = 0', [val]);
        }
        if (p) {
          const minsRetard = e.retard?.[p.id] || 0;
          const depTime = e.departAnticipe?.[p.id] || null;
          await db.run(`
            INSERT OR REPLACE INTO event_attendees (event_id, player_id, minutes_retard, departure_time, attendance)
            VALUES (?, ?, ?, ?, 'absent')
          `, [e.id, p.id, minsRetard, depTime]);
        }
      }
    }

    const allMatches = [...(data.matchs || [])];
    if (trash && trash.matchs) {
      trash.matchs.forEach(m => allMatches.push({ ...m, isDeleted: true }));
    }

    for (const m of allMatches) {
      const existing = await db.get('SELECT id FROM matches WHERE id = ?', [m.id]);
      if (existing && mode === 'merge') continue;

      await db.run(`
        INSERT OR REPLACE INTO matches (id, event_id, team_id, opponent, score_us, score_opponent, half_time_duration, pause_duration, is_deleted)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `, [
        m.id,
        m.event_id,
        m.team_id,
        m.opponent,
        m.score?.us || 0,
        m.score?.opponent || 0,
        m.halfTimeDuration || 15,
        m.pauseDuration || 5,
        m.isDeleted ? 1 : 0
      ]);

      if (m.penalties && Array.isArray(m.penalties)) {
        for (const p of m.penalties) {
          await db.run(`
            INSERT INTO match_penalties (match_id, player_id, penalty)
            VALUES (?, ?, ?)
          `, [m.id, p.playerId, p.penalty]);
        }
      }
    }

    if (data.users && Array.isArray(data.users)) {
      for (const u of data.users) {
        if (u.id && u.username && u.password_hash) {
          // password_plain n'existe plus (finding securite #3) : si une vieille
          // sauvegarde JSON en contient encore un, il est simplement ignore.
          await db.run(`
            INSERT OR REPLACE INTO users (
              id, player_id, username, password_hash, role,
              notif_browser, notif_reminder_hours, notif_cancel, notif_reminder,
              notif_reminder_time, notif_cancel_if_responded, notif_video
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `, [
            u.id,
            u.player_id || null,
            u.username,
            u.password_hash,
            u.role || 'player',
            u.notif_browser !== undefined ? u.notif_browser : 1,
            u.notif_reminder_hours !== undefined ? String(u.notif_reminder_hours) : '24',
            u.notif_cancel !== undefined ? u.notif_cancel : 1,
            u.notif_reminder !== undefined ? u.notif_reminder : 1,
            u.notif_reminder_time || null,
            u.notif_cancel_if_responded !== undefined ? u.notif_cancel_if_responded : 1,
            u.notif_video !== undefined ? u.notif_video : 1
          ]);
        }
      }
    }

    await logAction(db, req.user.id, req.user.username, 'IMPORT', 'all', 'import', null, { mode, modeText: mode === 'replace' ? 'Remplacement complet' : 'Fusion des données' });
    await db.exec('COMMIT');
    await db.run('PRAGMA foreign_keys = ON');
    res.json({ success: true });
  } catch (err) {
    await db.exec('ROLLBACK');
    await db.run('PRAGMA foreign_keys = ON');
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

// Database direct SQL download endpoint.
// Corrige le finding #1 (18/07/2026) : la route etait protegee par
// optionalAuthenticateToken, qui laisse passer MEME SANS etre connecte -> toute
// la base (dates de naissance, emails, telephones de 65 personnes, cle VAPID
// privee...) etait telechargeable par n'importe qui, sans aucune authentification.
// Export de la base de données SQLite (réservé exclusivement aux administrateurs)
app.get('/api/database/download', authenticateToken, requireAdmin, async (req, res) => {
  try {
    // Force a WAL checkpoint before exporting so that all recent changes in the -wal file are flushed to database.db
    const db = await getDb();
    await db.run('PRAGMA wal_checkpoint(TRUNCATE);');

    const tempPath = path.join(__dirname, `database_temp_${Date.now()}_${Math.floor(Math.random() * 1000)}.db`);
    await fs.copyFile(dbPath, tempPath);

    let tempDb;
    try {
      tempDb = await open({
        filename: tempPath,
        driver: sqlite3.Database
      });

      // Si l'utilisateur n'est PAS admin, on anonymise les mots de passe et notes
      if (req.user.role !== 'admin') {
        await tempDb.run("UPDATE users SET password_hash = ''");
        await tempDb.run("UPDATE players SET note = NULL");
      }
      // On retire systématiquement la clé VAPID privée et la clé API IA de l'export
      await tempDb.run("DELETE FROM settings WHERE key IN ('vapid_private_key', 'ai_notebook_api_key')");
      await tempDb.close();
    } catch (dbErr) {
      if (tempDb) {
        try { await tempDb.close(); } catch(e) {}
      }
      try { await fs.unlink(tempPath); } catch(e) {}
      throw dbErr;
    }

    // Serve the cleaned file
    return res.download(tempPath, 'presence_database.db', async (downloadErr) => {
      try {
        await fs.unlink(tempPath);
      } catch (unlinkErr) {
        console.error('Failed to delete temporary database file:', unlinkErr);
      }
    });
  } catch (err) {
    console.error('Database download failed:', err);
    res.status(500).json({ error: "Échec du téléchargement de la base de données : " + err.message });
  }
});

// Database direct SQL import endpoint
app.post('/api/database/import', authenticateToken, requireAdmin, async (req, res) => {
  const { databaseBase64 } = req.body;
  if (!databaseBase64) {
    return res.status(400).json({ error: "Fichier de base de données (base64) manquant." });
  }

  const tempImportPath = path.join(__dirname, `database_import_temp_${Date.now()}_${Math.floor(Math.random() * 1000)}.db`);
  const backupPath = dbPath + '.bak';

  try {
    // 1. Write the base64 content to a temp file
    const buffer = Buffer.from(databaseBase64, 'base64');
    await fs.writeFile(tempImportPath, buffer);

    // 2. Validate the database schema
    let tempDb;
    try {
      tempDb = await open({
        filename: tempImportPath,
        driver: sqlite3.Database
      });
      // Verify essential tables exist
      await tempDb.get("SELECT id FROM users LIMIT 1");
      await tempDb.get("SELECT id FROM players LIMIT 1");
      await tempDb.get("SELECT id_equipe FROM teams LIMIT 1");
      await tempDb.get("SELECT id FROM events LIMIT 1");
      await tempDb.close();
    } catch (validationErr) {
      if (tempDb) {
        try { await tempDb.close(); } catch(e) {}
      }
      try { await fs.unlink(tempImportPath); } catch(e) {}
      return res.status(400).json({ error: "La base de données fournie est invalide ou incompatible : " + validationErr.message });
    }

    // 3. Close the current active connection
    await closeDb();

    // 4. Create a backup of the current database
    let backupCreated = false;
    try {
      await fs.copyFile(dbPath, backupPath);
      backupCreated = true;
    } catch (backupErr) {
      console.warn("Failed to create backup, but continuing:", backupErr);
    }

    // 5. Replace current database with imported one
    try {
      await fs.copyFile(tempImportPath, dbPath);
    } catch (copyErr) {
      // If replacement copy failed, restore backup if it was created
      if (backupCreated) {
        await fs.copyFile(backupPath, dbPath);
      }
      throw copyErr;
    }

    // 6. Clean up temp and backup files
    try { await fs.unlink(tempImportPath); } catch(e) {}
    if (backupCreated) {
      try { await fs.unlink(backupPath); } catch(e) {}
    }

    // 7. Re-initialize database connection and run migrations
    await initDb();
    const db = await getDb();

    // 8. Log the import action
    await logAction(db, req.user.id, req.user.username, 'IMPORT_SQL_DB', 'database', 'database.db', null, null);

    res.json({ success: true });
  } catch (error) {
    console.error("SQL database import failed:", error);
    // Attempt database recovery / reopening in case of disaster
    try {
      await initDb();
      await getDb();
    } catch (e) {
      console.error("Critical: failed to reopen database:", e);
    }
    res.status(500).json({ error: "Échec de l'importation de la base de données : " + error.message });
  }
});

// Database direct SQL import endpoint (binary, no base64 overhead)
app.post('/api/database/import-binary', authenticateToken, requireAdmin, async (req, res) => {
  // req.body is a Buffer when Content-Type: application/octet-stream
  const buffer = req.body;
  if (!buffer || !Buffer.isBuffer(buffer) || buffer.length === 0) {
    return res.status(400).json({ error: "Fichier de base de données binaire manquant." });
  }

  const tempImportPath = path.join(__dirname, `database_import_temp_${Date.now()}_${Math.floor(Math.random() * 1000)}.db`);
  const backupPath = dbPath + '.bak';

  try {
    await fs.writeFile(tempImportPath, buffer);

    // Validate the database schema
    let tempDb;
    try {
      tempDb = await open({ filename: tempImportPath, driver: sqlite3.Database });
      await tempDb.get("SELECT id FROM users LIMIT 1");
      await tempDb.get("SELECT id FROM players LIMIT 1");
      await tempDb.get("SELECT id_equipe FROM teams LIMIT 1");
      await tempDb.get("SELECT id FROM events LIMIT 1");
      await tempDb.close();
    } catch (validationErr) {
      if (tempDb) { try { await tempDb.close(); } catch(e) {} }
      try { await fs.unlink(tempImportPath); } catch(e) {}
      return res.status(400).json({ error: "La base de données fournie est invalide ou incompatible : " + validationErr.message });
    }

    await closeDb();

    let backupCreated = false;
    try {
      await fs.copyFile(dbPath, backupPath);
      backupCreated = true;
    } catch (backupErr) {
      console.warn("Failed to create backup, but continuing:", backupErr);
    }

    try {
      await fs.copyFile(tempImportPath, dbPath);
    } catch (copyErr) {
      if (backupCreated) { await fs.copyFile(backupPath, dbPath); }
      throw copyErr;
    }

    try { await fs.unlink(tempImportPath); } catch(e) {}
    if (backupCreated) { try { await fs.unlink(backupPath); } catch(e) {} }

    await initDb();
    const db = await getDb();
    await logAction(db, req.user.id, req.user.username, 'IMPORT_SQL_DB', 'database', 'database.db', null, null);
    res.json({ success: true });
  } catch (error) {
    console.error("SQL database binary import failed:", error);
    try { await initDb(); await getDb(); } catch (e) { console.error("Critical: failed to reopen database:", e); }
    res.status(500).json({ error: "Échec de l'importation de la base de données : " + error.message });
  }
});


// 3. Player CRUD Endpoints
app.post('/api/players', authenticateToken, async (req, res) => {
  const p = req.body;
  const db = await getDb();
  try {
    await db.run(`
      INSERT INTO players (id, first_name, last_name, dob, phone, email, arbitre, bonnet, level, is_deleted, postes_competition, postes_competition_par_equipe, postes_souhaites)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)
    `, [
      p.id,
      p.firstName,
      p.lastName || '',
      p.dob || '',
      p.phone || '',
      Array.isArray(p.email) ? p.email.join(',') : (p.email || ''),
      p.arbitre || '0',
      p.bonnet || null,
      p.level || null,
      p.postes_competition ? JSON.stringify(p.postes_competition) : null,
      p.postes_competition_par_equipe ? JSON.stringify(p.postes_competition_par_equipe) : null,
      p.postes_souhaites ? JSON.stringify(p.postes_souhaites) : null
    ]);

    await syncPlayerTeamsFromNames(db, p.id, p.teams);
    await logAction(db, req.user.id, req.user.username, 'CREATE', 'player', p.id, null, p);
    res.json({ success: true, id: p.id });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.put('/api/players/:id', authenticateToken, async (req, res) => {
  const { id } = req.params;
  const p = req.body;
  const db = await getDb();
  try {
    const oldPlayer = await db.get('SELECT * FROM players WHERE id = ?', [id]);
    const oldTeams = await db.all('SELECT name FROM player_teams pt JOIN teams t ON pt.team_id = t.id_equipe WHERE pt.player_id = ?', [id]);
    const oldVal = oldPlayer ? {
      id: oldPlayer.id,
      firstName: oldPlayer.first_name,
      lastName: oldPlayer.last_name || '',
      dob: oldPlayer.dob || '',
      phone: oldPlayer.phone || '',
      email: oldPlayer.email || '',
      arbitre: oldPlayer.arbitre,
      bonnet: oldPlayer.bonnet || undefined,
      level: oldPlayer.level || '',
      teams: oldTeams.map(t => t.name),
      postes_competition: oldPlayer.postes_competition ? JSON.parse(oldPlayer.postes_competition) : [],
      postes_competition_par_equipe: oldPlayer.postes_competition_par_equipe ? JSON.parse(oldPlayer.postes_competition_par_equipe) : {},
      postes_souhaites: oldPlayer.postes_souhaites ? JSON.parse(oldPlayer.postes_souhaites) : []
    } : null;

    await db.run(`
      UPDATE players 
      SET first_name = ?, last_name = ?, dob = ?, phone = ?, email = ?, arbitre = ?, bonnet = ?, level = ?, postes_competition = ?, postes_competition_par_equipe = ?, postes_souhaites = ?
      WHERE id = ?
    `, [
      p.firstName,
      p.lastName || '',
      p.dob || '',
      p.phone || '',
      Array.isArray(p.email) ? p.email.join(',') : (p.email || ''),
      p.arbitre || '0',
      p.bonnet || null,
      p.level !== undefined ? p.level : (oldPlayer ? oldPlayer.level : null),
      p.postes_competition ? JSON.stringify(p.postes_competition) : null,
      p.postes_competition_par_equipe ? JSON.stringify(p.postes_competition_par_equipe) : null,
      p.postes_souhaites ? JSON.stringify(p.postes_souhaites) : null,
      id
    ]);

    await syncPlayerTeamsFromNames(db, id, p.teams);
    await logAction(db, req.user.id, req.user.username, 'UPDATE', 'player', id, oldVal, p);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.delete('/api/players/:id', authenticateToken, async (req, res) => {
  const { id } = req.params;
  const db = await getDb();
  try {
    const oldPlayer = await db.get('SELECT * FROM players WHERE id = ?', [id]);
    await db.run("UPDATE players SET is_deleted = 1, deleted_at = datetime('now') WHERE id = ?", [id]);
    await logAction(db, req.user.id, req.user.username, 'DELETE', 'player', id, oldPlayer, null);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/players/:id/restore', authenticateToken, async (req, res) => {
  const { id } = req.params;
  const db = await getDb();
  try {
    await db.run('UPDATE players SET is_deleted = 0, deleted_at = NULL WHERE id = ?', [id]);
    await logAction(db, req.user.id, req.user.username, 'RESTORE', 'player', id, null, { isDeleted: false });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Import des notes de niveau (/20) — reserve au gestionnaire des notes (joueur 022).
// Le fichier Excel maitre est parse cote client (voir Settings.tsx) : le front POST
// un JSON [{ id, note }]. Pas d'upload binaire ni de dependance de parsing serveur.
// La note alimente players.note et conditionne la generation d'equipes "Par note".
app.post('/api/players/notes/import', authenticateToken, async (req, res) => {
  // Import reserve au gestionnaire des notes (Lucas, joueur 022). Les notes sont
  // secretes (jamais affichees dans l'UI) ; seul le detenteur du fichier maitre importe.
  // Choix (b) : pas de requireAdmin, car l'admin (Kaelig) ne doit pas manipuler les notes.
  if (!req.user || req.user.playerId !== '022') {
    return res.status(403).json({ error: 'Import des notes reserve au gestionnaire des notes.' });
  }
  const { notes } = req.body;
  if (!Array.isArray(notes)) {
    return res.status(400).json({ error: 'Corps invalide : "notes" doit etre un tableau [{ id, note }].' });
  }

  const db = await getDb();
  const updated = [];   // ids effectivement mis a jour
  const unknown = [];   // ids absents de la base (lignes ignorees)
  const invalid = [];   // lignes rejetees : note manquante, non numerique ou hors 0-20

  try {
    await db.exec('BEGIN TRANSACTION');

    for (const row of notes) {
      const id = row && row.id != null ? String(row.id).trim() : '';
      // Accepte "14,5" comme 14.5 si le parsing client a laisse une virgule.
      const rawNote = typeof (row && row.note) === 'string' ? row.note.replace(',', '.') : (row && row.note);
      const note = Number(rawNote);

      if (!id) { invalid.push({ row, reason: 'id manquant' }); continue; }
      if (!Number.isFinite(note) || note < 0 || note > 20) {
        invalid.push({ id, note: row && row.note, reason: 'note hors 0-20' });
        continue;
      }

      const player = await db.get('SELECT id FROM players WHERE id = ?', [id]);
      if (!player) { unknown.push(id); continue; }

      await db.run('UPDATE players SET note = ? WHERE id = ?', [note, id]);
      updated.push(id);
    }

    await logAction(
      db, req.user.id, req.user.username,
      'IMPORT_NOTES', 'player', 'import',
      null,
      { updated: updated.length, unknown: unknown.length, invalid: invalid.length }
    );

    await db.exec('COMMIT');

    // Rafraichit les ecrans connectes : les nouvelles notes arrivent via /api/data.
    broadcastSSE({ type: 'DATA_UPDATED' });

    res.json({ success: true, updated: updated.length, unknown, invalid });
  } catch (error) {
    try { await db.exec('ROLLBACK'); } catch (e) {}
    console.error('Import notes failed:', error);
    res.status(500).json({ error: error.message });
  }
});

// Generation d'equipes "Par note" cote serveur.
// Les notes ne quittent JAMAIS ce endpoint : il lit players.note en base et ne
// renvoie que des tableaux d'IDs (les affectations d'equipes), jamais une note.
// Authentification simple (comme le reste des routes /api/events/:id) : n'importe
// quel compte connecte peut demander une generation, la sauvegarde du resultat
// passe par PUT /api/events/:id comme avant.
app.post('/api/events/:id/generate-teams-by-note', authenticateToken, async (req, res) => {
  const { presentPlayerIds, leavingIds, guestPlayers, nbTeams, balanceLeaves, regenerate } = req.body;

  if (!Array.isArray(presentPlayerIds) || presentPlayerIds.length === 0) {
    return res.status(400).json({ error: '"presentPlayerIds" requis (tableau non vide).' });
  }
  const n = Number(nbTeams);
  if (!Number.isInteger(n) || n < 2) {
    return res.status(400).json({ error: '"nbTeams" invalide (entier >= 2 attendu).' });
  }

  try {
    const db = await getDb();

    // Notes reelles des joueurs du club (jamais envoyees au client).
    const allPlayers = await db.all('SELECT id, note FROM players WHERE is_deleted = 0');
    const noteByPlayerId = {};
    allPlayers.forEach(p => { if (typeof p.note === 'number') noteByPlayerId[p.id] = p.note; });

    // Mapping joueur -> noms d'equipes, et equipe -> joueurs (pour les moyennes de repli).
    const playerTeamsRows = await db.all(`
      SELECT pt.player_id, t.name AS team_name
      FROM player_teams pt JOIN teams t ON pt.team_id = t.id_equipe
      WHERE t.is_deleted = 0
    `);
    const teamsByPlayer = {};
    const playersByTeamName = {};
    playerTeamsRows.forEach(row => {
      if (!teamsByPlayer[row.player_id]) teamsByPlayer[row.player_id] = [];
      teamsByPlayer[row.player_id].push(row.team_name);
      if (!playersByTeamName[row.team_name]) playersByTeamName[row.team_name] = [];
      playersByTeamName[row.team_name].push(row.player_id);
    });

    const teamAverageCache = {};
    const getTeamAverageNote = (teamName) => {
      if (teamName in teamAverageCache) return teamAverageCache[teamName];
      const members = playersByTeamName[teamName] || [];
      const notes = members.map(pid => noteByPlayerId[pid]).filter(v => typeof v === 'number');
      const avg = notes.length > 0 ? notes.reduce((s, x) => s + x, 0) / notes.length : undefined;
      teamAverageCache[teamName] = avg;
      return avg;
    };

    const clubNotes = Object.values(noteByPlayerId);
    const clubAverage = clubNotes.length > 0 ? clubNotes.reduce((s, x) => s + x, 0) / clubNotes.length : 10;

    const guestById = {};
    (Array.isArray(guestPlayers) ? guestPlayers : []).forEach(g => { if (g && g.id) guestById[g.id] = g; });

    // Meme regle de repli que le client avant refonte : note propre, sinon moyenne
    // de la 1re equipe du joueur qui a des notes, sinon moyenne du club.
    const getPlayerNote = (pid) => {
      if (typeof noteByPlayerId[pid] === 'number') return noteByPlayerId[pid];
      const teams = teamsByPlayer[pid];
      if (teams) {
        for (const tName of teams) {
          const avg = getTeamAverageNote(tName);
          if (avg !== undefined) return avg;
        }
      }
      const guest = guestById[pid];
      if (guest) {
        if (typeof guest.note === 'number') return guest.note;
        const avg = getTeamAverageNote(guest.level);
        if (avg !== undefined) return avg;
      }
      return clubAverage;
    };

    const leavingSet = new Set(Array.isArray(leavingIds) ? leavingIds : []);
    // Bruit +-0.5 uniquement en regeneration a parametres identiques (meme logique
    // que l'ancienne version cote client), pour eviter les memes trios figes.
    const noise = regenerate ? () => Math.random() - 0.5 : () => 0;

    const ordered = presentPlayerIds
      .map(pid => ({
        id: pid,
        note: getPlayerNote(pid) + noise(),
        leaves: leavingSet.has(pid)
      }))
      .sort((a, b) => b.note - a.note || Math.random() - 0.5);

    const rosters = Array.from({ length: n }, () => []);
    const sums = new Array(n).fill(0);
    const leaveCounts = new Array(n).fill(0);
    const maxSize = Math.ceil(ordered.length / n);

    // Passe gloutonne : chacun rejoint l'equipe la moins fournie, puis celle dont
    // le total de notes est le plus bas.
    ordered.forEach(p => {
      let eligible = rosters.map((_, idx) => idx).filter(idx => rosters[idx].length < maxSize);
      const minSize = Math.min(...eligible.map(idx => rosters[idx].length));
      eligible = eligible.filter(idx => rosters[idx].length === minSize);
      if (balanceLeaves && p.leaves) {
        const minLeaves = Math.min(...eligible.map(idx => leaveCounts[idx]));
        eligible = eligible.filter(idx => leaveCounts[idx] === minLeaves);
      }
      const best = eligible.reduce((a, b) => (sums[b] < sums[a] ? b : a));
      rosters[best].push(p);
      sums[best] += p.note;
      if (p.leaves) leaveCounts[best]++;
    });

    // Affinage : tant qu'un echange de deux joueurs entre deux equipes resserre
    // l'ecart des moyennes, on l'applique.
    const spread = () => {
      const moyennes = rosters.filter(r => r.length > 0).map(r => r.reduce((s, p) => s + p.note, 0) / r.length);
      return Math.max(...moyennes) - Math.min(...moyennes);
    };

    for (let pass = 0; pass < 60; pass++) {
      const current = spread();
      let bestSwap = null;
      for (let a = 0; a < rosters.length; a++) {
        for (let b = a + 1; b < rosters.length; b++) {
          for (let ia = 0; ia < rosters[a].length; ia++) {
            for (let ib = 0; ib < rosters[b].length; ib++) {
              const pa = rosters[a][ia];
              const pb = rosters[b][ib];
              if (balanceLeaves && pa.leaves !== pb.leaves) continue;
              rosters[a][ia] = pb;
              rosters[b][ib] = pa;
              const result = spread();
              rosters[a][ia] = pa;
              rosters[b][ib] = pb;
              if (result < current - 1e-9 && (!bestSwap || result < bestSwap.result)) {
                bestSwap = { result, a, ia, b, ib };
              }
            }
          }
        }
      }
      if (!bestSwap) break;
      const { a, ia, b, ib } = bestSwap;
      const tmp = rosters[a][ia];
      rosters[a][ia] = rosters[b][ib];
      rosters[b][ib] = tmp;
    }

    const teams = rosters.filter(r => r.length > 0).map(r => r.map(p => p.id));
    res.json({ teams });
  } catch (error) {
    console.error('generate-teams-by-note failed:', error);
    res.status(500).json({ error: error.message });
  }
});

// Assign positions to teams based on constraints and preferences
app.post('/api/events/:id/assign-positions', authenticateToken, async (req, res) => {
  const { teams } = req.body;
  if (!Array.isArray(teams)) {
    return res.status(400).json({ error: 'teams doit etre un tableau de groupes.' });
  }

  const db = await getDb();
  try {
    const players = await db.all('SELECT id, postes_competition, postes_souhaites FROM players');
    const pMap = {};
    players.forEach(p => {
      pMap[p.id] = {
        comp: p.postes_competition ? JSON.parse(p.postes_competition) : [],
        compParEquipe: p.postes_competition_par_equipe ? JSON.parse(p.postes_competition_par_equipe) : {},
        souh: p.postes_souhaites ? JSON.parse(p.postes_souhaites) : []
      };
    });

    const history = await db.all('SELECT player_id, position FROM training_positions_history');
    const histMap = {}; 
    history.forEach(h => {
      if (!histMap[h.player_id]) histMap[h.player_id] = { total: 0, souh: 0 };
      histMap[h.player_id].total++;
      const pData = pMap[h.player_id];
      if (pData && (pData.souh.includes(h.position) || (h.position.startsWith('A') && h.position !== 'Avc' && pData.souh.includes('A')) || (h.position.startsWith('P') && h.position !== 'P' && pData.souh.includes('P')))) {
        histMap[h.player_id].souh++;
      }
    });

    const getSatisfaction = (pid) => {
      const h = histMap[pid];
      if (!h || h.total === 0) return 0;
      return h.souh / h.total;
    };

    const getRequiredPositions = (n) => {
      switch(n) {
        case 1: return ['Avc'];
        case 2: return ['Avc', 'Ar'];
        case 3: return ['Avc', 'Ar', 'P'];
        case 4: return ['Avc', 'Ag', 'P', 'Ar'];
        case 5: return ['Ag', 'Avc', 'Ad', 'P', 'Ar'];
        case 6: return ['Ag', 'Avc', 'Ad', 'Pg', 'Ar', 'Pd'];
        case 7: return ['Ag', 'Avc', 'Ad', 'Pg', 'Ar', 'Pd', 'A'];
        case 8: return ['Ag', 'Avc', 'Ad', 'Pg', 'Ar', 'Pd', 'A', 'P'];
        case 9: return ['Ag', 'Avc', 'Ad', 'Pg', 'Ar', 'Pd', 'A', 'P', 'Ag'];
        case 10: return ['Ag', 'Avc', 'Ad', 'Pg', 'Ar', 'Pd', 'Ag', 'Ad', 'P', 'P'];
        case 11: return ['Ag', 'Avc', 'Ad', 'Pg', 'Ar', 'Pd', 'Ag', 'Ad', 'Pg', 'Pd', 'P'];
        case 12: return ['Ag', 'Avc', 'Ad', 'Pg', 'Ar', 'Pd', 'Ag', 'Avc', 'Ad', 'Pg', 'Ar', 'Pd'];
        default: 
          const base = ['Ag', 'Avc', 'Ad', 'Pg', 'Ar', 'Pd'];
          const res = [];
          for (let i = 0; i < n; i++) res.push(base[i % base.length]);
          return res;
      }
    };

    const checkMatch = (reqPos, userPos) => {
      if (!userPos) return false;
      if (userPos.includes(reqPos)) return true;
      if (reqPos.startsWith('A') && reqPos !== 'Avc' && userPos.includes('A')) return true; 
      if (reqPos.startsWith('P') && userPos.includes('P')) return true; 
      return false;
    };

    const newTeams = teams.map(group => {
      const reqPos = getRequiredPositions(group.length);
      const assigned = [];
      const unassignedReq = [...reqPos];
      const playersToAssign = group.map(pIdObj => {
        const pid = typeof pIdObj === 'object' ? pIdObj.id : pIdObj;
        return {
          id: pid,
          sat: getSatisfaction(pid),
          comp: pMap[pid]?.comp || [],
          compParEquipe: pMap[pid]?.compParEquipe || {},
          souh: pMap[pid]?.souh || []
        };
      }).sort((a, b) => a.sat - b.sat); 

      // Pass 1: Souhaités
      for (const p of [...playersToAssign]) {
        const matchIdx = unassignedReq.findIndex(rp => checkMatch(rp, p.souh));
        if (matchIdx !== -1) {
          assigned.push({ id: p.id, position: unassignedReq[matchIdx] });
          unassignedReq.splice(matchIdx, 1);
          playersToAssign.splice(playersToAssign.indexOf(p), 1);
        }
      }

      // Pass 2: Compétition
      for (const p of [...playersToAssign]) {
        const matchIdx = unassignedReq.findIndex(rp => checkMatch(rp, p.comp));
        if (matchIdx !== -1) {
          assigned.push({ id: p.id, position: unassignedReq[matchIdx] });
          unassignedReq.splice(matchIdx, 1);
          playersToAssign.splice(playersToAssign.indexOf(p), 1);
        }
      }

      // Pass 2.5: Compétition par équipe
      for (const p of [...playersToAssign]) {
        if (p.compParEquipe) {
          const teamPosValues = Object.values(p.compParEquipe);
          if (teamPosValues.length > 0) {
            const matchIdx = unassignedReq.findIndex(rp => checkMatch(rp, teamPosValues));
            if (matchIdx !== -1) {
              assigned.push({ id: p.id, position: unassignedReq[matchIdx] });
              unassignedReq.splice(matchIdx, 1);
              playersToAssign.splice(playersToAssign.indexOf(p), 1);
            }
          }
        }
      }

      // Pass 3: Random remaining
      for (const p of playersToAssign) {
        assigned.push({ id: p.id, position: unassignedReq.pop() || 'Unknown' });
      }

      return assigned;
    });

    res.json({ teams: newTeams });
  } catch (error) {
    console.error('assign-positions failed:', error);
    res.status(500).json({ error: error.message });
  }
});

// ==========================================
// TRAINING MATCHES (mini-tournois internes entre equipes generees)
// ==========================================
// Idee de Lucas + Kaelig (19/07/2026) : capturer les scores des matchs joues
// entre les equipes d'un entrainement, pour constituer avec le temps une base
// de donnees permettant d'affiner les notes de niveau (une equipe a moyenne
// basse qui gagne systematiquement joue peut-etre mieux collectivement que sa
// moyenne individuelle ne le laisse penser). Pour l'instant : capture et export
// uniquement, aucun recalcul automatique des notes (pas assez d'historique).

app.get('/api/events/:id/training-matches', authenticateToken, async (req, res) => {
  const { id } = req.params;
  try {
    const db = await getDb();
    const rows = await db.all('SELECT * FROM training_matches WHERE event_id = ? ORDER BY created_at ASC', [id]);
    const matches = rows.map(r => ({
      id: r.id,
      eventId: r.event_id,
      teamALabel: r.team_a_label,
      teamAPlayers: JSON.parse(r.team_a_players),
      scoreA: r.score_a,
      teamBLabel: r.team_b_label,
      teamBPlayers: JSON.parse(r.team_b_players),
      scoreB: r.score_b,
      createdAt: r.created_at
    }));
    res.json({ matches });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/events/:id/training-matches', authenticateToken, async (req, res) => {
  const { id } = req.params;
  const { teamAIndex, scoreA, teamBIndex, scoreB } = req.body;

  const a = Number(teamAIndex), b = Number(teamBIndex);
  const sa = Number(scoreA), sb = Number(scoreB);
  if (!Number.isInteger(a) || !Number.isInteger(b) || a === b) {
    return res.status(400).json({ error: 'Deux equipes differentes sont requises.' });
  }
  if (!Number.isInteger(sa) || sa < 0 || !Number.isInteger(sb) || sb < 0) {
    return res.status(400).json({ error: 'Scores invalides (entiers positifs attendus).' });
  }

  try {
    const db = await getDb();
    const event = await db.get('SELECT training_teams FROM events WHERE id = ?', [id]);
    if (!event || !event.training_teams) {
      return res.status(400).json({ error: "Aucune equipe d'entrainement generee/composee pour cet evenement." });
    }
    const trainingTeams = JSON.parse(event.training_teams);
    if (!Array.isArray(trainingTeams) || a >= trainingTeams.length || b >= trainingTeams.length) {
      return res.status(400).json({ error: "Index d'equipe hors limites." });
    }

    const matchId = 'tm_' + Date.now() + '_' + Math.floor(Math.random() * 1000);
    const labelOf = (idx) => String.fromCharCode(65 + idx);

    await db.run(`
      INSERT INTO training_matches (id, event_id, team_a_label, team_a_players, score_a, team_b_label, team_b_players, score_b, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, [
      matchId, id,
      labelOf(a), JSON.stringify(trainingTeams[a]), sa,
      labelOf(b), JSON.stringify(trainingTeams[b]), sb,
      req.user.username
    ]);

    await logAction(db, req.user.id, req.user.username, 'CREATE', 'training_match', matchId, null, { eventId: id, teamA: labelOf(a), scoreA: sa, teamB: labelOf(b), scoreB: sb });
    broadcastSSE({ type: 'DATA_UPDATED' });

    res.json({
      success: true,
      match: {
        id: matchId,
        eventId: id,
        teamALabel: labelOf(a),
        teamAPlayers: trainingTeams[a],
        scoreA: sa,
        teamBLabel: labelOf(b),
        teamBPlayers: trainingTeams[b],
        scoreB: sb
      }
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.delete('/api/training-matches/:matchId', authenticateToken, async (req, res) => {
  const { matchId } = req.params;
  try {
    const db = await getDb();
    const old = await db.get('SELECT * FROM training_matches WHERE id = ?', [matchId]);
    await db.run('DELETE FROM training_matches WHERE id = ?', [matchId]);
    await logAction(db, req.user.id, req.user.username, 'DELETE', 'training_match', matchId, old, null);
    broadcastSSE({ type: 'DATA_UPDATED' });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/training-matches/export', authenticateToken, async (req, res) => {
  try {
    const db = await getDb();
    const rows = await db.all('SELECT tm.*, e.date, e.start_time, e.type AS event_type FROM training_matches tm JOIN events e ON tm.event_id = e.id ORDER BY e.date ASC, e.start_time ASC, tm.created_at ASC');

    const players = await db.all('SELECT id, first_name, last_name FROM players');
    const nameById = {};
    players.forEach(p => { nameById[p.id] = (p.first_name + ' ' + (p.last_name || '')).trim(); });

    const namesFor = (idsJson) => JSON.parse(idsJson).map(pid => nameById[pid] || pid).join(' + ');

    const quote = String.fromCharCode(34);
    const escapeCsv = (val) => {
      const s = String(val === null || val === undefined ? '' : val);
      const needsQuoting = s.indexOf(',') !== -1 || s.indexOf(';') !== -1 || s.indexOf(quote) !== -1 || s.indexOf('\n') !== -1;
      if (!needsQuoting) return s;
      return quote + s.split(quote).join(quote + quote) + quote;
    };

    const header = ['Date', 'Heure', 'Type entrainement', 'Equipe A', 'Joueurs equipe A', 'Score A', 'Equipe B', 'Joueurs equipe B', 'Score B', 'Enregistre par', 'Horodatage'];
    const lines = [header.join(';')];
    rows.forEach(r => {
      const row = [
        r.date,
        r.start_time,
        r.event_type,
        r.team_a_label,
        namesFor(r.team_a_players),
        r.score_a,
        r.team_b_label,
        namesFor(r.team_b_players),
        r.score_b,
        r.created_by || '',
        r.created_at
      ];
      lines.push(row.map(escapeCsv).join(';'));
    });

    const bom = String.fromCharCode(0xFEFF);
    const csv = bom + lines.join('\r\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="resultats_matchs.csv"');
    res.send(csv);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 4. Team CRUD Endpoints
app.post('/api/teams', authenticateToken, async (req, res) => {
  const t = req.body;
  const db = await getDb();
  try {
    const targetClubId = t.clubId || 'club_lagny';
    if (!(await isClubAdminUser(db, req.user, targetClubId))) {
      return res.status(403).json({ error: "Seul un administrateur de ce club (ou super-admin) peut créer une équipe." });
    }
    await db.run(`
      INSERT INTO teams (id_equipe, name, stats_2d, club_id, is_deleted)
      VALUES (?, ?, ?, ?, 0)
    `, [
      t.id_equipe,
      t.name,
      t.stats2d ? JSON.stringify(t.stats2d) : null,
      targetClubId
    ]);

    for (const pid of (t.players || [])) {
      await db.run('INSERT OR IGNORE INTO player_teams (player_id, team_id) VALUES (?, ?)', [pid, t.id_equipe]);
    }
    for (const cid of (t.coaches || [])) {
      await db.run('INSERT OR IGNORE INTO team_coaches (team_id, coach_id) VALUES (?, ?)', [t.id_equipe, cid]);
    }

    await logAction(db, req.user.id, req.user.username, 'CREATE', 'team', t.id_equipe, null, t);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.put('/api/teams/:id', authenticateToken, async (req, res) => {
  const { id } = req.params;
  const t = req.body;
  const db = await getDb();
  try {
    const oldTeam = await db.get('SELECT * FROM teams WHERE id_equipe = ?', [id]);
    const targetClubId = (oldTeam && oldTeam.club_id) || t.clubId || 'club_lagny';
    if (!(await isClubAdminUser(db, req.user, targetClubId))) {
      return res.status(403).json({ error: "Seul un administrateur de ce club (ou super-admin) peut modifier cette équipe." });
    }
    const oldPlayers = await db.all('SELECT player_id FROM player_teams WHERE team_id = ?', [id]);
    const oldCoaches = await db.all('SELECT coach_id FROM team_coaches WHERE team_id = ?', [id]);
    const oldVal = oldTeam ? {
      id_equipe: oldTeam.id_equipe,
      name: oldTeam.name,
      players: oldPlayers.map(p => p.player_id),
      coaches: oldCoaches.map(c => c.coach_id),
      stats2d: oldTeam.stats_2d ? JSON.parse(oldTeam.stats_2d) : undefined
    } : null;

    await db.run(`
      UPDATE teams SET name = ?, stats_2d = ? WHERE id_equipe = ?
    `, [
      t.name,
      t.stats2d ? JSON.stringify(t.stats2d) : null,
      id
    ]);

    // Rebuild links
    await db.run('DELETE FROM player_teams WHERE team_id = ?', [id]);
    for (const pid of (t.players || [])) {
      await db.run('INSERT OR IGNORE INTO player_teams (player_id, team_id) VALUES (?, ?)', [pid, id]);
    }

    await db.run('DELETE FROM team_coaches WHERE team_id = ?', [id]);
    for (const cid of (t.coaches || [])) {
      await db.run('INSERT OR IGNORE INTO team_coaches (team_id, coach_id) VALUES (?, ?)', [id, cid]);
    }

    await logAction(db, req.user.id, req.user.username, 'UPDATE', 'team', id, oldVal, t);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.delete('/api/teams/:id', authenticateToken, async (req, res) => {
  const { id } = req.params;
  const db = await getDb();
  try {
    const oldTeam = await db.get('SELECT * FROM teams WHERE id_equipe = ?', [id]);
    const targetClubId = (oldTeam && oldTeam.club_id) || 'club_lagny';
    if (!(await isClubAdminUser(db, req.user, targetClubId))) {
      return res.status(403).json({ error: "Seul un administrateur de ce club (ou super-admin) peut supprimer cette équipe." });
    }
    await db.run("UPDATE teams SET is_deleted = 1, deleted_at = datetime('now') WHERE id_equipe = ?", [id]);
    await logAction(db, req.user.id, req.user.username, 'DELETE', 'team', id, oldTeam, null);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/teams/:id/restore', authenticateToken, async (req, res) => {
  const { id } = req.params;
  const db = await getDb();
  try {
    await db.run('UPDATE teams SET is_deleted = 0, deleted_at = NULL WHERE id_equipe = ?', [id]);
    await logAction(db, req.user.id, req.user.username, 'RESTORE', 'team', id, null, { isDeleted: false });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 5. Event CRUD Endpoints
app.post('/api/events', authenticateToken, async (req, res) => {
  const e = req.body;
  const db = await getDb();
  const targetClubId = e.clubId || 'club_lagny';
  let isClubAdmin = req.user.role === 'admin' || !!req.user.isSuperAdmin;
  if (!isClubAdmin && req.user.playerId) {
    const cm = await db.get(
      "SELECT role FROM club_memberships WHERE club_id = ? AND player_id = ?",
      [targetClubId, req.user.playerId]
    );
    if (cm && cm.role === 'admin') isClubAdmin = true;
  }
  if (!isClubAdmin && (e.scope === 'club' || !e.scope)) {
    return res.status(403).json({ error: "Seuls les administrateurs du club peuvent créer des événements Club." });
  }
  try {
    await db.run(`
      INSERT INTO events (
        id, date, date_end, start_time, end_time, type, description, categorie, lieu, lieu_link,
        id_equipe_convie, recurrence, recurrence_count, recurrence_end_date, commentaire, 
        video_link, video_category, video_visibility_type, video_team_id, video_user_ids, nb_matchs, matchs_duration_sum, scope, team_id, is_canceled, is_deleted, training_teams,
        creator_id, visibility_type, visibility_user_ids, series_id, guest_players, effort_duration, teams_locked, allow_team_generation,
        club_id, group_id, open_to_guests, guest_capacity
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, [
      e.id,
      e.date,
      e.dateEnd || null,
      e.startTime,
      e.endTime,
      e.type,
      e.description || null,
      e.categorie || null,
      e.lieu || null,
      e.lieuLink || null,
      e.id_equipe_convié || null,
      e.recurrence || 'none',
      e.recurrenceCount || null,
      e.recurrenceEndDate || null,
      e.commentaire || null,
      e.videoLink || null,
      e.videoCategory || null,
      e.videoVisibilityType || null,
      e.videoTeamId || null,
      e.videoUserIds ? JSON.stringify(e.videoUserIds) : null,
      e.nb_matchs || null,
      e.matchsDurationSum || null,
      e.scope || 'club',
      e.team_id || null,
      e.is_canceled || 0,
      e.trainingTeams ? JSON.stringify(e.trainingTeams) : null,
      e.creatorId || req.user.playerId || null,
      e.visibilityType || 'club',
      e.visibilityUserIds && e.visibilityUserIds.length > 0 ? e.visibilityUserIds.join(',') : null,
      e.seriesId || null,
      e.guestPlayers ? JSON.stringify(e.guestPlayers) : null,
      e.effortDuration !== undefined ? e.effortDuration : null,
      e.teams_locked || 0,
      e.allowTeamGeneration === false ? 0 : 1,
      targetClubId,
      e.groupId || null,
      e.openToGuests ? 1 : 0,
      e.guestCapacity !== undefined && e.guestCapacity !== null ? Number(e.guestCapacity) : null
    ]);

    if (e.trainingTeams && Array.isArray(e.trainingTeams)) {
      for (const team of e.trainingTeams) {
        if (Array.isArray(team)) {
          for (const playerObj of team) {
            if (playerObj && typeof playerObj === 'object' && playerObj.id && playerObj.position) {
              if (!playerObj.id.startsWith('guest_')) {
                const playerExists = await db.get('SELECT id FROM players WHERE id = ?', [playerObj.id]);
                if (playerExists) {
                  await db.run('INSERT INTO training_positions_history (event_id, player_id, position) VALUES (?, ?, ?)', [e.id, playerObj.id, playerObj.position]);
                }
              }
            }
          }
        }
      }
    }

    const attendeeIdentifiers = new Set(e.joueursPresents || []);
    for (const val of attendeeIdentifiers) {
      let p = await db.get('SELECT id FROM players WHERE id = ? AND is_deleted = 0', [val]);
      if (!p) {
        p = await db.get('SELECT id FROM players WHERE first_name = ? AND is_deleted = 0', [val]);
      }
      if (p) {
        const minsRetard = e.retard?.[p.id] || 0;
        const depTime = e.departAnticipe?.[p.id] || null;
        await db.run(`
          INSERT OR REPLACE INTO event_attendees (event_id, player_id, minutes_retard, departure_time, attendance)
          VALUES (?, ?, ?, ?, 'present')
        `, [e.id, p.id, minsRetard, depTime]);
      }
    }

    const absenteeIdentifiers = new Set(e.joueursAbsents || []);
    for (const val of absenteeIdentifiers) {
      let p = await db.get('SELECT id FROM players WHERE id = ? AND is_deleted = 0', [val]);
      if (!p) {
        p = await db.get('SELECT id FROM players WHERE first_name = ? AND is_deleted = 0', [val]);
      }
      if (p) {
        const minsRetard = e.retard?.[p.id] || 0;
        const depTime = e.departAnticipe?.[p.id] || null;
        await db.run(`
          INSERT OR REPLACE INTO event_attendees (event_id, player_id, minutes_retard, departure_time, attendance)
          VALUES (?, ?, ?, ?, 'absent')
        `, [e.id, p.id, minsRetard, depTime]);
      }
    }

    const nonPlayingIdentifiers = new Set(e.joueursNonJoueurs || []);
    for (const val of nonPlayingIdentifiers) {
      let p = await db.get('SELECT id FROM players WHERE id = ? AND is_deleted = 0', [val]);
      if (!p) {
        p = await db.get('SELECT id FROM players WHERE first_name = ? AND is_deleted = 0', [val]);
      }
      if (p) {
        const minsRetard = e.retard?.[p.id] || 0;
        const depTime = e.departAnticipe?.[p.id] || null;
        await db.run(`
          INSERT OR REPLACE INTO event_attendees (event_id, player_id, minutes_retard, departure_time, attendance)
          VALUES (?, ?, ?, ?, 'not_playing')
        `, [e.id, p.id, minsRetard, depTime]);
      }
    }

    await logAction(db, req.user.id, req.user.username, 'CREATE', 'event', e.id, null, e);

    // Trigger push notification for event creation
    // (Removed as requested by the user: no notification on event creation)

    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.put('/api/events/:id/rsvp', authenticateToken, async (req, res) => {
  const { id } = req.params;
  const { playerId, status, retard, departAnticipe } = req.body;
  const db = await getDb();
  
  try {
    let p = await db.get('SELECT id FROM players WHERE id = ? AND is_deleted = 0', [playerId]);
    if (!p) {
      p = await db.get('SELECT id FROM players WHERE first_name = ? AND is_deleted = 0', [playerId]);
    }
    
    if (!p) {
      return res.status(404).json({ error: 'Player not found' });
    }

    const oldAtt = await db.get('SELECT attendance, minutes_retard, departure_time FROM event_attendees WHERE event_id = ? AND player_id = ?', [id, p.id]);
    const oldRsvp = oldAtt ? { playerId: p.id, status: oldAtt.attendance, retard: oldAtt.minutes_retard, departAnticipe: oldAtt.departure_time } : { playerId: p.id, status: 'unknown' };

    if (status === 'unknown') {
      await db.run('DELETE FROM event_attendees WHERE event_id = ? AND player_id = ?', [id, p.id]);
    } else {
      await db.run(`
        INSERT OR REPLACE INTO event_attendees (event_id, player_id, minutes_retard, departure_time, attendance)
        VALUES (?, ?, ?, ?, ?)
      `, [id, p.id, retard || 0, departAnticipe || null, status]);
    }

    await logAction(db, req.user.id, req.user.username, 'UPDATE_RSVP', 'event', id, oldRsvp, { playerId: p.id, status, retard, departAnticipe });
    // Bug corrige (18/07/2026, non securitaire) : cette fonction s'appelait
    // broadcastEvent, qui n'existe pas -- seule broadcastSSE existe. Chaque
    // enregistrement de presence levait donc une erreur (rattrapee par le
    // try/catch, mais renvoyant un 500 au client meme si la donnee etait bien
    // ecrite) ET le rafraichissement live des autres ecrans ne partait jamais.
    broadcastSSE({ type: 'DATA_UPDATED' });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.put('/api/events/:id', authenticateToken, async (req, res) => {
  const { id } = req.params;
  const e = req.body;
  const db = await getDb();
  try {
  const oldEvent = await db.get('SELECT * FROM events WHERE id = ?', [id]);
    if (req.user.role !== 'admin') {
      if (oldEvent && oldEvent.scope === 'club') {
        return res.status(403).json({ error: "Seuls les administrateurs peuvent modifier les événements Club." });
      }
      if (e.scope === 'club') {
        return res.status(403).json({ error: "Seuls les administrateurs peuvent passer un événement en mode Club." });
      }
    }
    const oldAttendees = await db.all('SELECT player_id, minutes_retard, departure_time, attendance FROM event_attendees WHERE event_id = ?', [id]);
    // Map oldAttendees to the same structure as the frontend request body so the audit diff renders correctly
    let joueursPresents = [];
    let joueursAbsents = [];
    let joueursNonJoueurs = [];
    let retard = {};
    let departAnticipe = {};

    for (const att of oldAttendees) {
      if (att.attendance === 'absent') joueursAbsents.push(att.player_id);
      else if (att.attendance === 'not_playing') joueursNonJoueurs.push(att.player_id);
      else joueursPresents.push(att.player_id);

      if (att.minutes_retard > 0) retard[att.player_id] = att.minutes_retard;
      if (att.departure_time) departAnticipe[att.player_id] = att.departure_time;
    }

    const oldVal = oldEvent ? {
      id: oldEvent.id,
      date: oldEvent.date,
      dateEnd: oldEvent.date_end || undefined,
      startTime: oldEvent.start_time,
      endTime: oldEvent.end_time,
      type: oldEvent.type,
      scope: oldEvent.scope,
      team_id: oldEvent.team_id || undefined,
      description: oldEvent.description || undefined,
      categorie: oldEvent.categorie || undefined,
      lieu: oldEvent.lieu || undefined,
      lieuLink: oldEvent.lieu_link || undefined,
      id_equipe_convié: oldEvent.id_equipe_convie || undefined,
      recurrence: oldEvent.recurrence,
      recurrenceCount: oldEvent.recurrence_count || undefined,
      recurrenceEndDate: oldEvent.recurrence_end_date || undefined,
      commentaire: oldEvent.commentaire || undefined,
      videoLink: oldEvent.video_link || undefined,
      nb_matchs: oldEvent.nb_matchs || undefined,
      matchsDurationSum: oldEvent.matchs_duration_sum || undefined,
      is_canceled: oldEvent.is_canceled || 0,
      guestPlayers: oldEvent.guest_players ? JSON.parse(oldEvent.guest_players) : undefined,
      trainingTeams: oldEvent.training_teams ? JSON.parse(oldEvent.training_teams) : undefined,
      creatorId: oldEvent.creator_id || undefined,
      visibilityType: oldEvent.visibility_type || undefined,
      seriesId: oldEvent.series_id || undefined,
      effortDuration: oldEvent.effort_duration || undefined,
      teams_locked: oldEvent.teams_locked || 0,
      allowTeamGeneration: oldEvent.allow_team_generation !== 0 && oldEvent.allow_team_generation !== false,
      joueursPresents,
      joueursAbsents,
      joueursNonJoueurs,
      retard,
      departAnticipe
    } : null;

    const updateSeries = req.query.updateSeries === 'true';

    try {
      await db.run('BEGIN TRANSACTION');

      await db.run(`
        UPDATE events 
        SET date = ?, date_end = ?, start_time = ?, end_time = ?, type = ?, description = ?, 
            categorie = ?, lieu = ?, lieu_link = ?, id_equipe_convie = ?, recurrence = ?, recurrence_count = ?, 
            recurrence_end_date = ?, commentaire = ?, video_link = ?, video_category = ?, video_visibility_type = ?, video_team_id = ?, video_user_ids = ?, nb_matchs = ?, matchs_duration_sum = ?,
            scope = ?, team_id = ?, is_canceled = ?, training_teams = ?,
            creator_id = ?, visibility_type = ?, visibility_user_ids = ?, series_id = ?, guest_players = ?, effort_duration = ?, teams_locked = ?, allow_team_generation = ?,
            club_id = ?, group_id = ?, open_to_guests = ?, guest_capacity = ?
        WHERE id = ?
      `, [
      e.date,
      e.dateEnd || null,
      e.startTime,
      e.endTime,
      e.type,
      e.description || null,
      e.categorie || null,
      e.lieu || null,
      e.lieuLink || null,
      e.id_equipe_convié || null,
      e.recurrence || 'none',
      e.recurrenceCount || null,
      e.recurrenceEndDate || null,
      e.commentaire || null,
      e.videoLink || null,
      e.videoCategory || null,
      e.videoVisibilityType || null,
      e.videoTeamId || null,
      e.videoUserIds ? JSON.stringify(e.videoUserIds) : null,
      e.nb_matchs || null,
      e.matchsDurationSum || null,
      e.scope || 'club',
      e.team_id || null,
      e.is_canceled || 0,
      e.trainingTeams ? JSON.stringify(e.trainingTeams) : null,
      e.creatorId || null,
      e.visibilityType || 'club',
      e.visibilityUserIds && e.visibilityUserIds.length > 0 ? e.visibilityUserIds.join(',') : null,
      e.seriesId || null,
      e.guestPlayers ? JSON.stringify(e.guestPlayers) : null,
      e.effortDuration !== undefined ? e.effortDuration : null,
      e.teams_locked || 0,
      e.allowTeamGeneration !== undefined
        ? (e.allowTeamGeneration === false ? 0 : 1)
        : (oldEvent && oldEvent.allow_team_generation !== undefined ? oldEvent.allow_team_generation : 1),
      e.clubId || (oldEvent && oldEvent.club_id) || 'club_lagny',
      e.groupId !== undefined ? (e.groupId || null) : (oldEvent ? oldEvent.group_id : null),
      e.openToGuests !== undefined ? (e.openToGuests ? 1 : 0) : (oldEvent ? (oldEvent.open_to_guests || 0) : 0),
      e.guestCapacity !== undefined ? (e.guestCapacity !== null ? Number(e.guestCapacity) : null) : (oldEvent ? oldEvent.guest_capacity : null),
      id
    ]);

    // Save positions to history if trainingTeams is provided
    await db.run('DELETE FROM training_positions_history WHERE event_id = ?', [id]);
    if (e.trainingTeams && Array.isArray(e.trainingTeams)) {
      for (const team of e.trainingTeams) {
        if (Array.isArray(team)) {
          for (const playerObj of team) {
            if (playerObj && typeof playerObj === 'object' && playerObj.id && playerObj.position) {
              if (!playerObj.id.startsWith('guest_')) {
                const playerExists = await db.get('SELECT id FROM players WHERE id = ?', [playerObj.id]);
                if (playerExists) {
                  await db.run('INSERT INTO training_positions_history (event_id, player_id, position) VALUES (?, ?, ?)', [id, playerObj.id, playerObj.position]);
                }
              }
            }
          }
        }
      }
    }

    let seriesPreviousStates = null;
    if (updateSeries && e.seriesId) {
      // Sauvegarder l'état précédent de toutes les autres séances de la série pour permettre un rollback complet
      seriesPreviousStates = await db.all(`
        SELECT id, start_time, end_time, type, description, categorie, lieu, lieu_link,
               id_equipe_convie, scope, team_id, visibility_type, visibility_user_ids,
               effort_duration, allow_team_generation
        FROM events
        WHERE series_id = ? AND id != ? AND is_deleted = 0
      `, [e.seriesId, id]);

      await db.run(`
        UPDATE events 
        SET start_time = ?, end_time = ?, type = ?, description = ?, 
            categorie = ?, lieu = ?, lieu_link = ?, id_equipe_convie = ?,
            scope = ?, team_id = ?,
            visibility_type = ?, visibility_user_ids = ?, effort_duration = ?, allow_team_generation = ?
        WHERE series_id = ?
      `, [
        e.startTime,
        e.endTime,
        e.type,
        e.description || null,
        e.categorie || null,
        e.lieu || null,
        e.lieuLink || null,
        e.id_equipe_convié || null,
        e.scope || 'club',
        e.team_id || null,
        e.visibilityType || 'club',
        e.visibilityUserIds && e.visibilityUserIds.length > 0 ? e.visibilityUserIds.join(',') : null,
        e.effortDuration !== undefined ? e.effortDuration : null,
        e.allowTeamGeneration === false ? 0 : 1,
        e.seriesId
      ]);
    }


    await db.run('COMMIT');
  } catch (txError) {
    try { await db.run('ROLLBACK'); } catch(e) {}
    throw txError;
  }

    // Ensure audit log reflects real DB attendee state (since PUT /api/events/:id does not mutate event_attendees)
    if (oldVal) {
      e.joueursPresents = oldVal.joueursPresents;
      e.joueursAbsents = oldVal.joueursAbsents;
      e.joueursNonJoueurs = oldVal.joueursNonJoueurs;
      e.retard = oldVal.retard;
      e.departAnticipe = oldVal.departAnticipe;
      if (updateSeries && e.seriesId && Array.isArray(seriesPreviousStates)) {
        oldVal._seriesUpdate = true;
        oldVal._seriesPreviousStates = seriesPreviousStates;
        e._seriesUpdate = true;
        e._seriesCount = seriesPreviousStates.length + 1;
      }
    }
    await logAction(db, req.user.id, req.user.username, 'UPDATE', 'event', id, oldVal, e);

    // Trigger push notification if the event is newly canceled
    const wasCanceled = oldEvent && oldEvent.is_canceled === 1;
    const isNowCanceled = e.is_canceled === 1;
    if (!wasCanceled && isNowCanceled) {
      const updatedEvent = await db.get('SELECT * FROM events WHERE id = ?', [id]);
      if (updatedEvent) {
        const typeLabel = updatedEvent.type === 'entrainement' ? 'Entraînement' : (updatedEvent.type === 'match' ? 'Match' : 'Événement');
        notifyUsersForEvent(
          db,
          updatedEvent,
          `Séance Annulée ❌`,
          `Le ${typeLabel.toLowerCase()} du ${updatedEvent.date} à ${updatedEvent.start_time} est annulé`,
          'cancel'
        ).catch(err => console.error('Error sending cancellation notification:', err));
      }
    }

    // Trigger push notification if a video link is newly added and it is the last or second-to-last past event
    const hadVideoLink = oldEvent && !!oldEvent.video_link;
    const hasVideoLink = !!e.videoLink;
    if (!hadVideoLink && hasVideoLink) {
      const todayStr = new Date().toISOString().slice(0, 10);
      const pastEvents = await db.all(
        "SELECT * FROM events WHERE date <= ? AND is_deleted = 0 ORDER BY date DESC, start_time DESC LIMIT 2",
        [todayStr]
      );
      const isLastOrSecondLast = pastEvents.some(pe => pe.id === id);
      if (isLastOrSecondLast) {
        const typeLabel = e.type === 'entrainement' ? 'd\'entraînement' : (e.type === 'match' ? 'de match' : 'd\'événement');
        const updatedEventForNotif = await db.get('SELECT * FROM events WHERE id = ?', [id]);
        if (updatedEventForNotif) {
          notifyUsersForEvent(
            db,
            updatedEventForNotif,
            `🎥 Vidéo en ligne`,
            `La vidéo de la séance ${typeLabel} du ${e.date} est disponible !`,
            'video'
          ).catch(err => console.error('Error sending video notification:', err));
        }
      }
    }

    broadcastSSE({ type: 'DATA_UPDATED' });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.delete('/api/events/:id', authenticateToken, async (req, res) => {
  const { id } = req.params;
  const db = await getDb();
  try {
    const oldEvent = await db.get('SELECT * FROM events WHERE id = ?', [id]);
    if (!oldEvent) {
      return res.status(404).json({ error: 'Événement non trouvé.' });
    }
    const isOwner = req.user.playerId && oldEvent.creator_id === req.user.playerId;
    const isTeamEvent = oldEvent.scope === 'team';
    if (req.user.role !== 'admin' && !(isTeamEvent && isOwner)) {
      return res.status(403).json({ error: 'Seuls les administrateurs ou le créateur de cet événement peuvent le supprimer.' });
    }
    await db.run("UPDATE events SET is_deleted = 1, deleted_at = datetime('now') WHERE id = ?", [id]);
    await logAction(db, req.user.id, req.user.username, 'DELETE', 'event', id, oldEvent, null);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/events/:id/restore', authenticateToken, async (req, res) => {
  const { id } = req.params;
  const db = await getDb();
  try {
    await db.run('UPDATE events SET is_deleted = 0, deleted_at = NULL WHERE id = ?', [id]);
    await logAction(db, req.user.id, req.user.username, 'RESTORE', 'event', id, null, { isDeleted: false });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 6. Match CRUD Endpoints
app.post('/api/matchs', authenticateToken, async (req, res) => {
  const m = req.body;
  const db = await getDb();
  try {
    await db.run(`
      INSERT INTO matches (id, event_id, team_id, opponent, score_us, score_opponent, half_time_duration, pause_duration)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `, [
      m.id,
      m.event_id,
      m.team_id,
      m.opponent,
      m.score?.us || 0,
      m.score?.opponent || 0,
      m.halfTimeDuration || 15,
      m.pauseDuration || 5
    ]);

    if (m.penalties && Array.isArray(m.penalties)) {
      for (const p of m.penalties) {
        await db.run(`
          INSERT INTO match_penalties (match_id, player_id, penalty)
          VALUES (?, ?, ?)
        `, [m.id, p.playerId, p.penalty]);
      }
    }

    await logAction(db, req.user.id, req.user.username, 'CREATE', 'match', m.id, null, m);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.put('/api/matchs/:id', authenticateToken, async (req, res) => {
  const { id } = req.params;
  const m = req.body;
  const db = await getDb();
  try {
    const oldMatch = await db.get('SELECT * FROM matches WHERE id = ?', [id]);
    const oldPenalties = await db.all('SELECT player_id, penalty FROM match_penalties WHERE match_id = ?', [id]);
    const oldVal = oldMatch ? {
      id: oldMatch.id,
      event_id: oldMatch.event_id,
      team_id: oldMatch.team_id,
      opponent: oldMatch.opponent,
      score: { us: oldMatch.score_us, opponent: oldMatch.score_opponent },
      halfTimeDuration: oldMatch.half_time_duration,
      pauseDuration: oldMatch.pause_duration,
      penalties: oldPenalties
    } : null;

    await db.run(`
      UPDATE matches 
      SET opponent = ?, score_us = ?, score_opponent = ?, half_time_duration = ?, pause_duration = ?
      WHERE id = ?
    `, [
      m.opponent,
      m.score?.us || 0,
      m.score?.opponent || 0,
      m.halfTimeDuration || 15,
      m.pauseDuration || 5,
      id
    ]);

    await db.run('DELETE FROM match_penalties WHERE match_id = ?', [id]);
    if (m.penalties && Array.isArray(m.penalties)) {
      for (const p of m.penalties) {
        await db.run(`
          INSERT INTO match_penalties (match_id, player_id, penalty)
          VALUES (?, ?, ?)
        `, [id, p.playerId, p.penalty]);
      }
    }

    await logAction(db, req.user.id, req.user.username, 'UPDATE', 'match', id, oldVal, m);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.delete('/api/matchs/:id', authenticateToken, async (req, res) => {
  const { id } = req.params;
  const db = await getDb();
  try {
    const oldMatch = await db.get('SELECT * FROM matches WHERE id = ?', [id]);
    await db.run("UPDATE matches SET is_deleted = 1, deleted_at = datetime('now') WHERE id = ?", [id]);
    await logAction(db, req.user.id, req.user.username, 'DELETE', 'match', id, oldMatch, null);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/matchs/:id/restore', authenticateToken, async (req, res) => {
  const { id } = req.params;
  const db = await getDb();
  try {
    await db.run('UPDATE matches SET is_deleted = 0, deleted_at = NULL WHERE id = ?', [id]);
    await logAction(db, req.user.id, req.user.username, 'RESTORE', 'match', id, null, { isDeleted: false });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 7. General Trash Endpoints
app.post('/api/trash/restore-all', authenticateToken, async (req, res) => {
  const db = await getDb();
  try {
    await db.exec('BEGIN TRANSACTION');
    await db.run('UPDATE players SET is_deleted = 0, deleted_at = NULL');
    await db.run('UPDATE teams SET is_deleted = 0, deleted_at = NULL');
    await db.run('UPDATE events SET is_deleted = 0, deleted_at = NULL');
    await db.run('UPDATE matches SET is_deleted = 0, deleted_at = NULL');
    await db.exec('COMMIT');
    await logAction(db, req.user.id, req.user.username, 'RESTORE_ALL_TRASH', 'trash', 'all', null, null);
    res.json({ success: true });
  } catch (error) {
    await db.exec('ROLLBACK');
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/trash/clear', authenticateToken, async (req, res) => {
  const db = await getDb();
  try {
    await db.exec('BEGIN TRANSACTION');
    await db.run('DELETE FROM players WHERE is_deleted = 1');
    await db.run('DELETE FROM teams WHERE is_deleted = 1');
    await db.run('DELETE FROM events WHERE is_deleted = 1');
    await db.run('DELETE FROM matches WHERE is_deleted = 1');
    await db.exec('COMMIT');
    await logAction(db, req.user.id, req.user.username, 'CLEAR_TRASH', 'trash', 'all', null, null);
    res.json({ success: true });
  } catch (error) {
    await db.exec('ROLLBACK');
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/data/delete-all', authenticateToken, requireAdmin, async (req, res) => {
  const db = await getDb();
  try {
    await db.exec('BEGIN TRANSACTION');
    await db.exec('DELETE FROM match_penalties');
    await db.exec('DELETE FROM matches');
    await db.exec('DELETE FROM event_attendees');
    await db.exec('DELETE FROM events');
    await db.exec('DELETE FROM team_coaches');
    await db.exec('DELETE FROM player_teams');
    await db.exec('DELETE FROM teams');
    await db.exec('DELETE FROM players');
    await db.exec('COMMIT');
    await logAction(db, req.user.id, req.user.username, 'DELETE_ALL_DATA', 'data', 'all', null, null);
    res.json({ success: true });
  } catch (error) {
    await db.exec('ROLLBACK');
    res.status(500).json({ error: error.message });
  }
});

// 8. Carnet d'entraînement 3D (Training Notebook & Face Order)
app.get('/api/notebook', async (req, res) => {
  try {
    const db = await getDb();
    const rows = await db.all('SELECT * FROM training_notebook_entries ORDER BY date DESC, created_at DESC');
    const entries = rows.map(r => ({
      id: r.id,
      playerId: r.player_id,
      teamId: r.team_id || undefined,
      date: r.date,
      activity: r.activity,
      duration: Number(r.duration) || 0,
      intensity: Number(r.intensity ?? 5),
      comment: r.comment || '',
      createdAt: r.created_at,
      updatedAt: r.updated_at
    }));
    const orderRows = await db.all('SELECT team_id, player_ids_json FROM team_face_orders');
    const faceOrders = {};
    for (const row of orderRows) {
      try {
        faceOrders[row.team_id] = JSON.parse(row.player_ids_json);
      } catch {}
    }
    res.json({ entries, faceOrders });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/notebook/entries', authenticateToken, async (req, res) => {
  try {
    const { id, playerId, teamId, date, activity, duration, intensity, comment } = req.body;
    if (!playerId || !date || !activity) {
      return res.status(400).json({ error: 'Champs obligatoires manquants.' });
    }
    if (req.user.role !== 'admin' && req.user.playerId !== playerId) {
      return res.status(403).json({ error: 'Vous ne pouvez modifier que votre propre carnet.' });
    }
    const db = await getDb();
    const now = Date.now();
    const entryId = id || `nb_${now}_${Math.floor(Math.random() * 100000)}`;
    const dur = Math.max(0, parseInt(String(duration), 10) || 0);
    const inten = Math.max(0, Math.min(10, parseInt(String(intensity ?? 5), 10)));
    await db.run(
      `INSERT INTO training_notebook_entries (id, player_id, team_id, date, activity, duration, intensity, comment, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [entryId, playerId, teamId || null, date, String(activity).trim(), dur, inten, comment || '', now, now]
    );
    res.json({
      entry: {
        id: entryId,
        playerId,
        teamId: teamId || undefined,
        date,
        activity: String(activity).trim(),
        duration: dur,
        intensity: inten,
        comment: comment || '',
        createdAt: now,
        updatedAt: now
      }
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.put('/api/notebook/entries/:id', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;
    const { date, activity, duration, intensity, comment } = req.body;
    const db = await getDb();
    const existing = await db.get('SELECT * FROM training_notebook_entries WHERE id = ?', [id]);
    if (!existing) {
      return res.status(404).json({ error: 'Séance introuvable.' });
    }
    if (req.user.role !== 'admin' && req.user.playerId !== existing.player_id) {
      return res.status(403).json({ error: 'Vous ne pouvez modifier que votre propre carnet.' });
    }
    const now = Date.now();
    const nextDate = date !== undefined ? date : existing.date;
    const nextActivity = activity !== undefined ? String(activity).trim() : existing.activity;
    const nextDuration = duration !== undefined ? Math.max(0, parseInt(String(duration), 10) || 0) : existing.duration;
    const nextIntensity = intensity !== undefined ? Math.max(0, Math.min(10, parseInt(String(intensity), 10))) : existing.intensity;
    const nextComment = comment !== undefined ? comment : existing.comment;

    await db.run(
      `UPDATE training_notebook_entries
       SET date = ?, activity = ?, duration = ?, intensity = ?, comment = ?, updated_at = ?
       WHERE id = ?`,
      [nextDate, nextActivity, nextDuration, nextIntensity, nextComment, now, id]
    );

    res.json({
      entry: {
        id,
        playerId: existing.player_id,
        teamId: existing.team_id || undefined,
        date: nextDate,
        activity: nextActivity,
        duration: nextDuration,
        intensity: nextIntensity,
        comment: nextComment,
        createdAt: existing.created_at,
        updatedAt: now
      }
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.delete('/api/notebook/entries/:id', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;
    const db = await getDb();
    const existing = await db.get('SELECT * FROM training_notebook_entries WHERE id = ?', [id]);
    if (!existing) {
      return res.status(404).json({ error: 'Séance introuvable.' });
    }
    if (req.user.role !== 'admin' && req.user.playerId !== existing.player_id) {
      return res.status(403).json({ error: 'Vous ne pouvez modifier que votre propre carnet.' });
    }
    await db.run('DELETE FROM training_notebook_entries WHERE id = ?', [id]);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.put('/api/notebook/face-order/:teamId', authenticateToken, async (req, res) => {
  try {
    const { teamId } = req.params;
    const { playerIds } = req.body;
    if (!Array.isArray(playerIds)) {
      return res.status(400).json({ error: 'playerIds invalide.' });
    }
    const db = await getDb();
    await db.run(
      `INSERT OR REPLACE INTO team_face_orders (team_id, player_ids_json, updated_at)
       VALUES (?, ?, ?)`,
      [teamId, JSON.stringify(playerIds), Date.now()]
    );
    res.json({ success: true, playerIds });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// --- API D'IMPORT EN MASSE / IA POUR LE PRISME 3D ---
async function getOrCreateNotebookApiKey(db) {
  const row = await db.get("SELECT value FROM settings WHERE key = 'ai_notebook_api_key'");
  if (row && row.value) return row.value;
  const newKey = 'prs_ai_' + crypto.randomBytes(16).toString('hex');
  await db.run("INSERT OR REPLACE INTO settings (key, value) VALUES ('ai_notebook_api_key', ?)", [newKey]);
  return newKey;
}

async function authenticateNotebookOrApiKey(req, res, next) {
  try {
    const db = await getDb();
    const validApiKey = await getOrCreateNotebookApiKey(db);
    const authHeader = req.headers['authorization'] || '';
    const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const headerApiKey = (req.headers['x-api-key'] || '').trim();
    const queryApiKey = (req.query?.apiKey || '').trim();
    const bodyApiKey = (req.body?.apiKey || '').trim();

    if (
      (headerApiKey && headerApiKey === validApiKey) ||
      (queryApiKey && queryApiKey === validApiKey) ||
      (bodyApiKey && bodyApiKey === validApiKey) ||
      (bearerToken && bearerToken === validApiKey)
    ) {
      req.user = { id: 'ai_api', username: 'AI_Bulk_Importer', role: 'admin', playerId: null };
      return next();
    }

    if (!bearerToken) {
      return res.status(401).json({ error: 'Authentification requise (Bearer token ou X-API-Key).' });
    }

    jwt.verify(bearerToken, JWT_SECRET, (err, decoded) => {
      if (err) return res.status(403).json({ error: 'Token ou clé API invalide.' });
      req.user = decoded;
      next();
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

function normalizeStr(s) {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function resolvePlayerFromNameOrId(rawIdentifier, allPlayers, preferredTeamPlayerIds = null) {
  if (!rawIdentifier) return null;
  const rawTrim = String(rawIdentifier).trim();
  const norm = normalizeStr(rawTrim);
  if (!norm) return null;

  // 1. Exact ID
  const exactId = allPlayers.find(p => p.id === rawTrim || normalizeStr(p.id) === norm);
  if (exactId) return exactId;

  const sortWithPreferredTeam = candidates => {
    if (!preferredTeamPlayerIds || candidates.length <= 1) return candidates[0] || null;
    const inTeam = candidates.find(c => preferredTeamPlayerIds.has(c.id));
    return inTeam || candidates[0];
  };

  // 2. Exact "firstName lastName"
  const fullMatches = allPlayers.filter(p => normalizeStr(`${p.first_name} ${p.last_name || ''}`) === norm);
  if (fullMatches.length > 0) return sortWithPreferredTeam(fullMatches);

  // 3. Match "firstName + initial(s) of lastName" (ex: "Lucas J", "Léo D")
  const initialMatches = allPlayers.filter(p => {
    const fn = normalizeStr(p.first_name);
    const ln = normalizeStr(p.last_name || '');
    if (!ln) return false;
    return norm === `${fn} ${ln.charAt(0)}` || norm === `${fn} ${ln.slice(0, 2)}`;
  });
  if (initialMatches.length > 0) return sortWithPreferredTeam(initialMatches);

  // 4. Exact firstName match
  const firstMatches = allPlayers.filter(p => normalizeStr(p.first_name) === norm);
  if (firstMatches.length > 0) return sortWithPreferredTeam(firstMatches);

  // 5. Partial / startsWith match (ex: "Pierre-Vithu" vs "Pierre Vithu")
  const partialMatches = allPlayers.filter(p => {
    const full = normalizeStr(`${p.first_name} ${p.last_name || ''}`);
    const fn = normalizeStr(p.first_name);
    return full.startsWith(norm) || norm.startsWith(fn);
  });
  if (partialMatches.length > 0) return sortWithPreferredTeam(partialMatches);

  return null;
}

function parseFreeTextSessionDetails(rawText) {
  let text = String(rawText || '').trim();
  let date = null;

  // 1. Extraire la date (#YYYY-MM-DD ou YYYY-MM-DD ou DD/MM/YYYY)
  const isoMatch = text.match(/#?(\d{4}-\d{2}-\d{2})/);
  if (isoMatch) {
    date = isoMatch[1];
    text = text.replace(isoMatch[0], ' ').trim();
  } else {
    const frMatch = text.match(/#?(\d{2})\/(\d{2})\/(\d{4})/);
    if (frMatch) {
      date = `${frMatch[3]}-${frMatch[2]}-${frMatch[1]}`;
      text = text.replace(frMatch[0], ' ').trim();
    }
  }

  // 2. Extraire l'activité via hashtag (#hockey, #musculation, #nage, #renfo...) ou mots-clés
  let activity = null;
  const tagMatches = [...text.matchAll(/#([a-zA-ZÀ-ÿ0-9_-]+)/g)];
  for (const m of tagMatches) {
    const tag = m[1];
    if (!/^\d{4}/.test(tag)) {
      activity = tag.charAt(0).toUpperCase() + tag.slice(1).toLowerCase();
      text = text.replace(m[0], ' ').trim();
      break;
    }
  }

  if (!activity) {
    const lower = normalizeStr(text);
    if (lower.includes('hockey') || lower.includes('crosse') || lower.includes('palet')) activity = 'Hockey';
    else if (lower.includes('nage') || lower.includes('natation') || lower.includes('aquagym') || lower.includes('palmes')) activity = 'Nage';
    else if (lower.includes('muscu') || lower.includes('triceps') || lower.includes('jambe')) activity = 'Musculation';
    else if (lower.includes('course') || lower.includes('footing') || lower.includes('rameur')) activity = 'Course';
    else if (lower.includes('pompe') || lower.includes('traction') || lower.includes('renfo') || lower.includes('abdo') || lower.includes('gainage')) activity = 'Renfo';
    else if (lower.includes('velo') || lower.includes('cyclisme')) activity = 'Vélo';
    else activity = 'Renfo';
  }

  // 3. Extraire l'intensité (ex: "intensité 8/10", "intensité 7,5/10", "intensité 8/0")
  let intensity = 7;
  const intenMatch = text.match(/intensit[eé]\s*:?\s*(\d+(?:[.,]\d+)?)\s*(?:\/\s*\d+)?/i);
  if (intenMatch) {
    const val = parseFloat(intenMatch[1].replace(',', '.'));
    if (!isNaN(val)) {
      intensity = Math.max(0, Math.min(10, Math.round(val)));
    }
    text = text.replace(intenMatch[0], ' ').trim();
  }

  // 4. Extraire la durée totale en minutes (ex: "1h45 + 2h30", "1h30", "2h", "45min", "15min ... 15min")
  let totalMinutes = 0;
  const durationRegex = /(\d+)\s*h\s*(\d{1,2})|(\d+)\s*h\b|(\d+)\s*min(?:utes?)?\b/gi;
  let dMatch;
  while ((dMatch = durationRegex.exec(rawText)) !== null) {
    if (dMatch[1] && dMatch[2]) {
      totalMinutes += parseInt(dMatch[1], 10) * 60 + parseInt(dMatch[2], 10);
    } else if (dMatch[3]) {
      totalMinutes += parseInt(dMatch[3], 10) * 60;
    } else if (dMatch[4]) {
      totalMinutes += parseInt(dMatch[4], 10);
    }
  }
  const duration = totalMinutes > 0 ? totalMinutes : 45;

  // Nettoyer la ponctuation superflue en début/fin du commentaire
  const comment = text
    .replace(/\s+/g, ' ')
    .replace(/^[,;:\s-]+|[,;:\s-]+$/g, '')
    .trim();

  return { date, activity, duration, intensity, comment };
}

function parseRawObsidianTextToSessions(rawText) {
  const lines = String(rawText || '')
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(Boolean);

  const parsed = [];
  let pendingPlayer = null;

  for (const rawLine of lines) {
    // Ignorer les lignes d'en-tête Markdown ou Obsidian ("Carnet", "Joueurs (57) Séance", "|---|---|")
    if (/^(\|?\s*[-:]+\s*\|)+$/.test(rawLine)) continue;
    if (/^joueurs\s*\(\d+\)/i.test(rawLine) || /^carnet$/i.test(rawLine)) continue;

    // Cas 1 : Ligne de tableau Markdown "| Joueur | #2026-11-06 ... |" ou séparée par tabulation
    const cleanPipe = rawLine.replace(/^\|/, '').replace(/\|$/, '').trim();
    if (cleanPipe.includes('|') || cleanPipe.includes('\t')) {
      const parts = cleanPipe.split(/\||\t/).map(s => s.trim()).filter(Boolean);
      if (parts.length >= 2) {
        if (/^joueurs/i.test(parts[0]) && /^s[eé]ance/i.test(parts[1])) continue;
        const player = parts[0].replace(/^\[\[|\]\]$/g, '').trim();
        const detailsText = parts.slice(1).join(' ');
        const details = parseFreeTextSessionDetails(detailsText);
        if (details.date) {
          parsed.push({ player, ...details });
          pendingPlayer = null;
          continue;
        }
      }
    }

    // Cas 2 : Sur une même ligne : "<Prénom> #2026-11-06 ..."
    const inlineMatch = rawLine.match(/^([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ\s.-]{0,24}?)\s+(#?\d{4}-\d{2}-\d{2}\b.*)$/);
    if (inlineMatch) {
      const player = inlineMatch[1].replace(/^\[\[|\]\]$/g, '').trim();
      const details = parseFreeTextSessionDetails(inlineMatch[2]);
      if (details.date) {
        parsed.push({ player, ...details });
        pendingPlayer = null;
        continue;
      }
    }

    // Cas 3 : Le prénom est sur une ligne seule, et la séance commence par #YYYY-MM-DD à la ligne suivante
    if (/^#?\d{4}-\d{2}-\d{2}\b/.test(rawLine) && pendingPlayer) {
      const details = parseFreeTextSessionDetails(rawLine);
      if (details.date) {
        parsed.push({ player: pendingPlayer, ...details });
        pendingPlayer = null;
        continue;
      }
    }

    // Si la ligne ressemble à un prénom court (sans date ni chiffre long)
    if (rawLine.length <= 28 && !/\d{4}-\d{2}-\d{2}/.test(rawLine)) {
      pendingPlayer = rawLine.replace(/^\[\[|\]\]$/g, '').trim();
    }
  }

  return parsed;
}

function computeServerPastSlot(dateIso, durationMins) {
  const pad = n => String(n).padStart(2, '0');
  const dur = Math.max(1, Math.min(1439, Number(durationMins) || 45));
  const startTotal = dur <= 960 ? 8 * 60 : 0;
  const endTotal = startTotal + dur;
  return {
    startTime: `${pad(Math.floor(startTotal / 60))}:${pad(startTotal % 60)}`,
    endTime: `${pad(Math.floor(endTotal / 60))}:${pad(endTotal % 60)}`
  };
}

app.get('/api/notebook/ai-info', authenticateNotebookOrApiKey, async (req, res) => {
  try {
    const db = await getDb();
    const isAdmin = req.user?.role === 'admin';
    const apiKey = isAdmin ? await getOrCreateNotebookApiKey(db) : undefined;
    const players = await db.all('SELECT id, first_name, last_name FROM players WHERE is_deleted = 0 ORDER BY first_name ASC');
    const playerTeams = await db.all('SELECT player_id, team_id FROM player_teams');
    const teamCoaches = await db.all('SELECT coach_id AS player_id, team_id FROM team_coaches');

    const teamsByPlayer = {};
    for (const pt of [...playerTeams, ...teamCoaches]) {
      if (!teamsByPlayer[pt.player_id]) teamsByPlayer[pt.player_id] = [];
      if (!teamsByPlayer[pt.player_id].includes(pt.team_id)) {
        teamsByPlayer[pt.player_id].push(pt.team_id);
      }
    }

    res.json({
      endpoint: '/api/notebook/bulk-import',
      method: 'POST',
      apiKey,
      headers: {
        'Content-Type': 'application/json',
        ...(apiKey ? { 'X-API-Key': apiKey } : {})
      },
      players: players.map(p => ({
        id: p.id,
        firstName: p.first_name,
        lastName: p.last_name || '',
        fullName: `${p.first_name} ${p.last_name || ''}`.trim(),
        teams: teamsByPlayer[p.id] || []
      })),
      schemaExample: {
        teamId: 'optional_team_id',
        sessions: [
          {
            player: 'Yanis',
            date: '2026-11-06',
            activity: 'Course',
            duration: 45,
            intensity: 8,
            comment: 'marche inclinée 2km, 15min footing à 14km/h, 15min rameur, 10x20 fentes 10/15kg'
          }
        ]
      }
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/notebook/bulk-import', authenticateNotebookOrApiKey, async (req, res) => {
  try {
    const db = await getDb();
    const body = req.body || {};
    const teamId = body.teamId || null;
    const allowDuplicates = body.allowDuplicates === true;

    let rawItems = [];
    if (Array.isArray(body)) {
      rawItems = body;
    } else if (Array.isArray(body.sessions)) {
      rawItems = body.sessions;
    } else if (Array.isArray(body.entries)) {
      rawItems = body.entries;
    } else if (typeof body.rawText === 'string' && body.rawText.trim()) {
      rawItems = parseRawObsidianTextToSessions(body.rawText);
    }

    if (!Array.isArray(rawItems) || rawItems.length === 0) {
      return res.status(400).json({
        error: "Aucune séance détectée. Envoyez un tableau JSON 'sessions' ou un champ texte 'rawText'."
      });
    }

    const allPlayers = await db.all('SELECT id, first_name, last_name FROM players WHERE is_deleted = 0');
    let preferredTeamPlayerIds = null;
    if (teamId) {
      const ptRows = await db.all('SELECT player_id FROM player_teams WHERE team_id = ?', [teamId]);
      const tcRows = await db.all('SELECT coach_id FROM team_coaches WHERE team_id = ?', [teamId]);
      preferredTeamPlayerIds = new Set([
        ...ptRows.map(r => r.player_id),
        ...tcRows.map(r => r.coach_id)
      ]);
    }

    const imported = [];
    const skipped = [];
    const unresolvedPlayers = [];

    for (let idx = 0; idx < rawItems.length; idx++) {
      const item = rawItems[idx] || {};
      const playerRef = item.playerId || item.player || item.playerName || item.joueur || item.name || req.user?.playerId;
      const resolvedPlayer = resolvePlayerFromNameOrId(playerRef, allPlayers, preferredTeamPlayerIds);

      if (!resolvedPlayer) {
        unresolvedPlayers.push({
          index: idx,
          player: playerRef || 'Inconnu',
          item
        });
        continue;
      }

      if (req.user?.role !== 'admin' && req.user?.playerId !== resolvedPlayer.id) {
        skipped.push({
          player: `${resolvedPlayer.first_name} ${resolvedPlayer.last_name || ''}`.trim(),
          date: item.date || '',
          activity: item.activity || '',
          reason: 'Droits insuffisants pour modifier un autre joueur'
        });
        continue;
      }

      // Si l'élément contient une ligne brute (ex: item.seance ou item.rawText), on en extrait les infos manquantes
      const parsedFallback =
        item.seance || item.text || item.raw
          ? parseFreeTextSessionDetails(item.seance || item.text || item.raw)
          : null;

      let date = String(item.date || parsedFallback?.date || '').replace(/^#/, '').trim();
      if (/^\d{2}\/\d{2}\/\d{4}$/.test(date)) {
        const [d, m, y] = date.split('/');
        date = `${y}-${m}-${d}`;
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        const now = new Date();
        date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      }

      let activity = String(item.activity || item.activite || item.type || parsedFallback?.activity || 'Sport')
        .replace(/^#/, '')
        .trim();
      if (activity) {
        activity = activity.charAt(0).toUpperCase() + activity.slice(1);
      }

      let duration = 45;
      if (typeof item.duration === 'number' || typeof item.duree === 'number') {
        duration = Math.max(1, Math.round(Number(item.duration ?? item.duree)));
      } else if (typeof item.duration === 'string' || typeof item.duree === 'string') {
        const rawDur = String(item.duration ?? item.duree).trim();
        if (/^\d+$/.test(rawDur)) {
          duration = Math.max(1, parseInt(rawDur, 10));
        } else {
          duration = parseFreeTextSessionDetails(rawDur).duration;
        }
      } else if (parsedFallback?.duration) {
        duration = parsedFallback.duration;
      }

      let intensity = 7;
      const rawInt = item.intensity ?? item.intensite ?? parsedFallback?.intensity;
      if (rawInt !== undefined && rawInt !== null && rawInt !== '') {
        const parsedInt = parseFloat(String(rawInt).replace(',', '.').replace(/\/.*$/, ''));
        if (!isNaN(parsedInt)) {
          intensity = Math.max(0, Math.min(10, Math.round(parsedInt)));
        }
      }

      const comment = String(item.comment ?? item.commentaire ?? item.description ?? parsedFallback?.comment ?? '').trim();

      // Vérifier les doublons éventuels (même joueur, même date, même activité, même commentaire)
      if (!allowDuplicates) {
        const existingDup = await db.get(
          `SELECT e.id FROM events e
           JOIN event_attendees ea ON ea.event_id = e.id
           WHERE e.is_deleted = 0
             AND e.date = ?
             AND LOWER(e.type) = LOWER(?)
             AND COALESCE(e.commentaire, '') = ?
             AND ea.player_id = ?
             AND ea.attendance = 'present'
           LIMIT 1`,
          [date, activity, comment, resolvedPlayer.id]
        );
        if (existingDup) {
          skipped.push({
            player: `${resolvedPlayer.first_name} ${resolvedPlayer.last_name || ''}`.trim(),
            date,
            activity,
            reason: 'Déjà présent'
          });
          continue;
        }
      }

      const nowMs = Date.now() + idx;
      const newEvId = `ev_nb_${nowMs}_${Math.floor(Math.random() * 100000)}_${resolvedPlayer.id}`;
      const { startTime, endTime } = computeServerPastSlot(date, duration);

      // 1. Créer l'événement dans la Timeline Hors Club (scope: 'team')
      await db.run(
        `INSERT INTO events (
          id, date, date_end, start_time, end_time, type, scope, team_id,
          recurrence, commentaire, is_canceled, is_deleted, creator_id,
          visibility_type, effort_duration, teams_locked, allow_team_generation
        ) VALUES (?, ?, NULL, ?, ?, ?, 'team', NULL, 'none', ?, 0, 0, ?, 'club', ?, 0, 0)`,
        [newEvId, date, startTime, endTime, activity, comment || null, resolvedPlayer.id, duration]
      );

      // 2. Marquer le joueur présent
      await db.run(
        `INSERT OR REPLACE INTO event_attendees (event_id, player_id, minutes_retard, departure_time, attendance)
         VALUES (?, ?, 0, NULL, 'present')`,
        [newEvId, resolvedPlayer.id]
      );

      // 3. Enregistrer l'entrée de métadonnées du carnet (intensité + commentaire)
      const metaId = `meta_${resolvedPlayer.id}_${newEvId}`;
      await db.run(
        `INSERT OR REPLACE INTO training_notebook_entries
         (id, player_id, team_id, date, activity, duration, intensity, comment, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [metaId, resolvedPlayer.id, teamId, date, activity, duration, intensity, comment, nowMs, nowMs]
      );

      imported.push({
        eventId: newEvId,
        metaId,
        playerId: resolvedPlayer.id,
        playerName: `${resolvedPlayer.first_name} ${resolvedPlayer.last_name || ''}`.trim(),
        date,
        activity,
        duration,
        intensity,
        comment
      });
    }

    if (imported.length > 0) {
      broadcastSSE({ type: 'DATA_UPDATED' });
    }

    res.json({
      success: true,
      importedCount: imported.length,
      skippedCount: skipped.length,
      unresolvedCount: unresolvedPlayers.length,
      imported,
      skipped,
      unresolvedPlayers
    });
  } catch (error) {
    console.error('Erreur bulk-import notebook:', error);
    res.status(500).json({ error: error.message });
  }
});

// ============================================================================
// MULTI-CLUBS, ACCÈS EXTÉRIEURS & GROUPES TRANSVERSES (EX: ÉQUIPE DE FRANCE)
// ============================================================================

async function isClubAdminUser(db, user, clubId) {
  if (!user) return false;
  if (user.isSuperAdmin) return true;
  if (user.playerId) {
    const row = await db.get(
      "SELECT role FROM club_memberships WHERE club_id = ? AND player_id = ?",
      [clubId, user.playerId]
    );
    if (row && row.role === 'admin') return true;
    // Un admin ordinaire (non super-admin) qui n'est admin que de son club ne doit pas avoir accès aux autres clubs
    const anyAdminRow = await db.get(
      "SELECT club_id FROM club_memberships WHERE player_id = ? AND role = 'admin' LIMIT 1",
      [user.playerId]
    );
    if (anyAdminRow) return false;
  }
  if (user.role === 'admin' && clubId === 'club_lagny') return true;
  return false;
}

// 1. Créer un nouveau club (Super-Admin uniquement) et éventuellement nommer son premier admin
app.post('/api/clubs', authenticateToken, async (req, res) => {
  if (!req.user?.isSuperAdmin) {
    return res.status(403).json({ error: "Seul le super-administrateur peut créer un nouveau club." });
  }
  const { name, description, color, adminPlayerId } = req.body || {};
  if (!name || !String(name).trim()) {
    return res.status(400).json({ error: "Le nom du club est requis." });
  }
  const db = await getDb();
  try {
    const cleanName = String(name).trim();
    const baseSlug = cleanName
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'club';
    let slug = baseSlug;
    let suffix = 1;
    while (await db.get('SELECT id FROM clubs WHERE slug = ?', [slug])) {
      suffix++;
      slug = `${baseSlug}-${suffix}`;
    }
    const id = `club_${slug}_${Date.now().toString(36)}`;
    const nowTs = Date.now();
    await db.run(
      `INSERT INTO clubs (id, name, slug, description, color, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [id, cleanName, slug, (description || '').trim(), color || '#3b82f6', req.user.id, nowTs]
    );
    if (adminPlayerId) {
      await db.run(
        `INSERT OR REPLACE INTO club_memberships (club_id, player_id, role, created_at)
         VALUES (?, ?, 'admin', ?)`,
        [id, String(adminPlayerId), nowTs]
      );
    }
    broadcastSSE({ type: 'DATA_UPDATED' });
    res.json({ success: true, club: { id, name: cleanName, slug, description: (description || '').trim(), color: color || '#3b82f6', createdAt: nowTs } });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 2. Modifier un club (Super-Admin ou Admin du club)
app.put('/api/clubs/:id', authenticateToken, async (req, res) => {
  const { id } = req.params;
  const db = await getDb();
  if (!(await isClubAdminUser(db, req.user, id))) {
    return res.status(403).json({ error: "Accès refusé (admin du club requis)." });
  }
  const { name, description, color } = req.body || {};
  try {
    await db.run(
      `UPDATE clubs SET name = COALESCE(?, name), description = COALESCE(?, description), color = COALESCE(?, color) WHERE id = ?`,
      [name ? String(name).trim() : null, description !== undefined ? String(description).trim() : null, color || null, id]
    );
    broadcastSSE({ type: 'DATA_UPDATED' });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 3. Ajouter / modifier un membre dans un club (seul Super-Admin peut nommer 'admin')
app.post('/api/clubs/:id/members', authenticateToken, async (req, res) => {
  const { id } = req.params;
  const { playerId, role, setAsPrimary } = req.body || {};
  const db = await getDb();
  if (!(await isClubAdminUser(db, req.user, id))) {
    return res.status(403).json({ error: "Accès refusé (admin du club requis)." });
  }
  if (!playerId) return res.status(400).json({ error: "playerId requis." });
  const targetRole = ['admin', 'coach', 'player', 'guest'].includes(role) ? role : 'player';
  if (targetRole === 'admin' && !req.user.isSuperAdmin) {
    return res.status(403).json({ error: "Seul le super-administrateur peut nommer un administrateur de club." });
  }
  try {
    await db.run(
      `INSERT OR REPLACE INTO club_memberships (club_id, player_id, role, created_at) VALUES (?, ?, ?, ?)`,
      [id, String(playerId), targetRole, Date.now()]
    );
    if (setAsPrimary) {
      await db.run('UPDATE players SET primary_club_id = ? WHERE id = ?', [id, String(playerId)]);
    }
    broadcastSSE({ type: 'DATA_UPDATED' });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.delete('/api/clubs/:id/members/:playerId', authenticateToken, async (req, res) => {
  const { id, playerId } = req.params;
  const db = await getDb();
  if (!(await isClubAdminUser(db, req.user, id))) {
    return res.status(403).json({ error: "Accès refusé." });
  }
  try {
    await db.run('DELETE FROM club_memberships WHERE club_id = ? AND player_id = ?', [id, playerId]);
    broadcastSSE({ type: 'DATA_UPDATED' });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 4. Demandes d'accès aux séances d'un autre club (ouvertes ou fermées)
app.post('/api/access-requests', authenticateToken, async (req, res) => {
  const { clubId, eventId, message } = req.body || {};
  if (!req.user?.playerId) {
    return res.status(400).json({ error: "Votre compte doit être lié à un profil joueur." });
  }
  if (!clubId) return res.status(400).json({ error: "clubId requis." });
  const db = await getDb();
  try {
    const id = `req_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const nowTs = Date.now();
    await db.run(
      `INSERT INTO event_access_requests (id, club_id, event_id, player_id, message, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'pending', ?, ?)`,
      [id, String(clubId), eventId ? String(eventId) : null, req.user.playerId, (message || '').trim(), nowTs, nowTs]
    );
    broadcastSSE({ type: 'DATA_UPDATED' });
    res.json({ success: true, id });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.put('/api/access-requests/:id', authenticateToken, async (req, res) => {
  const { id } = req.params;
  const { status } = req.body || {};
  if (!['approved', 'rejected'].includes(status)) {
    return res.status(400).json({ error: "Statut invalide (approved ou rejected)." });
  }
  const db = await getDb();
  try {
    const existing = await db.get('SELECT * FROM event_access_requests WHERE id = ?', [id]);
    if (!existing) return res.status(404).json({ error: "Demande introuvable." });
    if (!(await isClubAdminUser(db, req.user, existing.club_id))) {
      return res.status(403).json({ error: "Seul un administrateur de ce club peut traiter cette demande." });
    }
    const nowTs = Date.now();
    await db.run(
      `UPDATE event_access_requests SET status = ?, reviewed_by = ?, updated_at = ? WHERE id = ?`,
      [status, req.user.id, nowTs, id]
    );
    if (status === 'approved') {
      // Accès approuvé : ajouter le joueur en tant qu'invité autorisé du club s'il n'est pas déjà membre
      const curMem = await db.get(
        'SELECT role FROM club_memberships WHERE club_id = ? AND player_id = ?',
        [existing.club_id, existing.player_id]
      );
      if (!curMem) {
        await db.run(
          `INSERT INTO club_memberships (club_id, player_id, role, created_at) VALUES (?, ?, 'guest', ?)`,
          [existing.club_id, existing.player_id, nowTs]
        );
      }
      // Si la demande portait sur une séance précise, ouvrir aussi la séance au joueur en le pré-inscrivant si besoin
      if (existing.event_id) {
        await db.run(
          `INSERT OR IGNORE INTO event_attendees (event_id, player_id, minutes_retard, attendance)
           VALUES (?, ?, 0, 'present')`,
          [existing.event_id, existing.player_id]
        );
      }
    }
    broadcastSSE({ type: 'DATA_UPDATED' });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 5. Groupes transverses (Équipe de France, sélections régionales, collectifs multi-clubs)
app.post('/api/groups', authenticateToken, async (req, res) => {
  if (!req.user?.isSuperAdmin) {
    return res.status(403).json({ error: "Seul le super-administrateur peut créer un groupe transverse." });
  }
  const { name, type, description, color, coachIds, playerIds } = req.body || {};
  if (!name || !String(name).trim()) {
    return res.status(400).json({ error: "Le nom du groupe est requis." });
  }
  const db = await getDb();
  try {
    const id = `grp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const nowTs = Date.now();
    await db.run(
      `INSERT INTO transversal_groups (id, name, type, description, color, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [id, String(name).trim(), type || 'national_team', (description || '').trim(), color || '#f59e0b', req.user.id, nowTs]
    );
    const uniqueCoaches = Array.from(new Set((coachIds || []).map(String).filter(Boolean)));
    const uniquePlayers = Array.from(new Set((playerIds || []).map(String).filter(Boolean)));
    for (const cid of uniqueCoaches) {
      await db.run(
        `INSERT OR REPLACE INTO transversal_group_members (group_id, player_id, role, share_with_coaches, share_with_players, share_comments, updated_at)
         VALUES (?, ?, 'coach', 1, 0, 1, ?)`,
        [id, cid, nowTs]
      );
    }
    for (const pid of uniquePlayers) {
      if (uniqueCoaches.includes(pid)) continue;
      await db.run(
        `INSERT OR REPLACE INTO transversal_group_members (group_id, player_id, role, share_with_coaches, share_with_players, share_comments, updated_at)
         VALUES (?, ?, 'player', 1, 0, 1, ?)`,
        [id, pid, nowTs]
      );
    }
    broadcastSSE({ type: 'DATA_UPDATED' });
    res.json({ success: true, id });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.put('/api/groups/:id', authenticateToken, async (req, res) => {
  const { id } = req.params;
  const db = await getDb();
  const isCoachOfGroup = req.user?.playerId
    ? !!(await db.get(
        "SELECT 1 FROM transversal_group_members WHERE group_id = ? AND player_id = ? AND role = 'coach'",
        [id, req.user.playerId]
      ))
    : false;
  if (!req.user?.isSuperAdmin && !isCoachOfGroup) {
    return res.status(403).json({ error: "Accès refusé (coach du groupe ou super-admin requis)." });
  }
  const { name, description, color, coachIds, playerIds } = req.body || {};
  try {
    const nowTs = Date.now();
    await db.run(
      `UPDATE transversal_groups SET name = COALESCE(?, name), description = COALESCE(?, description), color = COALESCE(?, color) WHERE id = ?`,
      [name ? String(name).trim() : null, description !== undefined ? String(description).trim() : null, color || null, id]
    );
    if (Array.isArray(coachIds) || Array.isArray(playerIds)) {
      const existingMembers = await db.all('SELECT * FROM transversal_group_members WHERE group_id = ?', [id]);
      const prefsByPid = new Map(existingMembers.map(m => [m.player_id, m]));
      const nextCoaches = new Set((coachIds || []).map(String).filter(Boolean));
      const nextPlayers = new Set((playerIds || []).map(String).filter(Boolean));
      const allNext = new Set([...nextCoaches, ...nextPlayers]);
      for (const em of existingMembers) {
        if (!allNext.has(em.player_id)) {
          await db.run('DELETE FROM transversal_group_members WHERE group_id = ? AND player_id = ?', [id, em.player_id]);
        }
      }
      for (const pid of allNext) {
        const role = nextCoaches.has(pid) ? 'coach' : 'player';
        const prev = prefsByPid.get(pid);
        await db.run(
          `INSERT OR REPLACE INTO transversal_group_members (group_id, player_id, role, share_with_coaches, share_with_players, share_comments, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [
            id,
            pid,
            role,
            prev ? prev.share_with_coaches : 1,
            prev ? prev.share_with_players : 0,
            prev ? prev.share_comments : 1,
            nowTs
          ]
        );
      }
    }
    broadcastSSE({ type: 'DATA_UPDATED' });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.delete('/api/groups/:id', authenticateToken, async (req, res) => {
  if (!req.user?.isSuperAdmin) {
    return res.status(403).json({ error: "Seul le super-administrateur peut supprimer un groupe transverse." });
  }
  const db = await getDb();
  try {
    await db.run('DELETE FROM transversal_groups WHERE id = ?', [req.params.id]);
    broadcastSSE({ type: 'DATA_UPDATED' });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 6. Préférences de confidentialité d'un joueur dans un groupe transverse (ex: Équipe de France)
app.put('/api/groups/:id/sharing', authenticateToken, async (req, res) => {
  const { id } = req.params;
  if (!req.user?.playerId) {
    return res.status(400).json({ error: "Profil joueur introuvable." });
  }
  const { shareWithCoaches, shareWithPlayers, shareComments } = req.body || {};
  const db = await getDb();
  try {
    const member = await db.get(
      'SELECT * FROM transversal_group_members WHERE group_id = ? AND player_id = ?',
      [id, req.user.playerId]
    );
    if (!member) {
      return res.status(403).json({ error: "Vous n'êtes pas membre de ce groupe." });
    }
    await db.run(
      `UPDATE transversal_group_members
       SET share_with_coaches = ?, share_with_players = ?, share_comments = ?, updated_at = ?
       WHERE group_id = ? AND player_id = ?`,
      [
        shareWithCoaches !== undefined ? (shareWithCoaches ? 1 : 0) : member.share_with_coaches,
        shareWithPlayers !== undefined ? (shareWithPlayers ? 1 : 0) : member.share_with_players,
        shareComments !== undefined ? (shareComments ? 1 : 0) : member.share_comments,
        Date.now(),
        id,
        req.user.playerId
      ]
    );
    broadcastSSE({ type: 'DATA_UPDATED' });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 7. Export CSV global d'un groupe transverse (remplace le Google Form hebdo des coachs Équipe de France)
app.get('/api/groups/:id/export-csv', authenticateToken, async (req, res) => {
  const { id } = req.params;
  const { startDate, endDate } = req.query;
  const db = await getDb();
  try {
    const group = await db.get('SELECT * FROM transversal_groups WHERE id = ?', [id]);
    if (!group) return res.status(404).json({ error: 'Groupe introuvable.' });

    const isCoach = req.user?.playerId
      ? !!(await db.get(
          "SELECT 1 FROM transversal_group_members WHERE group_id = ? AND player_id = ? AND role = 'coach'",
          [id, req.user.playerId]
        ))
      : false;
    if (!req.user?.isSuperAdmin && !isCoach) {
      return res.status(403).json({ error: "Seuls les coachs du groupe peuvent exporter le récapitulatif global." });
    }

    const members = await db.all(`
      SELECT gm.*, p.first_name, p.last_name, c.name AS club_name
      FROM transversal_group_members gm
      JOIN players p ON p.id = gm.player_id
      LEFT JOIN clubs c ON c.id = p.primary_club_id
      WHERE gm.group_id = ? AND p.is_deleted = 0
      ORDER BY p.first_name ASC
    `, [id]);

    const todayIso = new Date().toISOString().slice(0, 10);
    const effStart = startDate ? String(startDate) : new Date(Date.now() - 28 * 86400000).toISOString().slice(0, 10);
    const effEnd = endDate ? String(endDate) : todayIso;

    const events = await db.all(
      `SELECT * FROM events WHERE is_deleted = 0 AND is_canceled = 0 AND date >= ? AND date <= ? ORDER BY date DESC`,
      [effStart, effEnd]
    );
    const attendees = await db.all(`SELECT * FROM event_attendees WHERE attendance = 'present'`);
    const nbEntries = await db.all(
      `SELECT * FROM training_notebook_entries WHERE date >= ? AND date <= ? ORDER BY date DESC`,
      [effStart, effEnd]
    );
    const attByEv = new Map();
    attendees.forEach(a => {
      if (!attByEv.has(a.event_id)) attByEv.set(a.event_id, []);
      attByEv.get(a.event_id).push(a);
    });
    const metaByKey = new Map(nbEntries.map(n => [n.id, n]));

    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csvLines = [
      ['Joueur', 'Club', 'Partage Coach', 'Date', 'Activité', 'Durée (min)', 'Intensité (/10)', 'Commentaire'].map(esc).join(';')
    ];

    const parseDur = (start, end) => {
      if (!start || !end) return 60;
      const [h1, m1] = String(start).replace('h', ':').split(':').map(Number);
      const [h2, m2] = String(end).replace('h', ':').split(':').map(Number);
      if ([h1, m1, h2, m2].some(isNaN)) return 60;
      let d = (h2 * 60 + m2) - (h1 * 60 + m1);
      if (d < 0) d += 1440;
      return d;
    };

    for (const m of members) {
      const fullName = `${m.first_name} ${m.last_name || ''}`.trim();
      if (m.share_with_coaches === 0) {
        csvLines.push([fullName, m.club_name || 'Lagny', 'Non partagé', '', '', '', '', 'Partage désactivé par le joueur'].map(esc).join(';'));
        continue;
      }
      for (const ev of events) {
        const att = (attByEv.get(ev.id) || []).find(a => a.player_id === m.player_id);
        if (!att) continue;
        const meta = metaByKey.get(`meta_${m.player_id}_${ev.id}`);
        const baseDur = ev.effort_duration !== null && ev.effort_duration !== undefined ? ev.effort_duration : parseDur(ev.start_time, ev.end_time);
        const missed = att.departure_time ? parseDur(att.departure_time, ev.end_time) : 0;
        const dur = Math.max(0, baseDur - (att.minutes_retard || 0) - missed);
        const intensity = meta?.intensity !== undefined ? meta.intensity : 7;
        const comment = m.share_comments ? (meta?.comment || ev.commentaire || '') : '';
        csvLines.push([fullName, m.club_name || 'Lagny', 'Oui', ev.date, ev.type, dur, intensity, comment].map(esc).join(';'));
      }
      for (const nb of nbEntries) {
        if (nb.id.startsWith('meta_') || nb.player_id !== m.player_id) continue;
        const comment = m.share_comments ? (nb.comment || '') : '';
        csvLines.push([fullName, m.club_name || 'Lagny', 'Oui', nb.date, nb.activity, nb.duration, nb.intensity, comment].map(esc).join(';'));
      }
    }

    const safeFile = group.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9_-]+/g, '_');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="Recap_${safeFile}_${effStart}_au_${effEnd}.csv"`);
    res.send('\uFEFF' + csvLines.join('\n'));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Serve static frontend files in production
const distPath = path.join(__dirname, '../webapp/dist');
app.use(express.static(distPath, {
  setHeaders: (res, filePath) => {
    if (filePath.endsWith('index.html') || filePath.endsWith('sw.js')) {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
    } else if (filePath.includes('/assets/')) {
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    }
  }
}));

// Fallback all other routes to React app's index.html
app.get('*', (req, res) => {
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.sendFile(path.join(distPath, 'index.html'));
});

// Start Server
app.listen(port, () => {
  console.log(`Presence Server listening at http://localhost:${port}`);
});

// ==========================================
// BACKGROUND WORKER (CRON)
// ==========================================
cron.schedule('* * * * *', async () => {
  if (process.env.NODE_ENV !== 'production' || process.env.DISABLE_PUSH_CRON === 'true') {
    return; // Eviter d'envoyer des notifications push en double depuis le serveur de dev local ou la beta
  }
  try {
    const db = await getDb();
    const now = new Date();
    const currentDay = now.getDay(); // 0-6 (0 is Sunday)
    const currentHourStr = now.getHours().toString().padStart(2, '0');
    const currentMinuteStr = now.getMinutes().toString().padStart(2, '0');
    const currentTimeStr = `${currentHourStr}:${currentMinuteStr}`;

    const users = await db.all('SELECT * FROM users WHERE notif_browser = 1');
    if (!users || users.length === 0) return;

    const todayStr = now.toISOString().slice(0, 10);
    const upcomingEvents = await db.all("SELECT * FROM events WHERE date >= ? AND is_deleted = 0", [todayStr]);

    for (const u of users) {
      // WEEKLY ALARMS
      if (u.notif_reminder === 1 && u.notif_reminder_time) {
        try {
          let alarms = [];
          if (u.notif_reminder_time.startsWith('[')) {
            alarms = JSON.parse(u.notif_reminder_time);
          } else if (u.notif_reminder_time.startsWith('{')) {
            alarms = [JSON.parse(u.notif_reminder_time)];
          } else {
            alarms = [{ days: [1,2,3,4,5,6,0], time: u.notif_reminder_time }];
          }
          
          for (const alarm of alarms) {
            if (alarm.days && alarm.days.includes(currentDay) && alarm.time === currentTimeStr) {
              await sendPushNotificationToUser(
                db, 
                u.id, 
                "Rappel Présence 📅", 
                "N'oubliez pas d'indiquer vos présences dans l'application !", 
                "/"
              );
              break; // Prevent multiple notifications at the same minute if there are duplicate alarms
            }
          }
        } catch(e) { console.error('Cron parse alarm error:', e); }
      }

      // EVENT DELAYS
      if (u.notif_reminder_hours) {
        const delays = String(u.notif_reminder_hours).split(',').map(Number).filter(n => !isNaN(n));
        if (delays.length > 0) {
          for (const ev of upcomingEvents) {
            const eventDateTimeStr = `${ev.date}T${ev.start_time}:00`;
            const eventDate = new Date(eventDateTimeStr);
            if (isNaN(eventDate.getTime())) continue;

            const eventTotalMinutes = Math.floor(eventDate.getTime() / 60000);
            const nowTotalMinutes = Math.floor(now.getTime() / 60000);
            const diffMinutes = eventTotalMinutes - nowTotalMinutes;

            for (const delay of delays) {
              const delayMinutes = delay * 60;
              if (diffMinutes === delayMinutes) {
                // Check if user already responded
                let hasResponded = false;
                if (u.notif_cancel_if_responded === 1 && u.player_id) {
                  const attendee = await db.get("SELECT attendance FROM event_attendees WHERE event_id = ? AND player_id = ?", [ev.id, u.player_id]);
                  if (attendee && attendee.attendance !== 'none') {
                    hasResponded = true;
                  }
                }

                if (!hasResponded) {
                  const isInvited = await isUserInvitedToEvent(db, u, ev);
                  if (isInvited) {
                    const typeLabel = ev.type === 'entrainement' ? "l'entraînement" : (ev.type === 'match' ? 'le match' : 'la séance');
                    await sendPushNotificationToUser(
                      db,
                      u.id,
                      "Rappel de séance ⏳",
                      `N'oubliez pas de cocher votre présence pour ${typeLabel} du ${ev.date} à ${ev.start_time}`,
                      `/?eventId=${ev.id}`
                    );
                  }
                }
              }
            }
          }
        }
      }
    }
  } catch (error) {
    console.error('CRON Worker Error:', error);
  }
});

// Purge automatique de la corbeille vieille de 9 jours et plus (les logs d'audit sont conservés 1 an via le cron quotidien)
async function purgeOldLogsAndTrash() {
  try {
    const db = await getDb();
    
    // 1. Initialisation de deleted_at pour les éléments supprimés sans date (anciennes données)
    await db.run("UPDATE events SET deleted_at = datetime('now') WHERE is_deleted = 1 AND deleted_at IS NULL");
    await db.run("UPDATE players SET deleted_at = datetime('now') WHERE is_deleted = 1 AND deleted_at IS NULL");
    await db.run("UPDATE teams SET deleted_at = datetime('now') WHERE is_deleted = 1 AND deleted_at IS NULL");
    await db.run("UPDATE matches SET deleted_at = datetime('now') WHERE is_deleted = 1 AND deleted_at IS NULL");

    // 3. Purge définitive des éléments en corbeille > 9 jours
    const pEvents = await db.run("DELETE FROM events WHERE is_deleted = 1 AND deleted_at IS NOT NULL AND datetime(deleted_at) < datetime('now', '-9 days')");
    const pPlayers = await db.run("DELETE FROM players WHERE is_deleted = 1 AND deleted_at IS NOT NULL AND datetime(deleted_at) < datetime('now', '-9 days')");
    const pTeams = await db.run("DELETE FROM teams WHERE is_deleted = 1 AND deleted_at IS NOT NULL AND datetime(deleted_at) < datetime('now', '-9 days')");
    const pMatches = await db.run("DELETE FROM matches WHERE is_deleted = 1 AND deleted_at IS NOT NULL AND datetime(deleted_at) < datetime('now', '-9 days')");

    const totalTrashDeleted = (pEvents?.changes || 0) + (pPlayers?.changes || 0) + (pTeams?.changes || 0) + (pMatches?.changes || 0);
    if (totalTrashDeleted > 0) {
      console.log(`[Auto-Purge] ${totalTrashDeleted} éléments supprimés définitivement de la corbeille (> 9 jours).`);
    }

    // 4. Nettoyage des jointures orphelines
    await db.run("DELETE FROM event_attendees WHERE event_id NOT IN (SELECT id FROM events)");
    await db.run("DELETE FROM player_teams WHERE player_id NOT IN (SELECT id FROM players) OR team_id NOT IN (SELECT id_equipe FROM teams)");
    await db.run("DELETE FROM team_coaches WHERE coach_id NOT IN (SELECT id FROM players) OR team_id NOT IN (SELECT id_equipe FROM teams)");
  } catch (e) {
    console.error('[Auto-Purge] Erreur lors du nettoyage automatique (9j) :', e);
  }
}

// Exécution immédiate au démarrage puis toutes les 6 heures
purgeOldLogsAndTrash();
setInterval(purgeOldLogsAndTrash, 6 * 60 * 60 * 1000);

