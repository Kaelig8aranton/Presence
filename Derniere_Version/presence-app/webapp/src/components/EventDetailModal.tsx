import React, { useState, useRef, useEffect } from 'react';
import { flushSync } from 'react-dom';
import { useData } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';
import { MatchModal } from './MatchModal';
import { formatMinutes, parseLocalDateTime, getDaysDuration, formatEventDateRange, getEventTotalMinutes } from '../utils/dateUtils';
import type { EventData } from '../types';
import { Search, X, ChevronRight, ChevronDown, Folder, FolderOpen, Calendar } from 'lucide-react';
import { parseComment, serializeComment } from '../utils/commentUtils';
import { getPlayerShortNamesMap } from '../utils/nameUtils';
import { canViewVideo } from '../utils/videoVisibility';
import { TacticalHexagonView } from './TacticalHexagonView';

interface EventDetailModalProps {
  event: EventData;
  onClose: () => void;
  onEdit: () => void;
}

const compressImage = (file: File, maxWidth = 1200, maxHeight = 1200, quality = 0.75): Promise<string> => {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const src = e.target?.result as string;
      if (!src) { resolve(''); return; }
      const img = new Image();
      img.onload = () => {
        let width = img.width;
        let height = img.height;
        if (width > maxWidth || height > maxHeight) {
          if (width / height > maxWidth / maxHeight) {
            height = Math.round((height * maxWidth) / width);
            width = maxWidth;
          } else {
            width = Math.round((width * maxHeight) / height);
            height = maxHeight;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) { resolve(src); return; }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = () => resolve(src);
      img.src = src;
    };
    reader.onerror = () => resolve('');
    reader.readAsDataURL(file);
  });
};

