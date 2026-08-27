import sqlite3 from 'sqlite3';
import { open } from 'sqlite';

async function run() {
  const dbPath = './database.db';
  try {
    const db = await open({
      filename: dbPath,
      driver: sqlite3.Database
    });

    const users = await db.all("SELECT id, username, role, player_id FROM users");
    console.log("=== USERS IN DATABASE ===");
    console.log(users);

    const players = await db.all("SELECT id, first_name, last_name FROM players");
    console.log("=== PLAYERS IN DATABASE ===");
    console.log(players);

    await db.close();
  } catch (err) {
    console.error(err);
  }
}
run();
