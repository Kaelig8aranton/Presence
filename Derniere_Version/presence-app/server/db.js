import sqlite3 from 'sqlite3';
import { open } from 'sqlite';
import path from 'path';
import { fileURLToPath } from 'url';
import bcrypt from 'bcryptjs';
import webpush from 'web-push';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const dbPath = path.resolve(__dirname, 'database.db');

let db = null;

export async function closeDb() {
  if (db) {
    await db.close();
    db = null;
    console.log('Database connection closed.');
  }
}

export async function getDb() {
  if (db) return db;
  
  db = await open({
    filename: dbPath,
    driver: sqlite3.Database
  });

  // Enable foreign keys
  await db.get('PRAGMA foreign_keys = ON');
  await db.get('PRAGMA busy_timeout = 5000');
  await db.get('PRAGMA journal_mode = WAL');

  return db;
}

async function tableExists(database, tableName) {
  const result = await database.get(
    "SELECT name FROM sqlite_master WHERE type='table' AND name=?",
    [tableName]
  );
  return !!result;
}

async function columnExists(database, tableName, columnName) {
  try {
    const info = await database.all(`PRAGMA table_info(${tableName})`);
    return info.some(col => col.name === columnName);
  } catch (e) {
    return false;
  }
}

export async function initDb() {
  const database = await getDb();

  // 1. Players Table
  await database.exec(`
    CREATE TABLE IF NOT EXISTS players (
      id TEXT PRIMARY KEY,
      first_name TEXT NOT NULL,
      last_name TEXT,
      dob TEXT,
      phone TEXT,
      email TEXT,
      arbitre TEXT NOT NULL DEFAULT '0',
      bonnet TEXT,
      note REAL,
      postes_competition TEXT,
      postes_competition_par_equipe TEXT,
      postes_souhaites TEXT,
      level TEXT,
      is_deleted INTEGER NOT NULL DEFAULT 0
    )
  `);

  if (!(await columnExists(database, 'players', 'postes_competition_par_equipe'))) {
    await database.exec(`ALTER TABLE players ADD COLUMN postes_competition_par_equipe TEXT`);
  }

  if (!(await columnExists(database, 'players', 'level'))) {
    await database.exec(`ALTER TABLE players ADD COLUMN level TEXT`);
  }

  // 2. Teams Table
  await database.exec(`
    CREATE TABLE IF NOT EXISTS teams (
      id_equipe TEXT PRIMARY KEY,
      name TEXT UNIQUE NOT NULL,
      stats_2d TEXT, -- Serialized JSON stats2d if needed
      is_deleted INTEGER NOT NULL DEFAULT 0
    )
  `);

  // 3. Player Teams (relationship)
  await database.exec(`
    CREATE TABLE IF NOT EXISTS player_teams (
      player_id TEXT,
      team_id TEXT,
      PRIMARY KEY (player_id, team_id),
      FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE CASCADE,
      FOREIGN KEY (team_id) REFERENCES teams(id_equipe) ON DELETE CASCADE
    )
  `);

  // 4. Team Coaches (relationship)
  await database.exec(`
    CREATE TABLE IF NOT EXISTS team_coaches (
      team_id TEXT,
      coach_id TEXT,
      PRIMARY KEY (team_id, coach_id),
      FOREIGN KEY (team_id) REFERENCES teams(id_equipe) ON DELETE CASCADE,
      FOREIGN KEY (coach_id) REFERENCES players(id) ON DELETE CASCADE
    )
  `);

  // 5. Events Table
  await database.exec(`
    CREATE TABLE IF NOT EXISTS events (
      id TEXT PRIMARY KEY,
      date TEXT NOT NULL,
      date_end TEXT,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      type TEXT NOT NULL,
      description TEXT,
      categorie TEXT,
      lieu TEXT,
      lieu_link TEXT,
      id_equipe_convie TEXT,
      recurrence TEXT NOT NULL DEFAULT 'none',
      recurrence_count TEXT,
      recurrence_end_date TEXT,
      commentaire TEXT,
      video_link TEXT,
      video_category TEXT,
      nb_matchs INTEGER,
      matchs_duration_sum INTEGER,
      scope TEXT NOT NULL DEFAULT 'club',
      team_id TEXT,
      is_canceled INTEGER NOT NULL DEFAULT 0,
      is_deleted INTEGER NOT NULL DEFAULT 0,
      guest_players TEXT,
      effort_duration INTEGER,
      teams_locked INTEGER NOT NULL DEFAULT 0,
      allow_team_generation INTEGER NOT NULL DEFAULT 1
    )
  `);

  // 6. Event Attendees (who is attending, plus late arrival times)
  await database.exec(`
    CREATE TABLE IF NOT EXISTS event_attendees (
      event_id TEXT,
      player_id TEXT,
      minutes_retard INTEGER NOT NULL DEFAULT 0,
      departure_time TEXT,
      attendance TEXT NOT NULL DEFAULT 'present',
      PRIMARY KEY (event_id, player_id),
      FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
      FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE CASCADE
    )
  `);

  // 7. Matches Table
  await database.exec(`
    CREATE TABLE IF NOT EXISTS matches (
      id TEXT PRIMARY KEY,
      event_id TEXT NOT NULL,
      team_id TEXT NOT NULL,
      opponent TEXT NOT NULL,
      score_us INTEGER NOT NULL DEFAULT 0,
      score_opponent INTEGER NOT NULL DEFAULT 0,
      half_time_duration INTEGER NOT NULL DEFAULT 15,
      pause_duration INTEGER NOT NULL DEFAULT 5,
      is_deleted INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
      FOREIGN KEY (team_id) REFERENCES teams(id_equipe) ON DELETE CASCADE
    )
  `);

  // 8. Match Penalties Table
  await database.exec(`
    CREATE TABLE IF NOT EXISTS match_penalties (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      match_id TEXT NOT NULL,
      player_id TEXT NOT NULL,
      penalty TEXT NOT NULL,
      FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE,
      FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE CASCADE
    )
  `);

  // 8b. Training Matches Table (mini-tournois internes entre equipes generees)
  // Nouveau (19/07/2026) : capture les scores des matchs joues entre les equipes
  // d'entrainement (mode "Par note", "Libre", etc.) pour constituer avec le temps
  // une base de donnees permettant d'affiner les notes de niveau (une equipe a
  // moyenne basse qui gagne systematiquement joue peut-etre mieux collectivement
  // que ce que sa moyenne individuelle laisse penser). Les compositions sont
  // stockees en JSON (snapshot au moment du match) : meme si les equipes sont
  // ensuite regenerees/modifiees, l'historique reste exact.
  await database.exec(`
    CREATE TABLE IF NOT EXISTS training_matches (
      id TEXT PRIMARY KEY,
      event_id TEXT NOT NULL,
      team_a_label TEXT NOT NULL,
      team_a_players TEXT NOT NULL,
      score_a INTEGER NOT NULL,
      team_b_label TEXT NOT NULL,
      team_b_players TEXT NOT NULL,
      score_b INTEGER NOT NULL,
      created_by TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
    )
  `);

  // 9. Users Table
  await database.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      player_id TEXT,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'player',
      is_super_admin INTEGER NOT NULL DEFAULT 0,
      must_change_password INTEGER NOT NULL DEFAULT 0,
      password_compliant INTEGER NOT NULL DEFAULT 0,
      token_version INTEGER NOT NULL DEFAULT 0,
      notif_browser INTEGER DEFAULT 1,
      notif_reminder_hours INTEGER DEFAULT 24,
      notif_cancel INTEGER DEFAULT 1,
      notif_reminder INTEGER DEFAULT 1,
      notif_reminder_time TEXT DEFAULT NULL,
      notif_cancel_if_responded INTEGER DEFAULT 1,
      FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE SET NULL
    )
  `);

  // 9b. Training Positions History
  await database.exec(`
    CREATE TABLE IF NOT EXISTS training_positions_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_id TEXT NOT NULL,
      player_id TEXT NOT NULL,
      position TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
    )
  `);

  // Migration: Remove player_id FK constraint from training_positions_history if it exists
  try {
    const fkList = await database.all("PRAGMA foreign_key_list(training_positions_history)");
    const hasPlayerFk = fkList.some(fk => fk.table === 'players' && fk.from === 'player_id');
    if (hasPlayerFk) {
      console.log("Migration: Removing foreign key constraint on player_id from training_positions_history table...");
      await database.exec("PRAGMA foreign_keys = OFF");
      await database.exec("ALTER TABLE training_positions_history RENAME TO training_positions_history_old");
      await database.exec(`
        CREATE TABLE training_positions_history (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          event_id TEXT NOT NULL,
          player_id TEXT NOT NULL,
          position TEXT NOT NULL,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
        )
      `);
      await database.exec(`
        INSERT INTO training_positions_history (id, event_id, player_id, position, created_at)
        SELECT id, event_id, player_id, position, created_at
        FROM training_positions_history_old
      `);
      await database.exec("DROP TABLE training_positions_history_old");
      await database.exec("PRAGMA foreign_keys = ON");
      console.log("Migration: Successfully updated training_positions_history table.");
    }
  } catch (err) {
    console.error("Migration error on training_positions_history:", err);
  }

  // 9c. Login Tokens Table (Magic Links à usage unique pour connexion SMS / invitation)
  await database.exec(`
    CREATE TABLE IF NOT EXISTS login_tokens (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      expires_at TEXT NOT NULL,
      used_at TEXT,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  // Migration: Remove FK constraint from events table if it exists
  try {
    const fkList = await database.all("PRAGMA foreign_key_list(events)");
    const hasInvitedTeamFk = fkList.some(fk => fk.table === 'teams' && fk.from === 'id_equipe_convie');
    if (hasInvitedTeamFk) {
      console.log("Migration: Removing foreign key constraint on id_equipe_convie from events table...");
      // Disable foreign keys enforcement temporarily to do this alteration
      await database.exec("PRAGMA foreign_keys = OFF");
      await database.exec("ALTER TABLE events RENAME TO events_old");
      await database.exec(`
        CREATE TABLE events (
          id TEXT PRIMARY KEY,
          date TEXT NOT NULL,
          date_end TEXT,
          start_time TEXT NOT NULL,
          end_time TEXT NOT NULL,
          type TEXT NOT NULL,
          description TEXT,
          categorie TEXT,
          lieu TEXT,
          id_equipe_convie TEXT,
          recurrence TEXT NOT NULL DEFAULT 'none',
          recurrence_count TEXT,
          recurrence_end_date TEXT,
          commentaire TEXT,
          video_link TEXT,
          nb_matchs INTEGER,
          matchs_duration_sum INTEGER,
          is_deleted INTEGER NOT NULL DEFAULT 0
        )
      `);
      await database.exec(`
        INSERT INTO events (
          id, date, date_end, start_time, end_time, type, description, categorie, lieu, 
          id_equipe_convie, recurrence, recurrence_count, recurrence_end_date, commentaire, 
          video_link, nb_matchs, matchs_duration_sum, is_deleted
        )
        SELECT 
          id, date, date_end, start_time, end_time, type, description, categorie, lieu, 
          id_equipe_convie, recurrence, recurrence_count, recurrence_end_date, commentaire, 
          video_link, nb_matchs, matchs_duration_sum, is_deleted
        FROM events_old
      `);
      await database.exec("DROP TABLE events_old");
      await database.exec("PRAGMA foreign_keys = ON");
      console.log("Migration: Completed removing foreign key constraint from events table.");
    }
  } catch (e) {
    console.error("Migration events table failed:", e);
  }

  // Recovery: Rebuild tables that were left in a renamed/broken state during previous failed migrations
  try {
    await database.exec("PRAGMA foreign_keys = OFF");

    // 1. Recover event_attendees
    const hasEventAttendeesOld = await tableExists(database, "event_attendees_old");
    if (hasEventAttendeesOld) {
      console.log("Recovery: event_attendees_old table found, rebuilding event_attendees...");
      await database.exec("DROP TABLE IF EXISTS event_attendees");
      await database.exec(`
        CREATE TABLE event_attendees (
          event_id TEXT,
          player_id TEXT,
          minutes_retard INTEGER NOT NULL DEFAULT 0,
          PRIMARY KEY (event_id, player_id),
          FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
          FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE CASCADE
        )
      `);
      await database.exec(`
        INSERT OR IGNORE INTO event_attendees (event_id, player_id, minutes_retard)
        SELECT event_id, player_id, minutes_retard FROM event_attendees_old
      `);
      await database.exec("DROP TABLE event_attendees_old");
      console.log("Recovery: event_attendees restored.");
    }

    // 2. Recover matches
    const hasMatchesOld = await tableExists(database, "matches_old");
    if (hasMatchesOld) {
      console.log("Recovery: matches_old table found, rebuilding matches...");
      await database.exec("DROP TABLE IF EXISTS matches");
      await database.exec(`
        CREATE TABLE matches (
          id TEXT PRIMARY KEY,
          event_id TEXT NOT NULL,
          team_id TEXT NOT NULL,
          opponent TEXT NOT NULL,
          score_us INTEGER NOT NULL DEFAULT 0,
          score_opponent INTEGER NOT NULL DEFAULT 0,
          half_time_duration INTEGER NOT NULL DEFAULT 15,
          pause_duration INTEGER NOT NULL DEFAULT 5,
          is_deleted INTEGER NOT NULL DEFAULT 0,
          FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
          FOREIGN KEY (team_id) REFERENCES teams(id_equipe) ON DELETE CASCADE
        )
      `);
      
      const oldMatchesHasIsDeleted = await columnExists(database, "matches_old", "is_deleted");
      if (oldMatchesHasIsDeleted) {
        await database.exec(`
          INSERT OR IGNORE INTO matches (
            id, event_id, team_id, opponent, score_us, score_opponent, 
            half_time_duration, pause_duration, is_deleted
          )
          SELECT 
            id, event_id, team_id, opponent, score_us, score_opponent, 
            half_time_duration, pause_duration, is_deleted
          FROM matches_old
        `);
      } else {
        await database.exec(`
          INSERT OR IGNORE INTO matches (
            id, event_id, team_id, opponent, score_us, score_opponent, 
            half_time_duration, pause_duration, is_deleted
          )
          SELECT 
            id, event_id, team_id, opponent, score_us, score_opponent, 
            half_time_duration, pause_duration, 0
          FROM matches_old
        `);
      }
      await database.exec("DROP TABLE matches_old");
      console.log("Recovery: matches restored.");
    }

    // 3. Recover match_penalties
    const hasMatchPenaltiesOld = await tableExists(database, "match_penalties_old");
    if (hasMatchPenaltiesOld) {
      console.log("Recovery: match_penalties_old table found, rebuilding match_penalties...");
      await database.exec("DROP TABLE IF EXISTS match_penalties");
      await database.exec(`
        CREATE TABLE match_penalties (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          match_id TEXT NOT NULL,
          player_id TEXT NOT NULL,
          penalty TEXT NOT NULL,
          FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE,
          FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE CASCADE
        )
      `);
      await database.exec(`
        INSERT OR IGNORE INTO match_penalties (id, match_id, player_id, penalty)
        SELECT id, match_id, player_id, penalty FROM match_penalties_old
      `);
      await database.exec("DROP TABLE match_penalties_old");
      console.log("Recovery: match_penalties restored.");
    }
  } catch (e) {
    console.error("Recovery of old tables failed:", e);
  } finally {
    await database.exec("PRAGMA foreign_keys = ON");
  }

  // Migration: Rebuild event_attendees if referencing events_old
  try {
    const fkList = await database.all("PRAGMA foreign_key_list(event_attendees)");
    const hasEventsOldFk = fkList.some(fk => fk.table === 'events_old');
    if (hasEventsOldFk) {
      console.log("Migration: Rebuilding event_attendees to point to events instead of events_old...");
      await database.exec("PRAGMA foreign_keys = OFF");
      try {
        await database.exec("BEGIN TRANSACTION");
        await database.exec("ALTER TABLE event_attendees RENAME TO event_attendees_old");
        await database.exec(`
          CREATE TABLE event_attendees (
            event_id TEXT,
            player_id TEXT,
            minutes_retard INTEGER NOT NULL DEFAULT 0,
            PRIMARY KEY (event_id, player_id),
            FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
            FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE CASCADE
          )
        `);
        await database.exec(`
          INSERT INTO event_attendees (event_id, player_id, minutes_retard)
          SELECT event_id, player_id, minutes_retard FROM event_attendees_old
        `);
        await database.exec("DROP TABLE event_attendees_old");
        await database.exec("COMMIT");
        console.log("Migration: Completed rebuilding event_attendees.");
      } catch (err) {
        await database.exec("ROLLBACK");
        throw err;
      } finally {
        await database.exec("PRAGMA foreign_keys = ON");
      }
    }
  } catch (e) {
    console.error("Migration event_attendees table failed:", e);
  }

  // Migration: Rebuild matches and match_penalties if referencing events_old
  try {
    const fkList = await database.all("PRAGMA foreign_key_list(matches)");
    const hasEventsOldFk = fkList.some(fk => fk.table === 'events_old');
    if (hasEventsOldFk) {
      console.log("Migration: Rebuilding matches and match_penalties to point to events instead of events_old...");
      await database.exec("PRAGMA foreign_keys = OFF");
      try {
        await database.exec("BEGIN TRANSACTION");
        await database.exec("ALTER TABLE match_penalties RENAME TO match_penalties_old");
        await database.exec("ALTER TABLE matches RENAME TO matches_old");
        await database.exec(`
          CREATE TABLE matches (
            id TEXT PRIMARY KEY,
            event_id TEXT NOT NULL,
            team_id TEXT NOT NULL,
            opponent TEXT NOT NULL,
            score_us INTEGER NOT NULL DEFAULT 0,
            score_opponent INTEGER NOT NULL DEFAULT 0,
            half_time_duration INTEGER NOT NULL DEFAULT 15,
            pause_duration INTEGER NOT NULL DEFAULT 5,
            is_deleted INTEGER NOT NULL DEFAULT 0,
            FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
            FOREIGN KEY (team_id) REFERENCES teams(id_equipe) ON DELETE CASCADE
          )
        `);
        
        const oldMatchesHasIsDeleted = await columnExists(database, "matches_old", "is_deleted");
        if (oldMatchesHasIsDeleted) {
          await database.exec(`
            INSERT INTO matches (
              id, event_id, team_id, opponent, score_us, score_opponent, 
              half_time_duration, pause_duration, is_deleted
            )
            SELECT 
              id, event_id, team_id, opponent, score_us, score_opponent, 
              half_time_duration, pause_duration, is_deleted
            FROM matches_old
          `);
        } else {
          await database.exec(`
            INSERT INTO matches (
              id, event_id, team_id, opponent, score_us, score_opponent, 
              half_time_duration, pause_duration, is_deleted
            )
            SELECT 
              id, event_id, team_id, opponent, score_us, score_opponent, 
              half_time_duration, pause_duration, 0
            FROM matches_old
          `);
        }

        await database.exec(`
          CREATE TABLE match_penalties (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            match_id TEXT NOT NULL,
            player_id TEXT NOT NULL,
            penalty TEXT NOT NULL,
            FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE,
            FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE CASCADE
          )
        `);
        await database.exec(`
          INSERT INTO match_penalties (id, match_id, player_id, penalty)
          SELECT id, match_id, player_id, penalty FROM match_penalties_old
        `);
        await database.exec("DROP TABLE match_penalties_old");
        await database.exec("DROP TABLE matches_old");
        await database.exec("COMMIT");
        console.log("Migration: Completed rebuilding matches and match_penalties.");
      } catch (err) {
        await database.exec("ROLLBACK");
        throw err;
      } finally {
        await database.exec("PRAGMA foreign_keys = ON");
      }
    }
  } catch (e) {
    console.error("Migration matches table failed:", e);
  }

  // Migration: Add is_deleted to matches if not present
  try {
    const tableInfo = await database.all("PRAGMA table_info(matches)");
    const hasIsDeleted = tableInfo.some(col => col.name === 'is_deleted');
    if (!hasIsDeleted) {
      await database.exec("ALTER TABLE matches ADD COLUMN is_deleted INTEGER NOT NULL DEFAULT 0");
      console.log("Migration: Column is_deleted added successfully to matches table.");
    }
  } catch (e) {
    console.error("Migration matches table failed:", e);
  }

  // Migration : suppression de password_plain (finding securite #3).
  // AVANT : le mot de passe en clair etait stocke a cote du hash bcrypt -- le hash
  // ne servait a rien puisque le clair etait lisible juste a cote.
  // PROBLEME : toute fuite de la base (export, acces disque) livrait tous les mots
  // de passe directement reutilisables, sans meme avoir besoin de casser un hash.
  // SOLUTION : la colonne est supprimee. La fonctionnalite "voir le mdp d'un
  // utilisateur" est remplacee par une reinitialisation (l'admin genere un mot de
  // passe temporaire visible une seule fois, cf. POST /api/auth/users/:id/reset-password
  // dans index.js) -- l'utilisateur le change ensuite, et personne ne le revoit.
  try {
    const usersInfoForDrop = await database.all("PRAGMA table_info(users)");
    if (usersInfoForDrop.some(col => col.name === 'password_plain')) {
      await database.exec("ALTER TABLE users DROP COLUMN password_plain");
      console.log('Migration: Column password_plain supprimee (finding securite #3).');
    }
  } catch (e) {
    // SQLite < 3.35 ne supporte pas DROP COLUMN : la colonne reste presente mais
    // n'est plus jamais lue ni ecrite par le code -- inoffensive, juste inutilisee.
    console.warn('Migration password_plain DROP COLUMN non supportee par cette version de SQLite (colonne laissee inerte, plus jamais utilisee) :', e.message);
  }

  // Migration : ajout de must_change_password (accompagne la suppression de
  // password_plain). Pose a 1 quand un mot de passe temporaire vient d'etre
  // genere par un admin -- le front peut alors inviter l'utilisateur a le changer.
  try {
    const usersInfoForFlag = await database.all("PRAGMA table_info(users)");
    if (!usersInfoForFlag.some(col => col.name === 'must_change_password')) {
      await database.exec("ALTER TABLE users ADD COLUMN must_change_password INTEGER NOT NULL DEFAULT 0");
      console.log("Migration: Column must_change_password added successfully to users table.");
    }
  } catch (e) {
    console.error("Migration users table must_change_password column failed:", e);
  }

  // Migration (19/07/2026) : ajout de token_version, pour pouvoir revoquer les
  // tokens JWT deja emis quand un mot de passe change (idee de Lucas). Incremente
  // a chaque changement/reset de mot de passe (voir index.js) ; embarque dans le
  // JWT a la connexion ; verifie a chaque requete authentifiee -- si le token
  // porte une version differente de celle en base, la session est consideree
  // invalide et une reconnexion est exigee.
  try {
    const usersInfoForTokenVersion = await database.all("PRAGMA table_info(users)");
    if (!usersInfoForTokenVersion.some(col => col.name === 'token_version')) {
      await database.exec("ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 0");
      console.log("Migration: Column token_version added successfully to users table.");
    }
  } catch (e) {
    console.error("Migration users table token_version column failed:", e);
  }

  // Migration: Add is_super_admin to users if not present.
  // Distingue Kaelig (super-admin : voit/modifie TOUS les mots de passe, y compris
  // ceux des autres admins) des admins ordinaires (voient/modifient les mdp des
  // joueurs, jamais ceux des autres comptes admin/super-admin).
  try {
    const usersInfo = await database.all("PRAGMA table_info(users)");
    const hasSuperAdmin = usersInfo.some(col => col.name === 'is_super_admin');
    if (!hasSuperAdmin) {
      await database.exec("ALTER TABLE users ADD COLUMN is_super_admin INTEGER NOT NULL DEFAULT 0");
      console.log("Migration: Column is_super_admin added successfully to users table.");
    }
  } catch (e) {
    console.error("Migration users table is_super_admin column failed:", e);
  }

  // Migration: Add password_compliant to users if not present
  try {
    const usersInfo = await database.all("PRAGMA table_info(users)");
    if (!usersInfo.some(col => col.name === 'password_compliant')) {
      await database.exec("ALTER TABLE users ADD COLUMN password_compliant INTEGER NOT NULL DEFAULT 0");
      console.log("Migration: Column password_compliant added successfully to users table.");
    }
  } catch (e) {
    console.error("Migration users table password_compliant column failed:", e);
  }

  // Guarantee that Kaëlig and Lucas always have super-admin rights when existing in db
  try {
    await database.run("UPDATE users SET is_super_admin = 1 WHERE LOWER(username) IN ('kaëlig', 'kaelig', 'lucas') OR player_id IN ('003', '022')");
  } catch (e) {}

  // Migration: Add departure_time to event_attendees if not present
  try {
    const tableInfo = await database.all("PRAGMA table_info(event_attendees)");
    const hasDepartureTime = tableInfo.some(col => col.name === 'departure_time');
    if (!hasDepartureTime) {
      await database.exec("ALTER TABLE event_attendees ADD COLUMN departure_time TEXT");
      console.log("Migration: Column departure_time added successfully to event_attendees table.");
    }
  } catch (e) {
    console.error("Migration event_attendees departure_time column failed:", e);
  }

  // Migration: Add scope and team_id to events if not present
  try {
    const tableInfo = await database.all("PRAGMA table_info(events)");
    const hasScope = tableInfo.some(col => col.name === 'scope');
    if (!hasScope) {
      await database.exec("ALTER TABLE events ADD COLUMN scope TEXT NOT NULL DEFAULT 'club'");
      console.log("Migration: Column scope added successfully to events table.");
    }
    const hasTeamId = tableInfo.some(col => col.name === 'team_id');
    if (!hasTeamId) {
      await database.exec("ALTER TABLE events ADD COLUMN team_id TEXT");
      console.log("Migration: Column team_id added successfully to events table.");
    }
  } catch (e) {
    console.error("Migration events table new columns failed:", e);
  }

  // Migration: Add is_canceled to events if not present
  try {
    const tableInfo = await database.all("PRAGMA table_info(events)");
    const hasIsCanceled = tableInfo.some(col => col.name === 'is_canceled');
    if (!hasIsCanceled) {
      await database.exec("ALTER TABLE events ADD COLUMN is_canceled INTEGER NOT NULL DEFAULT 0");
      console.log("Migration: Column is_canceled added successfully to events table.");
    }
  } catch (e) {
    console.error("Migration events table is_canceled column failed:", e);
  }

  // Migration: Add attendance to event_attendees if not present
  try {
    const tableInfo = await database.all("PRAGMA table_info(event_attendees)");
    const hasAttendance = tableInfo.some(col => col.name === 'attendance');
    if (!hasAttendance) {
      await database.exec("ALTER TABLE event_attendees ADD COLUMN attendance TEXT NOT NULL DEFAULT 'present'");
      console.log("Migration: Column attendance added successfully to event_attendees table.");
    }
  } catch (e) {
    console.error("Migration event_attendees table attendance column failed:", e);
  }

  // Migration: Add notification preferences to users if not present
  try {
    const tableInfo = await database.all("PRAGMA table_info(users)");
    const hasNotifBrowser = tableInfo.some(col => col.name === 'notif_browser');
    if (!hasNotifBrowser) {
      await database.exec("ALTER TABLE users ADD COLUMN notif_browser INTEGER DEFAULT 1");
      console.log("Migration: Column notif_browser added successfully to users table.");
    }
    const hasNotifReminderHours = tableInfo.some(col => col.name === 'notif_reminder_hours');
    if (!hasNotifReminderHours) {
      await database.exec("ALTER TABLE users ADD COLUMN notif_reminder_hours INTEGER DEFAULT 24");
      console.log("Migration: Column notif_reminder_hours added successfully to users table.");
    }
    const hasNotifCancel = tableInfo.some(col => col.name === 'notif_cancel');
    if (!hasNotifCancel) {
      await database.exec("ALTER TABLE users ADD COLUMN notif_cancel INTEGER DEFAULT 1");
      console.log("Migration: Column notif_cancel added successfully to users table.");
    }
    const hasNotifReminder = tableInfo.some(col => col.name === 'notif_reminder');
    if (!hasNotifReminder) {
      await database.exec("ALTER TABLE users ADD COLUMN notif_reminder INTEGER DEFAULT 1");
      console.log("Migration: Column notif_reminder added successfully to users table.");
    }
    const hasNotifReminderTime = tableInfo.some(col => col.name === 'notif_reminder_time');
    if (!hasNotifReminderTime) {
      await database.exec("ALTER TABLE users ADD COLUMN notif_reminder_time TEXT DEFAULT NULL");
      console.log("Migration: Column notif_reminder_time added successfully to users table.");
    }
    const hasNotifCancelIfResponded = tableInfo.some(col => col.name === 'notif_cancel_if_responded');
    if (!hasNotifCancelIfResponded) {
      await database.exec("ALTER TABLE users ADD COLUMN notif_cancel_if_responded INTEGER DEFAULT 1");
      console.log("Migration: Column notif_cancel_if_responded added successfully to users table.");
    }
    const hasNotifVideo = tableInfo.some(col => col.name === 'notif_video');
    if (!hasNotifVideo) {
      await database.exec("ALTER TABLE users ADD COLUMN notif_video INTEGER DEFAULT 1");
      console.log("Migration: Column notif_video added successfully to users table.");
    }
    const hasIsLocked = tableInfo.some(col => col.name === 'is_locked');
    if (!hasIsLocked) {
      await database.exec("ALTER TABLE users ADD COLUMN is_locked INTEGER NOT NULL DEFAULT 0");
      console.log("Migration: Column is_locked added successfully to users table.");
    }
    const hasFailedAttemptsDay = tableInfo.some(col => col.name === 'failed_attempts_day');
    if (!hasFailedAttemptsDay) {
      await database.exec("ALTER TABLE users ADD COLUMN failed_attempts_day INTEGER NOT NULL DEFAULT 0");
      console.log("Migration: Column failed_attempts_day added successfully to users table.");
    }
    const hasLastFailedDay = tableInfo.some(col => col.name === 'last_failed_day');
    if (!hasLastFailedDay) {
      await database.exec("ALTER TABLE users ADD COLUMN last_failed_day TEXT DEFAULT NULL");
      console.log("Migration: Column last_failed_day added successfully to users table.");
    }
  } catch (e) {
    console.error("Migration users table notifications and security columns failed:", e);
  }

  // Migration: Add training_teams to events if not present
  try {
    const eventsInfo = await database.all("PRAGMA table_info(events)");
    const hasTrainingTeams = eventsInfo.some(col => col.name === 'training_teams');
    if (!hasTrainingTeams) {
      await database.exec("ALTER TABLE events ADD COLUMN training_teams TEXT DEFAULT NULL");
      console.log("Migration: Column training_teams added successfully to events table.");
    }
  } catch (e) {
    console.error("Migration events table training_teams column failed:", e);
  }

  // Migration: Add creator_id, visibility_type, visibility_user_ids, series_id to events if not present
  try {
    const eventsInfo = await database.all("PRAGMA table_info(events)");
    const hasCreatorId = eventsInfo.some(col => col.name === 'creator_id');
    if (!hasCreatorId) {
      await database.exec("ALTER TABLE events ADD COLUMN creator_id TEXT DEFAULT NULL");
      console.log("Migration: Column creator_id added successfully to events table.");
    }
    const hasVisibilityType = eventsInfo.some(col => col.name === 'visibility_type');
    if (!hasVisibilityType) {
      await database.exec("ALTER TABLE events ADD COLUMN visibility_type TEXT NOT NULL DEFAULT 'club'");
      console.log("Migration: Column visibility_type added successfully to events table.");
    }
    const hasVisibilityUserIds = eventsInfo.some(col => col.name === 'visibility_user_ids');
    if (!hasVisibilityUserIds) {
      await database.exec("ALTER TABLE events ADD COLUMN visibility_user_ids TEXT DEFAULT NULL");
      console.log("Migration: Column visibility_user_ids added successfully to events table.");
    }
    const hasSeriesId = eventsInfo.some(col => col.name === 'series_id');
    if (!hasSeriesId) {
      await database.exec("ALTER TABLE events ADD COLUMN series_id TEXT DEFAULT NULL");
      console.log("Migration: Column series_id added successfully to events table.");
    }
    const hasGuestPlayers = eventsInfo.some(col => col.name === 'guest_players');
    if (!hasGuestPlayers) {
      await database.exec("ALTER TABLE events ADD COLUMN guest_players TEXT DEFAULT NULL");
      console.log("Migration: Column guest_players added successfully to events table.");
    }
    const hasEffortDuration = eventsInfo.some(col => col.name === 'effort_duration');
    if (!hasEffortDuration) {
      await database.exec("ALTER TABLE events ADD COLUMN effort_duration INTEGER DEFAULT NULL");
      console.log("Migration: Column effort_duration added successfully to events table.");
    }
    
    const hasVideoCategory = eventsInfo.some(col => col.name === 'video_category');
    if (!hasVideoCategory) {
      await database.exec("ALTER TABLE events ADD COLUMN video_category TEXT DEFAULT NULL");
      console.log("Migration: Column video_category added successfully to events table.");
    }

    const hasVideoVisType = eventsInfo.some(col => col.name === 'video_visibility_type');
    if (!hasVideoVisType) {
      await database.exec("ALTER TABLE events ADD COLUMN video_visibility_type TEXT DEFAULT NULL");
      console.log("Migration: Column video_visibility_type added successfully to events table.");
    }
    const hasVideoTeamId = eventsInfo.some(col => col.name === 'video_team_id');
    if (!hasVideoTeamId) {
      await database.exec("ALTER TABLE events ADD COLUMN video_team_id TEXT DEFAULT NULL");
      console.log("Migration: Column video_team_id added successfully to events table.");
    }
    const hasVideoUserIds = eventsInfo.some(col => col.name === 'video_user_ids');
    if (!hasVideoUserIds) {
      await database.exec("ALTER TABLE events ADD COLUMN video_user_ids TEXT DEFAULT NULL");
      console.log("Migration: Column video_user_ids added successfully to events table.");
    }
    const hasLieuLink = eventsInfo.some(col => col.name === 'lieu_link');
    if (!hasLieuLink) {
      await database.exec("ALTER TABLE events ADD COLUMN lieu_link TEXT DEFAULT NULL");
      console.log("Migration: Column lieu_link added successfully to events table.");
    }
    const hasAllowTeamGeneration = eventsInfo.some(col => col.name === 'allow_team_generation');
    if (!hasAllowTeamGeneration) {
      await database.exec("ALTER TABLE events ADD COLUMN allow_team_generation INTEGER NOT NULL DEFAULT 1");
      await database.exec(`
        UPDATE events
        SET allow_team_generation = 0
        WHERE id IN (
          SELECT DISTINCT entity_id FROM audit_logs
          WHERE entity_type = 'event' AND new_value LIKE '%"allowTeamGeneration":false%'
        )
      `);
      console.log("Migration: Column allow_team_generation added successfully to events table.");
    }
  } catch (e) {
    console.error("Migration events table new properties failed:", e);
  }

  // Migration: Add note to players if not present
  // Note de niveau sur 20, alimentee par l'import Excel (Parametres > Importer les notes).
  // REAL et non INTEGER : les notes acceptent une decimale (14.5).
  // Pas de DEFAULT : NULL signifie "pas encore notee", ce que le front distingue
  // d'une vraie note pour retomber sur la moyenne de l'equipe du joueur.
  try {
    const playersInfo = await database.all("PRAGMA table_info(players)");
    const hasNote = playersInfo.some(col => col.name === 'note');
    if (!hasNote) {
      await database.exec("ALTER TABLE players ADD COLUMN note REAL");
      console.log("Migration: Column note added successfully to players table.");
    }
  } catch (e) {
    console.error("Migration players table note column failed:", e);
  }

  try {
    const playersInfo = await database.all("PRAGMA table_info(players)");
    const hasPostesCompetition = playersInfo.some(col => col.name === 'postes_competition');
    if (!hasPostesCompetition) {
      await database.exec("ALTER TABLE players ADD COLUMN postes_competition TEXT");
      console.log("Migration: Column postes_competition added successfully to players table.");
    }
    const hasPostesSouhaites = playersInfo.some(col => col.name === 'postes_souhaites');
    if (!hasPostesSouhaites) {
      await database.exec("ALTER TABLE players ADD COLUMN postes_souhaites TEXT");
      console.log("Migration: Column postes_souhaites added successfully to players table.");
    }
  } catch (e) {
    console.error("Migration players table postes columns failed:", e);
  }

  // Migration: Add teams_locked to events if not present
  try {
    const eventsInfo = await database.all("PRAGMA table_info(events)");
    const hasTeamsLocked = eventsInfo.some(col => col.name === 'teams_locked');
    if (!hasTeamsLocked) {
      await database.exec("ALTER TABLE events ADD COLUMN teams_locked INTEGER NOT NULL DEFAULT 0");
      console.log("Migration: Column teams_locked added successfully to events table.");
    }
  } catch (e) {
    console.error("Migration events table teams_locked column failed:", e);
  }

  // Migration: Add deleted_at to events, players, teams, and matches if not present
  try {
    for (const tableName of ['events', 'players', 'teams', 'matches']) {
      const tableInfo = await database.all(`PRAGMA table_info(${tableName})`);
      if (tableInfo && !tableInfo.some(col => col.name === 'deleted_at')) {
        await database.exec(`ALTER TABLE ${tableName} ADD COLUMN deleted_at DATETIME DEFAULT NULL`);
        console.log(`Migration: Column deleted_at added successfully to ${tableName} table.`);
      }
    }
  } catch (e) {
    console.error("Migration deleted_at column failed:", e);
  }

  // 10. Audit Logs Table
  await database.exec(`
    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      timestamp TEXT DEFAULT CURRENT_TIMESTAMP,
      user_id TEXT,
      username TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      old_value TEXT,
      new_value TEXT,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
    )
  `);

  // Create default admin user if no users exist or update old admin account
  const existingAdmin = await database.get("SELECT * FROM users WHERE username = 'admin'");
  if (existingAdmin) {
    await database.run("DELETE FROM users WHERE username = 'admin'");
  }

  // Bootstrap unique du compte Kaëlig. Ce bloc ne s'exécute qu'une seule fois : au
  // tout premier démarrage sans compte `kaëlig` en base. Une fois créé, ce compte
  // n'est plus JAMAIS touché par `initDb()` — fini la réécriture silencieuse du
  // mot de passe (et du rôle/de la fiche joueur liée) à chaque redémarrage ou
  // déploiement. Modifier ce compte ensuite passe uniquement par l'interface
  // (changement de mot de passe, gestion des comptes admin).
  const kaeligUsername = 'kaëlig'.normalize('NFC').toLowerCase();
  const kaeligAdmin = await database.get("SELECT * FROM users WHERE username = ?", [kaeligUsername]);
  if (!kaeligAdmin) {
    const adminId = 'u_admin_' + Date.now();
    // Mot de passe initial via variable d'environnement de preference (jamais en
    // dur en prod). Le litteral de secours ne sert que si la variable est absente
    // ET seulement pour cette toute premiere creation -- il ne sera plus jamais
    // reecrit ensuite, contrairement a l'ancien comportement.
    const usingFallback = !process.env.ADMIN_INITIAL_PASSWORD;
    const initialPassword = process.env.ADMIN_INITIAL_PASSWORD || 'xxxxxx';
    if (usingFallback) {
      console.warn('ADMIN_INITIAL_PASSWORD non definie : mot de passe de secours "xxxxxx" utilise pour la creation initiale du compte kaelig. A CHANGER IMMEDIATEMENT depuis l\'interface : desormais, plus rien ne le reecrira automatiquement.');
    }
    const passwordHash = await bcrypt.hash(initialPassword, 10);
    // must_change_password force a 1 si le mdp de secours a ete utilise, pour que
    // l'interface invite Kaelig a le changer des sa premiere connexion. Le mot de
    // passe n'est plus jamais stocke en clair (cf. suppression de password_plain).
    await database.run(`
      INSERT INTO users (id, username, password_hash, role, player_id, is_super_admin, must_change_password)
      VALUES (?, ?, ?, ?, '003', 1, ?)
    `, [adminId, kaeligUsername, passwordHash, 'admin', usingFallback ? 1 : 0]);
    console.log(`Default admin account created: ${kaeligUsername} (super-admin)${usingFallback ? ' -- mot de passe de secours utilise, a changer immediatement' : ''}.`);
  }

  // 11. Settings Table (General configurations like VAPID keys)
  await database.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    )
  `);

  // 12. Push Subscriptions Table
  await database.exec(`
    CREATE TABLE IF NOT EXISTS push_subscriptions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL,
      endpoint TEXT UNIQUE NOT NULL,
      p256dh TEXT NOT NULL,
      auth TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  // 13. Connection Metrics Table (Traffic & Peak concurrency history)
  await database.exec(`
    CREATE TABLE IF NOT EXISTS connection_metrics (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      timestamp TEXT NOT NULL,
      total_online INTEGER NOT NULL,
      authenticated_count INTEGER NOT NULL,
      anonymous_count INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_connection_metrics_timestamp ON connection_metrics(timestamp);
  `);

  // 12b. Carnet d'entraînement 3D (entrées des joueurs/coachs + ordre des faces par équipe)
  await database.exec(`
    CREATE TABLE IF NOT EXISTS training_notebook_entries (
      id TEXT PRIMARY KEY,
      player_id TEXT NOT NULL,
      team_id TEXT,
      date TEXT NOT NULL,
      activity TEXT NOT NULL,
      duration INTEGER NOT NULL,
      intensity INTEGER NOT NULL DEFAULT 5,
      comment TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_training_notebook_player ON training_notebook_entries(player_id, date DESC);

    CREATE TABLE IF NOT EXISTS team_face_orders (
      team_id TEXT PRIMARY KEY,
      player_ids_json TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );
  `);

  // 12c. Multi-clubs, accès extérieurs et groupes transverses (ex: Équipe de France)
  await database.exec(`
    CREATE TABLE IF NOT EXISTS clubs (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      slug TEXT UNIQUE NOT NULL,
      description TEXT,
      color TEXT NOT NULL DEFAULT '#3b82f6',
      created_by TEXT,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS club_memberships (
      club_id TEXT NOT NULL,
      player_id TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'player', -- 'admin' | 'coach' | 'player' | 'guest'
      created_at INTEGER NOT NULL,
      PRIMARY KEY (club_id, player_id),
      FOREIGN KEY (club_id) REFERENCES clubs(id) ON DELETE CASCADE,
      FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS event_access_requests (
      id TEXT PRIMARY KEY,
      club_id TEXT NOT NULL,
      event_id TEXT, -- NULL = demande d'accès général aux séances du club, sinon séance précise
      player_id TEXT NOT NULL,
      message TEXT,
      status TEXT NOT NULL DEFAULT 'pending', -- 'pending' | 'approved' | 'rejected'
      reviewed_by TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      FOREIGN KEY (club_id) REFERENCES clubs(id) ON DELETE CASCADE,
      FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_access_req_club ON event_access_requests(club_id, status);
    CREATE INDEX IF NOT EXISTS idx_access_req_player ON event_access_requests(player_id);

    CREATE TABLE IF NOT EXISTS transversal_groups (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'national_team', -- 'national_team' | 'selection' | 'custom'
      description TEXT,
      color TEXT NOT NULL DEFAULT '#f59e0b',
      created_by TEXT,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS transversal_group_members (
      group_id TEXT NOT NULL,
      player_id TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'player', -- 'coach' | 'player'
      share_with_coaches INTEGER NOT NULL DEFAULT 1,
      share_with_players INTEGER NOT NULL DEFAULT 0,
      share_comments INTEGER NOT NULL DEFAULT 1,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (group_id, player_id),
      FOREIGN KEY (group_id) REFERENCES transversal_groups(id) ON DELETE CASCADE,
      FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE CASCADE
    );
  `);

  // Colonnes multi-club & ouverture aux extérieurs sur players, teams et events (migrations non destructives)
  if (!(await columnExists(database, 'players', 'primary_club_id'))) {
    await database.exec(`ALTER TABLE players ADD COLUMN primary_club_id TEXT DEFAULT 'club_lagny'`);
  }
  if (!(await columnExists(database, 'teams', 'club_id'))) {
    await database.exec(`ALTER TABLE teams ADD COLUMN club_id TEXT DEFAULT 'club_lagny'`);
  }
  if (!(await columnExists(database, 'events', 'club_id'))) {
    await database.exec(`ALTER TABLE events ADD COLUMN club_id TEXT DEFAULT 'club_lagny'`);
  }
  if (!(await columnExists(database, 'events', 'group_id'))) {
    await database.exec(`ALTER TABLE events ADD COLUMN group_id TEXT`);
  }
  if (!(await columnExists(database, 'events', 'open_to_guests'))) {
    await database.exec(`ALTER TABLE events ADD COLUMN open_to_guests INTEGER NOT NULL DEFAULT 0`);
  }
  if (!(await columnExists(database, 'events', 'guest_capacity'))) {
    await database.exec(`ALTER TABLE events ADD COLUMN guest_capacity INTEGER`);
  }

  // Initialiser le club par défaut "Lagny" si aucun club n'existe encore
  const existingClubsCount = await database.get('SELECT COUNT(*) as c FROM clubs');
  if (!existingClubsCount || existingClubsCount.c === 0) {
    const nowTs = Date.now();
    await database.run(
      `INSERT INTO clubs (id, name, slug, description, color, created_by, created_at)
       VALUES ('club_lagny', 'Lagny', 'lagny', 'Club historique Lagny Hockey Subaquatique', '#3b82f6', 'system', ?)`,
      [nowTs]
    );
    await database.run(`UPDATE players SET primary_club_id = 'club_lagny' WHERE primary_club_id IS NULL OR primary_club_id = ''`);
    await database.run(`UPDATE teams SET club_id = 'club_lagny' WHERE club_id IS NULL OR club_id = ''`);
    await database.run(`UPDATE events SET club_id = 'club_lagny' WHERE club_id IS NULL OR club_id = ''`);

    // Rattacher tous les joueurs existants à Lagny (en conservant le rôle admin pour les comptes admin existants)
    const allExistingPlayers = await database.all('SELECT id FROM players WHERE is_deleted = 0');
    const adminPlayerRows = await database.all("SELECT player_id FROM users WHERE role = 'admin' AND player_id IS NOT NULL");
    const adminPlayerSet = new Set(adminPlayerRows.map(r => r.player_id));
    for (const p of allExistingPlayers) {
      const memberRole = adminPlayerSet.has(p.id) ? 'admin' : 'player';
      await database.run(
        `INSERT OR IGNORE INTO club_memberships (club_id, player_id, role, created_at) VALUES ('club_lagny', ?, ?, ?)`,
        [p.id, memberRole, nowTs]
      );
    }
  }

  // Generate VAPID keys if they don't exist
  let publicKeyRow = await database.get("SELECT value FROM settings WHERE key = 'vapid_public_key'");
  let privateKeyRow = await database.get("SELECT value FROM settings WHERE key = 'vapid_private_key'");

  if (!publicKeyRow || !privateKeyRow) {
    const keys = webpush.generateVAPIDKeys();
    await database.run("INSERT OR REPLACE INTO settings (key, value) VALUES ('vapid_public_key', ?)", [keys.publicKey]);
    await database.run("INSERT OR REPLACE INTO settings (key, value) VALUES ('vapid_private_key', ?)", [keys.privateKey]);
    console.log("VAPID Keys generated and stored persistently in settings table.");
  }

  // 13. Synchronisation automatique des comptes pour tous les joueurs existants sans compte
  await syncMissingPlayerAccounts(database);

  console.log('Database initialized successfully.');
}

