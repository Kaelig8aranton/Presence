import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useData } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';
import type { EventData } from '../types';
import { parseComment } from '../utils/commentUtils';
import { getPlayerShortNamesMap } from '../utils/nameUtils';
import { canViewVideo } from '../utils/videoVisibility';

import { Calendar } from 'lucide-react';
import { parseLocalDateTime, getDaysDuration, formatEventDateRange } from '../utils/dateUtils';

interface EventCardProps {
  event: EventData;
  onClick?: () => void;
  viewMode?: 'detailed' | 'compact' | 'comments' | 'no-series';
}

export const EventCard: React.FC<EventCardProps> = ({ event, onClick, viewMode = 'detailed' }) => {
  const { data, updateRsvp, updateRsvpBatch } = useData();
  const { user, token } = useAuth();
  const [isReminding, setIsReminding] = useState(false);
  const [lightboxImg, setLightboxImg] = useState<string | null>(null);
  const presents = event.joueursPresents || [];
  const absents = event.joueursAbsents || [];
  const nonJoueurs = event.joueursNonJoueurs || [];
  const guestPresents = (event.guestPlayers || []).filter(g => !nonJoueurs.includes(g.id));
  const presentsCount = presents.length + guestPresents.length;
  const parsedComment = parseComment(event.commentaire);

  const shortNamesMap = getPlayerShortNamesMap(data.players);

  const currentPlayerId = user?.playerId;
  const isOwnPresent = currentPlayerId ? presents.includes(currentPlayerId) : false;
  const isOwnAbsent = currentPlayerId ? absents.includes(currentPlayerId) : false;
  const isOwnNotPlaying = currentPlayerId ? nonJoueurs.includes(currentPlayerId) : false;
  const isOwnUnknown = !isOwnPresent && !isOwnAbsent && !isOwnNotPlaying;

  const handleRsvpChange = (e: React.MouseEvent, status: 'present' | 'absent' | 'not_playing' | 'unknown') => {
    e.stopPropagation();
    if (!currentPlayerId) return;
    const prevStatus: 'present' | 'absent' | 'not_playing' | 'unknown' = isOwnPresent ? 'present' : isOwnAbsent ? 'absent' : isOwnNotPlaying ? 'not_playing' : 'unknown';
    const prevRetard = event.retard?.[currentPlayerId] || 0;
    const prevDepart = event.departAnticipe?.[currentPlayerId];

    updateRsvp(event.id, currentPlayerId, status, prevRetard, prevDepart);
    window.dispatchEvent(new CustomEvent('tour-presence-voted', {
      detail: {
        eventId: event.id,
        playerId: currentPlayerId,
        newStatus: status,
        prevStatus,
        prevRetard,
        prevDepart
      }
    }));
  };

  const handleRetardChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!currentPlayerId) return;
    const val = parseInt(e.target.value, 10) || 0;
    const currentStatus = isOwnNotPlaying ? 'not_playing' : isOwnAbsent ? 'absent' : isOwnPresent ? 'present' : 'unknown';
    updateRsvp(event.id, currentPlayerId, currentStatus, val, event.departAnticipe?.[currentPlayerId]);
  };

  const handleDepartChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!currentPlayerId) return;
    const val = e.target.value;
    const currentStatus = isOwnNotPlaying ? 'not_playing' : isOwnAbsent ? 'absent' : isOwnPresent ? 'present' : 'unknown';
    updateRsvp(event.id, currentPlayerId, currentStatus, event.retard?.[currentPlayerId] || 0, val);
  };

  const handleQuickRemind = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!token) return;
    setIsReminding(true);
    try {
      const res = await fetch(`/api/events/${event.id}/remind-unresponded`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });
      const result = await res.json();
      if (res.ok) {
        alert(`📲 ${result.message || 'Relances envoyées avec succès !'}`);
      } else {
        alert(`Erreur : ${result.error || "Impossible d'envoyer les relances."}`);
      }
    } catch (err: any) {
      alert(`Erreur réseau : ${err.message}`);
    } finally {
      setIsReminding(false);
    }
  };

  const getTeamPriority = (teamName: string): number => {
    const normalized = teamName.toLowerCase().trim();
    if (normalized === '1m') return 0;
    if (normalized === '1f') return 1;
    if (normalized === '2m') return 2;
    if (normalized === '3m') return 3;
    if (normalized === '4 mixte' || normalized === '4m') return 4;
    if (normalized === 'junior' || normalized === 'juniors') return 5;
    if (normalized === 'cadet' || normalized === 'cadets') return 6;
    if (normalized === 'minime' || normalized === 'minimes') return 7;
    return 999;
  };

  const formatDepart = (time: string) => {
    // Convert HH:MM to HHhMM, dropping leading zero on hour
    const [h, m] = time.split(':');
    return `${parseInt(h, 10)}h${m}`;
  };

  const getGroupedPlayers = (playerIds: string[]) => {
    const groups: { [teamName: string]: { id: string; name: string; retard?: number; depart?: string }[] } = {};

    playerIds.forEach(id => {
      let displayName = shortNamesMap[id] || id;
      let targetTeamName = "Sans équipe";

      const guest = event.guestPlayers?.find(g => g.id === id);
      if (guest) {
        displayName = guest.name;
        targetTeamName = "Invité(e)s";
      } else {
        const playerTeams = data.teams.filter(t => 
          t.players?.includes(id) || t.coaches?.includes(id)
        );

        if (playerTeams.length > 0) {
          const teamsAsPlayer = playerTeams.filter(t => t.players?.includes(id));
          const candidateTeams = teamsAsPlayer.length > 0 ? teamsAsPlayer : playerTeams;
          const sortedCandidateTeams = [...candidateTeams].sort((a, b) => {
            return getTeamPriority(a.name) - getTeamPriority(b.name);
          });
          targetTeamName = sortedCandidateTeams[0].name;
        }
      }

      const retard = event.retard?.[id];
      const depart = event.departAnticipe?.[id];

      if (!groups[targetTeamName]) {
        groups[targetTeamName] = [];
      }
      groups[targetTeamName].push({ id, name: displayName, retard, depart });
    });

    // Sort players within each team alphabetically
    Object.keys(groups).forEach(teamName => {
      groups[teamName].sort((a, b) => a.name.localeCompare(b.name));
    });

    // Sort teams by priority order, keeping "Sans équipe" at the end
    return Object.entries(groups).sort(([teamA], [teamB]) => {
      if (teamA === "Invité(e)s") return 1;
      if (teamB === "Invité(e)s") return -1;
      if (teamA === "Sans équipe") return 1;
      if (teamB === "Sans équipe") return -1;
      
      const scoreA = getTeamPriority(teamA);
      const scoreB = getTeamPriority(teamB);
      if (scoreA !== scoreB) {
        return scoreA - scoreB;
      }
      return teamA.localeCompare(teamB);
    });
  };

  const titleText = event.type + (event.categorie ? ` (${event.categorie})` : '');
  const isCanceled = event.is_canceled === 1;

  let teamsText = '';
  if (event.scope === 'team' && event.team_id) {
    const teamIds = event.team_id.split(',');
    const teamNames = data.teams.filter(t => teamIds.includes(t.id_equipe)).map(t => t.name);
    if (teamNames.length > 0) {
      teamsText = teamNames.join(', ');
    }
  }

  // Déterminer si l'événement est dans le futur (ou en cours pour les événements multi-jours)
  const isFuture = parseLocalDateTime(event.dateEnd || event.date, event.endTime || event.startTime).getTime() > Date.now();

  const daysCount = getDaysDuration(event.date, event.dateEnd);
  const dateRangeFormatted = formatEventDateRange(event.date, event.dateEnd);

  const locationUrl = (() => {
    const raw = event.lieuLink?.trim();
    if (!raw) return undefined;
    return /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  })();

  const renderLocation = (fontSize?: string) => {
    if (!event.lieu && !locationUrl) return null;
    const label = event.lieu || 'Localisation';
    if (locationUrl) {
      return (
        <a
          href={locationUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          title="Ouvrir la localisation (Google Maps)"
          style={{
            color: '#60a5fa',
            fontWeight: '500',
            fontSize: fontSize || undefined,
            textDecoration: isCanceled ? 'line-through' : 'underline',
            textUnderlineOffset: '3px',
            cursor: 'pointer'
          }}
        >
          📍 {label}
        </a>
      );
    }
    return (
      <span
        style={{
          color: 'var(--text-secondary)',
          fontWeight: '500',
          fontSize: fontSize || undefined,
          textDecoration: isCanceled ? 'line-through' : 'none'
        }}
      >
        📍 {label}
      </span>
    );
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

  const handleAbsentTouchStart = (e: React.MouseEvent | React.TouchEvent) => {
    isLongPressRef.current = false;
    absentMovedRef.current = false;
    if ('touches' in e && e.touches.length > 0) {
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

  const handleAbsentTouchEnd = (e: React.MouseEvent | React.TouchEvent) => {
    if (absentTimerRef.current) {
      clearTimeout(absentTimerRef.current);
      absentTimerRef.current = null;
    }
    if (!isLongPressRef.current && !absentMovedRef.current) {
      handleRsvpChange(e as any, 'absent');
    }
  };

  const handleAbsentSingle = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!currentPlayerId) return;
    updateRsvp(event.id, currentPlayerId, 'absent', 0, undefined);
    setShowAbsentSeriesModal(false);
  };

  const handleAbsentAllSeries = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!currentPlayerId) return;
    const targetIds = matchingFutureEvents.map(e => e.id);
    updateRsvpBatch(targetIds, currentPlayerId, 'absent');
    setShowAbsentSeriesModal(false);
  };

  const handleAbsentResetNextToUnknown = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!currentPlayerId) return;
    updateRsvp(event.id, currentPlayerId, 'absent', 0, undefined);
    if (nextFutureEvents.length > 0) {
      updateRsvpBatch(nextFutureEvents.map(e => e.id), currentPlayerId, 'unknown');
    }
    setShowAbsentSeriesModal(false);
  };

  const handleResetAllToUnknown = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!currentPlayerId) return;
    const targetIds = matchingFutureEvents.map(e => e.id);
    updateRsvpBatch(targetIds, currentPlayerId, 'unknown');
    setShowAbsentSeriesModal(false);
  };

  const renderAbsentSeriesModal = () => {
    if (!showAbsentSeriesModal) return null;
    return createPortal(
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
                {titleText} • {dateRangeFormatted}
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
                  Absent seulement pour le {dateRangeFormatted}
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
                    Absent le {dateRangeFormatted} et remet les {nextFutureEvents.length} suivante{nextFutureEvents.length > 1 ? 's' : ''} en « Jsp »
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
      </div>,
      document.body
    );
  };

  if (viewMode === 'comments') {
    return (
      <div 
        className="event-card comments-card" 
        onClick={onClick} 
        style={{ 
          cursor: onClick ? 'pointer' : 'default',
          padding: '16px 20px',
          borderRadius: '16px',
          background: 'var(--list-bg)',
          border: isCanceled ? '1px solid rgba(239, 68, 68, 0.4)' : '1px solid var(--surface-border)',
          display: 'flex',
          flexDirection: 'column',
          gap: '12px',
          marginBottom: '12px',
          transition: 'background 0.2s ease, border-color 0.2s ease',
          opacity: isCanceled ? 0.6 : 1
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.background = 'var(--hover-bg)';
          e.currentTarget.style.borderColor = isCanceled ? 'rgba(239, 68, 68, 0.6)' : 'var(--surface-border)';
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.background = 'var(--list-bg)';
          e.currentTarget.style.borderColor = isCanceled ? 'rgba(239, 68, 68, 0.4)' : 'var(--surface-border)';
        }}
      >
        {/* Header row: Date, Title / Lieu, Nb Présents */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
          <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
            <span className="badge" style={{
              background: isCanceled ? 'rgba(239, 68, 68, 0.15)' : 'var(--primary-color)',
              color: isCanceled ? '#ef4444' : '#fff',
              border: isCanceled ? '1px solid rgba(239, 68, 68, 0.3)' : 'none',
              fontWeight: 'bold',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px'
            }}>
              <Calendar size={13} style={{ flexShrink: 0 }} />
              {dateRangeFormatted}
            </span>

            <span style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', fontWeight: '500' }}>
              ⏰ {event.startTime} - {event.endTime}
            </span>

            <span style={{ 
              fontWeight: 700, 
              fontSize: '1rem', 
              color: isCanceled ? '#9ca3af' : 'var(--text-primary)',
              textDecoration: isCanceled ? 'line-through' : 'none'
            }}>
              {titleText}
              {teamsText && (
                <span style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginLeft: '6px', fontWeight: 'normal' }}>
                  ({teamsText})
                </span>
              )}
            </span>

            {renderLocation('0.85rem')}
          </div>

          <span className="badge" style={{ 
            background: presentsCount > 0 ? 'var(--badge-green-bg)' : 'var(--badge-gray-bg)', 
            color: presentsCount > 0 ? 'var(--badge-green-text)' : 'var(--badge-gray-text)',
            fontWeight: 600,
            fontSize: '0.82rem'
          }}>
            {presentsCount} présent{presentsCount > 1 ? 's' : ''}
          </span>
        </div>

        {/* Comment text */}
        {parsedComment.text && parsedComment.text.trim() && (
          <div style={{ 
            background: 'var(--surface-color)', 
            padding: '12px 16px', 
            borderRadius: '10px', 
            border: '1px solid var(--surface-border)',
            fontSize: '0.92rem', 
            color: 'var(--text-primary)',
            lineHeight: '1.5',
            whiteSpace: 'pre-wrap',
            textDecoration: isCanceled ? 'line-through' : 'none'
          }}>
            📝 {parsedComment.text}
          </div>
        )}

        {/* Comment images */}
        {parsedComment.images && parsedComment.images.length > 0 && (
          <div
            style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', opacity: isCanceled ? 0.5 : 1 }}
            onClick={(e) => e.stopPropagation()}
          >
            {parsedComment.images.map((img, idx) => (
              <img 
                key={idx} 
                src={img} 
                alt={`Comment image ${idx}`}
                onClick={() => setLightboxImg(img)}
                style={{
                  width: '60px',
                  height: '60px',
                  borderRadius: '8px',
                  objectFit: 'cover',
                  border: '1px solid var(--surface-border)',
                  cursor: 'zoom-in'
                }}
                title="Cliquer pour agrandir"
              />
            ))}
          </div>
        )}

        {lightboxImg && (
          <div
            onClick={(e) => { e.stopPropagation(); setLightboxImg(null); }}
            style={{
              position: 'fixed',
              top: 0, left: 0, right: 0, bottom: 0,
              background: 'rgba(0,0,0,0.85)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              zIndex: 9999,
              cursor: 'zoom-out',
              padding: '20px'
            }}
          >
            <img
              src={lightboxImg}
              alt="Agrandissement"
              style={{ maxWidth: '90vw', maxHeight: '90vh', borderRadius: '12px', boxShadow: '0 8px 32px rgba(0,0,0,0.5)' }}
            />
          </div>
        )}
      </div>
    );
  }

  if (viewMode === 'compact') {
    const showRsvpButtons = isFuture && !!currentPlayerId;

    return (
      <div 
        className="event-card compact-card" 
        onClick={onClick} 
        style={{ 
          cursor: onClick ? 'pointer' : 'default',
          padding: '8px 14px',
          borderRadius: '10px',
          background: 'var(--list-bg)',
          border: isCanceled ? '1px solid rgba(239, 68, 68, 0.3)' : '1px solid var(--surface-border)',
          display: 'flex',
          flexDirection: showRsvpButtons ? 'column' : 'row',
          alignItems: showRsvpButtons ? 'stretch' : 'center',
          justifyContent: 'space-between',
          gap: showRsvpButtons ? '6px' : '8px',
          marginBottom: '6px',
          transition: 'background 0.2s ease, border-color 0.2s ease',
          opacity: isCanceled ? 0.6 : 1
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.background = 'var(--hover-bg)';
          e.currentTarget.style.borderColor = isCanceled ? 'rgba(239, 68, 68, 0.5)' : 'var(--surface-border)';
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.background = 'var(--list-bg)';
          e.currentTarget.style.borderColor = isCanceled ? 'rgba(239, 68, 68, 0.3)' : 'var(--surface-border)';
        }}
      >
        {/* Ligne 1 : Informations de la séance */}
        <div style={{ flex: '1 1 auto', display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '8px', fontSize: '0.85rem' }}>
          <span style={{ fontWeight: 'bold', color: isCanceled ? '#ef4444' : 'var(--primary-color)', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
            <Calendar size={14} style={{ flexShrink: 0 }} />
            {dateRangeFormatted}
            {daysCount > 1 && (
              <span style={{
                background: 'rgba(99, 102, 241, 0.2)',
                color: '#818cf8',
                border: '1px solid rgba(99, 102, 241, 0.4)',
                padding: '1px 5px',
                borderRadius: '4px',
                fontSize: '0.72rem',
                fontWeight: 700
              }}>
                {daysCount} j
              </span>
            )}
          </span>
          <span style={{ color: 'var(--text-secondary)' }}>
            ⏰ {event.startTime} - {event.endTime}
            {event.effortDuration !== undefined && event.effortDuration !== null && (
              <span style={{ marginLeft: '4px', fontSize: '0.72rem', background: 'rgba(59, 130, 246, 0.15)', color: '#60a5fa', padding: '1px 5px', borderRadius: '4px', border: '1px solid rgba(59, 130, 246, 0.3)' }}>
                {event.effortDuration}m sport
              </span>
            )}
          </span>
          <span style={{ 
            fontWeight: '600', 
            color: isCanceled ? '#9ca3af' : 'var(--text-primary)',
            textDecoration: isCanceled ? 'line-through' : 'none'
          }}>
            {titleText}
            {teamsText && (
              <span style={{ color: 'var(--text-secondary)', fontSize: '0.75rem', marginLeft: '6px', fontWeight: 'normal' }}>
                ({teamsText})
              </span>
            )}
          </span>
          {renderLocation('0.8rem')}
          {isCanceled && (
            <span style={{ 
              fontSize: '0.7rem', fontWeight: 'bold', background: 'rgba(239, 68, 68, 0.2)', 
              color: '#ef4444', padding: '1px 5px', borderRadius: '4px', textTransform: 'uppercase' 
            }}>
              ❌ Annulé
            </span>
          )}
          {!showRsvpButtons && (
            <span className="badge" style={{ 
              background: presentsCount > 0 ? 'var(--badge-green-bg)' : 'var(--badge-gray-bg)', 
              color: presentsCount > 0 ? 'var(--badge-green-text)' : 'var(--badge-gray-text)',
              fontWeight: 600,
              fontSize: '0.78rem',
              padding: '2px 8px',
              borderRadius: '12px',
              whiteSpace: 'nowrap',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              marginLeft: 'auto'
            }}>
              👥 {presentsCount} présent{presentsCount > 1 ? 's' : ''}
            </span>
          )}
        </div>

        {/* Ligne 2 (si séance à venir avec boutons RSVP) : Présents à gauche et boutons RSVP à droite */}
        {showRsvpButtons && (
          <div 
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              width: '100%',
              gap: '8px',
              paddingTop: '2px'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <span className="badge" style={{ 
              background: presentsCount > 0 ? 'var(--badge-green-bg)' : 'var(--badge-gray-bg)', 
              color: presentsCount > 0 ? 'var(--badge-green-text)' : 'var(--badge-gray-text)',
              fontWeight: 600,
              fontSize: '0.78rem',
              padding: '2px 8px',
              borderRadius: '12px',
              whiteSpace: 'nowrap',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px'
            }}>
              👥 {presentsCount} présent{presentsCount > 1 ? 's' : ''}
            </span>

            {user?.role === 'admin' && isFuture && !isCanceled && (
              <button
                type="button"
                onClick={handleQuickRemind}
                disabled={isReminding}
                title="Relancer les personnes sans réponse (jsp encore) avec une notification push"
                style={{
                  background: 'rgba(59, 130, 246, 0.15)',
                  border: '1px solid rgba(59, 130, 246, 0.3)',
                  color: '#60a5fa',
                  borderRadius: '6px',
                  padding: '2px 6px',
                  fontSize: '0.78rem',
                  cursor: isReminding ? 'not-allowed' : 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '2px'
                }}
              >
                <span>📲🔔</span>
              </button>
            )}

            <div style={{ display: 'flex', border: '1px solid var(--surface-border)', borderRadius: '6px', overflow: 'hidden', height: 'auto', background: 'var(--list-bg)', flexShrink: 0 }}>
              <button
                type="button"
                onClick={(e) => handleRsvpChange(e, 'present')}
                style={{
                  padding: '4px 8px', border: 'none',
                  background: isOwnPresent ? 'rgba(34, 197, 94, 0.25)' : 'transparent',
                  color: isOwnPresent ? '#4ade80' : 'var(--text-secondary)',
                  fontWeight: 'bold', cursor: 'pointer', fontSize: '0.78rem',
                  borderRight: '1px solid var(--surface-border)',
                  whiteSpace: 'nowrap'
                }}
              >Présent</button>
              <button
                type="button"
                onClick={(e) => handleRsvpChange(e, 'unknown')}
                style={{
                  padding: '4px 8px', border: 'none',
                  background: isOwnUnknown ? 'rgba(59, 130, 246, 0.25)' : 'transparent',
                  color: isOwnUnknown ? '#60a5fa' : 'var(--text-secondary)',
                  fontWeight: 'bold', cursor: 'pointer', fontSize: '0.78rem',
                  borderRight: '1px solid var(--surface-border)',
                  whiteSpace: 'nowrap'
                }}
              >Jsp</button>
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
                title="Clic: absent cette séance / Appui long: options de série"
                style={{
                  padding: '4px 8px', border: 'none',
                  background: isOwnAbsent ? 'rgba(239, 68, 68, 0.25)' : 'transparent',
                  color: isOwnAbsent ? '#f87171' : 'var(--text-secondary)',
                  fontWeight: 'bold', cursor: 'pointer', fontSize: '0.78rem',
                  whiteSpace: 'nowrap',
                  userSelect: 'none'
                }}
              >Absent</button>
            </div>
          </div>
        )}

        {renderAbsentSeriesModal()}
      </div>
    );
  }

  // VUE DÉTAILLÉE
  return (
    <div 
      className="event-card detailed-card" 
      onClick={onClick} 
      style={{ 
        cursor: onClick ? 'pointer' : 'default',
        padding: '20px',
        borderRadius: '16px',
        background: 'var(--list-bg)',
        border: isCanceled ? '1px solid rgba(239, 68, 68, 0.4)' : '1px solid var(--surface-border)',
        display: 'flex',
        flexDirection: 'column',
        gap: '12px',
        alignItems: 'stretch',
        marginBottom: '16px',
        transition: 'background 0.2s ease, border-color 0.2s ease',
        opacity: isCanceled ? 0.6 : 1
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.background = 'var(--hover-bg)';
        e.currentTarget.style.borderColor = isCanceled ? 'rgba(239, 68, 68, 0.6)' : 'var(--surface-border)';
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.background = 'var(--list-bg)';
        e.currentTarget.style.borderColor = isCanceled ? 'rgba(239, 68, 68, 0.4)' : 'var(--surface-border)';
      }}
    >
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '16px' }}>
        <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '10px', fontSize: '1rem' }}>
          <span className="badge" style={{
            background: isCanceled ? 'rgba(239, 68, 68, 0.15)' : 'var(--primary-color)',
            color: isCanceled ? '#ef4444' : '#fff',
            border: isCanceled ? '1px solid rgba(239, 68, 68, 0.3)' : 'none',
            fontWeight: 'bold',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px'
          }}>
            <Calendar size={14} style={{ flexShrink: 0 }} />
            {dateRangeFormatted}
            {daysCount > 1 && (
              <span style={{
                background: isCanceled ? 'rgba(239, 68, 68, 0.3)' : 'rgba(255, 255, 255, 0.28)',
                color: '#fff',
                padding: '2px 7px',
                borderRadius: '10px',
                fontSize: '0.75rem',
                fontWeight: 700,
                letterSpacing: '0.02em',
                marginLeft: '2px'
              }}>
                {daysCount} jours
              </span>
            )}
          </span>
          <span style={{ color: 'var(--text-secondary)', fontWeight: '500', display: 'flex', alignItems: 'center', gap: '8px' }}>
            ⏰ {event.startTime} - {event.endTime}
            {event.effortDuration !== undefined && event.effortDuration !== null && (
              <span style={{ fontSize: '0.8rem', background: 'rgba(59, 130, 246, 0.15)', color: '#60a5fa', padding: '2px 6px', borderRadius: '4px', border: '1px solid rgba(59, 130, 246, 0.3)' }}>
                {event.effortDuration}m sport
              </span>
            )}
          </span>
          <h3 style={{ 
            margin: 0, 
            fontSize: '1.15rem', 
            fontWeight: 'bold', 
            color: isCanceled ? '#9ca3af' : 'var(--text-primary)',
            textDecoration: isCanceled ? 'line-through' : 'none'
          }}>
            {titleText}
            {teamsText && (
              <span style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginLeft: '8px', fontWeight: 'normal' }}>
                ({teamsText})
              </span>
            )}
          </h3>
          {renderLocation()}
          {isCanceled && (
            <span style={{ 
              fontSize: '0.75rem', fontWeight: 'bold', background: '#ef4444', 
              color: 'white', padding: '4px 8px', borderRadius: '6px', 
              textTransform: 'uppercase', letterSpacing: '0.05em'
            }}>
              ❌ ANNULÉ
            </span>
          )}
          {user?.role === 'admin' && isFuture && !isCanceled && (
            <button
              type="button"
              onClick={handleQuickRemind}
              disabled={isReminding}
              title="Relancer uniquement les personnes conviées sans réponse (jsp encore) avec une notification push"
              style={{
                marginLeft: 'auto',
                background: 'rgba(59, 130, 246, 0.15)',
                color: '#60a5fa',
                border: '1px solid rgba(59, 130, 246, 0.35)',
                borderRadius: '8px',
                padding: '4px 10px',
                fontSize: '0.82rem',
                fontWeight: 600,
                cursor: isReminding ? 'not-allowed' : 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                transition: 'all 0.2s ease'
              }}
            >
              <span>📲🔔</span>
              <span>{isReminding ? 'Envoi...' : 'Relancer jsp'}</span>
            </button>
          )}
        </div>

      {/* Bouton Vidéo + Images uploadées sur la même ligne horizontale */}
      {((event.videoLink && canViewVideo(event, user, data.players)) || (parsedComment.images && parsedComment.images.length > 0)) && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', opacity: isCanceled ? 0.5 : 1 }}>
          {event.videoLink && canViewVideo(event, user, data.players) && (
            <a
              href={event.videoLink}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              title="Voir la vidéo"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '5px 12px',
                height: '42px',
                borderRadius: '8px',
                background: 'rgba(255, 0, 0, 0.12)',
                border: '1px solid rgba(255, 0, 0, 0.3)',
                color: '#ff4444',
                textDecoration: 'none',
                fontSize: '0.82rem',
                fontWeight: '600',
                transition: 'background 0.15s, border-color 0.15s',
                boxSizing: 'border-box'
              }}
              onMouseEnter={(e) => {
                (e.currentTarget as HTMLAnchorElement).style.background = 'rgba(255, 0, 0, 0.22)';
              }}
              onMouseLeave={(e) => {
                (e.currentTarget as HTMLAnchorElement).style.background = 'rgba(255, 0, 0, 0.12)';
              }}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"/>
              </svg>
            </a>
          )}

          {parsedComment.images && parsedComment.images.map((img, idx) => (
            <img 
              key={idx} 
              src={img} 
              alt={`Event comment image ${idx}`}
              onClick={(e) => {
                e.stopPropagation();
                setLightboxImg(img);
              }}
              style={{
                width: '42px',
                height: '42px',
                borderRadius: '8px',
                objectFit: 'cover',
                border: '1px solid var(--surface-border)',
                cursor: 'zoom-in'
              }}
              title="Cliquer pour agrandir"
            />
          ))}
        </div>
      )}

      {parsedComment.text && parsedComment.text.trim() && (
        <div style={{ 
          background: 'var(--list-bg)', 
          padding: '10px 14px', 
          borderRadius: '8px', 
          border: '1px solid var(--surface-border)',
          fontSize: '0.88rem', 
          fontStyle: 'italic', 
          color: 'var(--text-secondary)',
          lineHeight: '1.4',
          textDecoration: isCanceled ? 'line-through' : 'none'
        }}>
          📝 {parsedComment.text}
        </div>
      )}

      {/* Lightbox */}
      {lightboxImg && (
        <div
          onClick={(e) => { e.stopPropagation(); setLightboxImg(null); }}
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
            onClick={(e) => { e.stopPropagation(); setLightboxImg(null); }}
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

      </div>

      {isFuture && currentPlayerId && (
        <div 
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
            marginTop: '8px',
            marginBottom: '4px'
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {/* 1. Les 3 boutons principaux (Position fixe en haut du bloc RSVP, ne bougent jamais) */}
          <div style={{ display: 'flex', border: '1px solid var(--surface-border)', borderRadius: '6px', overflow: 'hidden', height: 'auto', background: 'var(--list-bg)' }}>
            <button
              type="button"
              onClick={(e) => handleRsvpChange(e, 'present')}
              style={{
                flex: 1, padding: '7px 12px', border: 'none',
                background: isOwnPresent ? 'rgba(34, 197, 94, 0.2)' : 'transparent',
                color: isOwnPresent ? '#4ade80' : 'var(--text-secondary)',
                fontWeight: 'bold', cursor: 'pointer', fontSize: '0.85rem',
                borderRight: '1px solid var(--surface-border)',
                whiteSpace: 'nowrap'
              }}
            >Présent</button>
            <button
              type="button"
              onClick={(e) => handleRsvpChange(e, 'unknown')}
              style={{
                flex: 1, padding: '7px 12px', border: 'none',
                background: isOwnUnknown ? 'rgba(59, 130, 246, 0.2)' : 'transparent',
                color: isOwnUnknown ? '#60a5fa' : 'var(--text-secondary)',
                fontWeight: 'bold', cursor: 'pointer', fontSize: '0.85rem',
                borderRight: '1px solid var(--surface-border)',
                whiteSpace: 'nowrap'
              }}
            >Jsp encore</button>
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
                flex: 1, padding: '7px 12px', border: 'none',
                background: isOwnAbsent ? 'rgba(239, 68, 68, 0.2)' : 'transparent',
                color: isOwnAbsent ? '#f87171' : 'var(--text-secondary)',
                fontWeight: 'bold', cursor: 'pointer', fontSize: '0.85rem',
                whiteSpace: 'nowrap',
                userSelect: 'none'
              }}
            >Absent</button>
          </div>

          {/* 2. Options Retard / Départ / Ne joue pas (Espace pré-réservé : n'altère pas la taille de la carte) */}
          <div style={{ 
            display: 'flex', 
            gap: '14px', 
            alignItems: 'center',
            flexWrap: 'wrap', 
            minHeight: '34px',
            opacity: isOwnPresent ? 1 : 0,
            visibility: isOwnPresent ? 'visible' : 'hidden',
            pointerEvents: isOwnPresent ? 'auto' : 'none',
            transition: 'opacity 0.18s ease',
            paddingTop: '2px'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Retard prévu :</span>
              <input
                type="number"
                min="0"
                placeholder="0"
                value={event.retard?.[currentPlayerId] || ''}
                onChange={handleRetardChange}
                onClick={(e) => e.stopPropagation()}
                style={{
                  width: '54px',
                  padding: '4px 6px',
                  borderRadius: '6px',
                  border: '1px solid var(--surface-border)',
                  background: 'var(--input-bg)',
                  color: 'var(--text-primary)',
                  margin: 0,
                  fontSize: '0.8rem'
                }}
              />
              <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>min</span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Départ :</span>
              <input
                type="time"
                value={event.departAnticipe?.[currentPlayerId] || event.endTime}
                onChange={handleDepartChange}
                onClick={(e) => {
                  e.stopPropagation();
                  try { (e.currentTarget as any).showPicker?.(); } catch {}
                }}
                onFocus={(e) => {
                  try { (e.currentTarget as any).showPicker?.(); } catch {}
                }}
                style={{
                  width: '90px',
                  padding: '4px 6px',
                  borderRadius: '6px',
                  border: '1px solid var(--surface-border)',
                  background: 'var(--input-bg)',
                  color: 'var(--text-primary)',
                  cursor: 'pointer',
                  margin: 0,
                  fontSize: '0.8rem'
                }}
              />
            </div>
            
            <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.82rem', color: 'var(--text-secondary)', cursor: 'pointer', margin: 0, touchAction: 'manipulation' }}>
              <input 
                type="checkbox"
                checked={isOwnNotPlaying}
                onChange={(e) => {
                  e.stopPropagation();
                  const newStatus = e.target.checked ? 'not_playing' : 'present';
                  updateRsvp(event.id, currentPlayerId, newStatus, event.retard?.[currentPlayerId] || 0, event.departAnticipe?.[currentPlayerId]);
                }}
                style={{ margin: 0 }}
              />
              Ne joue pas
            </label>
          </div>
        </div>
      )}

      <div style={{ borderTop: '1px solid var(--surface-border)', paddingTop: '10px', marginTop: '4px' }}>
        {presentsCount === 0 && (
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', flexWrap: 'wrap', marginBottom: '8px' }}>
            <span className="badge" style={{ background: 'var(--badge-gray-bg)', color: 'var(--badge-gray-text)' }}>
              0 présent
            </span>
            {nonJoueurs.length > 0 && (
              <span className="badge" style={{ background: 'var(--badge-purple-bg)', color: 'var(--badge-purple-text)' }}>
                {nonJoueurs.length} ne joue{nonJoueurs.length > 1 ? 'nt' : ''} pas
              </span>
            )}
            {isFuture && (
              <span className="badge" style={{ background: absents.length > 0 ? 'var(--badge-red-bg)' : 'var(--badge-gray-bg)', color: absents.length > 0 ? 'var(--badge-red-text)' : 'var(--badge-gray-text)' }}>
                {absents.length} absent{absents.length > 1 ? 's' : ''}
              </span>
            )}
          </div>
        )}

        {presentsCount > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: (isFuture && absents.length > 0) ? '12px' : '0' }}>
            {getGroupedPlayers([...presents, ...guestPresents.map(g => g.id)]).map(([teamName, playersList], index) => (
              <div 
                key={teamName} 
                style={{ 
                  display: 'flex', 
                  justifyContent: 'space-between',
                  alignItems: 'center', 
                  flexWrap: index === 0 ? 'wrap-reverse' : 'wrap',
                  gap: '8px', 
                  fontSize: '0.85rem' 
                }}
              >
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px', flex: '1 1 auto' }}>
                  <span style={{ color: 'var(--text-secondary)', fontWeight: 600, marginRight: '4px', whiteSpace: 'nowrap' }}>
                    {teamName} ({playersList.length}) :
                  </span>
                  {playersList.map(p => {
                    const hasRetard = p.retard && p.retard > 0;
                    const hasDepart = p.depart && p.depart !== event.endTime;
                    const hasExtra = hasRetard || hasDepart;
                    return (
                      <span 
                        key={p.id} 
                        className="badge" 
                        style={{ 
                          background: hasExtra ? 'var(--badge-yellow-bg-light)' : 'var(--badge-green-bg-light)', 
                          color: hasExtra ? 'var(--badge-yellow-text)' : 'var(--badge-green-text)',
                          borderColor: hasExtra ? 'var(--badge-yellow-border)' : 'var(--badge-green-border)',
                          fontSize: '0.8rem',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '3px'
                        }}
                      >
                        {hasRetard && (
                          <span style={{ opacity: 0.85, fontWeight: 700, fontSize: '0.72rem' }}>{p.retard}'</span>
                        )}
                        <span>{p.name}</span>
                        {hasDepart && (
                          <span style={{ opacity: 0.85, fontWeight: 700, fontSize: '0.72rem' }}>{formatDepart(p.depart!)}</span>
                        )}
                      </span>
                    );
                  })}
                </div>

                {index === 0 && (
                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', flexShrink: 0, marginLeft: 'auto' }}>
                    <span className="badge" style={{ background: presentsCount > 0 ? 'var(--badge-green-bg)' : 'var(--badge-gray-bg)', color: presentsCount > 0 ? 'var(--badge-green-text)' : 'var(--badge-gray-text)' }}>
                      {presentsCount} présent{presentsCount > 1 ? 's' : ''}
                    </span>
                    {nonJoueurs.length > 0 && (
                      <span className="badge" style={{ background: 'var(--badge-purple-bg)', color: 'var(--badge-purple-text)' }}>
                        {nonJoueurs.length} ne joue{nonJoueurs.length > 1 ? 'nt' : ''} pas
                      </span>
                    )}
                    {isFuture && (
                      <span className="badge" style={{ background: absents.length > 0 ? 'var(--badge-red-bg)' : 'var(--badge-gray-bg)', color: absents.length > 0 ? 'var(--badge-red-text)' : 'var(--badge-gray-text)' }}>
                        {absents.length} absent{absents.length > 1 ? 's' : ''}
                      </span>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {nonJoueurs.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', borderTop: presentsCount > 0 ? '1px dashed var(--surface-border)' : 'none', paddingTop: presentsCount > 0 ? '8px' : '0', marginBottom: (isFuture && absents.length > 0) ? '12px' : '0' }}>
            {getGroupedPlayers(nonJoueurs).map(([teamName, playersList]) => (
              <div 
                key={teamName} 
                style={{ 
                  display: 'flex', 
                  flexWrap: 'wrap', 
                  alignItems: 'center', 
                  gap: '6px', 
                  fontSize: '0.85rem' 
                }}
              >
                <span style={{ color: 'var(--text-secondary)', fontWeight: 600, marginRight: '4px', whiteSpace: 'nowrap' }}>
                  {teamName} ({playersList.length} ne joue{playersList.length > 1 ? 'nt' : ''} pas) :
                </span>
                {playersList.map(p => {
                  const hasRetard = p.retard && p.retard > 0;
                  const hasDepart = p.depart && p.depart !== event.endTime;
                  return (
                    <span 
                      key={p.id} 
                      className="badge" 
                      style={{ 
                        background: 'var(--badge-purple-bg-light)', 
                        color: 'var(--badge-purple-text)',
                        borderColor: 'var(--badge-purple-border)',
                        fontSize: '0.8rem',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '3px'
                      }}
                    >
                      {hasRetard && (
                        <span style={{ opacity: 0.85, fontWeight: 700, fontSize: '0.72rem' }}>{p.retard}'</span>
                      )}
                      <span>{p.name}</span>
                      {hasDepart && (
                        <span style={{ opacity: 0.85, fontWeight: 700, fontSize: '0.72rem' }}>{formatDepart(p.depart!)}</span>
                      )}
                    </span>
                  );
                })}
              </div>
            ))}
          </div>
        )}

        {isFuture && absents.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', borderTop: presentsCount > 0 ? '1px dashed var(--surface-border)' : 'none', paddingTop: presentsCount > 0 ? '8px' : '0' }}>
            {getGroupedPlayers(absents).map(([teamName, playersList]) => (
              <div 
                key={teamName} 
                style={{ 
                  display: 'flex', 
                  flexWrap: 'wrap', 
                  alignItems: 'center', 
                  gap: '6px', 
                  fontSize: '0.85rem' 
                }}
              >
                <span style={{ color: 'var(--text-secondary)', fontWeight: 600, marginRight: '4px', whiteSpace: 'nowrap' }}>
                  {teamName} ({playersList.length} absent{playersList.length > 1 ? 's' : ''}) :
                </span>
                {playersList.map(p => (
                  <span 
                    key={p.id} 
                    className="badge" 
                    style={{ 
                      background: 'var(--badge-red-bg-light)', 
                      color: 'var(--badge-red-text)',
                      borderColor: 'var(--badge-red-border)',
                      fontSize: '0.8rem'
                    }}
                  >
                    {p.name}
                  </span>
                ))}
              </div>
            ))}
          </div>
        )}

        {presentsCount === 0 && (!isFuture || absents.length === 0) && (
          <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', fontStyle: 'italic' }}>
            Aucun participant enregistré.
          </span>
        )}
      </div>

      {renderAbsentSeriesModal()}
    </div>
  );
};
