import { promises as fs } from 'fs';

async function updateDbJs() {
  const file = '/Users/kaelig/Documents/Code/Presence/1/server/db.js';
  let content = await fs.readFile(file, 'utf8');
  
  const migrationToInsert = `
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
    }`;

  content = content.replace(
    /const hasVideoCategory = eventsInfo\.some\(col => col\.name === 'video_category'\);\s*if \(\!hasVideoCategory\) \{\s*await database\.exec\("ALTER TABLE events ADD COLUMN video_category TEXT DEFAULT NULL"\);\s*console\.log\("Migration: Column video_category added successfully to events table\."\);\s*\}/g,
    migrationToInsert
  );
  
  await fs.writeFile(file, content, 'utf8');
  console.log("Updated db.js");
}

updateDbJs();