export async function syncMissingPlayerAccounts(database) {
  const players = await database.all("SELECT id, first_name, last_name FROM players WHERE is_deleted = 0 ORDER BY first_name ASC");
  const existingUsers = await database.all("SELECT id, player_id, username FROM users");
  const linkedPlayerIds = new Set(existingUsers.map(u => u.player_id).filter(Boolean));
  const usedUsernames = new Set(existingUsers.map(u => u.username.toLowerCase()));

  const sanitize = (str) => (str || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "");

  const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const created = [];

  for (const p of players) {
    if (linkedPlayerIds.has(p.id)) continue;

    const baseFirst = sanitize(p.first_name) || "joueur";
    const baseLast = sanitize(p.last_name);

    let candidate = baseFirst;
    if (usedUsernames.has(candidate) && baseLast) {
      candidate = baseFirst + baseLast[0];
    }
    if (usedUsernames.has(candidate) && baseLast) {
      candidate = baseFirst + baseLast;
    }
    let suffix = 1;
    let finalUsername = candidate;
    while (usedUsernames.has(finalUsername)) {
      suffix++;
      finalUsername = candidate + suffix;
    }

    usedUsernames.add(finalUsername);

    // Générer un mot de passe temporaire aléatoire
    let tempPassword = '';
    for (let i = 0; i < 10; i++) {
      tempPassword += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
    }
    const hash = await bcrypt.hash(tempPassword, 10);
    const newUserId = 'u_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6);

    await database.run(`
      INSERT INTO users (id, player_id, username, password_hash, role, must_change_password)
      VALUES (?, ?, ?, ?, 'player', 1)
    `, [newUserId, p.id, finalUsername, hash]);

    created.push({ id: newUserId, playerId: p.id, username: finalUsername, name: `${p.first_name} ${p.last_name || ''}`.trim() });
  }

  if (created.length > 0) {
    console.log(`[Account Sync] ${created.length} comptes utilisateurs créés automatiquement pour les joueurs existants.`);
  }
  return created;
}
