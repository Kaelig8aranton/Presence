import React, { useMemo, useState } from 'react';
import { useData } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';
import type { TeamData, TransversalGroup } from '../types';
import { TeamPrismNotebookModal, DashedCircleIcon } from './TeamPrismNotebookModal';
import { SlidersHorizontal, RotateCcw, Globe, Lock, Eye, EyeOff, Send } from 'lucide-react';

export interface TimelineSourceDescriptor {
  key: string;
  label: string;
  sublabel?: string;
  defaultClub: boolean;
  defaultHorsClub: boolean;
  badgeColor?: string;
}

export function buildTimelineSourceDescriptors(
  data: ReturnType<typeof useData>['data'],
  playerId: string
): { primaryClubId: string; primaryClubName: string; sources: TimelineSourceDescriptor[] } {
  const clubs = data.clubs || [];
  const me = data.players.find(p => p.id === playerId);
  const primaryClubId = me?.primaryClubId || 'club_lagny';
  const primaryClub = clubs.find(c => c.id === primaryClubId);
  const primaryClubName = primaryClub?.name || 'Lagny';

  const myTeams = data.teams.filter(
    t =>
      (t.clubId || 'club_lagny') === primaryClubId &&
      (t.players?.includes(playerId) || t.coaches?.includes(playerId))
  );

  const myGroups = (data.transversalGroups || []).filter(g =>
    g.members.some(m => m.playerId === playerId)
  );

  const otherClubs = clubs.filter(c => c.id !== primaryClubId);

  const sources: TimelineSourceDescriptor[] = [
    {
      key: `club_own:${primaryClubId}`,
      label: `Événements club ${primaryClubName}`,
      sublabel: 'Entraînements et compétitions de votre club',
      defaultClub: true,
      defaultHorsClub: false,
      badgeColor: primaryClub?.color || '#3b82f6'
    },
    {
      key: 'ind_self',
      label: 'Mes séances individuelles',
      sublabel: 'Vos propres séances hors club / carnet',
      defaultClub: false,
      defaultHorsClub: true,
      badgeColor: '#10b981'
    },
    ...myTeams.map(team => ({
      key: `ind_team:${team.id_equipe}`,
      label: `Séances individuelles — équipe ${team.name}`,
      sublabel: 'Séances hors club des membres de cette équipe',
      defaultClub: false,
      defaultHorsClub: true,
      badgeColor: '#60a5fa'
    })),
    {
      key: `ind_club:${primaryClubId}`,
      label: `Séances individuelles — tout le club ${primaryClubName}`,
      sublabel: 'Séances hors club visibles de tous les joueurs du club',
      defaultClub: false,
      defaultHorsClub: false,
      badgeColor: '#94a3b8'
    },
    ...myGroups.map(grp => ({
      key: `ind_group:${grp.id}`,
      label: `Séances individuelles — ${grp.name}`,
      sublabel: 'Séances des membres de votre groupe transverse',
      defaultClub: false,
      defaultHorsClub: false,
      badgeColor: grp.color || '#f59e0b'
    })),
    ...otherClubs.map(club => ({
      key: `club_open:${club.id}`,
      label: `Séances ouvertes — club ${club.name}`,
      sublabel: 'Entraînements ouverts aux extérieurs (ou accessibles sur invitation)',
      defaultClub: false,
      defaultHorsClub: false,
      badgeColor: club.color || '#10b981'
    }))
  ];

  return { primaryClubId, primaryClubName, sources };
}

