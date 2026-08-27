export interface PlayerShortNameData {
  id: string;
  firstName: string;
  lastName?: string;
}

/**
 * Computes a map of player ID to unique short name.
 * Format: "Firstname" if no duplicate, otherwise "Firstname L." or "Firstname Las."
 * until it uniquely identifies the player.
 */
export function getPlayerShortNamesMap(players: PlayerShortNameData[]): Record<string, string> {
  const map: Record<string, string> = {};
  
  // Group players by lowercase first name
  const groups: Record<string, PlayerShortNameData[]> = {};
  players.forEach(p => {
    const fName = (p.firstName || '').trim();
    const key = fName.toLowerCase();
    if (!groups[key]) groups[key] = [];
    groups[key].push(p);
  });

  // For each group
  for (const group of Object.values(groups)) {
    if (group.length === 1) {
      const p = group[0];
      map[p.id] = (p.firstName || '').trim();
    } else {
      group.forEach(player => {
        const fName = (player.firstName || '').trim();
        const lName = (player.lastName || '').trim();
        
        if (!lName) {
          map[player.id] = fName;
          return;
        }

        let charsNeeded = 1;
        
        while (charsNeeded <= lName.length) {
          const prefix = lName.substring(0, charsNeeded).toLowerCase();
          
          let conflict = false;
          for (const other of group) {
            if (other.id === player.id) continue;
            const otherLName = (other.lastName || '').trim();
            const otherPrefix = otherLName.substring(0, charsNeeded).toLowerCase();
            if (prefix === otherPrefix) {
              conflict = true;
              break;
            }
          }
          
          if (!conflict) {
            break;
          }
          charsNeeded++;
        }
        
        const displayPrefix = lName.substring(0, charsNeeded);
        const hasDot = charsNeeded < lName.length;
        map[player.id] = `${fName} ${displayPrefix}${hasDot ? '.' : ''}`;
      });
    }
  }
  
  return map;
}
