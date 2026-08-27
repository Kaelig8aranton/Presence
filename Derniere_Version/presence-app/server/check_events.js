import sqlite3 from 'sqlite3';
import { open } from 'sqlite';

async function run() {
  const dbPath = './database.db';
  try {
    const db = await open({
      filename: dbPath,
      driver: sqlite3.Database
    });

    const events = await db.all("SELECT id, date, start_time, end_time, type, is_canceled, scope, team_id FROM events ORDER BY date DESC LIMIT 10");
    console.log("=== RECENT EVENTS IN DATABASE ===");
    console.log(events);

    await db.close();
  } catch (err) {
    console.error(err);
  }
}
run();