export const TimelineDisplaySettings: React.FC = () => {
  const {
    data,
    timelineDisplayPrefs,
    setTimelineDisplayPrefs,
    resetTimelineDisplayPrefs,
    createAccessRequest,
    updateGroupSharing
  } = useData();
  const { user } = useAuth();

  const myPid = user?.playerId || '';
  const [requestClubId, setRequestClubId] = useState<string>('');
  const [requestMsg, setRequestMsg] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [prismGroup, setPrismGroup] = useState<TransversalGroup | null>(null);

  const { primaryClubId, sources } = useMemo(
    () => buildTimelineSourceDescriptors(data, myPid),
    [data, myPid]
  );

  const otherClubs = useMemo(
    () => (data.clubs || []).filter(c => c.id !== primaryClubId),
    [data.clubs, primaryClubId]
  );

  const myGroups = useMemo(
    () => (data.transversalGroups || []).filter(g => g.members.some(m => m.playerId === myPid) || user?.isSuperAdmin),
    [data.transversalGroups, myPid, user?.isSuperAdmin]
  );

  const getRule = (src: TimelineSourceDescriptor) => {
    const saved = timelineDisplayPrefs[src.key];
    return {
      club: saved ? saved.club : src.defaultClub,
      horsClub: saved ? saved.horsClub : src.defaultHorsClub
    };
  };

  const toggleRule = (src: TimelineSourceDescriptor, col: 'club' | 'horsClub') => {
    const cur = getRule(src);
    setTimelineDisplayPrefs(prev => ({
      ...prev,
      [src.key]: {
        club: col === 'club' ? !cur.club : cur.club,
        horsClub: col === 'horsClub' ? !cur.horsClub : cur.horsClub
      }
    }));
  };

  const showNotice = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(null), 3500);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <SlidersHorizontal size={20} style={{ color: '#f59e0b' }} />
          <div>
            <h3 style={{ margin: 0, fontSize: '1.1rem' }}>Réglage d'affichage des Timelines</h3>
            <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
              Choisissez précisément quels événements apparaissent dans votre Timeline Club et votre Timeline Hors Club.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            resetTimelineDisplayPrefs();
            showNotice('Réglages par défaut restaurés.');
          }}
          style={{
            padding: '6px 10px',
            borderRadius: '8px',
            fontSize: '0.78rem',
            fontWeight: 600,
            background: 'var(--list-bg)',
            border: '1px solid var(--surface-border)',
            color: 'var(--text-secondary)',
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '5px',
            margin: 0
          }}
        >
          <RotateCcw size={14} /> Par défaut
        </button>
      </div>

      {notice && (
        <div
          style={{
            padding: '9px 12px',
            borderRadius: '8px',
            background: 'rgba(16, 185, 129, 0.15)',
            border: '1px solid rgba(16, 185, 129, 0.35)',
            color: '#10b981',
            fontSize: '0.83rem',
            fontWeight: 600
          }}
        >
          {notice}
        </div>
      )}

      {/* Tableau à 3 colonnes : Événements | Club | Hors Club (adapté mobile sans scroll horizontal) */}
      <div
        onTouchStart={e => e.stopPropagation()}
        onTouchMove={e => e.stopPropagation()}
        onTouchEnd={e => e.stopPropagation()}
        style={{
          width: '100%',
          overflowX: 'hidden',
          borderRadius: '12px',
          border: '1px solid var(--surface-border)'
        }}
      >
        <table style={{ width: '100%', tableLayout: 'fixed', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
          <colgroup>
            <col style={{ width: 'auto' }} />
            <col style={{ width: '64px' }} />
            <col style={{ width: '74px' }} />
          </colgroup>
          <thead>
            <tr style={{ background: 'var(--list-bg)', borderBottom: '1px solid var(--surface-border)' }}>
              <th style={{ padding: '9px 10px', textAlign: 'left', color: 'var(--text-secondary)', fontWeight: 700 }}>
                Événements
              </th>
              <th style={{ padding: '9px 4px', textAlign: 'center', color: 'var(--primary-color)', fontWeight: 700, fontSize: '0.74rem', lineHeight: 1.2 }}>
                Club
              </th>
              <th style={{ padding: '9px 4px', textAlign: 'center', color: '#10b981', fontWeight: 700, fontSize: '0.74rem', lineHeight: 1.2 }}>
                Hors Club
              </th>
            </tr>
          </thead>
          <tbody>
            {sources.map((src, idx) => {
              const rule = getRule(src);
              return (
                <tr
                  key={src.key}
                  style={{
                    borderBottom: idx < sources.length - 1 ? '1px solid var(--surface-border)' : 'none',
                    background: idx % 2 === 0 ? 'transparent' : 'var(--hover-bg)'
                  }}
                >
                  <td style={{ padding: '9px 10px', wordBreak: 'break-word' }}>
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: '7px' }}>
                      <span
                        style={{
                          width: '8px',
                          height: '8px',
                          borderRadius: '50%',
                          background: src.badgeColor || '#3b82f6',
                          flexShrink: 0,
                          marginTop: '5px'
                        }}
                      />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 600, color: 'var(--text-primary)', lineHeight: 1.25 }}>{src.label}</div>
                        {src.sublabel && (
                          <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', lineHeight: 1.25, marginTop: '2px' }}>{src.sublabel}</div>
                        )}
                      </div>
                    </div>
                  </td>
                  <td style={{ padding: '8px 4px', textAlign: 'center' }}>
                    <input
                      type="checkbox"
                      checked={rule.club}
                      onChange={() => toggleRule(src, 'club')}
                      aria-label={`${src.label} dans Timeline Club`}
                      style={{ width: '18px', height: '18px', cursor: 'pointer', accentColor: 'var(--primary-color)', margin: 0 }}
                    />
                  </td>
                  <td style={{ padding: '8px 4px', textAlign: 'center' }}>
                    <input
                      type="checkbox"
                      checked={rule.horsClub}
                      onChange={() => toggleRule(src, 'horsClub')}
                      aria-label={`${src.label} dans Timeline Hors Club`}
                      style={{ width: '18px', height: '18px', cursor: 'pointer', accentColor: '#10b981', margin: 0 }}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Demander l'accès aux séances fermées d'un autre club */}
      {otherClubs.length > 0 && (
        <div style={{ padding: '14px', borderRadius: '12px', background: 'var(--list-bg)', border: '1px solid var(--surface-border)' }}>
          <h4 style={{ margin: '0 0 8px 0', fontSize: '0.92rem' }}>
            Demander l'accès aux séances fermées d'un autre club
          </h4>
          <p style={{ margin: '0 0 10px 0', fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
            En plus des séances ouvertes cochées ci-dessus, vous pouvez demander aux admins d'un club l'autorisation de participer à leurs autres séances.
          </p>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
            <select
              value={requestClubId}
              onChange={e => setRequestClubId(e.target.value)}
              style={{ flex: '1 1 160px', marginBottom: 0 }}
            >
              <option value="">-- Choisir un club --</option>
              {otherClubs.map(c => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            <input
              type="text"
              value={requestMsg}
              onChange={e => setRequestMsg(e.target.value)}
              placeholder="Message (ex : de passage cette semaine)..."
              style={{ flex: '2 1 200px', marginBottom: 0 }}
            />
            <button
              type="button"
              disabled={!requestClubId}
              onClick={async () => {
                if (!requestClubId) return;
                await createAccessRequest({ clubId: requestClubId, message: requestMsg });
                const cName = otherClubs.find(c => c.id === requestClubId)?.name || 'ce club';
                setRequestClubId('');
                setRequestMsg('');
                showNotice(`Demande d'accès envoyée aux admins de ${cName} !`);
              }}
              className="btn-primary"
              style={{ padding: '8px 14px', display: 'inline-flex', alignItems: 'center', gap: '6px', margin: 0 }}
            >
              <Send size={14} /> Envoyer
            </button>
          </div>
        </div>
      )}

      {/* Mes groupes transverses (ex: Équipe de France U24M) : Prisme + réglages de confidentialité */}
      {myGroups.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <h4 style={{ margin: 0, fontSize: '0.95rem', display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Globe size={16} style={{ color: '#f59e0b' }} /> Mes équipes transverses (ex : Équipe de France)
          </h4>
          {myGroups.map(group => {
            const mem = group.members.find(m => m.playerId === myPid);
            return (
              <div
                key={group.id}
                style={{
                  padding: '14px',
                  borderRadius: '12px',
                  background: 'var(--list-bg)',
                  border: `1px solid ${group.color || '#f59e0b'}`
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: mem ? '10px' : 0 }}>
                  <strong>{group.name}</strong>
                  <button
                    type="button"
                    onClick={() => setPrismGroup(group)}
                    style={{
                      padding: '6px 11px',
                      borderRadius: '8px',
                      background: 'rgba(59, 130, 246, 0.16)',
                      color: '#60a5fa',
                      border: '1px solid rgba(59, 130, 246, 0.35)',
                      fontWeight: 700,
                      fontSize: '0.8rem',
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      margin: 0
                    }}
                  >
                    <DashedCircleIcon size={15} /> Ouvrir le Prisme
                  </button>
                </div>

                {mem && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '0.8rem', paddingTop: '8px', borderTop: '1px solid var(--surface-border)' }}>
                    <div style={{ fontWeight: 700, color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '5px' }}>
                      <Lock size={13} style={{ color: '#10b981' }} /> Partage de mes séances dans ce groupe :
                    </div>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', margin: 0 }}>
                      <input
                        type="checkbox"
                        checked={mem.shareWithCoaches}
                        onChange={async e => {
                          await updateGroupSharing(group.id, { shareWithCoaches: e.target.checked });
                          showNotice('Partage coachs mis à jour.');
                        }}
                        style={{ width: '16px', height: '16px', margin: 0 }}
                      />
                      {mem.shareWithCoaches ? <Eye size={14} style={{ color: '#10b981' }} /> : <EyeOff size={14} style={{ color: '#94a3b8' }} />}
                      <span>Partager avec les <b>coachs</b></span>
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', margin: 0 }}>
                      <input
                        type="checkbox"
                        checked={mem.shareWithPlayers}
                        onChange={async e => {
                          await updateGroupSharing(group.id, { shareWithPlayers: e.target.checked });
                          showNotice('Partage joueurs mis à jour.');
                        }}
                        style={{ width: '16px', height: '16px', margin: 0 }}
                      />
                      {mem.shareWithPlayers ? <Eye size={14} style={{ color: '#60a5fa' }} /> : <EyeOff size={14} style={{ color: '#94a3b8' }} />}
                      <span>Partager avec les <b>autres joueurs</b></span>
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', margin: 0 }}>
                      <input
                        type="checkbox"
                        checked={mem.shareComments}
                        onChange={async e => {
                          await updateGroupSharing(group.id, { shareComments: e.target.checked });
                          showNotice('Partage commentaires mis à jour.');
                        }}
                        style={{ width: '16px', height: '16px', margin: 0 }}
                      />
                      <span>Inclure mes <b>commentaires</b></span>
                    </label>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {prismGroup && (() => {
        const isViewerCoach = !!user?.isSuperAdmin || prismGroup.members.some(m => m.playerId === myPid && m.role === 'coach');
        const membersById: Record<string, { shareWithCoaches: boolean; shareWithPlayers: boolean; shareComments: boolean }> = {};
        prismGroup.members.forEach(m => {
          membersById[m.playerId] = {
            shareWithCoaches: m.shareWithCoaches,
            shareWithPlayers: m.shareWithPlayers,
            shareComments: m.shareComments
          };
        });
        const virtualTeam: TeamData = {
          id_equipe: prismGroup.id,
          name: prismGroup.name,
          players: prismGroup.members.filter(m => m.role === 'player').map(m => m.playerId),
          coaches: prismGroup.members.filter(m => m.role === 'coach').map(m => m.playerId)
        };
        return (
          <TeamPrismNotebookModal
            team={virtualTeam}
            groupPrivacy={{ isViewerCoach, membersById }}
            onClose={() => setPrismGroup(null)}
          />
        );
      })()}
    </div>
  );
};
