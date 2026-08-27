const fs = require('fs');

let code = fs.readFileSync('src/pages/Settings.tsx', 'utf8');

// 1. Add imports
if (!code.includes('import { EventCard }')) {
  code = code.replace(
    "import { Login } from './Login';",
    "import { Login } from './Login';\nimport { EventCard } from '../components/EventCard';\nimport { EventDetailModal } from '../components/EventDetailModal';"
  );
}

// 2. Add extractEntityName utility right after imports
if (!code.includes('export const extractEntityNameFromLog')) {
  code = code.replace(
    "export const Settings",
    `export const extractEntityNameFromLog = (log: any, type: string) => {
  let val: any = null;
  try {
    val = JSON.parse(log.new_value || log.old_value || '{}');
  } catch(e) {}
  if (!val) return '';
  if (type === 'player') return \`\${val.firstName || ''} \${val.lastName || ''}\`.trim();
  if (type === 'team') return val.name || '';
  if (type === 'event') return \`\${val.type || 'Événement'} \${val.date || ''}\`.trim();
  if (type === 'match') return \`\${val.date || ''} vs \${val.opponent || ''}\`;
  return '';
};

export const Settings`
  );
}

// 3. Add state
if (!code.includes('const [selectedLogEvent')) {
  code = code.replace(
    "const [theme, setTheme]",
    "const [selectedLogEvent, setSelectedLogEvent] = useState<any>(null);\n  const [theme, setTheme]"
  );
}

// 4. Render Modal
if (!code.includes('selectedLogEvent &&')) {
  code = code.replace(
    "{/* Corbeille */}",
    "{selectedLogEvent && (\n        <EventDetailModal event={selectedLogEvent} onClose={() => setSelectedLogEvent(null)} onEdit={() => {}} />\n      )}\n\n      {/* Corbeille */}"
  );
}

// 5. Update the extraction logic for entityName in the map loop
const oldEntityLogic = `                let entityLabel = log.entity_type;
                let entityName = '';
                if (log.entity_type === 'player') {
                  entityLabel = 'Joueur';
                  const p = data.players.find(x => String(x.id) === String(log.entity_id));
                  if (p) entityName = \`\${p.firstName} \${p.lastName || ''}\`.trim();
                } else if (log.entity_type === 'team') {
                  entityLabel = 'Équipe';
                  const t = data.teams.find(x => String(x.id_equipe) === String(log.entity_id));
                  if (t) entityName = t.name;
                } else if (log.entity_type === 'event') {
                  entityLabel = isPresenceUpdate ? 'MAJ présence' : 'Événement';
                  const e = data.events.find(x => String(x.id) === String(log.entity_id));
                  if (e) entityName = \`\${e.type || 'Événement'} \${e.date || ''}\`.trim();
                } else if (log.entity_type === 'match') {
                  entityLabel = 'Match';
                  const m = data.matchs?.find(x => String(x.id) === String(log.entity_id));
                  if (m) entityName = \`\${m.date} vs \${m.opponent}\`;
                } else if (log.entity_type === 'all') {
                  entityLabel = 'Base de données';
                }

                if (!entityName && log.entity_id && log.entity_type !== 'all') {
                  entityName = \`ID: \${log.entity_id}\`;
                }`;

const newEntityLogic = `                let entityLabel = log.entity_type;
                let entityName = '';
                
                if (log.entity_type === 'player') {
                  entityLabel = 'Joueur';
                  const p = data.players.find(x => String(x.id) === String(log.entity_id));
                  if (p) entityName = \`\${p.firstName} \${p.lastName || ''}\`.trim();
                } else if (log.entity_type === 'team') {
                  entityLabel = 'Équipe';
                  const t = data.teams.find(x => String(x.id_equipe) === String(log.entity_id));
                  if (t) entityName = t.name;
                } else if (log.entity_type === 'event') {
                  entityLabel = isPresenceUpdate ? 'MAJ présence' : 'Événement';
                  const e = data.events.find(x => String(x.id) === String(log.entity_id));
                  if (e) entityName = \`\${e.type || 'Événement'} \${e.date || ''}\`.trim();
                } else if (log.entity_type === 'match') {
                  entityLabel = 'Match';
                  const m = data.matchs?.find(x => String(x.id) === String(log.entity_id));
                  if (m) entityName = \`\${m.date} vs \${m.opponent}\`;
                } else if (log.entity_type === 'all') {
                  entityLabel = 'Base de données';
                }

                if (!entityName) entityName = extractEntityNameFromLog(log, log.entity_type);

                if (!entityName && log.entity_id && log.entity_type !== 'all') {
                  entityName = \`ID: \${log.entity_id}\`;
                }`;
code = code.replace(oldEntityLogic, newEntityLogic);

// 6. fix the UPDATE empty string issue
if (!code.includes('if (oldStr === newStr) return;')) {
  code = code.replace(
    "oldStr = oldV ? JSON.stringify(oldV) : '';\n          newStr = newV ? JSON.stringify(newV) : '';\n        }",
    "oldStr = oldV ? JSON.stringify(oldV) : '';\n          newStr = newV ? JSON.stringify(newV) : '';\n        }\n\n        if (oldStr === newStr) return;"
  );
}

// 7. fix the CREATE table render
const createRegex = /if \\(log\\.action === 'CREATE' && newVal\\) \\{[\\s\\S]*?return \\([\\s\\S]*?<div>[\\s\\S]*?<span.*?Création :<\\/span>[\\s\\S]*?<\\/div>[\\s\\S]*?\\);\\n    \\}/;
code = code.replace(createRegex, `if (log.action === 'CREATE' && newVal) {
      if (log.entity_type === 'event') {
        return (
          <div>
            <span style={{ color: '#10b981', fontWeight: 'bold', display: 'block', marginBottom: '8px' }}>Création de l'événement :</span>
            <div onClick={() => setSelectedLogEvent(newVal)} style={{ cursor: 'pointer', maxWidth: '300px' }}>
              <EventCard event={newVal} viewMode="compact" onClick={() => setSelectedLogEvent(newVal)} />
            </div>
          </div>
        );
      }
      return <span style={{ color: '#10b981' }}>Création de : <b>{extractEntityNameFromLog(log, log.entity_type)}</b></span>;
    }`);

// 8. fix the DELETE log
const deleteRegex = /if \\(log\\.action === 'DELETE' && oldVal\\) \\{[\\s\\S]*?return <span style=\\{\\{ color: '#ef4444' \\}\\}>Suppression de : <b>\\{name\\}<\\/b><\\/span>;\\n    \\}/;
code = code.replace(deleteRegex, `if (log.action === 'DELETE' && oldVal) {
      if (log.entity_type === 'event') {
        return (
          <div>
            <span style={{ color: '#ef4444', fontWeight: 'bold', display: 'block', marginBottom: '8px' }}>Suppression de l'événement :</span>
            <div style={{ opacity: 0.7, maxWidth: '300px', pointerEvents: 'none' }}>
              <EventCard event={oldVal} viewMode="compact" onClick={() => {}} />
            </div>
          </div>
        );
      }
      return <span style={{ color: '#ef4444' }}>Suppression de : <b>{extractEntityNameFromLog(log, log.entity_type)}</b></span>;
    }`);

fs.writeFileSync('src/pages/Settings.tsx', code);
console.log('Update complete!');
