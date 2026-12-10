import React, { useState, useMemo } from 'react';
import { useData } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';
import type { TeamData, TransversalGroup } from '../types';
import { TeamPrismNotebookModal, DashedCircleIcon, formatNotebookDate } from './TeamPrismNotebookModal';
import { downloadGroupRecapPdf, type GroupRecapPlayerSummary } from '../utils/pdfExport';
import { isPastEvent, getEventTotalMinutes, getDurationMinutes } from '../utils/dateUtils';
import { parseComment } from '../utils/commentUtils';
import {
  Building2,
  Globe,
  Shield,
  Users,
  Plus,
  Check,
  X,
  Download,
  Lock,
  Eye,
  EyeOff,
  UserPlus,
  Send,
  Trash2
} from 'lucide-react';

export const MultiClubGroupsManager: React.FC<{ mode?: 'clubs' | 'groups' | 'both' }> = ({ mode = 'both' }) => {
  const {
    data,
    activeSpace,
    setActiveSpace,
    createClub,
    addClubMember,
    createAccessRequest,
    reviewAccessRequest,
    createGroup,
    updateGroup,
    deleteGroup,
    updateGroupSharing
  } = useData();
  const { user, token } = useAuth();

  const [subTab, setSubTab] = useState<'clubs' | 'groups'>(mode === 'groups' ? 'groups' : 'clubs');
  const activeView: 'clubs' | 'groups' = mode === 'both' ? subTab : mode;
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Création club (Super-Admin uniquement)
  const [newClubName, setNewClubName] = useState('');
  const [newClubDesc, setNewClubDesc] = useState('');
  const [newClubColor, setNewClubColor] = useState('#10b981');
  const [newClubAdminPid, setNewClubAdminPid] = useState('');
  const [creatingClub, setCreatingClub] = useState(false);

  // Demande d'accès à un autre club
  const [requestClubId, setRequestClubId] = useState<string | null>(null);
  const [requestMessage, setRequestMessage] = useState('');

  // Création groupe transverse (Équipe de France) - Super-Admin uniquement
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupType, setNewGroupType] = useState<'national_team' | 'selection' | 'custom'>('national_team');
  const [newGroupDesc, setNewGroupDesc] = useState('');
  const [newGroupColor, setNewGroupColor] = useState('#f59e0b');
  const [newGroupCoachIds, setNewGroupCoachIds] = useState<string[]>([]);
  const [newGroupPlayerIds, setNewGroupPlayerIds] = useState<string[]>([]);
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [memberPickerSearch, setMemberPickerSearch] = useState('');

  // Gestion membres d'un groupe existant
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [editCoachIds, setEditCoachIds] = useState<string[]>([]);
  const [editPlayerIds, setEditPlayerIds] = useState<string[]>([]);

  // Export CSV EDF
  const [csvStartDate, setCsvStartDate] = useState(() => {
    const d = new Date(Date.now() - 28 * 86400000);
    return d.toISOString().slice(0, 10);
  });
  const [csvEndDate, setCsvEndDate] = useState(() => new Date().toISOString().slice(0, 10));

  // Prisme ouvert pour un groupe transverse
  const [prismGroup, setPrismGroup] = useState<TransversalGroup | null>(null);

  const clubs = data.clubs || [];
  const memberships = data.clubMemberships || [];
  const groups = data.transversalGroups || [];
  const accessRequests = data.accessRequests || [];
  const myPid = user?.playerId || '';

  const sortedPlayers = useMemo(
    () => [...data.players].sort((a, b) => a.firstName.localeCompare(b.firstName, 'fr')),
    [data.players]
  );

  const playerMap = useMemo(() => new Map(data.players.map(p => [p.id, p])), [data.players]);
  const clubMap = useMemo(() => new Map(clubs.map(c => [c.id, c])), [clubs]);

  const showNotice = (type: 'success' | 'error', text: string) => {
    setFeedback({ type, text });
    window.setTimeout(() => setFeedback(null), 4000);
  };

  const getMyRoleInClub = (clubId: string) => {
    if (user?.isSuperAdmin) return 'admin';
    const mem = memberships.find(m => m.clubId === clubId && m.playerId === myPid);
    if (mem) return mem.role;
    if (user?.role === 'admin' && clubId === 'club_lagny') return 'admin';
    return null;
  };

  const handleCreateClub = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newClubName.trim()) return;
    setCreatingClub(true);
    try {
      await createClub({
        name: newClubName.trim(),
        description: newClubDesc.trim(),
        color: newClubColor,
        adminPlayerId: newClubAdminPid || undefined
      });
      setNewClubName('');
      setNewClubDesc('');
      setNewClubAdminPid('');
      showNotice('success', 'Club créé avec succès !');
    } catch (err: any) {
      showNotice('error', err.message || 'Erreur lors de la création du club.');
    } finally {
      setCreatingClub(false);
    }
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGroupName.trim()) return;
    setCreatingGroup(true);
    try {
      await createGroup({
        name: newGroupName.trim(),
        type: newGroupType,
        description: newGroupDesc.trim(),
        color: newGroupColor,
        coachIds: newGroupCoachIds,
        playerIds: newGroupPlayerIds
      });
      setNewGroupName('');
      setNewGroupDesc('');
      setNewGroupCoachIds([]);
      setNewGroupPlayerIds([]);
      showNotice('success', 'Groupe transverse créé avec succès !');
    } catch (err: any) {
      showNotice('error', err.message || 'Erreur lors de la création du groupe.');
    } finally {
      setCreatingGroup(false);
    }
  };

  const handleExportGroupPdf = async (group: TransversalGroup) => {
    if (!token) return;
    try {
      const nbRes = await fetch('/api/notebook/entries', {
        headers: { Authorization: `Bearer ${token}` }
      });
      const nbJson = nbRes.ok ? await nbRes.json() : { entries: [] };
      const allEntries: any[] = nbJson.entries || [];
      const metaByKey = new Map<string, any>(allEntries.map(e => [e.id, e]));

      const playersSummary: GroupRecapPlayerSummary[] = group.members
        .map(gm => {
          const p = playerMap.get(gm.playerId);
          if (!p) return null;
          const clubName = clubMap.get(p.primaryClubId || 'club_lagny')?.name || 'Lagny';
          const sessions: GroupRecapPlayerSummary['sessions'] = [];

          if (gm.shareWithCoaches) {
            for (const ev of data.events) {
              if (!ev.date || ev.is_canceled === 1 || !isPastEvent(ev)) continue;
              if (!ev.joueursPresents?.includes(p.id)) continue;
              const meta = metaByKey.get(`meta_${p.id}_${ev.id}`);
              const totalMins = getEventTotalMinutes(ev);
              const baseDur = ev.effortDuration !== undefined && ev.effortDuration !== null ? ev.effortDuration : totalMins;
              const dep = ev.departAnticipe?.[p.id];
              const missed = dep ? getDurationMinutes(dep, ev.endTime) : 0;
              const late = ev.retard?.[p.id] || 0;
              const isNotPlaying = ev.joueursNonJoueurs?.includes(p.id);
              const dur = isNotPlaying ? 0 : Math.max(0, baseDur - missed - late);
              sessions.push({
                date: ev.date,
                formattedDate: formatNotebookDate(ev.date),
                activity: (ev.type || 'Séance').replace(/^\u200B/, '').trim(),
                duration: dur,
                intensity: meta?.intensity !== undefined ? meta.intensity : 7,
                comment: meta?.comment || parseComment(ev.commentaire).text || '',
                scope: ev.scope === 'team' ? 'team' : 'club'
              });
            }
            for (const entry of allEntries) {
              if (entry.id.startsWith('meta_') || entry.playerId !== p.id) continue;
              sessions.push({
                date: entry.date,
                formattedDate: formatNotebookDate(entry.date),
                activity: entry.activity,
                duration: entry.duration,
                intensity: entry.intensity,
                comment: entry.comment || '',
                scope: 'team'
              });
            }
          }

          return {
            playerName: `${p.firstName} ${p.lastName || ''}`.trim(),
            clubName,
            sharedWithCoaches: gm.shareWithCoaches,
            shareComments: gm.shareComments,
            sessions
          };
        })
        .filter((x): x is GroupRecapPlayerSummary => x !== null)
        .sort((a, b) => a.playerName.localeCompare(b.playerName, 'fr'));

      downloadGroupRecapPdf({
        groupName: group.name,
        startDate: csvStartDate,
        endDate: csvEndDate,
        players: playersSummary
      });
    } catch (err: any) {
      showNotice('error', err.message || 'Impossible de générer le récapitulatif PDF.');
    }
  };

  const pendingAdminRequests = accessRequests.filter(r => {
    if (r.status !== 'pending') return false;
    return getMyRoleInClub(r.clubId) === 'admin';
  });

  const filteredPickerPlayers = useMemo(() => {
    const q = memberPickerSearch.trim().toLowerCase();
    if (!q) return sortedPlayers;
    return sortedPlayers.filter(p => `${p.firstName} ${p.lastName || ''}`.toLowerCase().includes(q));
  }, [sortedPlayers, memberPickerSearch]);

  return (
    <div>
      {/* Sous-onglets affichés uniquement en mode combiné */}
      {mode === 'both' && (
      <div style={{ display: 'flex', gap: '8px', marginBottom: '16px', flexWrap: 'wrap' }}>
        <button
          type="button"
          onClick={() => setSubTab('clubs')}
          style={{
            padding: '8px 14px',
            borderRadius: '10px',
            fontWeight: 700,
            fontSize: '0.86rem',
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            background: subTab === 'clubs' ? 'var(--primary-color)' : 'var(--list-bg)',
            color: subTab === 'clubs' ? '#fff' : 'var(--text-primary)',
            border: '1px solid var(--surface-border)',
            margin: 0
          }}
        >
          <Building2 size={16} />
          <span>Clubs ({clubs.length})</span>
          {pendingAdminRequests.length > 0 && (
            <span style={{ background: '#ef4444', color: '#fff', borderRadius: '999px', padding: '1px 6px', fontSize: '0.72rem' }}>
              {pendingAdminRequests.length}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setSubTab('groups')}
          style={{
            padding: '8px 14px',
            borderRadius: '10px',
            fontWeight: 700,
            fontSize: '0.86rem',
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            background: subTab === 'groups' ? '#f59e0b' : 'var(--list-bg)',
            color: subTab === 'groups' ? '#0f172a' : 'var(--text-primary)',
            border: '1px solid var(--surface-border)',
            margin: 0
          }}
        >
          <Globe size={16} />
          <span>Équipes transverses / EDF ({groups.length})</span>
        </button>
      </div>
      )}

      {feedback && (
        <div
          style={{
            padding: '10px 14px',
            borderRadius: '10px',
            marginBottom: '14px',
            fontSize: '0.85rem',
            fontWeight: 600,
            background: feedback.type === 'success' ? 'rgba(16, 185, 129, 0.16)' : 'rgba(239, 68, 68, 0.16)',
            color: feedback.type === 'success' ? '#10b981' : '#ef4444',
            border: feedback.type === 'success' ? '1px solid rgba(16, 185, 129, 0.35)' : '1px solid rgba(239, 68, 68, 0.35)'
          }}
        >
          {feedback.text}
        </div>
      )}

      {activeView === 'clubs' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {/* Demandes d'accès en attente pour les admins de club */}
          {pendingAdminRequests.length > 0 && (
            <div style={{ padding: '14px', borderRadius: '12px', background: 'rgba(245, 158, 11, 0.1)', border: '1px solid rgba(245, 158, 11, 0.35)' }}>
              <h4 style={{ margin: '0 0 10px 0', fontSize: '0.95rem', color: '#f59e0b', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <UserPlus size={16} /> Demandes d'accès extérieurs en attente ({pendingAdminRequests.length})
              </h4>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {pendingAdminRequests.map(req => {
                  const p = playerMap.get(req.playerId);
                  const club = clubMap.get(req.clubId);
                  const ev = req.eventId ? data.events.find(e => e.id === req.eventId) : null;
                  return (
                    <div
                      key={req.id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: '8px',
                        padding: '10px 12px',
                        borderRadius: '8px',
                        background: 'var(--modal-bg)',
                        border: '1px solid var(--surface-border)'
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 700, fontSize: '0.88rem' }}>
                          {p ? `${p.firstName} ${p.lastName || ''}` : req.playerId} ➔ {club?.name || req.clubId}
                        </div>
                        <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                          {ev ? `Séance du ${ev.date} (${ev.type})` : 'Accès général aux séances du club'}
                          {req.message ? ` • « ${req.message} »` : ''}
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: '6px' }}>
                        <button
                          type="button"
                          onClick={async () => {
                            await reviewAccessRequest(req.id, 'approved');
                            showNotice('success', 'Accès accordé !');
                          }}
                          style={{ padding: '5px 10px', borderRadius: '6px', background: '#10b981', color: '#fff', border: 'none', cursor: 'pointer', fontSize: '0.78rem', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '4px', margin: 0 }}
                        >
                          <Check size={14} /> Accepter
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await reviewAccessRequest(req.id, 'rejected');
                            showNotice('success', 'Demande refusée.');
                          }}
                          style={{ padding: '5px 10px', borderRadius: '6px', background: 'rgba(239, 68, 68, 0.15)', color: '#ef4444', border: '1px solid rgba(239, 68, 68, 0.35)', cursor: 'pointer', fontSize: '0.78rem', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '4px', margin: 0 }}
                        >
                          <X size={14} /> Refuser
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Liste des clubs */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: '12px' }}>
            {clubs.map(club => {
              const myRole = getMyRoleInClub(club.id);
              const isActive = activeSpace.type === 'club' && activeSpace.id === club.id;
              const clubMembersCount = memberships.filter(m => m.clubId === club.id).length;
              const myPendingReq = accessRequests.find(r => r.clubId === club.id && r.playerId === myPid && r.status === 'pending');

              return (
                <div
                  key={club.id}
                  style={{
                    padding: '14px',
                    borderRadius: '12px',
                    background: 'var(--list-bg)',
                    border: isActive ? `2px solid ${club.color || '#3b82f6'}` : '1px solid var(--surface-border)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '10px'
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span style={{ width: '10px', height: '10px', borderRadius: '50%', background: club.color || '#3b82f6', display: 'inline-block' }} />
                        <strong style={{ fontSize: '1rem', color: 'var(--text-primary)' }}>{club.name}</strong>
                      </div>
                      {club.description && (
                        <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '3px' }}>
                          {club.description}
                        </div>
                      )}
                    </div>
                    {myRole && (
                      <span className="badge" style={{ fontSize: '0.72rem', background: 'rgba(59, 130, 246, 0.15)', color: '#60a5fa' }}>
                        {myRole === 'admin' ? 'Admin' : myRole === 'coach' ? 'Coach' : myRole === 'guest' ? 'Invité' : 'Membre'}
                      </span>
                    )}
                  </div>

                  <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                    {clubMembersCount} membre{clubMembersCount > 1 ? 's' : ''}
                  </div>

                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: 'auto' }}>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveSpace({ type: 'club', id: club.id });
                        showNotice('success', `Espace actif : ${club.name}`);
                      }}
                      style={{
                        padding: '6px 10px',
                        borderRadius: '8px',
                        fontSize: '0.78rem',
                        fontWeight: 700,
                        cursor: 'pointer',
                        background: isActive ? club.color || '#3b82f6' : 'rgba(59, 130, 246, 0.14)',
                        color: isActive ? '#fff' : '#60a5fa',
                        border: 'none',
                        margin: 0
                      }}
                    >
                      {isActive ? '✓ Club actif' : 'Ouvrir ce club'}
                    </button>

                    {!myRole && (
                      myPendingReq ? (
                        <span style={{ fontSize: '0.76rem', color: '#f59e0b', alignSelf: 'center', fontWeight: 600 }}>
                          ⏳ Demande envoyée
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setRequestClubId(club.id);
                            setRequestMessage('');
                          }}
                          style={{
                            padding: '6px 10px',
                            borderRadius: '8px',
                            fontSize: '0.78rem',
                            fontWeight: 600,
                            cursor: 'pointer',
                            background: 'rgba(16, 185, 129, 0.14)',
                            color: '#10b981',
                            border: '1px solid rgba(16, 185, 129, 0.3)',
                            margin: 0
                          }}
                        >
                          Demander l'accès
                        </button>
                      )
                    )}
                  </div>

                  {/* Mini formulaire de demande d'accès */}
                  {requestClubId === club.id && (
                    <div style={{ marginTop: '6px', padding: '10px', borderRadius: '8px', background: 'var(--modal-bg)', border: '1px solid var(--surface-border)' }}>
                      <input
                        type="text"
                        value={requestMessage}
                        onChange={e => setRequestMessage(e.target.value)}
                        placeholder="Message aux admins (ex: dispo mardi soir)..."
                        style={{ width: '100%', padding: '6px 8px', fontSize: '0.8rem', marginBottom: '6px' }}
                      />
                      <div style={{ display: 'flex', gap: '6px', justifyContent: 'flex-end' }}>
                        <button type="button" onClick={() => setRequestClubId(null)} style={{ padding: '4px 8px', fontSize: '0.75rem', margin: 0 }}>
                          Annuler
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await createAccessRequest({ clubId: club.id, message: requestMessage });
                            setRequestClubId(null);
                            showNotice('success', `Demande envoyée aux admins de ${club.name} !`);
                          }}
                          className="btn-primary"
                          style={{ padding: '4px 10px', fontSize: '0.75rem', display: 'inline-flex', alignItems: 'center', gap: '4px', margin: 0 }}
                        >
                          <Send size={12} /> Envoyer
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Nommer un admin de club (Super-Admin uniquement) */}
                  {user?.isSuperAdmin && (
                    <div style={{ borderTop: '1px dashed var(--surface-border)', paddingTop: '8px', marginTop: '4px' }}>
                      <label style={{ fontSize: '0.73rem', color: 'var(--text-secondary)', display: 'block', marginBottom: '4px' }}>
                        👑 Nommer un admin pour {club.name} :
                      </label>
                      <select
                        defaultValue=""
                        onChange={async e => {
                          const pid = e.target.value;
                          if (!pid) return;
                          try {
                            await addClubMember(club.id, { playerId: pid, role: 'admin' });
                            showNotice('success', `Admin nommé pour ${club.name} !`);
                          } catch (err: any) {
                            showNotice('error', err.message);
                          }
                          e.target.value = '';
                        }}
                        style={{ width: '100%', padding: '5px 8px', fontSize: '0.78rem', marginBottom: 0 }}
                      >
                        <option value="">-- Choisir un joueur --</option>
                        {sortedPlayers.map(p => (
                          <option key={p.id} value={p.id}>
                            {p.firstName} {p.lastName || ''}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Formulaire Super-Admin : Créer un nouveau club */}
          {user?.isSuperAdmin && (
            <form
              onSubmit={handleCreateClub}
              style={{
                padding: '16px',
                borderRadius: '12px',
                background: 'var(--list-bg)',
                border: '1px solid rgba(59, 130, 246, 0.35)'
              }}
            >
              <h4 style={{ margin: '0 0 12px 0', fontSize: '0.95rem', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Shield size={16} style={{ color: '#60a5fa' }} /> Créer un nouveau club (Super-Admin)
              </h4>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '10px', marginBottom: '10px' }}>
                <div>
                  <label style={{ fontSize: '0.8rem', display: 'block', marginBottom: '4px' }}>Nom du club *</label>
                  <input
                    type="text"
                    value={newClubName}
                    onChange={e => setNewClubName(e.target.value)}
                    placeholder="Ex : Hope, Fontenay..."
                    required
                    style={{ marginBottom: 0 }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '0.8rem', display: 'block', marginBottom: '4px' }}>Premier admin du club (optionnel)</label>
                  <select
                    value={newClubAdminPid}
                    onChange={e => setNewClubAdminPid(e.target.value)}
                    style={{ marginBottom: 0 }}
                  >
                    <option value="">-- Aucun pour l'instant --</option>
                    {sortedPlayers.map(p => (
                      <option key={p.id} value={p.id}>
                        {p.firstName} {p.lastName || ''}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: '0.8rem', display: 'block', marginBottom: '4px' }}>Couleur</label>
                  <input
                    type="color"
                    value={newClubColor}
                    onChange={e => setNewClubColor(e.target.value)}
                    style={{ height: '38px', padding: '2px', marginBottom: 0 }}
                  />
                </div>
              </div>
              <div style={{ marginBottom: '10px' }}>
                <label style={{ fontSize: '0.8rem', display: 'block', marginBottom: '4px' }}>Description (optionnel)</label>
                <input
                  type="text"
                  value={newClubDesc}
                  onChange={e => setNewClubDesc(e.target.value)}
                  placeholder="Ex : Piscine, ville, infos pratiques..."
                  style={{ marginBottom: 0 }}
                />
              </div>
              <button type="submit" disabled={creatingClub} className="btn-primary" style={{ padding: '8px 14px', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                <Plus size={16} /> {creatingClub ? 'Création...' : 'Créer le club'}
              </button>
            </form>
          )}
        </div>
      )}

      {activeView === 'groups' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {groups.length === 0 ? (
            <div style={{ padding: '20px', textAlign: 'center', color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
              Aucun groupe transverse (ex : Équipe de France) n'est encore configuré pour votre compte.
            </div>
          ) : (
            groups.map(group => {
              const myMembership = group.members.find(m => m.playerId === myPid);
              const isCoachOrSuper = !!user?.isSuperAdmin || myMembership?.role === 'coach';
              const coachCount = group.members.filter(m => m.role === 'coach').length;
              const playerCount = group.members.filter(m => m.role === 'player').length;

              return (
                <div
                  key={group.id}
                  style={{
                    padding: '16px',
                    borderRadius: '14px',
                    background: 'var(--list-bg)',
                    border: `1.5px solid ${group.color || '#f59e0b'}`
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '10px', marginBottom: '12px' }}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <Globe size={18} style={{ color: group.color || '#f59e0b' }} />
                        <strong style={{ fontSize: '1.05rem' }}>{group.name}</strong>
                        <span className="badge" style={{ fontSize: '0.72rem', background: 'rgba(245, 158, 11, 0.16)', color: '#f59e0b' }}>
                          {group.type === 'national_team' ? 'Équipe de France' : group.type === 'selection' ? 'Sélection' : 'Collectif'}
                        </span>
                      </div>
                      {group.description && (
                        <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '3px' }}>{group.description}</div>
                      )}
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '4px' }}>
                        {playerCount} joueur{playerCount > 1 ? 's' : ''} • {coachCount} coach{coachCount > 1 ? 's' : ''}
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        onClick={() => setPrismGroup(group)}
                        style={{
                          padding: '7px 12px',
                          borderRadius: '8px',
                          background: 'rgba(59, 130, 246, 0.18)',
                          color: '#60a5fa',
                          border: '1px solid rgba(59, 130, 246, 0.4)',
                          fontWeight: 700,
                          fontSize: '0.82rem',
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                          margin: 0
                        }}
                      >
                        <DashedCircleIcon size={16} />
                        <span>Ouvrir le Prisme</span>
                      </button>

                      {isCoachOrSuper && (
                        <button
                          type="button"
                          onClick={() => {
                            if (editingGroupId === group.id) {
                              setEditingGroupId(null);
                            } else {
                              setEditingGroupId(group.id);
                              setEditCoachIds(group.members.filter(m => m.role === 'coach').map(m => m.playerId));
                              setEditPlayerIds(group.members.filter(m => m.role === 'player').map(m => m.playerId));
                            }
                          }}
                          style={{
                            padding: '7px 10px',
                            borderRadius: '8px',
                            background: 'var(--modal-bg)',
                            color: 'var(--text-primary)',
                            border: '1px solid var(--surface-border)',
                            fontSize: '0.8rem',
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '5px',
                            margin: 0
                          }}
                        >
                          <Users size={15} /> Membres
                        </button>
                      )}

                      {user?.isSuperAdmin && (
                        <button
                          type="button"
                          onClick={async () => {
                            if (window.confirm(`Supprimer le groupe « ${group.name} » ?`)) {
                              await deleteGroup(group.id);
                              showNotice('success', 'Groupe supprimé.');
                            }
                          }}
                          style={{
                            padding: '7px 9px',
                            borderRadius: '8px',
                            background: 'rgba(239, 68, 68, 0.14)',
                            color: '#ef4444',
                            border: '1px solid rgba(239, 68, 68, 0.35)',
                            cursor: 'pointer',
                            margin: 0
                          }}
                          title="Supprimer ce groupe"
                        >
                          <Trash2 size={15} />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Confidentialité / Partage personnel dans ce groupe */}
                  {myMembership && (
                    <div
                      style={{
                        padding: '12px',
                        borderRadius: '10px',
                        background: 'var(--modal-bg)',
                        border: '1px solid var(--surface-border)',
                        marginBottom: isCoachOrSuper ? '12px' : 0
                      }}
                    >
                      <div style={{ fontSize: '0.8rem', fontWeight: 700, marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <Lock size={14} style={{ color: '#10b981' }} />
                        <span>Mes paramètres de partage dans « {group.name} »</span>
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '0.82rem' }}>
                        <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', margin: 0 }}>
                          <input
                            type="checkbox"
                            checked={myMembership.shareWithCoaches}
                            onChange={async e => {
                              await updateGroupSharing(group.id, { shareWithCoaches: e.target.checked });
                              showNotice('success', 'Préférence de partage avec les coachs mise à jour.');
                            }}
                            style={{ width: '16px', height: '16px', margin: 0 }}
                          />
                          {myMembership.shareWithCoaches ? <Eye size={14} style={{ color: '#10b981' }} /> : <EyeOff size={14} style={{ color: '#94a3b8' }} />}
                          <span>Partager mes entraînements avec les <b>coachs</b> du groupe</span>
                        </label>
                        <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', margin: 0 }}>
                          <input
                            type="checkbox"
                            checked={myMembership.shareWithPlayers}
                            onChange={async e => {
                              await updateGroupSharing(group.id, { shareWithPlayers: e.target.checked });
                              showNotice('success', 'Préférence de partage avec les autres joueurs mise à jour.');
                            }}
                            style={{ width: '16px', height: '16px', margin: 0 }}
                          />
                          {myMembership.shareWithPlayers ? <Eye size={14} style={{ color: '#60a5fa' }} /> : <EyeOff size={14} style={{ color: '#94a3b8' }} />}
                          <span>Partager mes entraînements avec les <b>autres joueurs</b> du groupe</span>
                        </label>
                        <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', margin: 0 }}>
                          <input
                            type="checkbox"
                            checked={myMembership.shareComments}
                            onChange={async e => {
                              await updateGroupSharing(group.id, { shareComments: e.target.checked });
                              showNotice('success', 'Préférence sur les commentaires mise à jour.');
                            }}
                            style={{ width: '16px', height: '16px', margin: 0 }}
                          />
                          <span>Inclure mes <b>commentaires</b> de séances (sinon uniquement durée, activité et intensité)</span>
                        </label>
                      </div>
                    </div>
                  )}

                  {/* Export CSV global pour les coachs EDF (remplace le Google Form hebdo) */}
                  {isCoachOrSuper && (
                    <div
                      style={{
                        padding: '12px',
                        borderRadius: '10px',
                        background: 'rgba(16, 185, 129, 0.08)',
                        border: '1px solid rgba(16, 185, 129, 0.3)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        flexWrap: 'wrap',
                        gap: '10px'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', fontSize: '0.8rem' }}>
                        <strong style={{ color: '#10b981' }}>Export récapitulatif groupe :</strong>
                        <input
                          type="date"
                          value={csvStartDate}
                          onChange={e => setCsvStartDate(e.target.value)}
                          style={{ padding: '4px 6px', fontSize: '0.78rem', width: 'auto', margin: 0 }}
                        />
                        <span>→</span>
                        <input
                          type="date"
                          value={csvEndDate}
                          onChange={e => setCsvEndDate(e.target.value)}
                          style={{ padding: '4px 6px', fontSize: '0.78rem', width: 'auto', margin: 0 }}
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => handleExportGroupPdf(group)}
                        style={{
                          padding: '6px 12px',
                          borderRadius: '8px',
                          background: '#10b981',
                          color: '#06281e',
                          border: 'none',
                          fontWeight: 700,
                          fontSize: '0.8rem',
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                          margin: 0
                        }}
                      >
                        <Download size={15} /> Télécharger le PDF récapitulatif
                      </button>
                    </div>
                  )}

                  {/* Édition des membres d'un groupe existant */}
                  {editingGroupId === group.id && (
                    <div style={{ marginTop: '12px', padding: '12px', borderRadius: '10px', background: 'var(--modal-bg)', border: '1px solid var(--surface-border)' }}>
                      <input
                        type="text"
                        value={memberPickerSearch}
                        onChange={e => setMemberPickerSearch(e.target.value)}
                        placeholder="Filtrer un joueur..."
                        style={{ width: '100%', padding: '6px 10px', fontSize: '0.82rem', marginBottom: '8px' }}
                      />
                      <div style={{ maxHeight: '180px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '4px', marginBottom: '10px' }}>
                        {filteredPickerPlayers.map(p => {
                          const isC = editCoachIds.includes(p.id);
                          const isP = editPlayerIds.includes(p.id);
                          return (
                            <div key={p.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '4px 8px', borderRadius: '6px', background: 'var(--list-bg)', fontSize: '0.82rem' }}>
                              <span>{p.firstName} {p.lastName || ''}</span>
                              <div style={{ display: 'flex', gap: '8px' }}>
                                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', margin: 0, cursor: 'pointer' }}>
                                  <input
                                    type="checkbox"
                                    checked={isP}
                                    onChange={e => {
                                      if (e.target.checked) {
                                        setEditPlayerIds(prev => [...prev, p.id]);
                                        setEditCoachIds(prev => prev.filter(id => id !== p.id));
                                      } else {
                                        setEditPlayerIds(prev => prev.filter(id => id !== p.id));
                                      }
                                    }}
                                  />
                                  Joueur
                                </label>
                                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', margin: 0, cursor: 'pointer' }}>
                                  <input
                                    type="checkbox"
                                    checked={isC}
                                    onChange={e => {
                                      if (e.target.checked) {
                                        setEditCoachIds(prev => [...prev, p.id]);
                                        setEditPlayerIds(prev => prev.filter(id => id !== p.id));
                                      } else {
                                        setEditCoachIds(prev => prev.filter(id => id !== p.id));
                                      }
                                    }}
                                  />
                                  Coach
                                </label>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                        <button type="button" onClick={() => setEditingGroupId(null)} style={{ padding: '6px 12px', margin: 0 }}>
                          Annuler
                        </button>
                        <button
                          type="button"
                          className="btn-primary"
                          onClick={async () => {
                            await updateGroup(group.id, { coachIds: editCoachIds, playerIds: editPlayerIds });
                            setEditingGroupId(null);
                            showNotice('success', 'Membres du groupe mis à jour !');
                          }}
                          style={{ padding: '6px 12px', margin: 0 }}
                        >
                          Enregistrer
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}

          {/* Formulaire Super-Admin : Créer un groupe transverse (ex : Équipe de France) */}
          {user?.isSuperAdmin && (
            <form
              onSubmit={handleCreateGroup}
              style={{
                padding: '16px',
                borderRadius: '12px',
                background: 'var(--list-bg)',
                border: '1px solid rgba(245, 158, 11, 0.4)'
              }}
            >
              <h4 style={{ margin: '0 0 12px 0', fontSize: '0.95rem', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Globe size={16} style={{ color: '#f59e0b' }} /> Créer un groupe transverse (ex : Équipe de France)
              </h4>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '10px', marginBottom: '10px' }}>
                <div>
                  <label style={{ fontSize: '0.8rem', display: 'block', marginBottom: '4px' }}>Nom du groupe *</label>
                  <input
                    type="text"
                    value={newGroupName}
                    onChange={e => setNewGroupName(e.target.value)}
                    placeholder="Ex : Équipe de France Hommes"
                    required
                    style={{ marginBottom: 0 }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '0.8rem', display: 'block', marginBottom: '4px' }}>Type</label>
                  <select value={newGroupType} onChange={e => setNewGroupType(e.target.value as any)} style={{ marginBottom: 0 }}>
                    <option value="national_team">Équipe de France</option>
                    <option value="selection">Sélection régionale</option>
                    <option value="custom">Collectif multi-clubs</option>
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: '0.8rem', display: 'block', marginBottom: '4px' }}>Couleur</label>
                  <input type="color" value={newGroupColor} onChange={e => setNewGroupColor(e.target.value)} style={{ height: '38px', padding: '2px', marginBottom: 0 }} />
                </div>
              </div>
              <div style={{ marginBottom: '10px' }}>
                <label style={{ fontSize: '0.8rem', display: 'block', marginBottom: '4px' }}>Description (optionnel)</label>
                <input
                  type="text"
                  value={newGroupDesc}
                  onChange={e => setNewGroupDesc(e.target.value)}
                  placeholder="Suivi hebdomadaire des entraînements du collectif..."
                  style={{ marginBottom: 0 }}
                />
              </div>

              <div style={{ marginBottom: '10px' }}>
                <label style={{ fontSize: '0.8rem', display: 'block', marginBottom: '4px' }}>
                  Membres initiaux ({newGroupPlayerIds.length} joueur(s), {newGroupCoachIds.length} coach(s)) :
                </label>
                <input
                  type="text"
                  value={memberPickerSearch}
                  onChange={e => setMemberPickerSearch(e.target.value)}
                  placeholder="Rechercher un joueur ou coach..."
                  style={{ width: '100%', padding: '6px 10px', fontSize: '0.8rem', marginBottom: '6px' }}
                />
                <div style={{ maxHeight: '150px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '4px', padding: '6px', borderRadius: '8px', background: 'var(--modal-bg)', border: '1px solid var(--surface-border)' }}>
                  {filteredPickerPlayers.map(p => (
                    <div key={p.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.8rem', padding: '3px 6px' }}>
                      <span>{p.firstName} {p.lastName || ''}</span>
                      <div style={{ display: 'flex', gap: '8px' }}>
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', margin: 0, cursor: 'pointer' }}>
                          <input
                            type="checkbox"
                            checked={newGroupPlayerIds.includes(p.id)}
                            onChange={e => {
                              if (e.target.checked) {
                                setNewGroupPlayerIds(prev => [...prev, p.id]);
                                setNewGroupCoachIds(prev => prev.filter(id => id !== p.id));
                              } else {
                                setNewGroupPlayerIds(prev => prev.filter(id => id !== p.id));
                              }
                            }}
                          />
                          Joueur
                        </label>
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', margin: 0, cursor: 'pointer' }}>
                          <input
                            type="checkbox"
                            checked={newGroupCoachIds.includes(p.id)}
                            onChange={e => {
                              if (e.target.checked) {
                                setNewGroupCoachIds(prev => [...prev, p.id]);
                                setNewGroupPlayerIds(prev => prev.filter(id => id !== p.id));
                              } else {
                                setNewGroupCoachIds(prev => prev.filter(id => id !== p.id));
                              }
                            }}
                          />
                          Coach
                        </label>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <button type="submit" disabled={creatingGroup} className="btn-primary" style={{ padding: '8px 14px', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                <Plus size={16} /> {creatingGroup ? 'Création...' : 'Créer le groupe'}
              </button>
            </form>
          )}
        </div>
      )}

      {/* Prisme d'entraînement branché sur le groupe transverse avec respect des droits de confidentialité */}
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