export const EventDetailModal: React.FC<EventDetailModalProps> = ({ event, onClose, onEdit }) => {
  const { data, updateEvent, deleteEvent, updateRsvp, updateRsvpBatch } = useData();
  const { user, token } = useAuth();
  const API_URL = '/api';

  const showNoteLabel = user?.playerId === '003' || user?.playerId === '022';

  useEffect(() => {
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = originalOverflow;
    };
  }, []);

  const isFuture = parseLocalDateTime(event.date, event.startTime).getTime() > Date.now();
  const isPast = parseLocalDateTime(event.date, event.endTime).getTime() < Date.now();

  const hasEditPermission = (() => {
    if (!user) return false;
    if (isPast) return true;
    if (user.role === 'admin') return true;
    if (user.playerId && event.creatorId && event.creatorId === user.playerId) return true;
    if (event.scope !== 'team' || !event.team_id) return true;
    const userPlayer = data.players.find(p => p.id === user.playerId);
    if (!userPlayer) return false;
    const team = data.teams.find(t => t.id_equipe === event.team_id);
    if (!team) return false;
    return team.players.includes(user.playerId || '') || team.coaches.includes(user.playerId || '');
  })();

  const isCoachOrAdmin = (() => {
    if (!user) return false;
    if (user.role === 'admin') return true;
    if (event.team_id) {
      const team = data.teams.find(t => t.id_equipe === event.team_id);
      if (team && team.coaches.includes(user.playerId || '')) return true;
    }
    return false;
  })();

  const [equipesPresents, setEquipesPresents] = useState<string[]>(event.equipesPresents || []);
  const [joueursPresents, setJoueursPresents] = useState<string[]>(event.joueursPresents || []);
  const [joueursAbsents, setJoueursAbsents] = useState<string[]>(event.joueursAbsents || []);
  const [joueursNonJoueurs, setJoueursNonJoueurs] = useState<string[]>(event.joueursNonJoueurs || []);
  const [guestPlayers, setGuestPlayers] = useState<{ id: string; name: string; level: string; note?: number; postes_souhaites?: string[] }[]>(event.guestPlayers || []);
  const [newGuestPositions, setNewGuestPositions] = useState<string[]>(['A', 'P', 'Avc', 'Ar']);
  const [newGuestSwapIdx, setNewGuestSwapIdx] = useState<number | null>(null);
  const [editingGuestSwap, setEditingGuestSwap] = useState<{ guestId: string; swapIdx: number } | null>(null);
  const [newGuestName, setNewGuestName] = useState('');
  const [newGuestLevel, setNewGuestLevel] = useState('1M');
  const [newGuestNote, setNewGuestNote] = useState('');
  const [isCanceledState, setIsCanceledState] = useState<number>(event.is_canceled || 0);
  const [isSendingReminder, setIsSendingReminder] = useState(false);
  const [reminderFeedback, setReminderFeedback] = useState<string | null>(null);

  const handleSendRemindNotification = async () => {
    if (!token) return;
    setIsSendingReminder(true);
    setReminderFeedback(null);
    try {
      const res = await fetch(`${API_URL}/events/${event.id}/remind-unresponded`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });
      const result = await res.json();
      if (res.ok) {
        setReminderFeedback(`✅ ${result.message || 'Relances envoyées avec succès !'}`);
      } else {
        setReminderFeedback(`⚠️ ${result.error || "Impossible d'envoyer les relances."}`);
      }
    } catch (err: any) {
      setReminderFeedback(`❌ Erreur : ${err.message}`);
    } finally {
      setIsSendingReminder(false);
    }
  };

  const parsedComment = parseComment(event.commentaire);
  const [commentaireText, setCommentaireText] = useState<string>(parsedComment.text);
  const [commentImages, setCommentImages] = useState<string[]>(parsedComment.images);
  const [retards, setRetards] = useState<Record<string, number>>(event.retard || {});
  const [departAnticipes, setDepartAnticipes] = useState<Record<string, string>>(event.departAnticipe || {});
  // Snapshot d'équipe : enregistré une seule fois quand le joueur est marqué présent
  const [playerTeamSnapshot, setPlayerTeamSnapshot] = useState<Record<string, string>>(event.playerTeamSnapshot || {});

  const stateRefs = useRef({
    equipesPresents: event.equipesPresents || [],
    joueursPresents: event.joueursPresents || [],
    joueursAbsents: event.joueursAbsents || [],
    joueursNonJoueurs: event.joueursNonJoueurs || [],
    guestPlayers: event.guestPlayers || [],
    retards: event.retard || {},
    departAnticipes: event.departAnticipe || {},
    playerTeamSnapshot: event.playerTeamSnapshot || {} as Record<string, string>,
    commentaireText: parsedComment.text,
    commentImages: parsedComment.images
  });

  const searchInputRef = useRef<HTMLInputElement>(null);

  const selectSearchInput = () => {
    const doSelect = () => {
      if (searchInputRef.current) {
        searchInputRef.current.focus({ preventScroll: true });
        try {
          searchInputRef.current.setSelectionRange(0, searchInputRef.current.value.length);
          searchInputRef.current.select();
        } catch {
          searchInputRef.current.select();
        }
      }
    };
    doSelect();
    setTimeout(doSelect, 50);
    setTimeout(doSelect, 150);
  };

  const [showAbsentSeriesModal, setShowAbsentSeriesModal] = useState(false);
  const absentTimerRef = useRef<any>(null);
  const isLongPressRef = useRef(false);
  const absentTouchStartPos = useRef<{ x: number; y: number } | null>(null);
  const absentMovedRef = useRef(false);

  // Future events matching the same title/type
  const matchingFutureEvents = data.events.filter(ev => {
    if (ev.is_canceled === 1) return false;
    if (ev.date < event.date) return false;
    return (ev.type || '').trim().toLowerCase() === (event.type || '').trim().toLowerCase();
  });

  const nextFutureEvents = matchingFutureEvents.filter(ev => ev.id !== event.id);

  const handleAbsentCancel = () => {
    absentMovedRef.current = true;
    if (absentTimerRef.current) {
      clearTimeout(absentTimerRef.current);
      absentTimerRef.current = null;
    }
  };

  useEffect(() => {
    const onAnyScroll = () => {
      if (absentTimerRef.current) {
        handleAbsentCancel();
      }
    };
    window.addEventListener('scroll', onAnyScroll, true);
    return () => window.removeEventListener('scroll', onAnyScroll, true);
  }, []);

  const handleAbsentTouchStart = (e?: React.MouseEvent | React.TouchEvent) => {
    isLongPressRef.current = false;
    absentMovedRef.current = false;
    if (e && 'touches' in e && e.touches.length > 0) {
      absentTouchStartPos.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    } else {
      absentTouchStartPos.current = null;
    }
    if (absentTimerRef.current) clearTimeout(absentTimerRef.current);
    absentTimerRef.current = setTimeout(() => {
      if (absentMovedRef.current) return;
      isLongPressRef.current = true;
      if (window.navigator?.vibrate) {
        try { window.navigator.vibrate(50); } catch {}
      }
      setShowAbsentSeriesModal(true);
    }, 550);
  };

  const handleAbsentTouchMove = (e: React.TouchEvent) => {
    if (!absentTouchStartPos.current || e.touches.length === 0) return;
    const dx = e.touches[0].clientX - absentTouchStartPos.current.x;
    const dy = e.touches[0].clientY - absentTouchStartPos.current.y;
    if (Math.hypot(dx, dy) > 8) {
      handleAbsentCancel();
    }
  };

  const handleAbsentTouchEnd = () => {
    if (absentTimerRef.current) {
      clearTimeout(absentTimerRef.current);
      absentTimerRef.current = null;
    }
    if (!isLongPressRef.current && !absentMovedRef.current) {
      handleOwnRsvpChange('absent');
    }
  };

  const handleAbsentSingle = (e: React.MouseEvent) => {
    e.stopPropagation();
    handleOwnRsvpChange('absent');
    setShowAbsentSeriesModal(false);
  };

  const handleAbsentAllSeries = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!currentPlayerId) return;
    handleOwnRsvpChange('absent');
    const targetIds = matchingFutureEvents.map(e => e.id);
    updateRsvpBatch(targetIds, currentPlayerId, 'absent');
    setShowAbsentSeriesModal(false);
  };

  const handleAbsentResetNextToUnknown = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!currentPlayerId) return;
    handleOwnRsvpChange('absent');
    if (nextFutureEvents.length > 0) {
      updateRsvpBatch(nextFutureEvents.map(e => e.id), currentPlayerId, 'unknown');
    }
    setShowAbsentSeriesModal(false);
  };

  const handleResetAllToUnknown = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!currentPlayerId) return;
    handleOwnRsvpChange('unknown');
    const targetIds = matchingFutureEvents.map(e => e.id);
    updateRsvpBatch(targetIds, currentPlayerId, 'unknown');
    setShowAbsentSeriesModal(false);
  };

  const renderAbsentSeriesModal = () => {
    if (!showAbsentSeriesModal) return null;
    return (
      <div 
        style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: 'rgba(2, 6, 23, 0.82)',
          backdropFilter: 'blur(8px)',
          WebkitBackdropFilter: 'blur(8px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 999999,
          padding: '16px'
        }}
        onClick={(e) => {
          e.stopPropagation();
          setShowAbsentSeriesModal(false);
        }}
      >
        <div 
          style={{
            background: '#1e293b',
            border: '1px solid rgba(148, 163, 184, 0.35)',
            borderRadius: '16px',
            padding: '24px',
            maxWidth: '440px',
            width: '100%',
            boxShadow: '0 24px 48px rgba(0, 0, 0, 0.75)',
            display: 'flex',
            flexDirection: 'column',
            gap: '16px'
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span style={{ fontSize: '1.4rem' }}>❌</span>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.1rem', color: 'var(--text-primary)' }}>Gestion des absences</h3>
              <p style={{ margin: '2px 0 0 0', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                {event.type} • {event.date}
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginTop: '4px' }}>
            {/* Option 1: Absent cette séance uniquement */}
            <button
              type="button"
              onClick={handleAbsentSingle}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '12px 14px',
                borderRadius: '10px',
                border: '1px solid var(--surface-border)',
                background: 'var(--hover-bg)',
                color: 'var(--text-primary)',
                cursor: 'pointer',
                textAlign: 'left'
              }}
            >
              <div>
                <div style={{ fontWeight: 'bold', fontSize: '0.92rem' }}>Cette séance uniquement</div>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                  Absent seulement pour le {event.date}
                </div>
              </div>
              <span style={{ color: '#f87171', fontWeight: 'bold', fontSize: '1.1rem' }}>➜</span>
            </button>

            {/* Option 2: Absent pour toutes les séances futures de la série */}
            {matchingFutureEvents.length > 1 && (
              <button
                type="button"
                onClick={handleAbsentAllSeries}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '12px 14px',
                  borderRadius: '10px',
                  border: '1px solid rgba(239, 68, 68, 0.4)',
                  background: 'rgba(239, 68, 68, 0.12)',
                  color: '#f87171',
                  cursor: 'pointer',
                  textAlign: 'left'
                }}
              >
                <div>
                  <div style={{ fontWeight: 'bold', fontSize: '0.92rem' }}>
                    Tous les « {event.type} » à venir
                  </div>
                  <div style={{ fontSize: '0.78rem', color: '#fca5a5', marginTop: '2px' }}>
                    Absent sur les {matchingFutureEvents.length} séances à venir
                  </div>
                </div>
                <span style={{ color: '#f87171', fontWeight: 'bold', fontSize: '1.1rem' }}>➜</span>
              </button>
            )}

            {/* Option 3: Absent cette séance mais Jsp pour les suivantes */}
            {nextFutureEvents.length > 0 && (
              <button
                type="button"
                onClick={handleAbsentResetNextToUnknown}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '12px 14px',
                  borderRadius: '10px',
                  border: '1px solid rgba(234, 179, 8, 0.4)',
                  background: 'rgba(234, 179, 8, 0.1)',
                  color: '#facc15',
                  cursor: 'pointer',
                  textAlign: 'left'
                }}
              >
                <div>
                  <div style={{ fontWeight: 'bold', fontSize: '0.92rem', color: 'var(--text-primary)' }}>
                    Absent ici, mais <span style={{ color: '#facc15' }}>« Jsp »</span> pour la suite
                  </div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                    Absent le {event.date} et remet les {nextFutureEvents.length} suivante{nextFutureEvents.length > 1 ? 's' : ''} en « Jsp »
                  </div>
                </div>
                <span style={{ color: '#facc15', fontWeight: 'bold', fontSize: '1.1rem' }}>➜</span>
              </button>
            )}

            {/* Option 4: Remettre toutes les séances à venir en Jsp */}
            {matchingFutureEvents.length > 1 && (
              <button
                type="button"
                onClick={handleResetAllToUnknown}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '12px 14px',
                  borderRadius: '10px',
                  border: '1px solid rgba(59, 130, 246, 0.4)',
                  background: 'rgba(59, 130, 246, 0.1)',
                  color: '#60a5fa',
                  cursor: 'pointer',
                  textAlign: 'left'
                }}
              >
                <div>
                  <div style={{ fontWeight: 'bold', fontSize: '0.92rem' }}>
                    Remettre toutes les séances à venir en « Jsp »
                  </div>
                  <div style={{ fontSize: '0.78rem', color: '#93c5fd', marginTop: '2px' }}>
                    Réinitialise en « Jsp » les {matchingFutureEvents.length} séances de type « {event.type} »
                  </div>
                </div>
                <span style={{ color: '#60a5fa', fontWeight: 'bold', fontSize: '1.1rem' }}>➜</span>
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setShowAbsentSeriesModal(false);
            }}
            style={{
              padding: '10px',
              borderRadius: '8px',
              border: '1px solid var(--surface-border)',
              background: 'transparent',
              color: 'var(--text-secondary)',
              cursor: 'pointer',
              fontSize: '0.88rem',
              marginTop: '4px'
            }}
          >
            Annuler
          </button>
        </div>
      </div>
    );
  };

  // Synchronise le state local si l'event change (ex: via Server-Sent Events / DATA_UPDATED)
  useEffect(() => {
    setEquipesPresents(event.equipesPresents || []);
    setJoueursPresents(event.joueursPresents || []);
    setJoueursAbsents(event.joueursAbsents || []);
    setJoueursNonJoueurs(event.joueursNonJoueurs || []);
    setGuestPlayers(event.guestPlayers || []);
    setRetards(event.retard || {});
    setDepartAnticipes(event.departAnticipe || {});
    setPlayerTeamSnapshot(event.playerTeamSnapshot || {});

    // Synchroniser aussi les équipes d'entraînement et leurs postes
    const updatedTeams = (event.trainingTeams || []).map((group: any) =>
      group.map((item: any) => (typeof item === 'string' ? item : item.id))
    );
    const updatedPositions: Record<string, string> = {};
    (event.trainingTeams || []).forEach((group: any) => {
      group.forEach((item: any) => {
        if (typeof item !== 'string' && item.position) {
          updatedPositions[item.id] = item.position;
        }
      });
    });
    setTrainingTeams(updatedTeams);
    setTrainingPositions(updatedPositions);

    // Synchroniser le commentaire et ses images
    const parsed = parseComment(event.commentaire);
    setCommentaireText(parsed.text);
    setCommentImages(parsed.images);

    stateRefs.current = {
      equipesPresents: event.equipesPresents || [],
      joueursPresents: event.joueursPresents || [],
      joueursAbsents: event.joueursAbsents || [],
      joueursNonJoueurs: event.joueursNonJoueurs || [],
      guestPlayers: event.guestPlayers || [],
      retards: event.retard || {},
      departAnticipes: event.departAnticipe || {},
      playerTeamSnapshot: event.playerTeamSnapshot || {},
      commentaireText: parsed.text,
      commentImages: parsed.images
    };
  }, [
    event.equipesPresents,
    event.joueursPresents,
    event.joueursAbsents,
    event.joueursNonJoueurs,
    event.guestPlayers,
    event.retard,
    event.departAnticipe,
    event.trainingTeams,
    event.teams_locked,
    event.playerTeamSnapshot,
    event.commentaire
  ]);

  const [expandedTeamIds, setExpandedTeamIds] = useState<string[]>([]);
  const [showSearchBuffer, setShowSearchBuffer] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [lightboxImg, setLightboxImg] = useState<string | null>(null);

  // États pour la gestion des matchs
  const [showMatchModal, setShowMatchModal] = useState(false);
  const [selectedMatchId, setSelectedMatchId] = useState<string | null>(null);

  // État pour la génération des équipes d'entraînement
  const initialTrainingTeams = (event.trainingTeams || []).map((group: any) => group.map((item: any) => typeof item === 'string' ? item : item.id));
  const initialTrainingPositions: Record<string, string> = {};
  (event.trainingTeams || []).forEach((group: any) => {
    group.forEach((item: any) => {
      if (typeof item !== 'string' && item.position) {
        initialTrainingPositions[item.id] = item.position;
      }
    });
  });

  const [trainingTeams, setTrainingTeams] = useState<string[][]>(initialTrainingTeams);
  const [trainingPositions, setTrainingPositions] = useState<Record<string, string>>(initialTrainingPositions);
  const [isLocked, setIsLocked] = useState<boolean>(event.teams_locked === 1);
  const [viewMode, setViewMode] = useState<'list' | 'hexagon'>('hexagon');

  // Ref pour le formulaire (bouton Enregistrer flottant)
  const formRef = React.useRef<HTMLFormElement>(null);

  const changeViewMode = (mode: 'list' | 'hexagon') => {
    if (!('startViewTransition' in document)) {
      setViewMode(mode);
    } else {
      (document as any).startViewTransition(() => {
        flushSync(() => {
          setViewMode(mode);
        });
      });
    }
  };

  const handleCloseModal = () => {
    saveEventChanges({});
    onClose();
  };

  const [nbTrainingTeams, setNbTrainingTeams] = useState<number>(() => {
    const saved = localStorage.getItem('presence_nbTrainingTeams');
    return saved ? parseInt(saved, 10) : 2;
  });
  const [earlyDepartureTreatment, setEarlyDepartureTreatment] = useState<'normal' | 'exclude' | 'balance'>(() => {
    const saved = localStorage.getItem('presence_earlyDepartureTreatment');
    return (saved === 'normal' || saved === 'exclude' || saved === 'balance') ? (saved as 'normal' | 'exclude' | 'balance') : 'balance';
  });

  // Signature des paramètres de la dernière génération. Si on regarde ce bouton
  // deux fois de suite sans avoir rien touché, c'est que l'utilisateur redemande
  // un autre tirage : le mode 'note' secoue alors légèrement les notes.
  const lastGenerationRef = useRef<string | null>(null);

  // États pour l'échange de joueurs (style iOS)
  const [selectedSwapPlayerId, setSelectedSwapPlayerId] = useState<string | null>(null);
  const [swappingPlayerIds, setSwappingPlayerIds] = useState<string[]>([]);

  // État pour le lien vidéo
  const [videoLinkState, setVideoLinkState] = useState<string>(event.videoLink || '');

  // Warning si les équipes sont périmées (départ anticipé modifié après génération)
  const [teamsOutdated, setTeamsOutdated] = useState<boolean>(false);

  // Résultats des matchs joués entre équipes d'entraînement (19/07/2026, idée de
  // Lucas + Kaelig) : capture pour constituer une base de données long terme.
  type TrainingMatch = { id: string; teamALabel: string; teamAPlayers: string[]; scoreA: number; teamBLabel: string; teamBPlayers: string[]; scoreB: number };
  const [trainingMatchesList, setTrainingMatchesList] = useState<TrainingMatch[]>([]);
  type MatchDraft = { teamA: number | ''; scoreA: string; teamB: number | ''; scoreB: string };
  const [matchDrafts, setMatchDrafts] = useState<MatchDraft[]>([]);

  useEffect(() => {
    let cancelled = false;
    fetch(`${API_URL}/events/${event.id}/training-matches`, {
      headers: { 'Authorization': `Bearer ${token}` }
    })
      .then(res => res.ok ? res.json() : { matches: [] })
      .then(resData => { if (!cancelled) setTrainingMatchesList(resData.matches || []); })
      .catch(() => { if (!cancelled) setTrainingMatchesList([]); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [event.id]);

  const handleAddMatchDraft = () => {
    setMatchDrafts(prev => [...prev, { teamA: '', scoreA: '', teamB: '', scoreB: '' }]);
  };

  const handleUpdateMatchDraft = (idx: number, field: keyof MatchDraft, value: string) => {
    setMatchDrafts(prev => prev.map((d, i) => {
      if (i !== idx) return d;
      if (field === 'teamA' || field === 'teamB') {
        return { ...d, [field]: value === '' ? '' : Number(value) };
      }
      return { ...d, [field]: value };
    }));
  };

  const handleDiscardMatchDraft = (idx: number) => {
    setMatchDrafts(prev => prev.filter((_, i) => i !== idx));
  };

  const handleSaveMatchDraft = async (idx: number) => {
    const draft = matchDrafts[idx];
    if (draft.teamA === '' || draft.teamB === '' || draft.scoreA === '' || draft.scoreB === '') {
      alert('Choisis les deux équipes et renseigne les deux scores.');
      return;
    }
    if (draft.teamA === draft.teamB) {
      alert('Choisis deux équipes différentes.');
      return;
    }
    try {
      const res = await fetch(`${API_URL}/events/${event.id}/training-matches`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({
          teamAIndex: draft.teamA,
          scoreA: parseInt(draft.scoreA, 10),
          teamBIndex: draft.teamB,
          scoreB: parseInt(draft.scoreB, 10)
        })
      });
      const resData = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(resData.error || `Erreur serveur (${res.status})`);
      setTrainingMatchesList(prev => [...prev, resData.match]);
      setMatchDrafts(prev => prev.filter((_, i) => i !== idx));
    } catch (err: any) {
      alert("Erreur lors de l'enregistrement du match : " + (err.message || err));
    }
  };

  const handleDeleteTrainingMatch = async (matchId: string) => {
    if (!window.confirm('Supprimer ce résultat de match ?')) return;
    try {
      const res = await fetch(`${API_URL}/training-matches/${matchId}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (!res.ok) {
        const resData = await res.json().catch(() => ({}));
        throw new Error(resData.error || `Erreur serveur (${res.status})`);
      }
      setTrainingMatchesList(prev => prev.filter(m => m.id !== matchId));
    } catch (err: any) {
      alert('Erreur lors de la suppression : ' + (err.message || err));
    }
  };

  const shortNamesMap = getPlayerShortNamesMap(data.players);

  // Un départ est considéré "anticipé" seulement si l'heure est STRICTEMENT avant la fin de l'entraînement.
  const isActuallyEarlyDeparture = (departTime: string | undefined): boolean => {
    if (!departTime || !event.endTime) return false;
    return departTime < event.endTime;
  };

  const unassignedPlayers = trainingTeams.length > 0 
    ? [...joueursPresents.filter(pid => !joueursNonJoueurs.includes(pid)), ...guestPlayers.map(g => g.id)]
        .filter(pid => !trainingTeams.some(group => group.includes(pid)))
        .filter(pid => earlyDepartureTreatment !== 'exclude' || !isActuallyEarlyDeparture(departAnticipes[pid]))
    : [];

  const absentAssignedPlayers = trainingTeams.length > 0
    ? trainingTeams.flatMap(g => g).filter(pid => !joueursPresents.includes(pid) && !guestPlayers.some(g => g.id === pid))
    : [];

  const handleAddPlayerToTrainingTeam = (playerId: string, teamIndex: number) => {
    if (user?.role !== 'admin') return;
    const nextTeams = trainingTeams.map((group, idx) => {
      if (idx === teamIndex) {
        return [...group, playerId];
      }
      return [...group];
    });
    setTrainingTeams(nextTeams);
    saveEventChanges({}, nextTeams);
  };

  const removePlayerFromTrainingTeamsLocal = (playerId: string) => {
    setTrainingTeams(prev => {
      if (prev.length === 0) return prev;
      const nextTeams = prev.map(group => group.filter(pid => pid !== playerId));
      return JSON.stringify(prev) !== JSON.stringify(nextTeams) ? nextTeams : prev;
    });
  };

  const handleRemovePlayerFromTrainingTeam = (playerId: string) => {
    if (!user || isLocked) return;
    const nextTeams = trainingTeams.map(group => group.filter(pid => pid !== playerId));
    setTrainingTeams(nextTeams);
    saveEventChanges({}, nextTeams);
  };

  // --- Snapshot d'équipe -------------------------------------------------------
  // Retourne l'ID de l'équipe d'un joueur en privilégiant le snapshot historique.
  // Pour les événements passés : préserve l'équipe au moment de la présence.
  // Pour les événements futurs : utilise l'équipe actuelle.
  const getPlayerTeamId = (playerId: string): string => {
    const team = data.teams.find(t => t.players?.includes(playerId) || t.coaches?.includes(playerId));
    return team?.id_equipe || '';
  };

  // Enregistre l'équipe actuelle du joueur dans le snapshot (seulement si pas déjà présent).
  // Retourne le nouveau snapshot.
  const captureTeamSnapshot = (playerId: string): Record<string, string> => {
    const current = stateRefs.current.playerTeamSnapshot;
    // Ne pas écraser : on veut conserver l'équipe au PREMIER passage
    if (current[playerId] !== undefined) return current;
    const teamId = getPlayerTeamId(playerId);
    if (!teamId) return current;
    const next = { ...current, [playerId]: teamId };
    stateRefs.current.playerTeamSnapshot = next;
    setPlayerTeamSnapshot(next);
    return next;
  };

  // Efface l'entrée snapshot d'un joueur (appelé quand il est marqué absent/inconnu,
  // pour que la prochaine fois qu'il est marqué présent on capture son équipe actuelle).
  const clearTeamSnapshot = (playerId: string): Record<string, string> => {
    const current = stateRefs.current.playerTeamSnapshot;
    if (current[playerId] === undefined) return current;
    const next = { ...current };
    delete next[playerId];
    stateRefs.current.playerTeamSnapshot = next;
    setPlayerTeamSnapshot(next);
    return next;
  };
  // ---------------------------------------------------------------------------

  const saveEventChanges = (
    updatedFields: Omit<Partial<EventData>, 'trainingTeams'>,
    newTeams?: string[][],
    newPositions?: Record<string, string>
  ) => {
    // Synchronize refs with explicitly updated fields so that concurrent updates don't miss them
    if (updatedFields.equipesPresents !== undefined) stateRefs.current.equipesPresents = updatedFields.equipesPresents;
    if (updatedFields.joueursPresents !== undefined) stateRefs.current.joueursPresents = updatedFields.joueursPresents;
    if (updatedFields.joueursAbsents !== undefined) stateRefs.current.joueursAbsents = updatedFields.joueursAbsents;
    if (updatedFields.joueursNonJoueurs !== undefined) stateRefs.current.joueursNonJoueurs = updatedFields.joueursNonJoueurs;
    if (updatedFields.guestPlayers !== undefined) stateRefs.current.guestPlayers = updatedFields.guestPlayers;
    if (updatedFields.retard !== undefined) stateRefs.current.retards = updatedFields.retard;
    if (updatedFields.departAnticipe !== undefined) stateRefs.current.departAnticipes = updatedFields.departAnticipe;
    if (updatedFields.playerTeamSnapshot !== undefined) stateRefs.current.playerTeamSnapshot = updatedFields.playerTeamSnapshot;
    if (updatedFields.commentaire !== undefined) {
      const parsed = parseComment(updatedFields.commentaire);
      stateRefs.current.commentaireText = parsed.text;
      stateRefs.current.commentImages = parsed.images;
    }

    // Utiliser les équipes/positions passées explicitement (état pas encore mis à jour par React)
    // ou celles du state courant en fallback.
    const teamsToSave = newTeams ?? trainingTeams;
    const positionsToSave = newPositions ?? trainingPositions;

    updateEvent({
      ...event,
      equipesPresents: stateRefs.current.equipesPresents,
      joueursPresents: stateRefs.current.joueursPresents,
      joueursAbsents: stateRefs.current.joueursAbsents,
      joueursNonJoueurs: stateRefs.current.joueursNonJoueurs,
      guestPlayers: stateRefs.current.guestPlayers,
      commentaire: updatedFields.commentaire !== undefined
        ? updatedFields.commentaire
        : serializeComment(stateRefs.current.commentaireText, stateRefs.current.commentImages),
      retard: stateRefs.current.retards,
      departAnticipe: stateRefs.current.departAnticipes,
      is_canceled: isCanceledState,
      videoLink: videoLinkState.trim() || undefined,
      trainingTeams: teamsToSave.length > 0
        ? teamsToSave.map(group => group.map(id => ({ id, position: positionsToSave[id] || 'Unknown' })))
        : undefined,
      teams_locked: isLocked ? 1 : 0,
      playerTeamSnapshot: stateRefs.current.playerTeamSnapshot,
      ...updatedFields
    });
  };


  const handleAddGuest = (name: string, level: string, note?: number, postes_souhaites?: string[]) => {
    if (!name.trim()) return;
    const newGuest = { 
      id: `guest_${Date.now()}`, 
      name: name.trim(), 
      level, 
      note,
      postes_souhaites: postes_souhaites && postes_souhaites.length > 0 ? [...postes_souhaites] : ['A', 'P', 'Avc', 'Ar']
    };
    const nextGuests = [...guestPlayers, newGuest];
    setGuestPlayers(nextGuests);
    stateRefs.current.guestPlayers = nextGuests;
    const nextPresents = Array.from(new Set([...joueursPresents, newGuest.id]));
    setJoueursPresents(nextPresents);
    stateRefs.current.joueursPresents = nextPresents;
    saveEventChanges({ guestPlayers: nextGuests, joueursPresents: nextPresents });
    setNewGuestPositions(['A', 'P', 'Avc', 'Ar']);
    setNewGuestSwapIdx(null);
  };

  const handleGuestPositionsChange = (guestId: string, positions: string[]) => {
    const nextGuests = guestPlayers.map(g => (g.id === guestId ? { ...g, postes_souhaites: positions } : g));
    setGuestPlayers(nextGuests);
    saveEventChanges({ guestPlayers: nextGuests });
  };

  // Note d'un invité : éphémère. Elle est stockée dans l'événement, jamais dans une
  // fiche joueur. Laissée vide, on retombe sur la moyenne des notes de l'équipe
  // correspondant au niveau déclaré à l'ajout.
  const parseNote = (raw: string): number | undefined => {
    const trimmed = raw.trim();
    if (trimmed === '') return undefined;
    const parsed = parseFloat(trimmed.replace(',', '.'));
    if (isNaN(parsed)) return undefined;
    return Math.min(20, Math.max(0, parsed));
  };

  const handleGuestNoteChange = (guestId: string, raw: string) => {
    const note = parseNote(raw);
    const nextGuests = guestPlayers.map(g => (g.id === guestId ? { ...g, note } : g));
    setGuestPlayers(nextGuests);
    saveEventChanges({ guestPlayers: nextGuests });
  };

  const handleRemoveGuest = (guestId: string) => {
    const nextGuests = guestPlayers.filter(g => g.id !== guestId);
    setGuestPlayers(nextGuests);
    // Also remove from trainingTeams if present
    const nextTeams = trainingTeams.map(group => group.filter(pid => pid !== guestId));
    setTrainingTeams(nextTeams);
    saveEventChanges({ guestPlayers: nextGuests }, nextTeams);
  };

  const handleRetardChange = (playerId: string, val: number) => {
    const next = { ...retards };
    if (val <= 0) {
      delete next[playerId];
    } else {
      next[playerId] = val;
    }
    setRetards(next);
    const currentStatus = joueursPresents.includes(playerId) ? 'present' : 
                          joueursAbsents.includes(playerId) ? 'absent' : 
                          joueursNonJoueurs.includes(playerId) ? 'not_playing' : 'unknown';
    updateRsvp(event.id, playerId, currentStatus, val, departAnticipes[playerId]);
  };

  const handleDepartAnticipeChange = (playerId: string, val: string) => {
    const next = { ...departAnticipes };
    if (!val || val.trim() === '') {
      delete next[playerId];
    } else {
      next[playerId] = val;
    }
    setDepartAnticipes(next);
    const currentStatus = joueursPresents.includes(playerId) ? 'present' : 
                          joueursAbsents.includes(playerId) ? 'absent' : 
                          joueursNonJoueurs.includes(playerId) ? 'not_playing' : 'unknown';
    updateRsvp(event.id, playerId, currentStatus, retards[playerId], val);
    // Si les équipes d'entraînement sont déjà générées, signaler qu'elles sont peut-être périmées
    if (trainingTeams.length > 0) {
      setTeamsOutdated(true);
    }
  };

  const currentPlayerId = user?.playerId;
  const isOwnPresent = currentPlayerId ? joueursPresents.includes(currentPlayerId) : false;
  const isOwnAbsent = currentPlayerId ? joueursAbsents.includes(currentPlayerId) : false;
  const isOwnNotPlaying = currentPlayerId ? joueursNonJoueurs.includes(currentPlayerId) : false;
  const isOwnUnknown = !isOwnPresent && !isOwnAbsent && !isOwnNotPlaying;

  const handleOwnRsvpChange = (status: 'present' | 'absent' | 'not_playing' | 'unknown') => {
    if (!currentPlayerId) return;
    if (status === 'present') {
      setJoueursPresents(prev => prev.includes(currentPlayerId) ? prev : [...prev, currentPlayerId]);
      setJoueursAbsents(prev => prev.filter(id => id !== currentPlayerId));
      setJoueursNonJoueurs(prev => prev.filter(id => id !== currentPlayerId));
    } else if (status === 'absent') {
      setJoueursAbsents(prev => prev.includes(currentPlayerId) ? prev : [...prev, currentPlayerId]);
      setJoueursPresents(prev => prev.filter(id => id !== currentPlayerId));
      setJoueursNonJoueurs(prev => prev.filter(id => id !== currentPlayerId));
      setRetards(prev => {
        const next = { ...prev };
        delete next[currentPlayerId];
        return next;
      });
      setDepartAnticipes(prev => {
        const next = { ...prev };
        delete next[currentPlayerId];
        return next;
      });
    } else if (status === 'not_playing') {
      setJoueursNonJoueurs(prev => prev.includes(currentPlayerId) ? prev : [...prev, currentPlayerId]);
      setJoueursPresents(prev => prev.filter(id => id !== currentPlayerId));
      setJoueursAbsents(prev => prev.filter(id => id !== currentPlayerId));
      setRetards(prev => {
        const next = { ...prev };
        delete next[currentPlayerId];
        return next;
      });
      setDepartAnticipes(prev => {
        const next = { ...prev };
        delete next[currentPlayerId];
        return next;
      });
    } else {
      setJoueursPresents(prev => prev.filter(id => id !== currentPlayerId));
      setJoueursAbsents(prev => prev.filter(id => id !== currentPlayerId));
      setJoueursNonJoueurs(prev => prev.filter(id => id !== currentPlayerId));
      setRetards(prev => {
        const next = { ...prev };
        delete next[currentPlayerId];
        return next;
      });
      setDepartAnticipes(prev => {
        const next = { ...prev };
        delete next[currentPlayerId];
        return next;
      });
    }
    if (trainingTeams.length > 0) setTeamsOutdated(true);
    updateRsvp(event.id, currentPlayerId, status, retards[currentPlayerId], departAnticipes[currentPlayerId]);
  };

  const ownRetard = currentPlayerId ? retards[currentPlayerId] || 0 : 0;
  const ownDepart = currentPlayerId ? departAnticipes[currentPlayerId] || '' : '';

  const handleOwnRetardChange = (val: number) => {
    if (!currentPlayerId) return;
    handleRetardChange(currentPlayerId, val);
  };

  const handleOwnDepartChange = (val: string) => {
    if (!currentPlayerId) return;
    handleDepartAnticipeChange(currentPlayerId, val);
  };

  const canSave = hasEditPermission || (isFuture && !!currentPlayerId);

  // Gérer le changement d'un joueur (checkbox passé)
  const handlePlayerChange = (playerId: string, checked: boolean) => {
    let newPlayers = [...joueursPresents];
    if (checked) {
      if (!newPlayers.includes(playerId)) newPlayers.push(playerId);
      // Capturer l'équipe actuelle si pas encore dans le snapshot
      captureTeamSnapshot(playerId);
    } else {
      newPlayers = newPlayers.filter(p => p !== playerId);
      // Effacer le snapshot pour que la prochaine présence capture l'équipe courante
      clearTeamSnapshot(playerId);
    }
    setJoueursPresents(newPlayers);

    // Mettre à jour l'état des équipes correspondantes
    let newTeams = [...equipesPresents];
    data.teams.forEach(team => {
      const playerIdsInTeam = (team.players || []).filter(Boolean);

      if (playerIdsInTeam.length === 0) return;

      // Si tous les joueurs de cette équipe sont cochés
      const allChecked = playerIdsInTeam.every(pid => {
        if (pid === playerId) return checked;
        return newPlayers.includes(pid);
      });

      if (allChecked) {
        if (!newTeams.includes(team.name)) newTeams.push(team.name);
      } else {
        newTeams = newTeams.filter(t => t !== team.name);
      }
    });
    setEquipesPresents(newTeams);

    // Auto-save via updateRsvp
    updateRsvp(event.id, playerId, checked ? 'present' : 'unknown', retards[playerId], departAnticipes[playerId]);
    if (trainingTeams.length > 0) setTeamsOutdated(true);
  };

  const handlePlayerRsvpChange = (playerId: string, status: 'present' | 'absent' | 'not_playing' | 'unknown') => {
    let newPresents = [...joueursPresents];
    let newAbsents = [...joueursAbsents];
    let newNonJoueurs = [...joueursNonJoueurs];
    const nextRetards = { ...retards };
    const nextDeparts = { ...departAnticipes };

    if (status === 'present') {
      if (!newPresents.includes(playerId)) newPresents.push(playerId);
      newAbsents = newAbsents.filter(p => p !== playerId);
      newNonJoueurs = newNonJoueurs.filter(p => p !== playerId);
      // Capturer l'équipe actuelle si pas encore dans le snapshot
      captureTeamSnapshot(playerId);
    } else if (status === 'not_playing') {
      newPresents = newPresents.filter(p => p !== playerId);
      newAbsents = newAbsents.filter(p => p !== playerId);
      if (!newNonJoueurs.includes(playerId)) newNonJoueurs.push(playerId);
      delete nextRetards[playerId];
      delete nextDeparts[playerId];
      setRetards(nextRetards);
      setDepartAnticipes(nextDeparts);
      removePlayerFromTrainingTeamsLocal(playerId);
      // NJP = physiquement présent, capturer le snapshot aussi
      captureTeamSnapshot(playerId);
    } else if (status === 'absent') {
      newPresents = newPresents.filter(p => p !== playerId);
      newNonJoueurs = newNonJoueurs.filter(p => p !== playerId);
      if (!newAbsents.includes(playerId)) newAbsents.push(playerId);
      delete nextRetards[playerId];
      delete nextDeparts[playerId];
      setRetards(nextRetards);
      setDepartAnticipes(nextDeparts);
      removePlayerFromTrainingTeamsLocal(playerId);
      // Absent : effacer le snapshot pour recapturer l'équipe actuelle si re-marqué présent
      clearTeamSnapshot(playerId);
    } else {
      newPresents = newPresents.filter(p => p !== playerId);
      newAbsents = newAbsents.filter(p => p !== playerId);
      newNonJoueurs = newNonJoueurs.filter(p => p !== playerId);
      delete nextRetards[playerId];
      delete nextDeparts[playerId];
      setRetards(nextRetards);
      setDepartAnticipes(nextDeparts);
      removePlayerFromTrainingTeamsLocal(playerId);
      clearTeamSnapshot(playerId);
    }

    setJoueursPresents(newPresents);
    setJoueursAbsents(newAbsents);
    setJoueursNonJoueurs(newNonJoueurs);

    // Mettre à jour l'état des équipes correspondantes
    let newTeams = [...equipesPresents];
    data.teams.forEach(team => {
      const playerIdsInTeam = (team.players || []).filter(Boolean);
      if (playerIdsInTeam.length === 0) return;
      const allChecked = playerIdsInTeam.every(pid => newPresents.includes(pid));
      if (allChecked) {
        if (!newTeams.includes(team.name)) newTeams.push(team.name);
      } else {
        newTeams = newTeams.filter(t => t !== team.name);
      }
    });
    setEquipesPresents(newTeams);

    // Auto-save via updateRsvp
    updateRsvp(event.id, playerId, status, retards[playerId], departAnticipes[playerId]);
    if (trainingTeams.length > 0) setTeamsOutdated(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    saveEventChanges({});
    onClose();
  };

  const handleDelete = () => {
    if (window.confirm("Supprimer cet événement ? Il sera placé dans la corbeille.")) {
      deleteEvent(event.id);
      onClose();
    }
  };

  // Filtrer les matchs de cet événement
  const eventMatchs = data.matchs.filter(m => m.event_id === event.id);

  // Calculer la durée sportive et le temps d'investissement personnel
  const totalDuration = getEventTotalMinutes(event);
  const isMatchBased = event.type === 'Tournois' || event.type === 'championnat';
  
  const sportDuration = event.effortDuration !== undefined && event.effortDuration !== null
    ? event.effortDuration
    : (isMatchBased
        ? eventMatchs.reduce((sum, m) => sum + (m.halfTimeDuration * 2) + m.pauseDuration, 0)
        : totalDuration);

  const personalDuration = totalDuration;

  const handleOpenAddMatch = () => {
    setSelectedMatchId(null);
    setShowMatchModal(true);
  };

  const handleOpenEditMatch = (matchId: string) => {
    setSelectedMatchId(matchId);
    setShowMatchModal(true);
  };

  // Génération d'équipes d'entraînement
  const isTrainingEvent = event.allowTeamGeneration !== false;

  // --- Notes de niveau /20 ---------------------------------------------------
  // Les notes elles-memes ne transitent plus par le client (secretes, meme pour
  // l'admin) : la generation "Par note" est desormais entierement calculee cote
  // serveur (POST /api/events/:id/generate-teams-by-note), qui ne renvoie que des
  const applyAutoPositions = (newTeams: string[][]) => {
    const newPositions = { ...trainingPositions };
    newTeams.forEach(team => {
      team.forEach(pid => {
        newPositions[pid] = 'Unknown';
      });
    });
    setTrainingPositions(newPositions);
    return newPositions;
  };

  const generateTrainingTeamsByClub = () => {
    let presentPlayerIds = [...joueursPresents].filter(pid => !joueursNonJoueurs.includes(pid));
    guestPlayers.forEach(g => {
      if (!presentPlayerIds.includes(g.id)) presentPlayerIds.push(g.id);
    });

    if (earlyDepartureTreatment === 'exclude') {
      presentPlayerIds = presentPlayerIds.filter(pid => !isActuallyEarlyDeparture(departAnticipes[pid]));
    }

    if (presentPlayerIds.length === 0) {
      alert('Aucun joueur présent pour générer des équipes.');
      return;
    }

    const groupsByClub: Record<string, string[]> = {};
    
    presentPlayerIds.forEach(pid => {
      let teamId = 'sans-equipe';
      let playerTeam = data.teams.find(t => t.players && t.players.includes(pid));
      if (!playerTeam) {
        playerTeam = data.teams.find(t => t.coaches && t.coaches.includes(pid));
      }
      if (playerTeam) {
        teamId = playerTeam.id_equipe;
      }
      if (!groupsByClub[teamId]) {
        groupsByClub[teamId] = [];
      }
      groupsByClub[teamId].push(pid);
    });

    const sortedTeams: string[][] = [];
    data.teams.forEach(t => {
      if (groupsByClub[t.id_equipe]) {
        sortedTeams.push(groupsByClub[t.id_equipe]);
        delete groupsByClub[t.id_equipe];
      }
    });
    
    Object.values(groupsByClub).forEach(group => sortedTeams.push(group));
    const newTeams = sortedTeams.filter(g => g.length > 0);

    setTrainingTeams(newTeams);
    applyAutoPositions(newTeams);
    saveEventChanges({}, newTeams);
    lastGenerationRef.current = JSON.stringify({ mode: 'club', nb: newTeams.length });
    setTeamsOutdated(false);
  };

  // Matrice des quotas de postes par effectif d'équipe (selon Poste en fonction du nombre du joueur - Feuille 1.csv)
  const getTargetPositionsQuota = (teamSize: number) => {
    if (teamSize <= 3) {
      return { Ar: 1, Avc: 1, P: Math.max(0, teamSize - 2), A: 0 };
    } else if (teamSize === 4) {
      return { Ar: 1, Avc: 1, P: 1, A: 1 };
    } else if (teamSize === 5) {
      return { Ar: 1, Avc: 1, P: 1, A: 2 };
    } else if (teamSize === 6) {
      return { Ar: 1, Avc: 1, P: 2, A: 2 };
    } else if (teamSize === 7) {
      return { Ar: 1, Avc: 1, P: 2, A: 3 };
    } else if (teamSize === 8) {
      return { Ar: 1, Avc: 1, P: 3, A: 3 };
    } else if (teamSize === 9) {
      return { Ar: 1, Avc: 1, P: 3, A: 4 };
    } else if (teamSize === 10) {
      return { Ar: 1, Avc: 2, P: 3, A: 4 };
    } else if (teamSize === 11) {
      return { Ar: 1, Avc: 2, P: 4, A: 4 };
    } else if (teamSize === 12) {
      return { Ar: 2, Avc: 2, P: 4, A: 4 };
    } else {
      // > 12 joueurs : complété en ailiers
      return { Ar: 2, Avc: 2, P: 4, A: teamSize - 8 };
    }
  };

  const generateTrainingTeams = async (mode: 'option_a' | 'balanced' | 'random' | 'note' | 'option_d') => {
    // 1. Filtrer les joueurs présents selon l'option choisie
    let presentPlayerIds = [...joueursPresents].filter(pid => !joueursNonJoueurs.includes(pid));
    guestPlayers.forEach(g => {
      if (!presentPlayerIds.includes(g.id)) presentPlayerIds.push(g.id);
    });

    if (earlyDepartureTreatment === 'exclude') {
      presentPlayerIds = presentPlayerIds.filter(pid => !isActuallyEarlyDeparture(departAnticipes[pid]));
    }

    if (presentPlayerIds.length === 0) {
      alert('Aucun joueur présent pour générer des équipes.');
      return;
    }

    const signature = JSON.stringify({
      mode,
      nb: nbTrainingTeams,
      departure: earlyDepartureTreatment,
      players: [...presentPlayerIds].sort().map(pid => [pid, departAnticipes[pid] || null])
    });
    const isRegeneration = lastGenerationRef.current === signature;
    lastGenerationRef.current = signature;

    // Préparer les groupes d'entraînement
    const groups: string[][] = Array.from({ length: nbTrainingTeams }, () => []);

    const shuffleArray = <T,>(array: T[]): T[] => {
      const arr = [...array];
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
      }
      return arr;
    };

    if (mode === 'note') {
      // --- Option B : Répartition par note de niveau /20 ---
      const leavingIds = presentPlayerIds.filter(pid => isActuallyEarlyDeparture(departAnticipes[pid]));
      const presentGuests = guestPlayers.filter(g => presentPlayerIds.includes(g.id));

      try {
        const res = await fetch(`${API_URL}/events/${event.id}/generate-teams-by-note`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
          body: JSON.stringify({
            presentPlayerIds,
            leavingIds,
            guestPlayers: presentGuests.map(g => ({ id: g.id, level: g.level, note: g.note })),
            nbTeams: nbTrainingTeams,
            balanceLeaves: earlyDepartureTreatment === 'balance',
            regenerate: isRegeneration
          })
        });
        const resData = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(resData.error || `Erreur serveur (${res.status})`);

        const newTeams: string[][] = Array.isArray(resData.teams) ? resData.teams : [];
        setTrainingTeams(newTeams);
        setTeamsOutdated(false);
        applyAutoPositions(newTeams);
        saveEventChanges({}, newTeams);
      } catch (err: any) {
        alert("Erreur lors de la génération par note : " + (err.message || err));
      }
      return;
    } else if (mode === 'random') {
      // --- Option C : Pur tirage aléatoire ---
      const shuffled = shuffleArray(presentPlayerIds);
      shuffled.forEach((id, i) => groups[i % nbTrainingTeams].push(id));
    } else if (mode === 'option_a' || mode === 'balanced') {
      // --- Option A : Répartition par Niveaux Club (Distribution Modulo) ---
      // 1. Ordre de niveau des équipes club
      const LEVEL_ORDER = ['1M', '1F', '2M', 'Junior', '3M', '3', '4', '4M', 'Cadet', 'Minime', 'Others'];
      const playersByLevel: Record<string, string[]> = {};
      LEVEL_ORDER.forEach(lvl => { playersByLevel[lvl] = []; });

      presentPlayerIds.forEach(pid => {
        let matchedLevel = 'Others';
        const player = data.players.find(p => p.id === pid);
        if (player) {
          const found = LEVEL_ORDER.find(lvl => player.teams && player.teams.includes(lvl));
          if (found) matchedLevel = found;
        } else {
          const guest = guestPlayers.find(g => g.id === pid);
          if (guest && guest.level) {
            const found = LEVEL_ORDER.find(lvl => lvl === guest.level);
            if (found) matchedLevel = found;
          }
        }
        playersByLevel[matchedLevel].push(pid);
      });

      // 2. Mélange aléatoire au sein de chaque équipe club
      LEVEL_ORDER.forEach(lvl => {
        playersByLevel[lvl] = shuffleArray(playersByLevel[lvl]);
      });

      // 3. Concaténation de la grande liste ordonnée par niveau
      const globalOrderedList: string[] = [];
      LEVEL_ORDER.forEach(lvl => {
        globalOrderedList.push(...playersByLevel[lvl]);
      });

      // 4. Distribution alternée 1 à 1 dans les équipes d'entraînement (modulo n)
      globalOrderedList.forEach((pid, idx) => {
        groups[idx % nbTrainingTeams].push(pid);
      });
    } else if (mode === 'option_d') {
      // --- Option D : Algorithme par Postes & Niveaux (3-3 avec quotas du CSV) ---
      const totalPlayers = presentPlayerIds.length;
      
      // Calcul des effectifs cibles par équipe
      const baseSize = Math.floor(totalPlayers / nbTrainingTeams);
      const remainder = totalPlayers % nbTrainingTeams;
      const targetSizes = Array.from({ length: nbTrainingTeams }, (_, idx) => 
        idx < remainder ? baseSize + 1 : baseSize
      );

      // Helper pour trouver l'équipe club ou le niveau indicatif d'un joueur
      const getPlayerClubTeam = (pid: string): string => {
        const player = data.players.find(p => p.id === pid);
        if (player) {
          if (player.teams && player.teams.length > 0) return player.teams[0];
          if (player.level) return player.level;
        }
        const guest = guestPlayers.find(g => g.id === pid);
        if (guest && guest.level) return guest.level;
        return 'sans-equipe';
      };

      // Helper pour parser et normaliser les postes souhaités
      const parseWishlist = (val: any): string[] => {
        let list = val;
        if (typeof val === 'string') {
          try { list = JSON.parse(val); } catch(e) { list = []; }
        }
        if (!Array.isArray(list)) list = [];
        return list.map((p: string) => {
          if (['Ag', 'Ad'].includes(p)) return 'A';
          if (['Pg', 'Pd'].includes(p)) return 'P';
          return p;
        }).filter(Boolean);
      };

      // Helper pour normaliser les 4 postes souhaités d'un joueur [1er phare, 2e, 3e, 4e]
      const getPlayerRankedPositions = (pid: string): string[] => {
        const player = data.players.find(p => p.id === pid);
        const guest = guestPlayers.find(g => g.id === pid);
        const souhaites = parseWishlist(player?.postes_souhaites || guest?.postes_souhaites);
        const defaultPos = ['A', 'P', 'Avc', 'Ar'];
        const result = [...souhaites];
        defaultPos.forEach(pos => {
          if (!result.includes(pos)) result.push(pos);
        });
        return result.slice(0, 4);
      };

      // Fonction d'exécution complète d'une répartition pour des quotas donnés
      const runOptionDGeneration = (quotas: { Ar: number; Avc: number; P: number; A: number }[]) => {
        const assigned: { Ar: string[]; Avc: string[]; P: string[]; A: string[]; all: string[] }[] = 
          Array.from({ length: nbTrainingTeams }, () => ({ Ar: [], Avc: [], P: [], A: [], all: [] }));
        const positions: Record<string, string> = {};
        let available = [...presentPlayerIds];

        const getCandidates = (role: string): string[] => {
          const candidates: string[] = [];
          const seen = new Set<string>();
          for (let rank = 0; rank < 4; rank++) {
            let atRank = available.filter(pid => {
              if (seen.has(pid)) return false;
              const pPositions = getPlayerRankedPositions(pid);
              return pPositions[rank] === role;
            });
            atRank.forEach(pid => seen.add(pid));
            // Pour les Pivots de repli (rank > 0), donner la priorité naturelle aux arrières (ligne arrière) qui n'ont pas eu la place Ar
            if (role === 'P' && rank > 0) {
              const fromAr = atRank.filter(pid => getPlayerRankedPositions(pid)[0] === 'Ar');
              const others = atRank.filter(pid => getPlayerRankedPositions(pid)[0] !== 'Ar');
              candidates.push(...shuffleArray(fromAr), ...shuffleArray(others));
            } else {
              candidates.push(...shuffleArray(atRank));
            }
          }
          return Array.from(new Set(candidates));
        };

        // 1. Arrières
        const arCandidates = getCandidates('Ar');
        for (const pid of arCandidates) {
          if (!available.includes(pid)) continue;
          const playerClub = getPlayerClubTeam(pid);
          const eligibleTeams = assigned
            .map((t, idx) => ({ t, idx }))
            .filter(({ t, idx }) => t.Ar.length < quotas[idx].Ar);

          if (eligibleTeams.length > 0) {
            eligibleTeams.sort((a, b) => {
              if (a.t.all.length !== b.t.all.length) return a.t.all.length - b.t.all.length;
              const sameClubA = a.t.all.filter(id => getPlayerClubTeam(id) === playerClub).length;
              const sameClubB = b.t.all.filter(id => getPlayerClubTeam(id) === playerClub).length;
              return sameClubA - sameClubB;
            });
            const teamIdx = eligibleTeams[0].idx;
            assigned[teamIdx].Ar.push(pid);
            assigned[teamIdx].all.push(pid);
            positions[pid] = 'Ar';
            available = available.filter(id => id !== pid);
          }
        }

        // 2. Avants-centres
        const avcCandidates = getCandidates('Avc');
        for (const pid of avcCandidates) {
          if (!available.includes(pid)) continue;
          const playerClub = getPlayerClubTeam(pid);
          let bestTeamIdx = assigned.findIndex((t, idx) => {
            if (t.Avc.length >= quotas[idx].Avc) return false;
            const arClubs = t.Ar.map(arId => getPlayerClubTeam(arId));
            return !arClubs.includes(playerClub);
          });
          if (bestTeamIdx === -1) {
            bestTeamIdx = assigned.findIndex((t, idx) => t.Avc.length < quotas[idx].Avc);
          }
          if (bestTeamIdx !== -1) {
            assigned[bestTeamIdx].Avc.push(pid);
            assigned[bestTeamIdx].all.push(pid);
            positions[pid] = 'Avc';
            available = available.filter(id => id !== pid);
          }
        }

        // 3. Pivots
        const pCandidates = getCandidates('P');
        for (const pid of pCandidates) {
          if (!available.includes(pid)) continue;
          const playerClub = getPlayerClubTeam(pid);
          const eligibleTeams = assigned
            .map((t, idx) => ({ t, idx }))
            .filter(({ t, idx }) => t.P.length < quotas[idx].P);

          if (eligibleTeams.length > 0) {
            eligibleTeams.sort((a, b) => {
              if (a.t.all.length !== b.t.all.length) return a.t.all.length - b.t.all.length;
              const sameClubA = a.t.all.filter(id => getPlayerClubTeam(id) === playerClub).length;
              const sameClubB = b.t.all.filter(id => getPlayerClubTeam(id) === playerClub).length;
              return sameClubA - sameClubB;
            });

            const chosenIdx = eligibleTeams[0].idx;
            assigned[chosenIdx].P.push(pid);
            assigned[chosenIdx].all.push(pid);
            const pCount = assigned[chosenIdx].P.length;
            positions[pid] = pCount % 2 === 1 ? 'Pg' : 'Pd';
            available = available.filter(id => id !== pid);
          }
        }

        // 4. Ailiers
        const aCandidates = getCandidates('A');
        const allRemaining = Array.from(new Set([...aCandidates, ...available]));

        for (const pid of allRemaining) {
          if (!available.includes(pid)) continue;
          const playerClub = getPlayerClubTeam(pid);
          const eligibleTeams = assigned
            .map((t, idx) => ({ t, idx }))
            .filter(({ t, idx }) => t.all.length < targetSizes[idx]);

          const targetList = eligibleTeams.length > 0 ? eligibleTeams : assigned.map((t, idx) => ({ t, idx }));
          if (targetList.length === 0) continue;
          targetList.sort((a, b) => {
            if (a.t.all.length !== b.t.all.length) return a.t.all.length - b.t.all.length;
            const sameClubA = a.t.all.filter(id => getPlayerClubTeam(id) === playerClub).length;
            const sameClubB = b.t.all.filter(id => getPlayerClubTeam(id) === playerClub).length;
            return sameClubA - sameClubB;
          });

          const chosenIdx = targetList[0].idx;
          assigned[chosenIdx].A.push(pid);
          assigned[chosenIdx].all.push(pid);
          const aCount = assigned[chosenIdx].A.length;
          positions[pid] = aCount % 2 === 1 ? 'Ag' : 'Ad';
          available = available.filter(id => id !== pid);
        }

        return { assigned, positions };
      };

      // Calcul direct des quotas par équipe en fonction des candidats réels (seuils de pénurie et surplus souples)
      const computeDynamicQuotas = (sizes: number[]) => {
        const quotas = sizes.map(size => ({ ...getTargetPositionsQuota(size) }));

        // 1. Décompte des candidats Avc de rang 1
        const avcCount = presentPlayerIds.filter(pid => getPlayerRankedPositions(pid)[0] === 'Avc').length;

        // Pour 8 joueurs : ajustement souple des Avc (2, 3 ou 4 Avc au total selon les présents)
        if (sizes.length === 2 && sizes[0] === 8 && sizes[1] === 8) {
          if (avcCount === 3) {
            quotas[0].Avc = 2;
            quotas[1].Avc = 1;
          } else if (avcCount >= 4) {
            quotas[0].Avc = 2;
            quotas[1].Avc = 2;
          } else {
            quotas[0].Avc = 1;
            quotas[1].Avc = 1;
          }
        }

        // 2. Décompte des candidats Pivots (spécialistes Pivots + Arrières en repli dont le 2e vœu est P)
        const arSurplusPCount = presentPlayerIds.filter(pid => {
          const w = getPlayerRankedPositions(pid);
          return w[0] === 'Ar' && w[1] === 'P';
        }).length;
        const pSpecialistsCount = presentPlayerIds.filter(pid => getPlayerRankedPositions(pid)[0] === 'P').length;
        const totalArNeeded = quotas.reduce((sum, q) => sum + q.Ar, 0);
        const actualArSurplus = Math.max(0, arSurplusPCount - totalArNeeded);
        const availablePivots = pSpecialistsCount + actualArSurplus;

        // Pour 5 joueurs : ajustement souple des Pivots (2, 3 ou 4 Pivots au total)
        if (sizes.length === 2 && sizes[0] === 5 && sizes[1] === 5) {
          if (availablePivots <= 2) {
            quotas[0].P = 1;
            quotas[1].P = 1;
          } else if (availablePivots === 3) {
            quotas[0].P = 2;
            quotas[1].P = 1;
          } else {
            // >= 4
            quotas[0].P = 2;
            quotas[1].P = 2;
          }
          quotas[0].A = 5 - (quotas[0].Ar + quotas[0].Avc + quotas[0].P);
          quotas[1].A = 5 - (quotas[1].Ar + quotas[1].Avc + quotas[1].P);
        }

        // Pour 8 joueurs : ajustement souple des Pivots (4, 5 ou 6 Pivots au total)
        if (sizes.length === 2 && sizes[0] === 8 && sizes[1] === 8) {
          if (availablePivots <= 4) {
            quotas[0].P = 2;
            quotas[1].P = 2;
          } else if (availablePivots === 5) {
            quotas[0].P = 3;
            quotas[1].P = 2;
          } else {
            // >= 6
            quotas[0].P = 3;
            quotas[1].P = 3;
          }
          quotas[0].A = 8 - (quotas[0].Ar + quotas[0].Avc + quotas[0].P);
          quotas[1].A = 8 - (quotas[1].Ar + quotas[1].Avc + quotas[1].P);
        }

        return quotas;
      };

      // Exécuter l'unique tirage direct avec les quotas dynamiques calculés
      const dynamicQuotas = computeDynamicQuotas(targetSizes);
      const result = runOptionDGeneration(dynamicQuotas);

      result.assigned.forEach((t, idx) => {
        groups[idx] = t.all;
      });

      const newTeamsStr = groups.filter(g => g.length > 0);
      setTrainingTeams(newTeamsStr);
      setTrainingPositions(result.positions);
      setTeamsOutdated(false);
      saveEventChanges({}, newTeamsStr, result.positions);
      return;
    }

    const newTeamsStr = groups.filter(g => g.length > 0);
    setTrainingTeams(newTeamsStr);
    setTeamsOutdated(false);
    const finalPositions = applyAutoPositions(newTeamsStr);
    setTrainingPositions(finalPositions);
    saveEventChanges({}, newTeamsStr);
  };

  const clearTrainingTeams = () => {
    setTrainingTeams([]);
    setTeamsOutdated(false);
    saveEventChanges({}, []);
  };



  const handlePlayerSwapClick = (pid: string) => {
    if (!user || isLocked) return;

    if (selectedSwapPlayerId === null) {
      setSelectedSwapPlayerId(pid);
    } else if (selectedSwapPlayerId === pid) {
      setSelectedSwapPlayerId(null);
    } else {
      const p1 = selectedSwapPlayerId;
      const p2 = pid;

      const nextTeams = trainingTeams.map(group => [...group]);
      
      let g1Idx = -1, p1Idx = -1;
      let g2Idx = -1, p2Idx = -1;

      for (let gi = 0; gi < nextTeams.length; gi++) {
        const group = nextTeams[gi];
        const idx1 = group.indexOf(p1);
        if (idx1 !== -1) {
          g1Idx = gi;
          p1Idx = idx1;
        }
        const idx2 = group.indexOf(p2);
        if (idx2 !== -1) {
          g2Idx = gi;
          p2Idx = idx2;
        }
      }

      if (g1Idx !== -1 && g2Idx !== -1) {
        nextTeams[g1Idx][p1Idx] = p2;
        nextTeams[g2Idx][p2Idx] = p1;

        // Échanger aussi les postes sur l'hexagone
        const pos1 = trainingPositions[p1] || 'Unknown';
        const pos2 = trainingPositions[p2] || 'Unknown';
        const nextPositions = { ...trainingPositions, [p1]: pos2, [p2]: pos1 };
        setTrainingPositions(nextPositions);

        setSwappingPlayerIds([p1, p2]);
        setSelectedSwapPlayerId(null);

        const filteredTeams = nextTeams.filter(g => g.length > 0);
        setTrainingTeams(filteredTeams);
        saveEventChanges({}, filteredTeams, nextPositions);

        setTimeout(() => {
          setSwappingPlayerIds([]);
        }, 600);
      } else {
        setSelectedSwapPlayerId(null);
      }
    }
  };

  const handleTeamClick = (gi: number) => {
    if (!user || isLocked || !selectedSwapPlayerId) return;

    const pid = selectedSwapPlayerId;
    const nextTeams = trainingTeams.map(group => [...group]);

    let currentGi = -1;
    let pIdx = -1;
    for (let i = 0; i < nextTeams.length; i++) {
      const idx = nextTeams[i].indexOf(pid);
      if (idx !== -1) {
        currentGi = i;
        pIdx = idx;
        break;
      }
    }

    if (currentGi !== -1 && currentGi !== gi) {
      nextTeams[currentGi].splice(pIdx, 1);
      nextTeams[gi].push(pid);

      const filteredTeams = nextTeams.filter(g => g.length > 0);
      setTrainingTeams(filteredTeams);
      saveEventChanges({}, filteredTeams);
    }

    setSelectedSwapPlayerId(null);
  };

  const handlePositionClick = (gi: number, position: string) => {
    if (!user || isLocked || !selectedSwapPlayerId) return;

    const pid = selectedSwapPlayerId;
    const nextTeams = trainingTeams.map(group => [...group]);

    let currentGi = -1;
    let pIdx = -1;
    for (let i = 0; i < nextTeams.length; i++) {
      const idx = nextTeams[i].indexOf(pid);
      if (idx !== -1) {
        currentGi = i;
        pIdx = idx;
        break;
      }
    }

    if (currentGi !== -1 && currentGi !== gi) {
      nextTeams[currentGi].splice(pIdx, 1);
      nextTeams[gi].push(pid);
    }
    
    const filteredTeams = nextTeams.filter(g => g.length > 0);
    setTrainingTeams(filteredTeams);
    
    const newPositions = { ...trainingPositions, [pid]: position };
    setTrainingPositions(newPositions);
    
    saveEventChanges({}, filteredTeams, newPositions);

    setSelectedSwapPlayerId(null);
  };

  return (
    <div 
      className="modal" 
      style={{ display: 'flex' }} 
      onClick={(e) => {
        e.stopPropagation();
        setSelectedSwapPlayerId(null);
      }}
    >
      <style>{`
        @keyframes jiggle {
          0% { transform: rotate(-1.5deg) translate(-0.5px, -0.5px); }
          50% { transform: rotate(1.5deg) translate(0.5px, 0.5px); }
          100% { transform: rotate(-1.5deg) translate(-0.5px, -0.5px); }
        }
        .shake-ios {
          animation: jiggle 0.22s ease-in-out infinite alternate;
          box-shadow: 0 0 8px var(--primary-color) !important;
          border: 1px solid var(--primary-color) !important;
          background: rgba(59, 130, 246, 0.25) !important;
        }
        @keyframes swapPulse {
          0% { transform: scale(1); background: var(--hover-bg); }
          50% { transform: scale(0.85); background: rgba(16, 185, 129, 0.3); }
          100% { transform: scale(1); background: var(--hover-bg); }
        }
        .swap-pulse {
          animation: swapPulse 0.6s ease-in-out;
        }
        .training-player-item {
          transition: all 0.2s ease;
        }
        .training-player-item:hover {
          background: var(--hover-bg) !important;
        }
      `}</style>
      <div 
        className="modal-backdrop" 
        onClick={(e) => {
          e.stopPropagation();
          handleCloseModal();
        }}
      ></div>
      <div 
        className="modal-content" 
        style={{ width: 'min(98vw, 1000px)', maxHeight: '92vh' }}
        onClick={(e) => {
          e.stopPropagation();
          // Cliquer sur le fond de la modale réinitialise la sélection d'échange,
          // sauf si on clique sur un joueur d'entraînement (où stopPropagation est géré).
          setSelectedSwapPlayerId(null);
        }}
      >
        {/* En-tête sticky avec bouton Enregistrer flottant */}
        <div style={{
          position: 'sticky',
          top: 0,
          zIndex: 10,
          background: 'var(--modal-bg, var(--surface-color))',
          backdropFilter: 'blur(8px)',
          WebkitBackdropFilter: 'blur(8px)',
          marginBottom: '16px',
          paddingBottom: '12px',
          borderBottom: '1px solid var(--surface-border)'
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
            <h3 style={{ margin: 0, fontSize: '1.25rem' }}>
              {(event.type || '').replace(/^\u200B/, '')}
            </h3>
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexShrink: 0, flexWrap: 'wrap' }}>
              {/* Bouton Annuler / Rétablir la séance */}
              {isCoachOrAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    const nextVal = isCanceledState === 1 ? 0 : 1;
                    setIsCanceledState(nextVal);
                    saveEventChanges({ is_canceled: nextVal });
                  }}
                  style={{
                    fontSize: '0.8rem',
                    padding: '4px 10px',
                    background: isCanceledState ? 'rgba(34, 197, 94, 0.15)' : 'rgba(245, 158, 11, 0.15)',
                    color: isCanceledState ? '#4ade80' : '#fbbf24',
                    border: `1px solid ${isCanceledState ? 'rgba(34, 197, 94, 0.3)' : 'rgba(245, 158, 11, 0.3)'}`,
                    cursor: 'pointer',
                    borderRadius: '6px',
                    fontWeight: 'bold',
                    margin: 0
                  }}
                >
                  {isCanceledState ? "✅ Rétablir séance" : "⚠️ Annuler séance"}
                </button>
              )}
              {hasEditPermission && (
                <button 
                  type="button" 
                  onClick={(e) => {
                    e.stopPropagation();
                    onEdit();
                  }} 
                  style={{ fontSize: '0.8rem', padding: '4px 10px', background: 'rgba(59,130,246,0.15)', color: '#60a5fa', border: '1px solid rgba(59,130,246,0.3)', cursor: 'pointer', borderRadius: '6px', margin: 0 }}
                >
                  ✏️ Modifier
                </button>
              )}
              {/* Bouton Fermer X (enregistre automatiquement et ferme) */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleCloseModal();
                }}
                style={{
                  background: 'rgba(255, 255, 255, 0.1)',
                  border: '1px solid var(--surface-border)',
                  color: 'var(--text-primary)',
                  borderRadius: '20px',
                  minWidth: '48px',
                  height: '34px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  padding: '4px 14px',
                  margin: 0,
                  transition: 'all 0.2s',
                  boxShadow: '0 2px 6px rgba(0,0,0,0.15)'
                }}
                title="Fermer"
              >
                <X size={22} strokeWidth={2.5} />
              </button>
            </div>
          </div>
        </div>
        
        {/* Résumé de la durée */}
        <div style={{ background: 'var(--list-bg)', padding: '12px', borderRadius: '10px', marginBottom: '16px', border: '1px solid var(--surface-border)', fontSize: '0.9rem' }}>
          {getDaysDuration(event.date, event.dateEnd) > 1 && (
            <div style={{ marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <span style={{ fontWeight: 600, color: 'var(--primary-color)', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                <Calendar size={14} style={{ flexShrink: 0 }} />
                {formatEventDateRange(event.date, event.dateEnd)}
              </span>
              <span style={{
                background: 'rgba(99, 102, 241, 0.2)',
                color: '#818cf8',
                border: '1px solid rgba(99, 102, 241, 0.4)',
                padding: '2px 8px',
                borderRadius: '6px',
                fontSize: '0.78rem',
                fontWeight: 700
              }}>
                Événement sur {getDaysDuration(event.date, event.dateEnd)} jours
              </span>
            </div>
          )}
          <div>⏱️ Durée totale : <b>{formatMinutes(totalDuration)}</b></div>
          <div>🏋️ Temps d'effort : <b>{formatMinutes(sportDuration)}</b></div>
          {(isMatchBased || sportDuration !== totalDuration) && (
            <div>🚗 Investissement perso : <b>{formatMinutes(personalDuration)}</b></div>
          )}
          {(event.lieu || event.lieuLink) && (() => {
            const rawUrl = event.lieuLink?.trim();
            const safeUrl = rawUrl ? (/^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`) : undefined;
            const label = event.lieu || 'Localisation';
            return (
              <div style={{ marginTop: '4px' }}>
                📍 Lieu :{' '}
                {safeUrl ? (
                  <a
                    href={safeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ color: '#60a5fa', fontWeight: 'bold', textDecoration: 'underline', textUnderlineOffset: '3px' }}
                    title="Ouvrir la localisation (Google Maps)"
                  >
                    {label}
                  </a>
                ) : (
                  <b>{label}</b>
                )}
              </div>
            );
          })()}
        </div>

        {/* Section Matchs pour tournois et championnats */}
        {isMatchBased && (
          <div style={{ marginBottom: '20px', borderBottom: '1px solid var(--surface-border)', paddingBottom: '16px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
              <h4 style={{ color: 'var(--text-primary)', fontSize: '1rem', margin: 0 }}>Matchs ({eventMatchs.length}) :</h4>
              {hasEditPermission && (
                <button 
                  type="button" 
                  onClick={handleOpenAddMatch}
                  style={{ fontSize: '0.8rem', padding: '4px 10px', background: 'rgba(59,130,246,0.2)', color: '#60a5fa', border: '1px solid rgba(59,130,246,0.3)' }}
                >
                  + Ajouter Match
                </button>
              )}
            </div>

            {eventMatchs.length === 0 ? (
              <p className="text-secondary" style={{ fontSize: '0.9rem', margin: 0 }}>Aucun match enregistré pour cet événement.</p>
            ) : (
              <div className="checkbox-list">
                {eventMatchs.map((match, idx) => {
                  const ourTeam = data.teams.find(t => t.id_equipe === match.team_id);
                  return (
                    <div 
                      key={match.id} 
                      className="checkbox-row justify-between items-center" 
                      onClick={hasEditPermission ? () => handleOpenEditMatch(match.id) : undefined}
                      style={{ cursor: hasEditPermission ? 'pointer' : 'default', padding: '10px 14px' }}
                    >
                      <div style={{ fontSize: '0.9rem' }}>
                        ⚽ Match {idx + 1} : <b>{ourTeam?.name || 'Équipe'}</b> vs <b>{match.opponent}</b>
                        {match.penalties && match.penalties.length > 0 && (
                          <span style={{ marginLeft: '8px', color: '#ef4444' }}>🛑 {match.penalties.length} prison{match.penalties.length > 1 ? 's' : ''}</span>
                        )}
                      </div>
                      <div style={{ fontSize: '0.95rem', fontWeight: 'bold', color: 'var(--primary-color)' }}>
                        {match.score.us} - {match.score.opponent}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Cancel/Restore Event Banner */}
        {isCanceledState === 1 && (
          <div style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            background: 'rgba(239, 68, 68, 0.15)',
            border: '1px solid rgba(239, 68, 68, 0.3)',
            padding: '12px 16px',
            borderRadius: '10px',
            marginBottom: '16px'
          }}>
            <span style={{ fontSize: '0.9rem', color: '#ef4444', fontWeight: 600 }}>
              ⚠️ Cette séance est actuellement annulée.
            </span>
          </div>
        )}

        <form ref={formRef} onSubmit={handleSave}>
          {/* Section RSVP Futur */}
          {isFuture && currentPlayerId && (
            <div style={{
              background: 'rgba(59, 130, 246, 0.08)',
              border: '1px solid rgba(59, 130, 246, 0.2)',
              padding: '16px',
              borderRadius: '12px',
              marginBottom: '20px'
            }}>
              <div style={{ display: 'flex', gap: '10px', marginBottom: isOwnPresent ? '12px' : '0', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => handleOwnRsvpChange('present')}
                  style={{
                    flex: 1,
                    padding: '10px',
                    borderRadius: '8px',
                    border: isOwnPresent ? '2px solid #22c55e' : '1px solid var(--surface-border)',
                    background: isOwnPresent ? 'rgba(34, 197, 94, 0.15)' : 'var(--list-bg)',
                    color: isOwnPresent ? '#4ade80' : 'var(--text-secondary)',
                    fontWeight: 'bold',
                    cursor: 'pointer',
                    transition: 'all 0.2s'
                  }}
                >
                  🟢 Présent
                </button>
                <button
                  type="button"
                  onClick={() => handleOwnRsvpChange('unknown')}
                  style={{
                    flex: 1,
                    padding: '10px',
                    borderRadius: '8px',
                    border: isOwnUnknown ? '2px solid #3b82f6' : '1px solid var(--surface-border)',
                    background: isOwnUnknown ? 'rgba(59, 130, 246, 0.15)' : 'var(--list-bg)',
                    color: isOwnUnknown ? '#60a5fa' : 'var(--text-secondary)',
                    fontWeight: 'bold',
                    cursor: 'pointer',
                    transition: 'all 0.2s'
                  }}
                >
                  ❓ Jsp
                </button>
                <button
                  type="button"
                  onMouseDown={handleAbsentTouchStart}
                  onMouseUp={handleAbsentTouchEnd}
                  onMouseLeave={handleAbsentCancel}
                  onTouchStart={handleAbsentTouchStart}
                  onTouchMove={handleAbsentTouchMove}
                  onTouchEnd={handleAbsentTouchEnd}
                  onTouchCancel={handleAbsentCancel}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (!absentMovedRef.current && (e.nativeEvent as PointerEvent)?.pointerType === 'mouse') {
                      setShowAbsentSeriesModal(true);
                    }
                  }}
                  title="Clic: absent cette séance / Appui long: absent toute la série"
                  style={{
                    flex: '1 1 auto',
                    padding: '10px',
                    borderRadius: '8px',
                    border: isOwnAbsent ? '2px solid #ef4444' : '1px solid var(--surface-border)',
                    background: isOwnAbsent ? 'rgba(239, 68, 68, 0.15)' : 'var(--list-bg)',
                    color: isOwnAbsent ? '#f87171' : 'var(--text-secondary)',
                    fontWeight: 'bold',
                    cursor: 'pointer',
                    userSelect: 'none',
                    transition: 'all 0.2s'
                  }}
                >
                  🔴 Absent
                </button>
                <button
                  type="button"
                  onClick={() => handleOwnRsvpChange('not_playing')}
                  style={{
                    flex: '1 1 auto',
                    padding: '10px',
                    borderRadius: '8px',
                    border: isOwnNotPlaying ? '2px solid #a855f7' : '1px solid var(--surface-border)',
                    background: isOwnNotPlaying ? 'rgba(168, 85, 247, 0.15)' : 'var(--list-bg)',
                    color: isOwnNotPlaying ? '#c084fc' : 'var(--text-secondary)',
                    fontWeight: 'bold',
                    cursor: 'pointer',
                    transition: 'all 0.2s'
                  }}
                  title="Présent mais ne joue pas"
                >
                  👟 Ne joue pas
                </button>
              </div>

              {isOwnPresent && (
                <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap', borderTop: '1px solid rgba(59, 130, 246, 0.15)', paddingTop: '12px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Retard prévu :</span>
                    <input
                      type="number"
                      min="0"
                      placeholder="0"
                      value={ownRetard || ''}
                      onChange={(e) => handleOwnRetardChange(parseInt(e.target.value, 10) || 0)}
                      style={{
                        width: '60px',
                        padding: '4px 8px',
                        borderRadius: '6px',
                        border: '1px solid var(--surface-border)',
                        background: 'var(--list-bg)',
                        color: 'var(--text-primary)',
                        margin: 0
                      }}
                    />
                    <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>minutes</span>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Départ anticipé :</span>
                    <input
                       type="time"
                       value={ownDepart || event.endTime}
                       onChange={(e) => handleOwnDepartChange(e.target.value)}
                       onClick={(e) => {
                         try { (e.currentTarget as any).showPicker?.(); } catch {}
                       }}
                       onFocus={(e) => {
                         try { (e.currentTarget as any).showPicker?.(); } catch {}
                       }}
                      style={{
                        width: '100px',
                        padding: '4px 8px',
                        borderRadius: '6px',
                        border: '1px solid var(--surface-border)',
                        background: 'var(--list-bg)',
                        color: 'var(--text-primary)',
                        cursor: 'pointer',
                        margin: 0
                      }}
                    />
                  </div>
                </div>
              )}
            </div>
          )}
          {/* Section Présence avec sélection par équipes (Tree View / Style Finder) */}
          <div style={{ marginBottom: '20px', position: 'relative' }}>
            {user?.role === 'admin' && isFuture && !isCanceledState && (
              <div style={{
                marginBottom: '14px',
                padding: '12px 16px',
                background: 'linear-gradient(135deg, rgba(59, 130, 246, 0.08) 0%, rgba(99, 102, 241, 0.08) 100%)',
                border: '1px solid rgba(59, 130, 246, 0.25)',
                borderRadius: '12px',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={handleSendRemindNotification}
                    disabled={isSendingReminder}
                    style={{
                      background: 'linear-gradient(135deg, #3b82f6 0%, #2563eb 100%)',
                      color: '#fff',
                      border: 'none',
                      borderRadius: '8px',
                      padding: '8px 14px',
                      fontWeight: 600,
                      fontSize: '0.88rem',
                      cursor: isSendingReminder ? 'not-allowed' : 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      boxShadow: '0 2px 8px rgba(37, 99, 235, 0.25)',
                      transition: 'all 0.2s'
                    }}
                  >
                    <span>📲🔔</span>
                    <span>{isSendingReminder ? 'Envoi des relances...' : 'Relancer les personnes sans réponse'}</span>
                  </button>
                  {reminderFeedback && (
                    <span style={{ fontSize: '0.84rem', fontWeight: 500, color: reminderFeedback.startsWith('✅') ? '#4ade80' : '#f87171' }}>
                      {reminderFeedback}
                    </span>
                  )}
                </div>
                <div style={{ fontStyle: 'italic', fontSize: '0.82rem', color: 'var(--text-secondary)', lineHeight: '1.4' }}>
                  relancer uniquement les personnes qui sont convié et qui n'ont pas répondu avec une notification push. (encore faut il qu'ils aient autorisé les notifications).
                </div>
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <h4 style={{ color: 'var(--text-primary)', fontSize: '1.05rem', margin: 0 }}>
                👥 Équipes & Joueurs présents :
              </h4>
              <button
                type="button"
                onClick={() => setShowSearchBuffer(true)}
                style={{
                  background: 'rgba(59, 130, 246, 0.15)',
                  border: '1px solid rgba(59, 130, 246, 0.3)',
                  color: '#60a5fa',
                  padding: '6px 12px',
                  borderRadius: '8px',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  fontSize: '0.85rem',
                  transition: 'all 0.2s'
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.background = 'rgba(59, 130, 246, 0.25)';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background = 'rgba(59, 130, 246, 0.15)';
                }}
              >
                <Search size={15} /> Rechercher
              </button>
            </div>

            {/* Tree Container scrollable */}
            <div style={{ maxHeight: '450px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              
              {/* Liste des équipes */}
              {data.teams.map(team => {
                const snap = playerTeamSnapshot;
                // Pour les événements passés : utiliser le snapshot historique pour
                // déterminer sous quel dossier-équipe chaque joueur doit apparaître.
                // Pour les événements futurs : utiliser l'équipe actuelle.
                const playersInTeam = data.players.filter(p => {
                  const snapshotTeamId = isPast ? snap[p.id] : undefined;
                  if (snapshotTeamId !== undefined) {
                    // Joueur déjà vu dans cet event : afficher sous son équipe d'alors
                    return snapshotTeamId === team.id_equipe;
                  }
                  // Pas de snapshot (jamais présent ou event futur) : équipe actuelle
                  return team.players?.includes(p.id) || team.coaches?.includes(p.id);
                });
                const presentCount = playersInTeam.filter(p => joueursPresents.includes(p.id)).length;
                const isExpanded = expandedTeamIds.includes(team.id_equipe);

                return (
                  <div key={team.id_equipe} style={{ display: 'flex', flexDirection: 'column' }}>
                    {/* Bandeau d'équipe (Dossier Finder) */}
                    <div
                      onClick={() => {
                        setExpandedTeamIds(prev => 
                          prev.includes(team.id_equipe) ? [] : [team.id_equipe]
                        );
                      }}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        padding: '10px 12px',
                        borderRadius: '8px',
                        background: isExpanded ? 'var(--hover-bg)' : 'var(--list-bg)',
                        border: '1px solid var(--surface-border)',
                        color: 'var(--text-primary)',
                        cursor: 'pointer',
                        userSelect: 'none',
                        transition: 'background 0.2s',
                        width: '100%'
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.background = 'var(--hover-bg)';
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.background = isExpanded ? 'var(--hover-bg)' : 'var(--list-bg)';
                      }}
                    >
                      {isExpanded ? (
                        <ChevronDown size={16} style={{ marginRight: '6px', color: 'var(--text-secondary)' }} />
                      ) : (
                        <ChevronRight size={16} style={{ marginRight: '6px', color: 'var(--text-secondary)' }} />
                      )}
                      {isExpanded ? (
                        <FolderOpen size={18} style={{ marginRight: '8px', color: '#3b82f6' }} />
                      ) : (
                        <Folder size={18} style={{ marginRight: '8px', color: '#3b82f6' }} />
                      )}
                      <span style={{ fontWeight: '600', fontSize: '0.95rem', flex: 1 }}>{team.name}</span>
                      <span className="badge" style={{ fontSize: '0.8rem' }}>
                        {presentCount} / {playersInTeam.length} présents
                      </span>
                    </div>

                    {/* Liste des joueurs de l'équipe (Fichiers Finder) */}
                    {isExpanded && (
                      <div style={{
                        paddingLeft: '2px',
                        marginTop: '4px',
                        marginBottom: '6px',
                        borderLeft: '1px solid var(--hover-bg)',
                        marginLeft: '2px'
                      }}>
                        {playersInTeam.length === 0 ? (
                          <div style={{ padding: '8px 12px', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                            Aucun joueur dans cette équipe.
                          </div>
                        ) : (
                          <div className="checkbox-list" style={{ marginBottom: 0 }}>
                            {playersInTeam
                              .sort((a, b) => a.firstName.localeCompare(b.firstName))
                              .map(player => {
                                  const isPresent = joueursPresents.includes(player.id);
                                  const isAbsent = joueursAbsents.includes(player.id);
                                  const isNotPlaying = joueursNonJoueurs.includes(player.id);
                                  const isUnknown = !isPresent && !isAbsent && !isNotPlaying;
                                  const isCoach = !!team.coaches?.includes(player.id);

                                  return (
                                    <div 
                                      key={player.id} 
                                      className="checkbox-row" 
                                      style={{ 
                                        display: 'flex', 
                                        flexDirection: 'column',
                                        justifyContent: 'center',
                                        background: isCoach 
                                          ? (isPresent ? 'rgba(34, 197, 94, 0.08)' : (isAbsent ? 'rgba(239, 68, 68, 0.08)' : (isNotPlaying ? 'rgba(168, 85, 247, 0.12)' : 'rgba(139, 92, 246, 0.10)')))
                                          : (isPresent ? 'rgba(34, 197, 94, 0.05)' : (isAbsent ? 'rgba(239, 68, 68, 0.05)' : (isNotPlaying ? 'rgba(168, 85, 247, 0.05)' : 'transparent'))),
                                        borderLeft: isCoach ? '3px solid #8b5cf6' : '3px solid transparent',
                                        borderBottom: '1px solid var(--hover-bg)',
                                        padding: '5px 4px',
                                        width: '100%'
                                      }}
                                    >
                                      {/* Ligne 1 : Boutons P/?/A + Prénom */}
                                      <div style={{ display: 'flex', alignItems: 'center', width: '100%', gap: '12px' }}>
                                        {isFuture ? (
                                          <div style={{ 
                                             display: 'flex', 
                                             border: '1px solid var(--surface-border)', 
                                             borderRadius: '8px', 
                                             overflow: 'hidden', 
                                             height: '38px', 
                                             width: 'clamp(140px, 38vw, 175px)', 
                                             background: 'var(--list-bg)',
                                             flexShrink: 0
                                           }}>
                                           <button
                                             type="button"
                                             onClick={() => handlePlayerRsvpChange(player.id, 'present')}
                                             style={{
                                               flex: 1, padding: 0, border: 'none',
                                               background: (isPresent || isNotPlaying) ? 'rgba(34, 197, 94, 0.25)' : 'transparent',
                                               color: (isPresent || isNotPlaying) ? '#4ade80' : 'var(--text-secondary)',
                                               fontSize: '1rem', fontWeight: 'bold', cursor: 'pointer',
                                               borderRight: '1px solid var(--surface-border)'
                                             }}
                                           >P</button>
                                           <button
                                             type="button"
                                             onClick={() => handlePlayerRsvpChange(player.id, 'unknown')}
                                             style={{
                                               flex: 1, padding: 0, border: 'none',
                                               background: isUnknown ? 'rgba(59, 130, 246, 0.25)' : 'transparent',
                                               color: isUnknown ? '#60a5fa' : 'var(--text-secondary)',
                                               fontSize: '1rem', fontWeight: 'bold', cursor: 'pointer',
                                               borderRight: '1px solid var(--surface-border)'
                                             }}
                                           >?</button>
                                           <button
                                             type="button"
                                             onClick={() => handlePlayerRsvpChange(player.id, 'absent')}
                                             style={{
                                               flex: 1, padding: 0, border: 'none',
                                               background: isAbsent ? 'rgba(239, 68, 68, 0.25)' : 'transparent',
                                               color: isAbsent ? '#f87171' : 'var(--text-secondary)',
                                               fontSize: '1rem', fontWeight: 'bold', cursor: 'pointer'
                                             }}
                                           >A</button>
                                          </div>
                                        ) : (
                                          <input 
                                            type="checkbox" 
                                            id={`player-pres-team-${player.id}`}
                                            checked={isPresent || isNotPlaying}
                                            onChange={(e) => handlePlayerChange(player.id, e.target.checked)}
                                            style={{ margin: 0, width: '22px', height: '22px', flexShrink: 0 }}
                                          />
                                        )}
                                        
                                        <label htmlFor={!isFuture ? `player-pres-team-${player.id}` : undefined} style={{ 
                                          margin: 0, 
                                          cursor: !isFuture ? 'pointer' : 'default', 
                                          fontSize: 'clamp(1.05rem, 3.2vw, 1.2rem)',
                                          fontWeight: '600',
                                          color: isCoach ? '#c084fc' : 'var(--text-primary)',
                                          flex: 1,
                                          minWidth: 0,
                                          display: 'flex',
                                          alignItems: 'center',
                                          overflow: 'hidden'
                                        }}>
                                          <span style={{ 
                                            whiteSpace: 'nowrap', 
                                            overflow: 'hidden', 
                                            textOverflow: 'ellipsis' 
                                          }}>
                                            {shortNamesMap[player.id] || `${player.firstName} ${player.lastName || ''}`}
                                          </span>
                                        </label>
                                      </div>

                                      {/* Ligne 2 : Retard / Départ / NJP (dès le bord gauche, espace réservé en continu pour éviter tout décalage) */}
                                      <div style={{ 
                                        display: 'flex', 
                                        alignItems: 'center', 
                                        gap: '12px', 
                                        paddingLeft: '4px',
                                        height: '28px',
                                        visibility: (isPresent || isNotPlaying) ? 'visible' : 'hidden',
                                        marginTop: '4px'
                                      }}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '4px', whiteSpace: 'nowrap' }}>
                                          <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>Retard :</span>
                                          <input
                                            type="number"
                                            min="0"
                                            value={retards[player.id] !== undefined ? retards[player.id] : ''}
                                            onChange={(e) => handleRetardChange(player.id, parseInt(e.target.value, 10) || 0)}
                                            placeholder="0"
                                            style={{ 
                                              width: '36px', padding: '2px 4px', fontSize: '0.8rem', 
                                              borderRadius: '4px', border: '1px solid var(--surface-border)', 
                                              background: 'var(--hover-bg)', color: 'var(--text-primary)', marginBottom: 0,
                                              textAlign: 'center'
                                            }}
                                          />
                                          <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>min</span>
                                        </div>

                                        <div style={{ display: 'flex', alignItems: 'center', gap: '4px', whiteSpace: 'nowrap' }}>
                                          <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>Départ :</span>
                                          <input
                                            type="time"
                                            value={departAnticipes[player.id] || event.endTime}
                                            onChange={(e) => handleDepartAnticipeChange(player.id, e.target.value)}
                                            style={{ 
                                              padding: '2px 4px', fontSize: '0.8rem', borderRadius: '4px', 
                                              border: '1px solid var(--surface-border)', background: 'var(--hover-bg)', 
                                              color: 'var(--text-primary)', marginBottom: 0, width: '62px',
                                              textAlign: 'center'
                                            }}
                                          />
                                        </div>

                                        <label style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '0.8rem', color: 'var(--text-secondary)', cursor: 'pointer', margin: 0, whiteSpace: 'nowrap' }} title="Ne joue pas">
                                          <input 
                                            type="checkbox"
                                            checked={isNotPlaying}
                                            onChange={(e) => {
                                              let newNonJoueurs = [...joueursNonJoueurs];
                                              if (e.target.checked) {
                                                if (!newNonJoueurs.includes(player.id)) {
                                                  newNonJoueurs.push(player.id);
                                                  removePlayerFromTrainingTeamsLocal(player.id);
                                                }
                                              } else {
                                                newNonJoueurs = newNonJoueurs.filter(id => id !== player.id);
                                              }
                                              setJoueursNonJoueurs(newNonJoueurs);
                                              updateRsvp(event.id, player.id, e.target.checked ? 'not_playing' : 'present', retards[player.id], departAnticipes[player.id]);
                                            }}
                                            style={{ margin: 0 }}
                                          />
                                          NJP
                                        </label>
                                      </div>
                                    </div>
                                  );
                              })}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Option Sans Équipe */}
              {(() => {
                const unassignedPlayers = data.players.filter(p => !p.teams || p.teams.length === 0);
                if (unassignedPlayers.length === 0) return null;
                const presentCount = unassignedPlayers.filter(p => joueursPresents.includes(p.id)).length;
                const isExpanded = expandedTeamIds.includes('unassigned');

                return (
                  <div style={{ display: 'flex', flexDirection: 'column' }}>
                    {/* Bandeau Sans équipe (Dossier Finder) */}
                    <div
                      onClick={() => {
                        setExpandedTeamIds(prev => 
                          prev.includes('unassigned') ? [] : ['unassigned']
                        );
                      }}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        padding: '10px 12px',
                        borderRadius: '8px',
                        background: isExpanded ? 'var(--hover-bg)' : 'var(--list-bg)',
                        border: '1px dashed var(--surface-border)',
                        color: 'var(--text-primary)',
                        cursor: 'pointer',
                        userSelect: 'none',
                        transition: 'background 0.2s',
                        width: '100%'
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.background = 'var(--hover-bg)';
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.background = isExpanded ? 'var(--hover-bg)' : 'var(--list-bg)';
                      }}
                    >
                      {isExpanded ? (
                        <ChevronDown size={16} style={{ marginRight: '6px', color: 'var(--text-secondary)' }} />
                      ) : (
                        <ChevronRight size={16} style={{ marginRight: '6px', color: 'var(--text-secondary)' }} />
                      )}
                      {isExpanded ? (
                        <FolderOpen size={18} style={{ marginRight: '8px', color: 'var(--text-secondary)' }} />
                      ) : (
                        <Folder size={18} style={{ marginRight: '8px', color: 'var(--text-secondary)' }} />
                      )}
                      <span style={{ fontWeight: '500', fontSize: '0.95rem', flex: 1, color: 'var(--text-secondary)' }}>👤 Sans équipe</span>
                      <span className="badge" style={{ background: 'rgba(148, 163, 184, 0.12)', color: '#94a3b8', border: '1px solid rgba(148, 163, 184, 0.2)', fontSize: '0.8rem' }}>
                        {presentCount} / {unassignedPlayers.length} présents
                      </span>
                    </div>

                    {/* Liste des joueurs sans équipe (Fichiers Finder) */}
                    {isExpanded && (
                      <div style={{
                        paddingLeft: '2px',
                        marginTop: '4px',
                        marginBottom: '6px',
                        borderLeft: '1px solid var(--hover-bg)',
                        marginLeft: '2px'
                      }}>
                        <div className="checkbox-list" style={{ marginBottom: 0 }}>
                          {unassignedPlayers
                            .sort((a, b) => a.firstName.localeCompare(b.firstName))
                            .map(player => {
                              const isPresent = joueursPresents.includes(player.id);
                              const isAbsent = joueursAbsents.includes(player.id);
                              const isNotPlaying = joueursNonJoueurs.includes(player.id);
                              const isUnknown = !isPresent && !isAbsent && !isNotPlaying;
                              const isCoach = data.teams.some(t => t.coaches?.includes(player.id));
                              return (
                                <div 
                                  key={player.id} 
                                  className="checkbox-row" 
                                  style={{ 
                                    display: 'flex', 
                                    flexDirection: 'column',
                                    justifyContent: 'center',
                                    background: isCoach 
                                      ? (isPresent ? 'rgba(34, 197, 94, 0.08)' : (isAbsent ? 'rgba(239, 68, 68, 0.08)' : (isNotPlaying ? 'rgba(168, 85, 247, 0.12)' : 'rgba(139, 92, 246, 0.10)')))
                                      : (isPresent ? 'rgba(34, 197, 94, 0.05)' : (isAbsent ? 'rgba(239, 68, 68, 0.05)' : (isNotPlaying ? 'rgba(168, 85, 247, 0.05)' : 'transparent'))),
                                    borderLeft: isCoach ? '3px solid #8b5cf6' : '3px solid transparent',
                                    borderBottom: '1px solid var(--hover-bg)',
                                    padding: '5px 4px',
                                    width: '100%'
                                  }}
                                >
                                  {/* Ligne 1 : Boutons P/?/A + Prénom */}
                                  <div style={{ display: 'flex', alignItems: 'center', width: '100%', gap: '12px' }}>
                                    {isFuture ? (
                                      <div style={{ 
                                         display: 'flex', 
                                         border: '1px solid var(--surface-border)', 
                                         borderRadius: '8px', 
                                         overflow: 'hidden', 
                                         height: '38px', 
                                         width: 'clamp(140px, 38vw, 175px)', 
                                         background: 'var(--list-bg)',
                                         flexShrink: 0
                                       }}>
                                       <button
                                         type="button"
                                         onClick={() => handlePlayerRsvpChange(player.id, 'present')}
                                         style={{
                                           flex: 1, padding: 0, border: 'none',
                                           background: (isPresent || isNotPlaying) ? 'rgba(34, 197, 94, 0.25)' : 'transparent',
                                           color: (isPresent || isNotPlaying) ? '#4ade80' : 'var(--text-secondary)',
                                           fontSize: '1rem', fontWeight: 'bold', cursor: 'pointer',
                                           borderRight: '1px solid var(--surface-border)'
                                         }}
                                       >P</button>
                                       <button
                                         type="button"
                                         onClick={() => handlePlayerRsvpChange(player.id, 'unknown')}
                                         style={{
                                           flex: 1, padding: 0, border: 'none',
                                           background: isUnknown ? 'rgba(59, 130, 246, 0.25)' : 'transparent',
                                           color: isUnknown ? '#60a5fa' : 'var(--text-secondary)',
                                           fontSize: '1rem', fontWeight: 'bold', cursor: 'pointer',
                                           borderRight: '1px solid var(--surface-border)'
                                         }}
                                       >?</button>
                                       <button
                                         type="button"
                                         onClick={() => handlePlayerRsvpChange(player.id, 'absent')}
                                         style={{
                                           flex: 1, padding: 0, border: 'none',
                                           background: isAbsent ? 'rgba(239, 68, 68, 0.25)' : 'transparent',
                                           color: isAbsent ? '#f87171' : 'var(--text-secondary)',
                                           fontSize: '1rem', fontWeight: 'bold', cursor: 'pointer'
                                         }}
                                       >A</button>
                                      </div>
                                    ) : (
                                      <input 
                                        type="checkbox" 
                                        id={`player-pres-unassigned-${player.id}`}
                                        checked={isPresent || isNotPlaying}
                                        onChange={(e) => handlePlayerChange(player.id, e.target.checked)}
                                        style={{ margin: 0, width: '22px', height: '22px', flexShrink: 0 }}
                                      />
                                    )}
                                    
                                    <label htmlFor={!isFuture ? `player-pres-unassigned-${player.id}` : undefined} style={{ 
                                      margin: 0, 
                                      cursor: !isFuture ? 'pointer' : 'default', 
                                      fontSize: 'clamp(1.05rem, 3.2vw, 1.2rem)',
                                      fontWeight: '600',
                                      color: isCoach ? '#c084fc' : 'var(--text-primary)',
                                      flex: 1,
                                      minWidth: 0,
                                      display: 'flex',
                                      alignItems: 'center',
                                      overflow: 'hidden'
                                    }}>
                                      <span style={{ 
                                        whiteSpace: 'nowrap', 
                                        overflow: 'hidden', 
                                        textOverflow: 'ellipsis' 
                                      }}>
                                        {shortNamesMap[player.id] || `${player.firstName} ${player.lastName || ''}`}
                                      </span>
                                    </label>
                                  </div>

                                  {/* Ligne 2 : Retard / Départ / NJP (dès le bord gauche, espace réservé en continu pour éviter tout décalage) */}
                                  <div style={{ 
                                    display: 'flex', 
                                    alignItems: 'center', 
                                    gap: '12px', 
                                    paddingLeft: '4px',
                                    height: '28px',
                                    visibility: (isPresent || isNotPlaying) ? 'visible' : 'hidden',
                                    marginTop: '4px'
                                  }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '4px', whiteSpace: 'nowrap' }}>
                                      <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>Retard :</span>
                                      <input
                                        type="number"
                                        min="0"
                                        value={retards[player.id] !== undefined ? retards[player.id] : ''}
                                        onChange={(e) => handleRetardChange(player.id, parseInt(e.target.value, 10) || 0)}
                                        placeholder="0"
                                        style={{ 
                                          width: '36px', padding: '2px 4px', fontSize: '0.8rem', 
                                          borderRadius: '4px', border: '1px solid var(--surface-border)', 
                                          background: 'var(--hover-bg)', color: 'var(--text-primary)', marginBottom: 0,
                                          textAlign: 'center'
                                        }}
                                      />
                                      <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>min</span>
                                    </div>

                                    <div style={{ display: 'flex', alignItems: 'center', gap: '4px', whiteSpace: 'nowrap' }}>
                                      <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>Départ :</span>
                                      <input
                                        type="time"
                                        value={departAnticipes[player.id] || event.endTime}
                                        onChange={(e) => handleDepartAnticipeChange(player.id, e.target.value)}
                                        style={{ 
                                          padding: '2px 4px', fontSize: '0.8rem', borderRadius: '4px', 
                                          border: '1px solid var(--surface-border)', background: 'var(--hover-bg)', 
                                          color: 'var(--text-primary)', marginBottom: 0, width: '62px',
                                          textAlign: 'center'
                                        }}
                                      />
                                    </div>

                                    <label style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '0.8rem', color: 'var(--text-secondary)', cursor: 'pointer', margin: 0, whiteSpace: 'nowrap' }} title="Ne joue pas">
                                      <input 
                                        type="checkbox"
                                        checked={isNotPlaying}
                                        onChange={(e) => {
                                          let newNonJoueurs = [...joueursNonJoueurs];
                                          if (e.target.checked) {
                                            if (!newNonJoueurs.includes(player.id)) {
                                              newNonJoueurs.push(player.id);
                                              removePlayerFromTrainingTeamsLocal(player.id);
                                            }
                                          } else {
                                            newNonJoueurs = newNonJoueurs.filter(id => id !== player.id);
                                          }
                                          setJoueursNonJoueurs(newNonJoueurs);
                                          updateRsvp(event.id, player.id, e.target.checked ? 'not_playing' : 'present', retards[player.id], departAnticipes[player.id]);
                                        }}
                                        style={{ margin: 0 }}
                                      />
                                      NJP
                                    </label>
                                  </div>
                                </div>
                              );
                            })}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          </div>

          {/* Section Invités */}
                    {hasEditPermission && (
                      <div style={{ padding: '16px 20px', borderTop: '1px solid var(--surface-border)', background: 'transparent' }}>
                        <h4 style={{ fontSize: '0.95rem', margin: '0 0 12px 0', color: 'var(--text-primary)' }}>🙋 Invités hors-club</h4>
                        
                        {guestPlayers.length > 0 && (
                          <div style={{ marginBottom: '12px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                            {guestPlayers.map(guest => {
                              const hasOwnNote = typeof guest.note === 'number';
                              const guestPositions = (guest.postes_souhaites && guest.postes_souhaites.length > 0)
                                ? guest.postes_souhaites
                                : ['A', 'P', 'Avc', 'Ar'];

                              const posColors: Record<string, { bg: string; color: string; border: string; label: string }> = {
                                Ar: { bg: 'rgba(59, 130, 246, 0.15)', color: '#60a5fa', border: 'rgba(59, 130, 246, 0.35)', label: 'Ar' },
                                Avc: { bg: 'rgba(245, 158, 11, 0.15)', color: '#fbbf24', border: 'rgba(245, 158, 11, 0.35)', label: 'Avc' },
                                P: { bg: 'rgba(20, 184, 166, 0.15)', color: '#2dd4bf', border: 'rgba(20, 184, 166, 0.35)', label: 'P' },
                                A: { bg: 'rgba(168, 85, 247, 0.15)', color: '#c084fc', border: 'rgba(168, 85, 247, 0.35)', label: 'A' }
                              };

                              return (
                              <div key={guest.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'var(--list-bg)', padding: '10px 12px', borderRadius: '8px', border: '1px solid var(--surface-border)', gap: '8px', flexWrap: 'wrap' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                                  <span style={{ fontWeight: 'bold', fontSize: '0.9rem' }}>{guest.name}</span>
                                  <span style={{ fontSize: '0.75rem', background: 'rgba(148, 163, 184, 0.2)', padding: '2px 6px', borderRadius: '4px', color: '#94a3b8' }}>
                                    Niveau {guest.level}
                                  </span>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                                    <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>{showNoteLabel ? 'Note :' : 'Niveau :'}</span>
                                    <input
                                      type="number"
                                      min="0"
                                      max="20"
                                      step="0.5"
                                      value={hasOwnNote ? guest.note : ''}
                                      placeholder="auto"
                                      onChange={(e) => handleGuestNoteChange(guest.id, e.target.value)}
                                      title={hasOwnNote
                                        ? "Note saisie à la main. Elle ne vaut que pour cette séance et n'est jamais enregistrée dans une fiche joueur."
                                        : `Vide = niveau moyen de l'équipe ${guest.level} (calcul interne, non affiché).`}
                                      style={{
                                        width: '52px',
                                        padding: '2px 4px',
                                        fontSize: '0.8rem',
                                        borderRadius: '4px',
                                        border: hasOwnNote ? '1px solid rgba(16, 185, 129, 0.4)' : '1px solid var(--surface-border)',
                                        background: 'var(--hover-bg)',
                                        color: hasOwnNote ? '#34d399' : 'var(--text-secondary)',
                                        marginBottom: 0,
                                        textAlign: 'center'
                                      }}
                                    />
                                    <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>/20</span>
                                  </div>

                                  {/* 4 ranked positions display and swap */}
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '4px', marginLeft: '4px' }} title="Cliquez sur deux postes pour modifier leur ordre">
                                    <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginRight: '2px' }}>Postes :</span>
                                    {guestPositions.map((pos, pIdx) => {
                                      const isSwappingThis = editingGuestSwap?.guestId === guest.id && editingGuestSwap?.swapIdx === pIdx;
                                      const cfg = posColors[pos] || { bg: 'rgba(255,255,255,0.1)', color: '#fff', border: 'transparent', label: pos };
                                      return (
                                        <button
                                          type="button"
                                          key={pos}
                                          onClick={() => {
                                            if (!editingGuestSwap || editingGuestSwap.guestId !== guest.id) {
                                              setEditingGuestSwap({ guestId: guest.id, swapIdx: pIdx });
                                            } else if (editingGuestSwap.swapIdx === pIdx) {
                                              setEditingGuestSwap(null);
                                            } else {
                                              const next = [...guestPositions];
                                              const temp = next[editingGuestSwap.swapIdx];
                                              next[editingGuestSwap.swapIdx] = next[pIdx];
                                              next[pIdx] = temp;
                                              handleGuestPositionsChange(guest.id, next);
                                              setEditingGuestSwap(null);
                                            }
                                          }}
                                          style={{
                                            display: 'flex',
                                            alignItems: 'center',
                                            gap: '3px',
                                            padding: '2px 6px',
                                            fontSize: '0.75rem',
                                            fontWeight: 'bold',
                                            borderRadius: '6px',
                                            border: isSwappingThis ? '1px solid #3b82f6' : `1px solid ${cfg.border}`,
                                            background: isSwappingThis ? 'rgba(59, 130, 246, 0.3)' : cfg.bg,
                                            color: cfg.color,
                                            cursor: 'pointer',
                                            boxShadow: isSwappingThis ? '0 0 0 2px rgba(59, 130, 246, 0.4)' : 'none',
                                            transition: 'all 0.15s ease'
                                          }}
                                        >
                                          <span style={{ opacity: 0.6, fontSize: '0.68rem' }}>{pIdx + 1}.</span>
                                          <span>{cfg.label}</span>
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>

                                <button 
                                  type="button" 
                                  onClick={() => handleRemoveGuest(guest.id)}
                                  style={{ background: 'transparent', border: 'none', color: '#ef4444', cursor: 'pointer', padding: '4px', flexShrink: 0 }}
                                  title="Retirer l'invité"
                                >
                                  <X size={16} />
                                </button>
                              </div>
                              );
                            })}
                          </div>
                        )}

                        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', background: 'var(--list-bg)', padding: '12px', borderRadius: '8px', border: '1px solid var(--surface-border)' }}>
                          <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                            <input 
                              type="text" 
                              value={newGuestName}
                              onChange={(e) => setNewGuestName(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  if (newGuestName.trim()) {
                                    handleAddGuest(newGuestName, newGuestLevel, parseNote(newGuestNote), newGuestPositions);
                                    setNewGuestName('');
                                    setNewGuestNote('');
                                  }
                                }
                              }}
                              placeholder="Nom de l'invité"
                              style={{ flex: 1, minWidth: '130px', padding: '8px 12px', borderRadius: '8px', border: '1px solid var(--surface-border)', background: 'var(--input-bg)', color: 'var(--text-primary)', fontSize: '0.9rem', marginBottom: 0 }}
                            />
                            <select 
                              value={newGuestLevel}
                              onChange={(e) => setNewGuestLevel(e.target.value)}
                              style={{ width: '120px', padding: '8px 12px', borderRadius: '8px', border: '1px solid var(--surface-border)', background: 'var(--input-bg)', color: 'var(--text-primary)', fontSize: '0.9rem', marginBottom: 0 }}
                            >
                              <option value="1M">Niveau 1M</option>
                              <option value="2M">Niveau 2M</option>
                              <option value="1F">Niveau 1F</option>
                              <option value="3M">Niveau 3M</option>
                              <option value="Junior">Niveau Junior</option>
                              <option value="4M">Niveau 4M</option>
                              <option value="Cadet">Niveau Cadet</option>
                              <option value="Minime">Niveau Minime</option>
                            </select>
                            <input
                              type="number"
                              min="0"
                              max="20"
                              step="0.5"
                              value={newGuestNote}
                              onChange={(e) => setNewGuestNote(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  if (newGuestName.trim()) {
                                    handleAddGuest(newGuestName, newGuestLevel, parseNote(newGuestNote), newGuestPositions);
                                    setNewGuestName('');
                                    setNewGuestNote('');
                                  }
                                }
                              }}
                              placeholder={showNoteLabel ? "Note" : "Niveau"}
                              title="Optionnel. Laissé vide, l'invité prend la moyenne des notes de l'équipe du niveau choisi. Cette note ne vaut que pour cette séance."
                              style={{ width: '78px', padding: '8px 12px', borderRadius: '8px', border: '1px solid var(--surface-border)', background: 'var(--input-bg)', color: 'var(--text-primary)', fontSize: '0.9rem', marginBottom: 0 }}
                            />
                            <button 
                              type="button" 
                              onClick={() => {
                                if (newGuestName.trim()) {
                                  handleAddGuest(newGuestName, newGuestLevel, parseNote(newGuestNote), newGuestPositions);
                                  setNewGuestName('');
                                  setNewGuestNote('');
                                }
                              }}
                              style={{ padding: '8px 16px', background: 'var(--primary-color)', color: '#fff', border: 'none', borderRadius: '8px', cursor: 'pointer', fontWeight: 'bold', fontSize: '0.9rem', whiteSpace: 'nowrap' }}
                            >
                              Ajouter
                            </button>
                          </div>

                          {/* Position ranking selector for new guest */}
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', paddingTop: '6px', borderTop: '1px dashed var(--surface-border)' }}>
                            <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                              Ordre des 4 postes souhaités :
                            </span>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                              {newGuestPositions.map((pos, pIdx) => {
                                const posColors: Record<string, { bg: string; color: string; border: string; label: string }> = {
                                  Ar: { bg: 'rgba(59, 130, 246, 0.15)', color: '#60a5fa', border: 'rgba(59, 130, 246, 0.35)', label: 'Arrière' },
                                  Avc: { bg: 'rgba(245, 158, 11, 0.15)', color: '#fbbf24', border: 'rgba(245, 158, 11, 0.35)', label: 'Avant-c.' },
                                  P: { bg: 'rgba(20, 184, 166, 0.15)', color: '#2dd4bf', border: 'rgba(20, 184, 166, 0.35)', label: 'Pivot' },
                                  A: { bg: 'rgba(168, 85, 247, 0.15)', color: '#c084fc', border: 'rgba(168, 85, 247, 0.35)', label: 'Ailier' }
                                };
                                const cfg = posColors[pos] || { bg: 'rgba(255,255,255,0.1)', color: '#fff', border: 'transparent', label: pos };
                                const isSelected = newGuestSwapIdx === pIdx;

                                return (
                                  <button
                                    type="button"
                                    key={pos}
                                    onClick={() => {
                                      if (newGuestSwapIdx === null) {
                                        setNewGuestSwapIdx(pIdx);
                                      } else if (newGuestSwapIdx === pIdx) {
                                        setNewGuestSwapIdx(null);
                                      } else {
                                        const next = [...newGuestPositions];
                                        const temp = next[newGuestSwapIdx];
                                        next[newGuestSwapIdx] = next[pIdx];
                                        next[pIdx] = temp;
                                        setNewGuestPositions(next);
                                        setNewGuestSwapIdx(null);
                                      }
                                    }}
                                    title="Cliquez sur deux postes pour échanger leur ordre de priorité"
                                    style={{
                                      display: 'flex',
                                      alignItems: 'center',
                                      gap: '4px',
                                      padding: '3px 8px',
                                      fontSize: '0.78rem',
                                      fontWeight: 600,
                                      borderRadius: '6px',
                                      border: isSelected ? '1px solid #3b82f6' : `1px solid ${cfg.border}`,
                                      background: isSelected ? 'rgba(59, 130, 246, 0.3)' : cfg.bg,
                                      color: cfg.color,
                                      cursor: 'pointer',
                                      boxShadow: isSelected ? '0 0 0 2px rgba(59, 130, 246, 0.4)' : 'none',
                                      transition: 'all 0.15s ease'
                                    }}
                                  >
                                    <span style={{ opacity: 0.6, fontSize: '0.7rem' }}>{pIdx + 1}.</span>
                                    <span>{cfg.label}</span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        </div>
                      </div>
                    )}

          {/* Section Génération d'équipes d'entraînement - uniquement pour 'Sous l'eau' */}
          {isTrainingEvent && (
            <div style={{ marginBottom: '20px', borderTop: '1px solid var(--surface-border)', paddingTop: '20px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <h4 style={{ color: 'var(--text-primary)', fontSize: '1rem', margin: 0 }}>🏊 Équipes d'entraînement</h4>
                  <div style={{ display: 'flex', background: 'var(--hover-bg)', borderRadius: '6px', overflow: 'hidden', border: '1px solid var(--surface-border)' }}>
                    <button
                      type="button"
                      onClick={() => changeViewMode('list')}
                      style={{ padding: '4px 10px', fontSize: '0.8rem', background: viewMode === 'list' ? 'var(--primary-color)' : 'transparent', color: viewMode === 'list' ? '#fff' : 'var(--text-secondary)', border: 'none', cursor: 'pointer' }}
                    >📋 Liste</button>
                    <button
                      type="button"
                      onClick={() => changeViewMode('hexagon')}
                      style={{ padding: '4px 10px', fontSize: '0.8rem', background: viewMode === 'hexagon' ? 'var(--primary-color)' : 'transparent', color: viewMode === 'hexagon' ? '#fff' : 'var(--text-secondary)', border: 'none', cursor: 'pointer' }}
                      title="Tactique"
                    >⬡</button>
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <label style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Nb équipes :</label>
                    <select
                      value={nbTrainingTeams}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setNbTrainingTeams(val);
                        localStorage.setItem('presence_nbTrainingTeams', val.toString());
                      }}
                      style={{
                        padding: '4px 8px',
                        borderRadius: '6px',
                        border: '1px solid var(--surface-border)',
                        background: 'var(--input-bg)',
                        color: 'var(--text-primary)',
                        fontSize: '0.9rem'
                      }}
                    >
                      {[2, 3, 4, 6].map(n => <option key={n} value={n}>{n}</option>)}
                    </select>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <label style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Départs anticipés :</label>
                    <select
                      value={earlyDepartureTreatment}
                      onChange={(e) => {
                        const val = e.target.value as 'normal' | 'exclude' | 'balance';
                        setEarlyDepartureTreatment(val);
                        localStorage.setItem('presence_earlyDepartureTreatment', val);
                      }}
                      style={{
                        padding: '4px 8px',
                        borderRadius: '6px',
                        border: '1px solid var(--surface-border)',
                        background: 'var(--input-bg)',
                        color: 'var(--text-primary)',
                        fontSize: '0.9rem'
                      }}
                    >
                      <option value="balance">⚖️ Équilibrer (Rec.)</option>
                      <option value="normal">Normal</option>
                      <option value="exclude">✕ Exclure</option>
                    </select>
                  </div>
                </div>
              </div>

              {isLocked ? (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px', background: 'rgba(99, 102, 241, 0.05)', padding: '10px 14px', borderRadius: '8px', border: '1px solid rgba(99, 102, 241, 0.2)' }}>
                  <span style={{ fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
                    🔒 La composition des équipes est verrouillée{user?.role !== 'admin' ? ' par un administrateur.' : '.'}
                  </span>
                  {user?.role === 'admin' && (
                    <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                      {trainingTeams.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            if (window.confirm("Voulez-vous supprimer les équipes d'entraînement générées ?")) {
                              clearTrainingTeams();
                            }
                          }}
                          style={{
                            padding: '6px 12px',
                            borderRadius: '6px',
                            border: '1px solid rgba(239, 68, 68, 0.4)',
                            background: 'rgba(239, 68, 68, 0.15)',
                            color: '#f87171',
                            cursor: 'pointer',
                            fontSize: '0.85rem'
                          }}
                        >
                          🗑️ Supprimer les équipes
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => { setIsLocked(false); saveEventChanges({ teams_locked: 0 }); }}
                        style={{ padding: '6px 12px', borderRadius: '6px', background: 'var(--hover-bg)', border: '1px solid var(--surface-border)', color: 'var(--text-primary)', cursor: 'pointer', fontSize: '0.85rem' }}
                      >
                        🔓 Déverrouiller
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div style={{ display: 'flex', gap: '8px', marginBottom: '12px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={() => generateTrainingTeams('option_a')}
                    title="Option A : Concatène les listes des équipes club par niveau (1M, 1F, 2M, Junior, 3, 4, Cadet) et distribue 1 à 1 dans les équipes A, B, C, D..."
                    style={{
                      padding: '8px 14px',
                      borderRadius: '8px',
                      border: '1px solid rgba(99, 102, 241, 0.4)',
                      background: 'rgba(99, 102, 241, 0.15)',
                      color: '#a5b4fc',
                      cursor: 'pointer',
                      fontSize: '0.85rem',
                      fontWeight: '600'
                    }}
                  >
                    ⚖️ Niveaux club (A)
                  </button>
                  <button
                    type="button"
                    onClick={() => generateTrainingTeams('note')}
                    title="Option B : Équilibre les moyennes à partir de la note de niveau /20 de chaque joueur."
                    style={{
                      padding: '8px 14px',
                      borderRadius: '8px',
                      border: '1px solid rgba(16, 185, 129, 0.4)',
                      background: 'rgba(16, 185, 129, 0.12)',
                      color: '#34d399',
                      cursor: 'pointer',
                      fontSize: '0.85rem',
                      fontWeight: '600'
                    }}
                  >
                    📊 Par note (B)
                  </button>
                  <button
                    type="button"
                    onClick={() => generateTrainingTeams('random')}
                    title="Option C : Tirage 100% aléatoire sans distinction."
                    style={{
                      padding: '8px 14px',
                      borderRadius: '8px',
                      border: '1px solid rgba(245, 158, 11, 0.4)',
                      background: 'rgba(245, 158, 11, 0.12)',
                      color: '#fbbf24',
                      cursor: 'pointer',
                      fontSize: '0.85rem',
                      fontWeight: '600'
                    }}
                  >
                    🎲 Aléatoire (C)
                  </button>
                  <button
                    type="button"
                    onClick={() => generateTrainingTeams('option_d')}
                    title="Option D : Algorithme par Postes & Niveaux (Ar, Avc, P, A) selon les quotas du CSV et les préférences des joueurs."
                    style={{
                      padding: '8px 14px',
                      borderRadius: '8px',
                      border: '1px solid rgba(236, 72, 153, 0.4)',
                      background: 'rgba(236, 72, 153, 0.15)',
                      color: '#f472b6',
                      cursor: 'pointer',
                      fontSize: '0.85rem',
                      fontWeight: '600'
                    }}
                  >
                    ⬡ Postes & Niveaux (D)
                  </button>
                  <button
                    type="button"
                    onClick={() => generateTrainingTeamsByClub()}
                    title="Regroupe les joueurs selon leurs équipes respectives du club"
                    style={{
                      padding: '8px 14px',
                      borderRadius: '8px',
                      border: '1px solid rgba(139, 92, 246, 0.4)',
                      background: 'rgba(139, 92, 246, 0.12)',
                      color: '#c4b5fd',
                      cursor: 'pointer',
                      fontSize: '0.85rem',
                      fontWeight: '600'
                    }}
                  >
                    🛡️ Équipes club
                  </button>
                  {user?.role === 'admin' && trainingTeams.length > 0 && (
                    <button
                      type="button"
                      onClick={() => { setIsLocked(true); saveEventChanges({ teams_locked: 1 }); }}
                      style={{
                        padding: '8px 12px',
                        borderRadius: '8px',
                        border: '1px solid rgba(99, 102, 241, 0.3)',
                        background: 'rgba(99, 102, 241, 0.1)',
                        color: '#818cf8',
                        cursor: 'pointer',
                        fontSize: '0.85rem'
                      }}
                    >
                      🔒 Verrouiller
                    </button>
                  )}
                  {user?.role === 'admin' && trainingTeams.length > 0 && (
                    <button
                      type="button"
                      onClick={clearTrainingTeams}
                      style={{
                        padding: '8px 12px',
                        borderRadius: '8px',
                        border: '1px solid rgba(239, 68, 68, 0.3)',
                        background: 'rgba(239, 68, 68, 0.1)',
                        color: '#f87171',
                        cursor: 'pointer',
                        fontSize: '0.85rem'
                      }}
                    >
                      ✕ Effacer
                    </button>
                  )}
                </div>
              )}

              {teamsOutdated && trainingTeams.length > 0 && (
                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px',
                  background: 'rgba(245, 158, 11, 0.1)',
                  border: '1px solid rgba(245, 158, 11, 0.4)',
                  borderRadius: '10px',
                  padding: '10px 14px',
                  marginBottom: '12px',
                  fontSize: '0.85rem',
                  color: '#fbbf24',
                  lineHeight: '1.4'
                }}>
                  <span style={{ fontSize: '1.2rem', flexShrink: 0 }}>⚠️</span>
                  <span>
                    Un départ anticipé a été modifié depuis la génération des équipes.
                    Il est recommandé de <strong>régénérer les équipes</strong> pour rééquilibrer les départs.
                  </span>
                </div>
              )}

              {!isLocked && trainingTeams.length > 0 && (unassignedPlayers.length > 0 || absentAssignedPlayers.length > 0) && (() => {
                const allGroupsEmpty = trainingTeams.every(g => g.length === 0);
                return (
                <div style={{
                  background: allGroupsEmpty ? 'rgba(99, 102, 241, 0.08)' : 'rgba(239, 68, 68, 0.08)',
                  border: allGroupsEmpty ? '1px solid rgba(99, 102, 241, 0.3)' : '1px solid rgba(239, 68, 68, 0.3)',
                  borderRadius: '10px',
                  padding: '12px 16px',
                  marginBottom: '16px',
                  fontSize: '0.85rem',
                  color: allGroupsEmpty ? '#a5b4fc' : '#f87171',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '10px'
                }}>
                  <div style={{ fontWeight: '700', color: allGroupsEmpty ? '#c7d2fe' : '#fca5a5', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    {allGroupsEmpty ? <><span>✏️</span> Composition libre — assigne chaque joueur présent à une équipe</> : <><span>⚠️</span> Modification des présences détectée</>}
                  </div>
                  
                  {unassignedPlayers.map(pid => {
                    let player: any = data.players.find(p => p.id === pid);
                    if (!player) {
                      const guest = guestPlayers.find(g => g.id === pid);
                      if (guest) {
                        player = { id: guest.id, firstName: guest.name, lastName: '(Invité)' };
                      }
                    }
                    if (!player) return null;
                    return (
                      <div key={pid} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap', background: 'var(--list-bg)', padding: '6px 10px', borderRadius: '6px' }}>
                        <span>👤 <b>{shortNamesMap[player.id] || `${player.firstName} ${player.lastName || ''}`}</b> est maintenant marqué présent mais n'est dans aucune équipe.</span>
                        {user && !isLocked && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Ajouter à :</span>
                            <select
                              defaultValue=""
                              onChange={(e) => {
                                const val = e.target.value;
                                if (val !== '') {
                                  handleAddPlayerToTrainingTeam(pid, parseInt(val, 10));
                                }
                              }}
                              style={{ padding: '4px 8px', borderRadius: '4px', background: 'var(--modal-bg)', border: '1px solid var(--surface-border)', color: 'var(--text-primary)', fontSize: '0.8rem', cursor: 'pointer' }}
                            >
                              <option value="" disabled>Choisir...</option>
                              {trainingTeams.map((_, idx) => (
                                <option key={idx} value={idx}>Équipe {String.fromCharCode(65 + idx)}</option>
                              ))}
                            </select>
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {absentAssignedPlayers.map(pid => {
                    const player = data.players.find(p => p.id === pid);
                    if (!player) return null;
                    const teamIdx = trainingTeams.findIndex(group => group.includes(pid));
                    const teamLetter = teamIdx !== -1 ? String.fromCharCode(65 + teamIdx) : '?';
                    return (
                      <div key={pid} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap', background: 'var(--list-bg)', padding: '6px 10px', borderRadius: '6px' }}>
                        <span>👤 <b>{shortNamesMap[player.id] || `${player.firstName} ${player.lastName || ''}`}</b> est dans l'Équipe {teamLetter} mais est maintenant absent.</span>
                        {user && !isLocked && (
                          <button
                            type="button"
                            onClick={() => handleRemovePlayerFromTrainingTeam(pid)}
                            style={{ padding: '4px 8px', borderRadius: '4px', background: 'rgba(239, 68, 68, 0.2)', border: '1px solid rgba(239, 68, 68, 0.4)', color: '#f87171', fontSize: '0.78rem', cursor: 'pointer' }}
                          >
                            ✕ Retirer
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
                );
              })()}

              {trainingTeams.length > 0 && (
                <div style={{
                  display: 'grid',
                  gridTemplateColumns: viewMode === 'list' 
                    ? `repeat(${trainingTeams.length}, 1fr)` 
                    : 'repeat(auto-fit, minmax(320px, 1fr))',
                  gap: '12px',
                  overflowX: viewMode === 'list' ? 'auto' : undefined,
                  paddingBottom: '10px'
                }}>
                  {trainingTeams.map((group, gi) => {
                    const teamColors = [
                      { border: 'rgba(99, 102, 241, 0.4)', bg: 'rgba(99, 102, 241, 0.1)', header: '#a5b4fc' },
                      { border: 'rgba(245, 158, 11, 0.4)', bg: 'rgba(245, 158, 11, 0.1)', header: '#fbbf24' },
                      { border: 'rgba(34, 197, 94, 0.4)', bg: 'rgba(34, 197, 94, 0.1)', header: '#4ade80' },
                      { border: 'rgba(239, 68, 68, 0.4)', bg: 'rgba(239, 68, 68, 0.1)', header: '#f87171' },
                      { border: 'rgba(168, 85, 247, 0.4)', bg: 'rgba(168, 85, 247, 0.1)', header: '#c084fc' },
                      { border: 'rgba(20, 184, 166, 0.4)', bg: 'rgba(20, 184, 166, 0.1)', header: '#2dd4bf' },
                    ];
                    const color = teamColors[gi % teamColors.length];
                    const letter = String.fromCharCode(65 + gi);
                    return (
                        <div key={gi} style={{
                          ...( { viewTransitionName: `team-card-${gi}` } as React.CSSProperties ),
                          border: `1px solid ${color.border}`,
                          borderRadius: '10px',
                          background: color.bg,
                          overflow: 'hidden',
                          cursor: selectedSwapPlayerId ? 'pointer' : 'default',
                          transition: 'box-shadow 0.2s',
                          boxShadow: selectedSwapPlayerId ? `0 0 8px ${color.border}` : 'none'
                        }}
                        onClick={(e) => {
                          if (selectedSwapPlayerId) {
                            e.stopPropagation();
                            handleTeamClick(gi);
                          }
                        }}>
                        <div style={{
                          padding: '8px 12px',
                          fontWeight: '700',
                          fontSize: '0.85rem',
                          color: color.header,
                          borderBottom: `1px solid ${color.border}`,
                          textAlign: 'center'
                        }}>
                          Équipe {letter} ({group.length})
                        </div>
                        {viewMode === 'list' ? (
                          <div style={{ padding: '8px' }}>
                            {group.map(pid => {
                              let isGuest = false;
                              let player: any = data.players.find(p => p.id === pid);
                              if (!player) {
                                const guest = guestPlayers.find(g => g.id === pid);
                                if (guest) {
                                  isGuest = true;
                                  player = { id: guest.id, firstName: guest.name, lastName: `(Invité)` };
                                } else {
                                  return null;
                                }
                              }

                              const isSelectedForSwap = selectedSwapPlayerId === pid;
                              const isSwapping = swappingPlayerIds.includes(pid);
                              const rawDepartsTime = departAnticipes[pid];
                              // N'afficher le badge que si l'heure est STRICTEMENT avant la fin de l'entraînement
                              const departsTime = isActuallyEarlyDeparture(rawDepartsTime) ? rawDepartsTime : undefined;

                              let itemClass = "training-player-item";
                              if (isSelectedForSwap) itemClass += " shake-ios";
                              if (isSwapping) itemClass += " swap-pulse";

                              return (
                                <div 
                                  key={pid} 
                                  className={itemClass}
                                  onClick={(e) => {
                                    if (user && !isLocked) {
                                      e.stopPropagation();
                                      handlePlayerSwapClick(pid);
                                    }
                                  }}
                                  style={{
                                    ...( { viewTransitionName: `player-badge-${pid.replace(/[^a-zA-Z0-9_-]/g, '')}` } as React.CSSProperties ),
                                    padding: '6px 8px',
                                    fontSize: '0.82rem',
                                    color: 'var(--text-primary)',
                                    borderRadius: '6px',
                                    marginBottom: '4px',
                                    background: isSelectedForSwap ? 'rgba(59, 130, 246, 0.2)' : 'var(--hover-bg)',
                                    border: isSelectedForSwap ? '1px solid var(--primary-color)' : '1px solid transparent',
                                    cursor: user && !isLocked ? 'pointer' : 'default',
                                    userSelect: 'none',
                                    display: 'flex',
                                    justifyContent: 'space-between',
                                    alignItems: 'center',
                                    gap: '4px'
                                  }}
                                  title={user && !isLocked ? "Cliquer pour échanger de place" : undefined}
                                >
                                  <span>
                                    {isGuest ? player.firstName : (shortNamesMap[pid] || `${player.firstName} ${player.lastName || ''}`)}
                                  </span>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                                    {trainingPositions[pid] && (
                                      <span style={{ fontSize: '0.7rem', fontWeight: 'bold', background: 'var(--primary-color)', color: '#fff', padding: '2px 4px', borderRadius: '4px' }}>
                                        {trainingPositions[pid]}
                                      </span>
                                    )}
                                    {departsTime && (
                                      <span style={{ fontSize: '0.72rem', color: '#fbbf24', background: 'rgba(245, 158, 11, 0.1)', padding: '1px 3px', borderRadius: '4px' }} title={`Départ anticipé à ${departsTime}`}>
                                        🕒 {departsTime}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        ) : (
                          <TacticalHexagonView 
                            group={group} 
                            trainingPositions={trainingPositions} 
                            data={data} 
                            guestPlayers={guestPlayers} 
                            departAnticipes={departAnticipes} 
                            isActuallyEarlyDeparture={isActuallyEarlyDeparture}
                            color={color}
                            selectedSwapPlayerId={selectedSwapPlayerId}
                            swappingPlayerIds={swappingPlayerIds}
                            userRole={user?.role}
                            onPlayerClick={user && !isLocked ? handlePlayerSwapClick : undefined}
                            onPositionClick={user && !isLocked ? ((pos) => handlePositionClick(gi, pos)) : undefined}
                            shortNamesMap={shortNamesMap}
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
              {trainingTeams.length > 0 && (
                <div style={{ marginTop: '16px', borderTop: '1px solid var(--surface-border)', paddingTop: '14px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                    <h4 style={{ color: 'var(--text-primary)', fontSize: '0.95rem', margin: 0 }}>🎮 Résultats des matchs ({trainingMatchesList.length})</h4>
                    {hasEditPermission && (
                      <button
                        type="button"
                        onClick={handleAddMatchDraft}
                        style={{ fontSize: '0.8rem', padding: '4px 10px', background: 'rgba(59,130,246,0.2)', color: '#60a5fa', border: '1px solid rgba(59,130,246,0.3)', borderRadius: '6px', cursor: 'pointer' }}
                      >
                        + Ajouter
                      </button>
                    )}
                  </div>

                  {trainingMatchesList.length === 0 && matchDrafts.length === 0 && (
                    <p className="text-secondary" style={{ fontSize: '0.85rem', margin: 0 }}>Aucun match enregistré pour cette séance.</p>
                  )}

                  {trainingMatchesList.length > 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginBottom: matchDrafts.length > 0 ? '10px' : 0 }}>
                      {trainingMatchesList.map(m => (
                        <div key={m.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', background: 'var(--list-bg)', padding: '8px 12px', borderRadius: '8px', border: '1px solid var(--surface-border)', fontSize: '0.85rem' }}>
                          <span>Équipe {m.teamALabel} <b style={{ color: 'var(--primary-color)' }}>{m.scoreA} - {m.scoreB}</b> Équipe {m.teamBLabel}</span>
                          {hasEditPermission && (
                            <button
                              type="button"
                              onClick={() => handleDeleteTrainingMatch(m.id)}
                              style={{ background: 'transparent', border: 'none', color: '#ef4444', cursor: 'pointer', padding: '2px' }}
                              title="Supprimer ce résultat"
                            >
                              <X size={14} />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {matchDrafts.map((draft, idx) => (
                    <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '8px', flexWrap: 'wrap' }}>
                      <select
                        value={draft.teamA}
                        onChange={(e) => handleUpdateMatchDraft(idx, 'teamA', e.target.value)}
                        style={{ padding: '6px 8px', borderRadius: '6px', border: '1px solid var(--surface-border)', background: 'var(--input-bg)', color: 'var(--text-primary)', fontSize: '0.85rem' }}
                      >
                        <option value="" disabled>Équipe...</option>
                        {trainingTeams.map((_, i) => (
                          <option key={i} value={i}>Équipe {String.fromCharCode(65 + i)}</option>
                        ))}
                      </select>
                      <input
                        type="number" min="0"
                        value={draft.scoreA}
                        onChange={(e) => handleUpdateMatchDraft(idx, 'scoreA', e.target.value)}
                        placeholder="0"
                        style={{ width: '48px', padding: '6px 4px', textAlign: 'center', borderRadius: '6px', border: '1px solid var(--surface-border)', background: 'var(--input-bg)', color: 'var(--text-primary)', fontSize: '0.85rem' }}
                      />
                      <span style={{ color: 'var(--text-secondary)' }}>-</span>
                      <input
                        type="number" min="0"
                        value={draft.scoreB}
                        onChange={(e) => handleUpdateMatchDraft(idx, 'scoreB', e.target.value)}
                        placeholder="0"
                        style={{ width: '48px', padding: '6px 4px', textAlign: 'center', borderRadius: '6px', border: '1px solid var(--surface-border)', background: 'var(--input-bg)', color: 'var(--text-primary)', fontSize: '0.85rem' }}
                      />
                      <select
                        value={draft.teamB}
                        onChange={(e) => handleUpdateMatchDraft(idx, 'teamB', e.target.value)}
                        style={{ padding: '6px 8px', borderRadius: '6px', border: '1px solid var(--surface-border)', background: 'var(--input-bg)', color: 'var(--text-primary)', fontSize: '0.85rem' }}
                      >
                        <option value="" disabled>Équipe...</option>
                        {trainingTeams.map((_, i) => (
                          <option key={i} value={i}>Équipe {String.fromCharCode(65 + i)}</option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => handleSaveMatchDraft(idx)}
                        style={{ fontSize: '0.8rem', padding: '6px 10px', background: 'rgba(16, 185, 129, 0.15)', color: '#10b981', border: '1px solid rgba(16, 185, 129, 0.3)', borderRadius: '6px', cursor: 'pointer' }}
                      >
                        Enregistrer
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDiscardMatchDraft(idx)}
                        style={{ background: 'transparent', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer', padding: '4px' }}
                        title="Annuler cette ligne"
                      >
                        <X size={16} />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {trainingTeams.length > 0 && (
                <div style={{ marginTop: '8px', display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.8rem', color: 'var(--text-secondary)', fontStyle: 'italic' }}>
                  <span>💡</span>
                  <span>Conseil : Prenez une capture d'écran une fois que les équipes conviennent, au cas où un administrateur les modifierait après.</span>
                </div>
              )}
            </div>
          )}

          {(hasEditPermission || canViewVideo(event, user, data.players)) && (
            <div style={{ marginBottom: '16px' }}>
              <label htmlFor="presence-video-link">🎥 Lien vidéo :</label>
              {hasEditPermission ? (
              <input 
                type="url"
                id="presence-video-link"
                value={videoLinkState}
                onChange={(e) => setVideoLinkState(e.target.value)}
                onBlur={() => {
                  saveEventChanges({ videoLink: videoLinkState.trim() || undefined });
                }}
                placeholder="https://example.com/video"
                style={{
                  width: '100%',
                  padding: '10px 12px',
                  borderRadius: '8px',
                  border: '1px solid var(--surface-border)',
                  background: 'var(--list-bg)',
                  color: 'var(--text-primary)',
                  fontSize: '0.9rem',
                  marginBottom: '8px',
                  outline: 'none'
                }}
              />
            ) : (
              videoLinkState ? (
                <div style={{ padding: '10px 12px', background: 'var(--list-bg)', borderRadius: '8px', border: '1px solid var(--surface-border)', marginBottom: '8px' }}>
                  <a href={videoLinkState} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--primary-color)', textDecoration: 'underline', wordBreak: 'break-all', fontSize: '0.9rem' }}>
                    {videoLinkState}
                  </a>
                </div>
              ) : (
                <div style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', fontStyle: 'italic', marginBottom: '8px' }}>
                  Aucun lien vidéo associé.
                </div>
              )
              )}
            </div>
          )}

          <div style={{ marginBottom: '16px' }}>
            <label htmlFor="presence-commentaire">Commentaire :</label>
            <textarea 
              id="presence-commentaire" 
              rows={3} 
              value={commentaireText} 
              onChange={(e) => {
                const newText = e.target.value;
                setCommentaireText(newText);
                stateRefs.current.commentaireText = newText;
              }}
              onBlur={() => {
                if (hasEditPermission) {
                  saveEventChanges({
                    commentaire: serializeComment(stateRefs.current.commentaireText.trim(), stateRefs.current.commentImages)
                  });
                }
              }}
              disabled={!hasEditPermission}
              placeholder={hasEditPermission ? "Saisissez le programme, le compte-rendu ou les commentaires..." : "Aucun commentaire."}
              style={{
                width: '100%',
                padding: '12px',
                borderRadius: '8px',
                border: '1px solid var(--surface-border)',
                background: 'var(--list-bg)',
                color: 'var(--text-primary)',
                fontSize: '0.9rem',
                marginBottom: '16px',
                resize: 'vertical'
              }}
            />
          </div>

          {/* Section d'ajout et de prévisualisation des images */}
          <div style={{ marginBottom: '20px' }}>
            <label style={{ display: 'block', marginBottom: '8px', color: 'var(--text-secondary)', fontSize: '0.9rem', fontWeight: '500' }}>
              🖼️ Images associées :
            </label>

            {commentImages.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', marginBottom: '12px' }}>
                {commentImages.map((img, idx) => (
                  <div key={idx} style={{ position: 'relative', width: '80px', height: '80px', borderRadius: '8px', overflow: 'hidden', border: '1px solid var(--surface-border)' }}>
                    <img
                      src={img}
                      alt={`Commentaire image ${idx}`}
                      onClick={() => setLightboxImg(img)}
                      style={{ width: '100%', height: '100%', objectFit: 'cover', cursor: 'zoom-in' }}
                      title="Cliquer pour agrandir"
                    />
                    {hasEditPermission && (
                      <button
                        type="button"
                        onClick={() => {
                          const nextImages = stateRefs.current.commentImages.filter((_, i) => i !== idx);
                          setCommentImages(nextImages);
                          stateRefs.current.commentImages = nextImages;
                          saveEventChanges({
                            commentaire: serializeComment(stateRefs.current.commentaireText, nextImages)
                          });
                        }}
                        style={{
                          position: 'absolute',
                          top: '4px',
                          right: '4px',
                          background: 'rgba(239, 68, 68, 0.85)',
                          color: 'var(--text-primary)',
                          border: 'none',
                          borderRadius: '50%',
                          width: '18px',
                          height: '18px',
                          fontSize: '10px',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          padding: 0
                        }}
                        title="Supprimer l'image"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Lightbox */}
            {lightboxImg && (
              <div
                onClick={() => setLightboxImg(null)}
                style={{
                  position: 'fixed',
                  inset: 0,
                  zIndex: 9999,
                  background: 'rgba(0,0,0,0.88)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'zoom-out'
                }}
              >
                <button
                  onClick={() => setLightboxImg(null)}
                  style={{
                    position: 'absolute',
                    top: '20px',
                    right: '24px',
                    background: 'var(--hover-bg)',
                    border: '1px solid var(--surface-border)',
                    color: 'var(--text-primary)',
                    borderRadius: '50%',
                    width: '40px',
                    height: '40px',
                    fontSize: '1.2rem',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}
                >✕</button>
                <img
                  src={lightboxImg}
                  alt="Aperçu"
                  onClick={(e) => e.stopPropagation()}
                  style={{
                    maxWidth: '92vw',
                    maxHeight: '88vh',
                    borderRadius: '12px',
                    boxShadow: '0 8px 48px rgba(0,0,0,0.7)',
                    cursor: 'default',
                    objectFit: 'contain'
                  }}
                />
              </div>
            )}

            {hasEditPermission && (
              <div style={{ display: 'flex', alignItems: 'center' }}>
                <input
                  type="file"
                  accept="image/*"
                  id="comment-image-upload"
                  style={{ display: 'none' }}
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      try {
                        const compressedDataUrl = await compressImage(file);
                        if (compressedDataUrl) {
                          const nextImages = [...stateRefs.current.commentImages, compressedDataUrl];
                          setCommentImages(nextImages);
                          stateRefs.current.commentImages = nextImages;
                          saveEventChanges({
                            commentaire: serializeComment(stateRefs.current.commentaireText, nextImages)
                          });
                        }
                      } catch (err) {
                        console.error("Error processing image", err);
                      }
                    }
                    e.target.value = '';
                  }}
                />
                <label
                  htmlFor="comment-image-upload"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '8px 16px',
                    borderRadius: '8px',
                    background: 'var(--hover-bg)',
                    border: '1px solid var(--surface-border)',
                    color: 'var(--text-primary)',
                    cursor: 'pointer',
                    fontSize: '0.85rem',
                    fontWeight: '500',
                    transition: 'background 0.2s',
                    margin: 0
                  }}
                  onMouseEnter={(e) => e.currentTarget.style.background = 'var(--surface-border)'}
                  onMouseLeave={(e) => e.currentTarget.style.background = 'var(--hover-bg)'}
                >
                  🖼️ Ajouter une image
                </label>
              </div>
            )}
          </div>

          <div className="buttons-row" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', marginTop: '24px', gap: '8px', flexWrap: 'wrap' }}>
            {canSave ? (
              <>
                {hasEditPermission && user?.role === 'admin' ? (
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button 
                      type="button" 
                      onClick={handleDelete} 
                      style={{ background: 'var(--danger-color)', color: '#fff', padding: '10px 16px', borderRadius: '8px', border: 'none', cursor: 'pointer', fontWeight: 'bold' }}
                    >
                      Supprimer
                    </button>
                  </div>
                ) : (
                  <div />
                )}
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button 
                    type="button" 
                    onClick={handleCloseModal} 
                    style={{ background: 'var(--hover-bg)', color: 'var(--text-primary)', border: '1px solid var(--surface-border)', padding: '10px 16px', borderRadius: '8px', cursor: 'pointer' }}
                  >
                    Annuler
                  </button>
                  <button 
                    type="submit" 
                    className="btn-primary"
                    style={{ padding: '10px 16px', borderRadius: '8px', fontWeight: 'bold' }}
                  >
                    Enregistrer
                  </button>
                </div>
              </>
            ) : (
              <button 
                type="button" 
                onClick={onClose} 
                className="btn-primary"
                style={{ marginLeft: 'auto', padding: '10px 20px', borderRadius: '8px' }}
              >
                Fermer
              </button>
            )}
          </div>
        </form>
      </div>

            {/* Overlay Search Buffer */}
            {showSearchBuffer && (
              <div style={{
                position: 'fixed',
                top: 0,
                left: 0,
                right: 0,
                bottom: 0,
                height: '100dvh',
                maxHeight: '100dvh',
                background: 'var(--modal-bg)',
                borderRadius: 0,
                padding: '16px',
                paddingTop: 'calc(12px + env(safe-area-inset-top, 12px))',
                zIndex: 9999,
                display: 'flex',
                flexDirection: 'column',
                border: 'none',
                boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.4)'
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                  <h4 style={{ color: 'var(--text-primary)', fontSize: '1.05rem', margin: 0 }}>🔍 Rechercher un joueur</h4>
                  <button
                    type="button"
                    onClick={() => {
                      setShowSearchBuffer(false);
                      setSearchQuery('');
                    }}
                    style={{
                      background: 'transparent',
                      border: 'none',
                      color: 'var(--text-secondary)',
                      cursor: 'pointer',
                      padding: '4px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center'
                    }}
                  >
                    <X size={20} />
                  </button>
                </div>

                <input
                  ref={searchInputRef}
                  type="search"
                  enterKeyHint="go"
                  autoFocus
                  placeholder="Hockeyeure/se"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      if (hasEditPermission) {
                        const filtered = data.players.filter(p => {
                          const fullName = `${p.firstName} ${p.lastName || ''}`.toLowerCase();
                          return fullName.includes(searchQuery.toLowerCase());
                        });
                        if (filtered.length > 0) {
                          const firstPlayer = filtered[0];
                          if (isFuture) {
                            handlePlayerRsvpChange(firstPlayer.id, 'present');
                          } else {
                            handlePlayerChange(firstPlayer.id, true);
                          }
                          selectSearchInput();
                        }
                      }
                    }
                  }}
                  style={{
                    width: '100%',
                    padding: '10px 12px',
                    borderRadius: '8px',
                    border: '1px solid var(--surface-border)',
                    background: 'var(--input-bg)',
                    color: 'var(--text-primary)',
                    fontSize: '0.95rem',
                    marginBottom: '12px'
                  }}
                />

                <div className="checkbox-list" style={{ flex: 1, overflowY: 'auto', maxHeight: 'none', marginBottom: 0 }}>
                  {data.players
                    .filter(p => {
                      const fullName = `${p.firstName} ${p.lastName || ''}`.toLowerCase();
                      return fullName.includes(searchQuery.toLowerCase());
                    })
                    .sort((a, b) => a.firstName.localeCompare(b.firstName))
                    .map((player, index) => {
                      const isPresent = joueursPresents.includes(player.id);
                      const isAbsent = joueursAbsents.includes(player.id);
                      const isUnknown = !isPresent && !isAbsent;
                      const isNotPlaying = joueursNonJoueurs.includes(player.id);
                      return (
                        <div
                          key={player.id}
                          className="checkbox-row"
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            width: '100%',
                            padding: '8px 12px'
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center' }}>
                            {isFuture ? (
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', marginRight: '8px' }}>
                                <div style={{ display: 'flex', border: '1px solid var(--surface-border)', borderRadius: '6px', overflow: 'hidden', height: '30px', width: 'clamp(72px, 20vw, 110px)', background: 'var(--list-bg)', flexShrink: 0 }}>
                                <button
                                  type="button"
                                  onMouseDown={(e) => e.preventDefault()}
                                  onClick={() => {
                                    handlePlayerRsvpChange(player.id, 'present');
                                    selectSearchInput();
                                  }}
                                  style={{
                                    flex: 1,
                                    padding: '0 4px',
                                    border: 'none',
                                    background: (isPresent || isNotPlaying) ? 'rgba(34, 197, 94, 0.2)' : 'transparent',
                                    color: (isPresent || isNotPlaying) ? '#4ade80' : 'var(--text-secondary)',
                                    fontSize: 'clamp(0.7rem, 2vw, 0.85rem)',
                                    fontWeight: 'bold',
                                    cursor: 'pointer',
                                    borderRight: '1px solid var(--surface-border)',
                                    boxShadow: (index === 0 && searchQuery.trim().length > 0) ? 'inset 0 0 0 2px rgba(59, 130, 246, 0.8)' : 'none'
                                  }}
                                  title="Présent"
                                >
                                  P
                                </button>
                                <button
                                  type="button"
                                  onMouseDown={(e) => e.preventDefault()}
                                  onClick={() => {
                                    handlePlayerRsvpChange(player.id, 'unknown');
                                    selectSearchInput();
                                  }}
                                  style={{
                                    flex: 1,
                                    padding: '0 4px',
                                    border: 'none',
                                    background: isUnknown ? 'rgba(59, 130, 246, 0.2)' : 'transparent',
                                    color: isUnknown ? '#60a5fa' : 'var(--text-secondary)',
                                    fontSize: 'clamp(0.7rem, 2vw, 0.85rem)',
                                    fontWeight: 'bold',
                                    cursor: 'pointer',
                                    borderRight: '1px solid var(--surface-border)'
                                  }}
                                  title="J'sais pas encore"
                                >
                                  ?
                                </button>
                                <button
                                  type="button"
                                  onMouseDown={(e) => e.preventDefault()}
                                  onClick={() => {
                                    handlePlayerRsvpChange(player.id, 'absent');
                                    selectSearchInput();
                                  }}
                                  style={{
                                    flex: 1,
                                    padding: '0 4px',
                                    border: 'none',
                                    background: isAbsent ? 'rgba(239, 68, 68, 0.2)' : 'transparent',
                                    color: isAbsent ? '#f87171' : 'var(--text-secondary)',
                                    fontSize: 'clamp(0.7rem, 2vw, 0.85rem)',
                                    fontWeight: 'bold',
                                    cursor: 'pointer'
                                  }}
                                  title="Absent"
                                >
                                  A
                                </button>
                              </div>
                              {(isPresent || isNotPlaying) && (
                                <div style={{ 
                                  display: 'flex', 
                                  alignItems: 'center', 
                                  gap: '4px', 
                                  marginTop: '2px',
                                  justifyContent: 'space-between'
                                }}>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '2px' }}>
                                    <span style={{ fontSize: '0.65rem', color: 'var(--text-secondary)' }}>Ret:</span>
                                    <input
                                      type="number"
                                      min="0"
                                      value={retards[player.id] !== undefined ? retards[player.id] : ''}
                                      onChange={(e) => handleRetardChange(player.id, parseInt(e.target.value, 10) || 0)}
                                      placeholder="0"
                                      style={{ 
                                        width: '32px', padding: '1px 2px', fontSize: '0.7rem', 
                                        borderRadius: '4px', border: '1px solid var(--surface-border)', 
                                        background: 'var(--hover-bg)', color: 'var(--text-primary)', marginBottom: 0
                                      }}
                                    />
                                  </div>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '2px' }}>
                                    <span style={{ fontSize: '0.65rem', color: 'var(--text-secondary)' }}>Dép:</span>
                                    <input
                                      type="time"
                                      value={departAnticipes[player.id] || ''}
                                      onChange={(e) => handleDepartAnticipeChange(player.id, e.target.value)}
                                      style={{ 
                                        padding: '1px 2px', fontSize: '0.7rem', borderRadius: '4px', 
                                        border: '1px solid var(--surface-border)', background: 'var(--hover-bg)', 
                                        color: 'var(--text-primary)', marginBottom: 0, width: '60px'
                                      }}
                                    />
                                  </div>
                                  <label style={{ display: 'flex', alignItems: 'center', gap: '2px', fontSize: '0.65rem', color: 'var(--text-secondary)', cursor: 'pointer', margin: 0 }} title="Ne joue pas">
                                    <input 
                                      type="checkbox"
                                      checked={isNotPlaying}
                                      onChange={(e) => {
                                        let newNonJoueurs = [...joueursNonJoueurs];
                                        if (e.target.checked) {
                                          if (!newNonJoueurs.includes(player.id)) {
                                            newNonJoueurs.push(player.id);
                                            removePlayerFromTrainingTeamsLocal(player.id);
                                          }
                                        } else {
                                          newNonJoueurs = newNonJoueurs.filter(id => id !== player.id);
                                        }
                                        setJoueursNonJoueurs(newNonJoueurs);
                                        updateRsvp(event.id, player.id, e.target.checked ? 'not_playing' : 'present', retards[player.id], departAnticipes[player.id]);
                                        selectSearchInput();
                                      }}
                                      style={{ margin: 0 }}
                                    />
                                    NJP
                                  </label>
                                </div>
                              )}
                              </div>
                            ) : (
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', marginRight: '10px' }}>
                                <input
                                  type="checkbox"
                                  id={`search-player-${player.id}`}
                                  checked={isPresent || isNotPlaying}
                                  onChange={(e) => {
                                    handlePlayerChange(player.id, e.target.checked);
                                    selectSearchInput();
                                  }}
                                  style={{ margin: 0 }}
                                />
                                {isPresent && (
                                  <label style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '0.7rem', color: 'var(--text-secondary)', cursor: 'pointer', justifyContent: 'center', margin: 0, touchAction: 'manipulation' }}>
                                    <input 
                                      type="checkbox"
                                      checked={isNotPlaying}
                                      onChange={(e) => {
                                        let newNonJoueurs = [...joueursNonJoueurs];
                                        if (e.target.checked) {
                                          if (!newNonJoueurs.includes(player.id)) {
                                            newNonJoueurs.push(player.id);
                                            removePlayerFromTrainingTeamsLocal(player.id);
                                          }
                                        } else {
                                          newNonJoueurs = newNonJoueurs.filter(id => id !== player.id);
                                        }
                                        setJoueursNonJoueurs(newNonJoueurs);
                                        updateRsvp(event.id, player.id, e.target.checked ? 'not_playing' : 'present', retards[player.id], departAnticipes[player.id]);
                                        selectSearchInput();
                                      }}
                                      style={{ margin: 0 }}
                                    />
                                    Ne joue pas
                                  </label>
                                )}
                              </div>
                            )}
                            <label
                              htmlFor={!isFuture ? `search-player-${player.id}` : undefined}
                              onClick={!isFuture ? () => selectSearchInput() : undefined}
                              style={{ margin: 0, cursor: !isFuture ? 'pointer' : 'default', fontSize: '0.95rem', display: 'inline-flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}
                            >
                              <b>{shortNamesMap[player.id] || `${player.firstName} ${player.lastName || ''}`}</b>
                              {data.teams.some(t => t.coaches?.includes(player.id)) && (
                                <span className="badge" style={{ background: 'rgba(139, 92, 246, 0.15)', color: '#a78bfa', border: '1px solid rgba(139, 92, 246, 0.3)', fontSize: '0.7rem', padding: '1px 5px', borderRadius: '4px', lineHeight: '1.2' }}>
                                  Coach
                                </span>
                              )}
                              {player.teams && player.teams.length > 0 && (
                                <span style={{ opacity: 0.6, fontSize: '0.8rem' }}>
                                  ({player.teams.join(', ')})
                                </span>
                              )}
                            </label>
                          </div>


                        </div>
                      );
                    })}
                  {data.players.filter(p => `${p.firstName} ${p.lastName || ''}`.toLowerCase().includes(searchQuery.toLowerCase())).length === 0 && (
                    <div style={{ padding: '20px', textAlign: 'center', color: 'var(--text-secondary)' }}>
                      Aucun joueur ne correspond.
                    </div>
                  )}
                </div>
              </div>
            )}
      {/* Modale d'ajout/édition de match en surcouche */}
      {showMatchModal && (
        <MatchModal 
          eventId={event.id}
          matchId={selectedMatchId}
          onClose={() => setShowMatchModal(false)}
        />
      )}

      {renderAbsentSeriesModal()}
    </div>
  );
};
