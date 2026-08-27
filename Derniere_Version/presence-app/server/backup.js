import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const dbPath = path.join(__dirname, 'database.db');
const backupDir = path.join(__dirname, 'backups');

export async function performBackup() {
  try {
    // Ensure backup directory exists
    await fs.mkdir(backupDir, { recursive: true });

    const now = new Date();
    const isoString = now.toISOString().replace(/[:.]/g, '-'); // e.g. 2023-10-05T14-30-00-000Z
    
    // Create new backup file
    const backupFileName = `database-${isoString}.sqlite`;
    const backupFilePath = path.join(backupDir, backupFileName);
    
    // Copy the database file
    await fs.copyFile(dbPath, backupFilePath);
    console.log(`[Backup] Sauvegarde réussie : ${backupFileName}`);

    // Read all backups
    const files = await fs.readdir(backupDir);
    const backups = files.filter(f => f.startsWith('database-') && f.endsWith('.sqlite'))
                         .map(f => ({ name: f, path: path.join(backupDir, f), time: fs.stat(path.join(backupDir, f)).then(s => s.mtimeMs) }));
    
    // Wait for stat promises
    for (const b of backups) {
        b.time = await b.time;
    }
    
    // Sort by newest first
    backups.sort((a, b) => b.time - a.time);

    // Retention policy (Time Machine like)
    // 1. Keep all backups for the last 24 hours
    // 2. Keep 1 backup per day for the last 7 days
    // 3. Keep 1 backup per week for the last 4 weeks
    // 4. Keep 1 backup per month for older ones (up to a year, maybe max 12)

    const oneHour = 60 * 60 * 1000;
    const oneDay = 24 * oneHour;
    const oneWeek = 7 * oneDay;
    const oneMonth = 30 * oneDay;

    const toKeep = new Set();
    toKeep.add(backups[0].name); // Always keep the very latest

    const nowMs = now.getTime();
    
    // We will track what we've already kept in each bucket to avoid keeping duplicates
    const daysKept = new Set();
    const weeksKept = new Set();
    const monthsKept = new Set();

    for (const b of backups) {
      const age = nowMs - b.time;
      const bDate = new Date(b.time);
      const dayKey = `${bDate.getFullYear()}-${bDate.getMonth()}-${bDate.getDate()}`;
      
      // Calculate week key (year + week number)
      const firstDayOfYear = new Date(bDate.getFullYear(), 0, 1);
      const pastDaysOfYear = (bDate.getTime() - firstDayOfYear.getTime()) / 86400000;
      const weekNum = Math.ceil((pastDaysOfYear + firstDayOfYear.getDay() + 1) / 7);
      const weekKey = `${bDate.getFullYear()}-W${weekNum}`;
      
      const monthKey = `${bDate.getFullYear()}-${bDate.getMonth()}`;

      if (age < oneDay) {
        // Keep all backups in the last 24 hours
        toKeep.add(b.name);
      } else if (age < oneWeek) {
        // Keep 1 per day for the last 7 days
        if (!daysKept.has(dayKey)) {
          toKeep.add(b.name);
          daysKept.add(dayKey);
        }
      } else if (age < 4 * oneWeek) {
        // Keep 1 per week for the last 4 weeks
        if (!weeksKept.has(weekKey)) {
          toKeep.add(b.name);
          weeksKept.add(weekKey);
        }
      } else if (age < 12 * oneMonth) {
        // Keep 1 per month up to a year
        if (!monthsKept.has(monthKey)) {
          toKeep.add(b.name);
          monthsKept.add(monthKey);
        }
      }
      // Older than 1 year is discarded implicitly
    }

    // Delete backups not in toKeep
    let deletedCount = 0;
    for (const b of backups) {
      if (!toKeep.has(b.name)) {
        await fs.unlink(b.path);
        deletedCount++;
      }
    }
    
    if (deletedCount > 0) {
      console.log(`[Backup] Nettoyage : ${deletedCount} ancienne(s) sauvegarde(s) supprimée(s).`);
    }

  } catch (error) {
    console.error('[Backup] Erreur lors de la sauvegarde :', error);
  }
}
