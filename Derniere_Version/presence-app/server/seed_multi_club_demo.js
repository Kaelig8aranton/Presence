import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import bcrypt from 'bcryptjs';
import { initDb, getDb, closeDb, dbPath } from './db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const sourceDbPath = path.resolve(__dirname, '../../../DATA_BASE_EXEMPLE/sport_presence_2026-12-09-19-34.db');

function shiftDateIso(deltaDays) {
  const dt = new Date();
  dt.setDate(dt.getDate() + deltaDays);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

async function main() {
  if (!fs.existsSync(sourceDbPath)) {
    throw new Error(`Base source introuvable : ${sourceDbPath}`);
  }

  // Copier la base d'exemple proprement (sans toucher au fichier source ni au repo main)
  for (const suffix of ['', '-wal', '-shm']) {
    const target = dbPath + suffix;
    if (fs.existsSync(target)) fs.unlinkSync(target);
  }
  fs.copyFileSync(sourceDbPath, dbPath);
  console.log('Base copiée depuis :', sourceDbPath);

  await initDb();
  const db = await getDb();
  const nowTs = Date.now();
  const demoPasswordHash = await bcrypt.hash('Test1234!', 10);

  // 1. Créer les clubs fictifs supplémentaires
  const extraClubs = [
    { id: 'club_hope', name: 'Hope', slug: 'hope', description: 'Club partenaire Hope Hockey Subaquatique', color: '#10b981' },
    { id: 'club_fontenay', name: 'Fontenay', slug: 'fontenay', description: 'Club de Fontenay-sous-Bois', color: '#8b5cf6' },
    { id: 'club_lyon', name: 'Lyon', slug: 'lyon', description: 'Club de Lyon Hockey Subaquatique', color: '#f97316' },
    { id: 'club_rennes', name: 'Rennes', slug: 'rennes', description: 'Club de Rennes Hockey Subaquatique', color: '#ec4899' }
  ];

  for (const c of extraClubs) {
    await db.run(
      `INSERT OR REPLACE INTO clubs (id, name, slug, description, color, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, 'seed_demo', ?)`,
      [c.id, c.name, c.slug, c.description, c.color, nowTs]
    );
  }

  // 2. Créer des joueurs externes (qui ne sont PAS à Lagny) + leurs comptes
  const externalPlayers = [
    { id: '901', firstName: 'Maxime', lastName: 'Dupont', clubId: 'club_hope', clubRole: 'admin', username: 'admin_hope', bonnet: '4', level: '1M' },
    { id: '902', firstName: 'Théo', lastName: 'Martin', clubId: 'club_hope', clubRole: 'player', username: 'theo_hope', bonnet: '9', level: '1M' },
    { id: '903', firstName: 'Enzo', lastName: 'Bernard', clubId: 'club_fontenay', clubRole: 'admin', username: 'admin_fontenay', bonnet: '7', level: '1M' },
    { id: '904', firstName: 'Léo', lastName: 'Moreau', clubId: 'club_fontenay', clubRole: 'player', username: 'leo_fontenay', bonnet: '11', level: '1M' },
    { id: '905', firstName: 'Hugo', lastName: 'Petit', clubId: 'club_lyon', clubRole: 'player', username: 'hugo_lyon', bonnet: '6', level: '1M' },
    { id: '906', firstName: 'Tom', lastName: 'Garnier', clubId: 'club_rennes', clubRole: 'player', username: 'tom_rennes', bonnet: '12', level: '1M' },
    { id: '907', firstName: 'Julien', lastName: 'Lefèvre', clubId: 'club_rennes', clubRole: 'coach', username: 'coach_u24m', bonnet: '1', level: '1M' },
    { id: '908', firstName: 'Clara', lastName: 'Simon', clubId: 'club_hope', clubRole: 'player', username: 'clara_hope', bonnet: '5', level: '1F' }
  ];

  for (const p of externalPlayers) {
    await db.run(
      `INSERT OR REPLACE INTO players (id, first_name, last_name, arbitre, bonnet, level, primary_club_id, is_deleted)
       VALUES (?, ?, ?, '0', ?, ?, ?, 0)`,
      [p.id, p.firstName, p.lastName, p.bonnet, p.level, p.clubId]
    );
    await db.run(
      `INSERT OR REPLACE INTO club_memberships (club_id, player_id, role, created_at)
       VALUES (?, ?, ?, ?)`,
      [p.clubId, p.id, p.clubRole, nowTs]
    );
    await db.run(
      `INSERT OR REPLACE INTO users (id, player_id, username, password_hash, role, must_change_password)
       VALUES (?, ?, ?, ?, 'player', 0)`,
      [`u_demo_${p.id}`, p.id, p.username, demoPasswordHash]
    );
  }

  // 3. Créer des équipes dans les clubs externes
  const extraTeams = [
    { id: 'team_hope_1m', name: 'Hope 1M', clubId: 'club_hope', players: ['901', '902'], coaches: ['901'] },
    { id: 'team_hope_1f', name: 'Hope 1F', clubId: 'club_hope', players: ['908'], coaches: ['901'] },
    { id: 'team_fontenay_1m', name: 'Fontenay 1M', clubId: 'club_fontenay', players: ['903', '904'], coaches: ['903'] },
    { id: 'team_lyon_1m', name: 'Lyon 1M', clubId: 'club_lyon', players: ['905'], coaches: [] },
    { id: 'team_rennes_1m', name: 'Rennes 1M', clubId: 'club_rennes', players: ['906'], coaches: ['907'] }
  ];

  for (const t of extraTeams) {
    await db.run(
      `INSERT OR REPLACE INTO teams (id_equipe, name, club_id, is_deleted)
       VALUES (?, ?, ?, 0)`,
      [t.id, t.name, t.clubId]
    );
    for (const pid of t.players) {
      await db.run('INSERT OR IGNORE INTO player_teams (player_id, team_id) VALUES (?, ?)', [pid, t.id]);
    }
    for (const cid of t.coaches) {
      await db.run('INSERT OR IGNORE INTO team_coaches (team_id, coach_id) VALUES (?, ?)', [t.id, cid]);
    }
  }

  // Identifier Kaëlig (003) et quelques joueurs Lagny pour les scénarios multi-clubs & EDF U24M
  const kaelig = await db.get("SELECT id FROM players WHERE id = '003' OR lower(first_name) LIKE 'ka%' LIMIT 1");
  const kaeligId = kaelig ? kaelig.id : null;
  const lagnyU24Candidates = await db.all(
    `SELECT id FROM players WHERE is_deleted = 0 AND primary_club_id = 'club_lagny' AND id != ? ORDER BY id ASC LIMIT 3`,
    [kaeligId || '']
  );

  // 4. Créer des séances dans Hope, Fontenay, Lyon, Rennes (ouvertes aux extérieurs & fermées, passées & à venir)
  const extraEvents = [
    // Séances passées ouvertes où Kaëlig est venu s'entraîner (comptées en Sport Perso + Sport Total !)
    {
      id: 'ev_demo_hope_past_1',
      clubId: 'club_hope',
      date: shiftDateIso(-5),
      start: '20:30',
      end: '22:15',
      effort: 95,
      type: 'Entraînement Hope',
      lieu: 'Piscine de Hope',
      openToGuests: 1,
      attendees: ['901', '902', '908', ...(kaeligId ? [kaeligId] : [])]
    },
    {
      id: 'ev_demo_fontenay_past_1',
      clubId: 'club_fontenay',
      date: shiftDateIso(-9),
      start: '20:00',
      end: '22:00',
      effort: 110,
      type: 'Entraînement Fontenay',
      lieu: 'Piscine Salvador Allende, Fontenay',
      openToGuests: 1,
      attendees: ['903', '904', ...(kaeligId ? [kaeligId] : [])]
    },
    {
      id: 'ev_demo_lyon_past_1',
      clubId: 'club_lyon',
      date: shiftDateIso(-3),
      start: '20:15',
      end: '22:00',
      effort: 100,
      type: 'Entraînement Lyon',
      lieu: 'Piscine Garibaldi, Lyon',
      openToGuests: 0,
      attendees: ['905']
    },
    {
      id: 'ev_demo_rennes_past_1',
      clubId: 'club_rennes',
      date: shiftDateIso(-4),
      start: '20:00',
      end: '21:45',
      effort: 95,
      type: 'Entraînement Rennes',
      lieu: 'Piscine Bréquigny, Rennes',
      openToGuests: 0,
      attendees: ['906', '907']
    },
    // Séances à venir : ouvertes aux extérieurs (apparaissent dans "🌐 Séances ouvertes")
    {
      id: 'ev_demo_hope_next_open',
      clubId: 'club_hope',
      date: shiftDateIso(2),
      start: '20:30',
      end: '22:15',
      effort: 95,
      type: 'Entraînement Hope (Ouvert)',
      lieu: 'Piscine de Hope',
      openToGuests: 1,
      attendees: ['901', '902']
    },
    {
      id: 'ev_demo_fontenay_next_open',
      clubId: 'club_fontenay',
      date: shiftDateIso(4),
      start: '20:00',
      end: '22:00',
      effort: 110,
      type: 'Match amical Fontenay (Ouvert)',
      lieu: 'Piscine Salvador Allende, Fontenay',
      openToGuests: 1,
      attendees: ['903', '904']
    },
    // Séance à venir FERMÉE à Hope (pour tester la demande d'accès)
    {
      id: 'ev_demo_hope_next_closed',
      clubId: 'club_hope',
      date: shiftDateIso(6),
      start: '19:30',
      end: '21:30',
      effort: 105,
      type: 'Séance tactique Hope (Fermée)',
      lieu: 'Piscine de Hope',
      openToGuests: 0,
      attendees: ['901', '902']
    }
  ];

  for (const ev of extraEvents) {
    await db.run(
      `INSERT OR REPLACE INTO events (
        id, date, start_time, end_time, type, lieu, recurrence, scope, is_canceled, is_deleted,
        effort_duration, allow_team_generation, club_id, open_to_guests, visibility_type
      ) VALUES (?, ?, ?, ?, ?, ?, 'none', 'club', 0, 0, ?, 1, ?, ?, 'club')`,
      [ev.id, ev.date, ev.start, ev.end, ev.type, ev.lieu, ev.effort, ev.clubId, ev.openToGuests]
    );
    for (const pid of ev.attendees) {
      await db.run(
        `INSERT OR REPLACE INTO event_attendees (event_id, player_id, minutes_retard, attendance)
         VALUES (?, ?, 0, 'present')`,
        [ev.id, pid]
      );
    }
  }

  // 5. Créer des séances perso dans le carnet pour les joueurs U24M (Prisme + Export CSV riches !)
  const notebookSeeds = [
    { pid: '901', daysAgo: 2, act: 'Musculation', dur: 60, int: 8, com: 'Squats 4x8 + développé couché + gainage' },
    { pid: '901', daysAgo: 7, act: 'Course', dur: 45, int: 7, com: 'Fractionné 30/30 x 15' },
    { pid: '902', daysAgo: 1, act: 'Nage', dur: 50, int: 8, com: 'Palmes 1500m + apnées 25m' },
    { pid: '902', daysAgo: 6, act: 'Renfo', dur: 35, int: 7, com: 'Tractions + pompes lestées (privé joueurs)' },
    { pid: '903', daysAgo: 2, act: 'Musculation', dur: 75, int: 9, com: 'Commentaire privé Enzo (ne doit pas apparaître si share_comments=0)' },
    { pid: '903', daysAgo: 8, act: 'Vélo', dur: 90, int: 6, com: 'Sortie endurance 38km' },
    { pid: '904', daysAgo: 3, act: 'Renfo', dur: 40, int: 7, com: 'Circuit haut du corps + mobilité épaules' },
    { pid: '905', daysAgo: 1, act: 'Course', dur: 55, int: 8, com: '10km allure seuil 4:15/km' },
    { pid: '905', daysAgo: 5, act: 'Nage', dur: 60, int: 9, com: 'Séries vitesse 50m palmes + apnée dynamique' },
    { pid: '906', daysAgo: 2, act: 'Musculation', dur: 65, int: 8, com: 'Séance confidentielle Tom (partage désactivé)' }
  ];

  for (let i = 0; i < notebookSeeds.length; i++) {
    const s = notebookSeeds[i];
    await db.run(
      `INSERT OR REPLACE INTO training_notebook_entries
       (id, player_id, team_id, date, activity, duration, intensity, comment, created_at, updated_at)
       VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?)`,
      [`nb_demo_u24m_${i + 1}`, s.pid, shiftDateIso(-s.daysAgo), s.act, s.dur, s.int, s.com, nowTs, nowTs]
    );
  }

  // 6. Créer le groupe transverse "Équipe de France U24M"
  await db.run(
    `INSERT OR REPLACE INTO transversal_groups (id, name, type, description, color, created_by, created_at)
     VALUES ('grp_edf_u24m', 'Équipe de France U24M', 'national_team', 'Collectif France U24 Masculin — suivi hebdomadaire multi-clubs (remplace le Google Form)', '#f59e0b', 'seed_demo', ?)`,
    [nowTs]
  );

  const u24mMembers = [
    // Coachs EDF U24M
    { pid: '907', role: 'coach', coaches: 1, players: 1, comments: 1 },
    ...(kaeligId ? [{ pid: kaeligId, role: 'coach', coaches: 1, players: 1, comments: 1 }] : []),
    // Joueurs de différents clubs avec différents profils de confidentialité
    { pid: '901', role: 'player', coaches: 1, players: 1, comments: 1 }, // Hope - tout partagé
    { pid: '902', role: 'player', coaches: 1, players: 0, comments: 1 }, // Hope - visible coachs uniquement
    { pid: '903', role: 'player', coaches: 1, players: 1, comments: 0 }, // Fontenay - commentaires masqués
    { pid: '904', role: 'player', coaches: 1, players: 1, comments: 1 }, // Fontenay - tout partagé
    { pid: '905', role: 'player', coaches: 1, players: 1, comments: 1 }, // Lyon - tout partagé
    { pid: '906', role: 'player', coaches: 0, players: 0, comments: 0 }, // Rennes - partage désactivé
    // Quelques joueurs de Lagny dans le groupe U24M
    ...lagnyU24Candidates.map(r => ({ pid: r.id, role: 'player', coaches: 1, players: 1, comments: 1 }))
  ];

  for (const m of u24mMembers) {
    await db.run(
      `INSERT OR REPLACE INTO transversal_group_members
       (group_id, player_id, role, share_with_coaches, share_with_players, share_comments, updated_at)
       VALUES ('grp_edf_u24m', ?, ?, ?, ?, ?, ?)`,
      [m.pid, m.role, m.coaches, m.players, m.comments, nowTs]
    );
  }

  // 7. Créer une demande d'accès en attente vers Lagny (pour tester la validation côté admin Lagny)
  await db.run(
    `INSERT OR REPLACE INTO event_access_requests
     (id, club_id, event_id, player_id, message, status, created_at, updated_at)
     VALUES ('req_demo_hugo_lagny', 'club_lagny', NULL, '905', 'De passage en IDF cette semaine, dispo pour venir m’entraîner à Lagny !', 'pending', ?, ?)`,
    [nowTs, nowTs]
  );

  console.log('✅ Base fictive multi-clubs + Équipe de France U24M générée avec succès !');
  await closeDb();
}

main().catch(err => {
  console.error('❌ Erreur seed:', err);
  process.exit(1);
});
