import React, { useState, useEffect, useRef, useLayoutEffect, useMemo } from 'react';
import { useData } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';
import { EventCard } from '../components/EventCard';
import { EventDetailModal } from '../components/EventDetailModal';
import { TimelineScrubber } from '../components/TimelineScrubber';
import { OnlineBadge } from '../components/OnlineBadge';
import { buildTimelineSourceDescriptors } from '../components/TimelineDisplaySettings';
import { Plus, Film } from 'lucide-react';
import type { EventData } from '../types';
import { getPlayerShortNamesMap } from '../utils/nameUtils';


import { useSearchParams } from 'react-router-dom';

export type TimelineViewMode = 'detailed' | 'compact' | 'no-series';

export const Timeline: React.FC<{ tabProp?: 'club' | 'team', isActiveView?: boolean }> = ({ tabProp, isActiveView = true }) => {
  const { data, addEvent, updateEvent, deleteEvent, activeSpace, timelineDisplayPrefs } = useData();
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [selectedEvent, setSelectedEvent] = useState<EventData | null>(null);

  // Synchronisation avec l'URL (?event=eventId)
  useEffect(() => {
    const eventId = searchParams.get('event');
    if (eventId) {
      const found = data.events.find(e => e.id === eventId);
      if (found) {
        setSelectedEvent(found);
        return;
      }
    }
    setSelectedEvent(null);
  }, [searchParams, data.events]);

  const handleOpenEvent = (event: EventData) => {
    setSearchParams(prev => {
      const next = new URLSearchParams(prev);
      next.set('event', event.id);
      return next;
    });
    setSelectedEvent(event);
  };

  const handleCloseEvent = () => {
    setSearchParams(prev => {
      const next = new URLSearchParams(prev);
      next.delete('event');
      return next;
    });
    setSelectedEvent(null);
  };

  // Mettre à jour l'événement sélectionné si les données changent en arrière-plan (ex: SSE)
  useEffect(() => {
    if (selectedEvent) {
      const updatedEvent = data.events.find(e => e.id === selectedEvent.id);
      if (updatedEvent && JSON.stringify(updatedEvent) !== JSON.stringify(selectedEvent)) {
        setSelectedEvent(updatedEvent);
      }
    }
  }, [data.events, selectedEvent]);

  const nextEventRef = useRef<HTMLDivElement>(null);

  interface ScrollRestoreInfo {
    eventId: string;
    topOffset: number;
  }
  const scrollRestoreRef = useRef<ScrollRestoreInfo | null>(null);

  const activeTab = tabProp || 'club';
  const rootRef = useRef<HTMLDivElement>(null);
  const lastTapRef = useRef<number>(0);

  useEffect(() => {
    const handler = (e: CustomEvent) => {
      if (e.detail?.timelineTab === activeTab) {
        if (nextEventRef.current && rootRef.current?.parentElement) {
          const rect = nextEventRef.current.getBoundingClientRect();
          const isVisible = rect.top >= 0 && rect.bottom <= (window.innerHeight || document.documentElement.clientHeight);
          if (isVisible) {
             window.dispatchEvent(new CustomEvent('switch-timeline'));
          } else {
             const parent = rootRef.current.parentElement;
             const targetTop = nextEventRef.current.offsetTop - 20;
             parent.scrollTo({ top: Math.max(0, targetTop), behavior: 'smooth' });
          }
        } else {
          const parent = rootRef.current?.parentElement;
          if (parent && parent.scrollTop <= 10) {
            window.dispatchEvent(new CustomEvent('switch-timeline'));
          } else if (parent) {
            parent.scrollTo({ top: 0, behavior: 'smooth' });
          }
        }
      }
    };
    window.addEventListener('timeline-action', handler as EventListener);
    return () => window.removeEventListener('timeline-action', handler as EventListener);
  }, [activeTab]);

  const handleTap = (e: React.MouseEvent) => {
    if (!user || selectedEvent || showFormModal) {
      return;
    }
    const target = e.target as HTMLElement;
    if (target.closest('.modal') || target.closest('.event-card') || target.closest('button') || target.closest('.modal-content')) {
      return;
    }
    
    const now = Date.now();
    if (now - lastTapRef.current < 300) {
      const nextMode: TimelineViewMode = viewMode === 'detailed' ? 'compact' : viewMode === 'compact' ? 'no-series' : 'detailed';
      handleToggleViewMode(nextMode);
    }
    lastTapRef.current = now;
  };
  const [selectedTeamIdForTimeline, setSelectedTeamIdForTimeline] = useState<string>('');
  const [customType, setCustomType] = useState('');
  const [customTypeMode, setCustomTypeMode] = useState<'none' | 'Autre' | 'NewType'>('none');

  const myTeams = user?.role === 'player'
    ? data.teams.filter(t => t.players.includes(user.playerId || '') || t.coaches.includes(user.playerId || ''))
    : [];

  useEffect(() => {
    if (user?.role === 'player') {
      const pTeams = data.teams.filter(t => t.players.includes(user.playerId || '') || t.coaches.includes(user.playerId || ''));
      const pTeamIds = pTeams.map(t => t.id_equipe);
      if (pTeamIds.length > 0 && (!selectedTeamIdForTimeline || (selectedTeamIdForTimeline !== 'all' && !pTeamIds.includes(selectedTeamIdForTimeline)))) {
        setSelectedTeamIdForTimeline(pTeams.length > 1 ? 'all' : pTeamIds[0]);
      }
    } else if (user?.role === 'admin') {
      const allTeamIds = data.teams.map(t => t.id_equipe);
      if (allTeamIds.length > 0 && (!selectedTeamIdForTimeline || !allTeamIds.includes(selectedTeamIdForTimeline))) {
        setSelectedTeamIdForTimeline(allTeamIds[0]);
      }
    }
  }, [data.teams, user, selectedTeamIdForTimeline]);

  // Types d'activités : Base + Dynamique (sans les anciens polluants)
  const dynamicActivityTypes = (() => {
    const baseTypes = [
      "Course",
      "Entraînement",
      "séance vidéo",
      "Stage",
      "Vélo",
      "championnat",
      "renfo",
      "Tournois"
    ];
    
    const ignoredTypes = [
      "sous l'eau", "stage toussaint", "championnat régionale masculin", 
      "entraînement fontenay", "stage france brassage", "tournois de sedan", 
      "tournois nationale", "tournois pays bas", "vélo jabline", "stage fr",
      "catégorie", "lieu", "commentaire", "date", "opponent", "equipe", 
      "type", "score", "opponent score", "us score", "adversaire"
    ];

    const counts: Record<string, number> = {};
    baseTypes.forEach(t => counts[t] = 0);

    data.events.forEach(ev => {
      if (ev.type) {
        const typeStr = ev.type.trim();
        if (typeStr && !ignoredTypes.includes(typeStr.toLowerCase()) && !typeStr.startsWith('\u200B')) {
          counts[typeStr] = (counts[typeStr] || 0) + 1;
        }
      }
    });

    return Object.keys(counts).sort((a, b) => {
      const diff = counts[b] - counts[a];
      if (diff !== 0) return diff;
      return a.localeCompare(b);
    });
  })();

  // Les 3 derniers titres d'événements créés par l'utilisateur connecté
  const recentUserActivityTypes = (() => {
    const result: string[] = [];
    const seen = new Set<string>();
    const addUnique = (rawTitle: string) => {
      const clean = (rawTitle || '').replace(/^\u200B/, '').trim();
      if (!clean) return;
      const lower = clean.toLowerCase();
      if (!seen.has(lower)) {
        seen.add(lower);
        result.push(clean);
      }
    };

    try {
      const storageKey = `recentEventTitles_${user?.id || 'anon'}`;
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          parsed.forEach(t => addUnique(String(t)));
        }
      }
    } catch {}

    if (result.length < 3 && data.events && data.events.length > 0 && user) {
      const getCreationTs = (id: string) => {
        const m = /^ev_(\d+)_/.exec(id || '');
        return m ? parseInt(m[1], 10) : 0;
      };
      const userEvents = data.events
        .filter(ev => {
          if (user.playerId && ev.creatorId === user.playerId) return true;
          if (user.id && ev.id && ev.id.endsWith(`_${user.id}`)) return true;
          return false;
        })
        .sort((a, b) => {
          const tsDiff = getCreationTs(b.id) - getCreationTs(a.id);
          if (tsDiff !== 0) return tsDiff;
          return (b.date || '').localeCompare(a.date || '');
        });

      for (const ev of userEvents) {
        if (result.length >= 3) break;
        if (ev.type && !ev.type.startsWith('\u200B')) {
          addUnique(ev.type);
        }
      }
    }

    return result.slice(0, 3);
  })();

  const canCreateEvent = (() => {
    if (!user) return false;
    if (user.role === 'admin') return true;
    return activeTab === 'team';
  })();

  const [viewMode, setViewMode] = useState<TimelineViewMode>(() => {
    const saved = localStorage.getItem('timelineViewMode');
    if (saved === 'detailed' || saved === 'compact' || saved === 'no-series') {
      return saved;
    }
    return 'detailed';
  });

  useEffect(() => {
    const handleStorage = () => {
      const mode = localStorage.getItem('timelineViewMode') as TimelineViewMode;
      if (mode && (mode === 'detailed' || mode === 'compact' || mode === 'no-series') && mode !== viewMode) {
        setViewMode(mode);
      }
    };
    window.addEventListener('storage', handleStorage);
    window.addEventListener('timelineViewModeChange', handleStorage);
    return () => {
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('timelineViewModeChange', handleStorage);
    };
  }, [viewMode]);
  
  // États pour la modale d'ajout/modification
  const [showFormModal, setShowFormModal] = useState(false);
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  
  // Champs du formulaire
  const [date, setDate] = useState('');
  const [dateEnd, setDateEnd] = useState('');
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [effortDuration, setEffortDuration] = useState<string>('');
  const [type, setType] = useState("Entraînement");
  const [championnatSubtype, setChampionnatSubtype] = useState('régional');
  const [lieu, setLieu] = useState('');
  const [lieuLink, setLieuLink] = useState('');
  const [invitedTeamIds, setInvitedTeamIds] = useState<string[]>([]);
  const [videoLink, setVideoLink] = useState('');
  const [commentaire, setCommentaire] = useState('');
  const [visibilityType, setVisibilityType] = useState<'club' | 'team' | 'coaches' | 'me' | 'manual'>('club');
  const [visibilityUserIds, setVisibilityUserIds] = useState<string[]>([]);
  const [formTeamIds, setFormTeamIds] = useState<string[]>([]);
  const [allowTeamGeneration, setAllowTeamGeneration] = useState(true);
  const [openToGuests, setOpenToGuests] = useState(false);
  const [formScope, setFormScope] = useState<'club' | 'team'>('club');

  // États de synchronisation intelligente Heure début / Heure fin / Durée
  const [isDurationCustom, setIsDurationCustom] = useState(false);
  const [isEndTimeManual, setIsEndTimeManual] = useState(false);
  const [templateNotice, setTemplateNotice] = useState<string | null>(null);

  const parseTimeToMinutes = (t: string): number | null => {
    if (!t || !t.includes(':')) return null;
    const [h, m] = t.split(':').map(Number);
    if (isNaN(h) || isNaN(m)) return null;
    return h * 60 + m;
  };

  const formatMinutesToTime = (totalMin: number): string => {
    const normalized = ((Math.round(totalMin) % 1440) + 1440) % 1440;
    const h = Math.floor(normalized / 60);
    const m = normalized % 60;
    const pad = (n: number) => (n < 10 ? '0' + n : String(n));
    return `${pad(h)}:${pad(m)}`;
  };

  const getSlotDiffMinutes = (dStart: string, dEnd: string, tStart: string, tEnd: string): number | null => {
    const sMin = parseTimeToMinutes(tStart);
    const eMin = parseTimeToMinutes(tEnd);
    if (sMin === null || eMin === null) return null;
    let dayOffset = 0;
    if (dStart && dEnd && dEnd > dStart) {
      const startObj = new Date(dStart + 'T00:00:00');
      const endObj = new Date(dEnd + 'T00:00:00');
      const diffDays = Math.round((endObj.getTime() - startObj.getTime()) / (1000 * 60 * 60 * 24));
      if (diffDays > 0) dayOffset = diffDays * 1440;
    }
    return dayOffset + (eMin - sMin);
  };

  const handleStartTimeChange = (newStart: string) => {
    setStartTime(newStart);
    const sMin = parseTimeToMinutes(newStart);
    if (sMin === null) return;

    if (endTime && isEndTimeManual) {
      const diff = getSlotDiffMinutes(date, dateEnd, newStart, endTime);
      if (!isDurationCustom && diff !== null && diff > 0) {
        setEffortDuration(String(diff));
      }
    } else if (effortDuration) {
      const durNum = parseInt(effortDuration, 10);
      if (!isNaN(durNum) && durNum > 0) {
        setEndTime(formatMinutesToTime(sMin + durNum));
      }
    }
  };

  const handleEndTimeChange = (newEnd: string) => {
    setEndTime(newEnd);
    if (!newEnd) {
      setIsEndTimeManual(false);
      return;
    }
    setIsEndTimeManual(true);
    const diff = getSlotDiffMinutes(date, dateEnd, startTime, newEnd);
    if (diff !== null && diff > 0 && !isDurationCustom) {
      setEffortDuration(String(diff));
    }
  };

  const handleDurationChange = (newDur: string) => {
    setEffortDuration(newDur);
    const durNum = parseInt(newDur, 10);
    if (!newDur || isNaN(durNum) || durNum <= 0) {
      setIsDurationCustom(false);
      return;
    }
    setIsDurationCustom(true);

    const sMin = parseTimeToMinutes(startTime);
    const diff = getSlotDiffMinutes(date, dateEnd, startTime, endTime);

    // Si l'utilisateur a mis l'heure de début puis l'heure de fin, et réduit la durée (durée <= fin - début),
    // on ne change PAS l'heure de fin.
    if (isEndTimeManual && endTime && diff !== null && durNum <= diff) {
      return;
    }

    // Si l'utilisateur remplit d'abord l'heure de début puis la durée (ou met une durée > fin - début),
    // ça règle automatiquement l'heure de fin en fonction.
    if (sMin !== null) {
      setEndTime(formatMinutesToTime(sMin + durNum));
    }
  };

  const timeWarning: string | null = (() => {
    if (date && dateEnd && dateEnd < date) {
      return "La date de fin ne peut pas être antérieure à la date de début.";
    }
    if (startTime && endTime) {
      const diff = getSlotDiffMinutes(date, dateEnd, startTime, endTime);
      if (diff !== null) {
        if (diff <= 0) {
          return "L'heure de fin est trop tôt : elle doit être postérieure à l'heure de début.";
        }
        const durNum = effortDuration ? parseInt(effortDuration, 10) : null;
        if (durNum !== null && !isNaN(durNum) && durNum > diff) {
          return `L'heure de fin est trop tôt (créneau de ${diff} min) pour un temps de sport de ${durNum} min.`;
        }
      }
    }
    return null;
  })();

  const [manualVisibilityQuery, setManualVisibilityQuery] = useState('');
  const manualSearchInputRef = useRef<HTMLInputElement>(null);

  const selectManualSearchInput = () => {
    const doSelect = () => {
      if (manualSearchInputRef.current) {
        manualSearchInputRef.current.focus({ preventScroll: true });
        try {
          manualSearchInputRef.current.setSelectionRange(0, manualSearchInputRef.current.value.length);
          manualSearchInputRef.current.select();
        } catch {
          manualSearchInputRef.current.select();
        }
      }
    };
    doSelect();
    setTimeout(doSelect, 50);
    setTimeout(doSelect, 150);
  };

  const shortNamesMap = getPlayerShortNamesMap(data.players || []);

  // Récurrence
  const [recurrence, setRecurrence] = useState('none');
  const [recurrenceCount, setRecurrenceCount] = useState('');
  const [recurrenceEndDate, setRecurrenceEndDate] = useState('');
  const [lastRecurrenceEdit, setLastRecurrenceEdit] = useState<'count' | 'date' | null>(null);

  // Déterminer si un événement est passé (son horaire de fin est dépassé)
  const isEventPassed = (event: EventData): boolean => {
    const today = new Date();
    
    // Date de fin (si présente) ou date de début
    const dStr = event.dateEnd || event.date;
    if (!dStr) return true;
    
    // Heure de fin (si présente) ou heure de début
    const tStr = event.endTime || event.startTime || '23:59';
    const [h, m] = tStr.split(':').map(Number);
    
    // Créer un objet Date local
    const parts = dStr.split('-');
    const year = parseInt(parts[0], 10);
    const month = parseInt(parts[1], 10) - 1;
    const day = parseInt(parts[2], 10);
    
    const eventEndDate = new Date(year, month, day, h || 0, m || 0);
    
    return eventEndDate < today;
  };

  // Filtrer les événements selon le tableau "Réglage affichage Timeline" (Paramètres)
  // Par défaut : Timeline Club = events du club principal ; Timeline Hors Club = mes séances perso + celles des membres de mes équipes
  const myPrimaryClubId = useMemo(() => {
    const me = data.players.find(p => p.id === user?.playerId);
    return me?.primaryClubId || 'club_lagny';
  }, [data.players, user?.playerId]);

  const { sources: timelineSources } = useMemo(
    () => buildTimelineSourceDescriptors(data, user?.playerId || ''),
    [data, user?.playerId]
  );

  const isSourceEnabledForCurrentTab = (key: string, defaultVal: boolean): boolean => {
    const saved = timelineDisplayPrefs[key];
    if (!saved) return defaultVal;
    return activeTab === 'club' ? saved.club : saved.horsClub;
  };

  const myGuestApprovedClubIds = useMemo(() => {
    const myPid = user?.playerId || '';
    const set = new Set<string>();
    (data.clubMemberships || []).forEach(m => {
      if (m.playerId === myPid) set.add(m.clubId);
    });
    return set;
  }, [data.clubMemberships, user?.playerId]);

  const filteredEvents = data.events.filter(ev => {
    // Visiteur non connecté : uniquement les événements club du club par défaut (vue compacte)
    if (!user) {
      return activeTab === 'club' && (!ev.scope || ev.scope === 'club') && (ev.clubId || 'club_lagny') === 'club_lagny';
    }

    const myPid = user.playerId || '';
    const evClubId = ev.clubId || 'club_lagny';
    const isClubEvent = !ev.scope || ev.scope === 'club';

    if (isClubEvent) {
      // 1. Événement de son propre club
      if (evClubId === myPrimaryClubId) {
        const src = timelineSources.find(s => s.key === `club_own:${myPrimaryClubId}`);
        return isSourceEnabledForCurrentTab(
          `club_own:${myPrimaryClubId}`,
          activeTab === 'club' ? (src?.defaultClub ?? true) : (src?.defaultHorsClub ?? false)
        );
      }
      // 2. Événement d'un autre club (ouvert aux extérieurs OU joueur invité/membre de ce club OU déjà présent)
      const isAccessible =
        Boolean(ev.openToGuests) ||
        myGuestApprovedClubIds.has(evClubId) ||
        Boolean(ev.joueursPresents?.includes(myPid)) ||
        Boolean(user.isSuperAdmin);
      if (!isAccessible) return false;
      const src = timelineSources.find(s => s.key === `club_open:${evClubId}`);
      return isSourceEnabledForCurrentTab(
        `club_open:${evClubId}`,
        activeTab === 'club' ? (src?.defaultClub ?? false) : (src?.defaultHorsClub ?? false)
      );
    }

    // Événement individuel / Hors Club (scope === 'team')
    // Respecter d'abord la confidentialité de la séance (sauf admin du même club / super-admin)
    const canSeePrivate = (() => {
      if (user.isSuperAdmin) return true;
      if (user.role === 'admin' && evClubId === myPrimaryClubId) return true;
      if (ev.creatorId && ev.creatorId === myPid) return true;
      if (ev.visibilityType === 'me') return ev.creatorId === myPid;
      if (ev.visibilityType === 'manual') return Boolean(ev.visibilityUserIds?.includes(myPid));
      if (ev.visibilityType === 'coaches') {
        return myTeams.some(t => ev.team_id?.split(',').includes(t.id_equipe) && t.coaches?.includes(myPid));
      }
      if (ev.visibilityType === 'team') {
        return myTeams.some(t => ev.team_id?.split(',').includes(t.id_equipe));
      }
      return true;
    })();
    if (!canSeePrivate) return false;

    const ownerPid = ev.creatorId || (ev.joueursPresents && ev.joueursPresents[0]) || '';

    // 3a. Mes propres séances individuelles
    if (ownerPid === myPid || ev.joueursPresents?.includes(myPid)) {
      const srcSelf = timelineSources.find(s => s.key === 'ind_self');
      if (
        isSourceEnabledForCurrentTab(
          'ind_self',
          activeTab === 'club' ? (srcSelf?.defaultClub ?? false) : (srcSelf?.defaultHorsClub ?? true)
        )
      ) {
        return true;
      }
    }

    // 3b. Séances individuelles des membres de chacune de mes équipes
    for (const team of data.teams) {
      if ((team.clubId || 'club_lagny') !== myPrimaryClubId) continue;
      if (!team.players?.includes(myPid) && !team.coaches?.includes(myPid)) continue;
      const key = `ind_team:${team.id_equipe}`;
      const srcTeam = timelineSources.find(s => s.key === key);
      if (
        !isSourceEnabledForCurrentTab(
          key,
          activeTab === 'club' ? (srcTeam?.defaultClub ?? false) : (srcTeam?.defaultHorsClub ?? true)
        )
      ) {
        continue;
      }
      const belongsToTeam =
        ev.team_id?.split(',').includes(team.id_equipe) ||
        team.players?.includes(ownerPid) ||
        team.coaches?.includes(ownerPid) ||
        (ev.joueursPresents || []).some(pid => team.players?.includes(pid) || team.coaches?.includes(pid));
      if (belongsToTeam) return true;
    }

    // 3c. Séances individuelles de tout mon club
    {
      const key = `ind_club:${myPrimaryClubId}`;
      const srcClubInd = timelineSources.find(s => s.key === key);
      if (
        isSourceEnabledForCurrentTab(
          key,
          activeTab === 'club' ? (srcClubInd?.defaultClub ?? false) : (srcClubInd?.defaultHorsClub ?? false)
        )
      ) {
        const ownerPlayer = data.players.find(p => p.id === ownerPid);
        if (evClubId === myPrimaryClubId || (ownerPlayer?.primaryClubId || 'club_lagny') === myPrimaryClubId) {
          return true;
        }
      }
    }

    // 3d. Séances individuelles d'un groupe transverse (ex: Équipe de France U24M) avec respect du partage
    for (const grp of data.transversalGroups || []) {
      const myMem = grp.members.find(m => m.playerId === myPid);
      if (!myMem && !user.isSuperAdmin) continue;
      const key = `ind_group:${grp.id}`;
      const srcGrp = timelineSources.find(s => s.key === key);
      if (
        !isSourceEnabledForCurrentTab(
          key,
          activeTab === 'club' ? (srcGrp?.defaultClub ?? false) : (srcGrp?.defaultHorsClub ?? false)
        )
      ) {
        continue;
      }
      const ownerMem = grp.members.find(m => m.playerId === ownerPid);
      if (ownerMem) {
        const isViewerCoach = Boolean(user.isSuperAdmin) || myMem?.role === 'coach';
        const allowed = ownerPid === myPid || (isViewerCoach ? ownerMem.shareWithCoaches : ownerMem.shareWithPlayers);
        if (allowed) return true;
      }
    }

    return false;
  });

  // Déterminer si un événement fait partie d'une série d'événements (récurrence ou seriesId)
  const isEventInSeries = (ev: EventData) => {
    const hasSeriesId = Boolean(ev.seriesId && ev.seriesId.trim() !== '' && ev.seriesId !== 'undefined' && ev.seriesId !== 'null');
    const hasRecurrence = Boolean(ev.recurrence && ev.recurrence !== 'none');
    return hasSeriesId || hasRecurrence;
  };

  const effectiveViewMode: TimelineViewMode = !user ? 'compact' : viewMode;

  const eventsToDisplay = effectiveViewMode === 'no-series'
    ? filteredEvents.filter(ev => !isEventInSeries(ev))
    : filteredEvents;

  // Séparer les événements en "À venir" et "Séances passées"
  const upcomingEvents: EventData[] = [];
  const pastEvents: EventData[] = [];

  eventsToDisplay.forEach(ev => {
    if (isEventPassed(ev)) {
      pastEvents.push(ev);
    } else {
      upcomingEvents.push(ev);
    }
  });

  // Tri "À venir" (du plus éloigné en haut au plus proche en bas, juste au-dessus des séances passées)
  upcomingEvents.sort((a, b) => {
    if (a.date < b.date) return 1;
    if (a.date > b.date) return -1;
    if (a.startTime < b.startTime) return 1;
    if (a.startTime > b.startTime) return -1;
    return 0;
  });

  // Tri "Séances passées" (toujours du plus récent au plus ancien)
  pastEvents.sort((a, b) => {
    if (a.date < b.date) return 1;
    if (a.date > b.date) return -1;
    if (a.startTime < b.startTime) return 1;
    if (a.startTime > b.startTime) return -1;
    return 0;
  });

  useLayoutEffect(() => {
    if (scrollRestoreRef.current) {
      const { eventId, topOffset } = scrollRestoreRef.current;
      scrollRestoreRef.current = null;

      const targetEl = rootRef.current?.querySelector(`[data-event-id="${eventId}"]`);
      if (targetEl) {
        const rect = targetEl.getBoundingClientRect();
        const scrollDelta = rect.top - topOffset;
        const scrollContainer = rootRef.current?.parentElement;
        if (scrollContainer) {
          scrollContainer.scrollTop += scrollDelta;
        } else {
          window.scrollBy(0, scrollDelta);
        }
      }
    }
  }, [viewMode]);

  const handleToggleViewMode = (newMode: TimelineViewMode) => {
    if (!user) return;
    if (newMode === viewMode) return;

    const eventElements = rootRef.current?.querySelectorAll('[data-event-id]');
    if (!eventElements) return;

    let closestEventId: string | null = null;
    let closestTopOffset = 0;
    
    // Trouver le premier event dont le haut de la fiche est visible sur l'écran
    for (const el of Array.from(eventElements)) {
      const rect = el.getBoundingClientRect();
      // On permet au haut de dépasser de 20px hors de l'écran maximum
      if (rect.top >= -20 && rect.top < window.innerHeight) {
        closestEventId = el.getAttribute('data-event-id');
        closestTopOffset = rect.top;
        break;
      }
    }

    setViewMode(newMode);
    localStorage.setItem('timelineViewMode', newMode);
    window.dispatchEvent(new Event('timelineViewModeChange'));

    if (closestEventId) {
      scrollRestoreRef.current = {
        eventId: closestEventId,
        topOffset: closestTopOffset
      };
    }
  };

  useEffect(() => {
    if (!isActiveView) return;

    const timer = setTimeout(() => {
      if (nextEventRef.current && rootRef.current?.parentElement) {
        const parent = rootRef.current.parentElement;
        const targetTop = nextEventRef.current.offsetTop - 20;
        parent.scrollTo({ top: Math.max(0, targetTop), behavior: 'smooth' });
      }
    }, 150);
    return () => clearTimeout(timer);
  }, [upcomingEvents.length, isActiveView]);

  const resetTemplateFields = () => {
    const defaultScope = user?.role === 'admin' ? activeTab : 'team';
    setFormScope(defaultScope);
    setStartTime('');
    setEndTime('');
    setEffortDuration('');
    setIsDurationCustom(false);
    setIsEndTimeManual(false);
    setLieu('');
    setLieuLink('');
    setCommentaire('');
    setVideoLink('');
    setInvitedTeamIds([]);
    setAllowTeamGeneration(true);
    setOpenToGuests(false);
    setVisibilityType('club');
    setVisibilityUserIds([]);
    setFormTeamIds([]);
    setAllowTeamGeneration(true);
    setChampionnatSubtype('régional');
    setTemplateNotice(null);
  };

  const applyTitleTemplate = (titleName: string, showFeedback = true) => {
    const cleanTitle = (titleName || '').replace(/^\u200B/, '').trim();
    if (!cleanTitle) {
      resetTemplateFields();
      return false;
    }
    const keyLower = cleanTitle.toLowerCase();

    try {
      let tpl: any = null;
      const raw = localStorage.getItem('eventTitleTemplates');
      if (raw) {
        const templates = JSON.parse(raw);
        const userKey = user?.id ? `${user.id}__${keyLower}` : keyLower;
        tpl = templates[userKey] || templates[cleanTitle] || templates[keyLower] || null;
      }

      // Fallback sur le dernier événement existant avec le même titre (en priorité créé par cet utilisateur)
      if (!tpl && data.events && data.events.length > 0) {
        const matchingEvents = data.events
          .filter(ev => (ev.type || '').replace(/^\u200B/, '').trim().toLowerCase() === keyLower)
          .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
        const userEvent = user?.playerId ? matchingEvents.find(ev => ev.creatorId === user.playerId) : null;
        const sourceEv = userEvent || matchingEvents[0];
        if (sourceEv) {
          tpl = {
            formScope: sourceEv.scope === 'team' ? 'team' : 'club',
            startTime: sourceEv.startTime,
            endTime: sourceEv.endTime,
            effortDuration: sourceEv.effortDuration !== undefined && sourceEv.effortDuration !== null ? String(sourceEv.effortDuration) : undefined,
            lieu: sourceEv.lieu || '',
            lieuLink: sourceEv.lieuLink || '',
            commentaire: sourceEv.commentaire || '',
            videoLink: sourceEv.videoLink || '',
            visibilityType: sourceEv.visibilityType || 'club',
            visibilityUserIds: sourceEv.visibilityUserIds || [],
            formTeamIds: sourceEv.team_id ? sourceEv.team_id.split(',') : [],
            invitedTeamIds: sourceEv.id_equipe_convié ? sourceEv.id_equipe_convié.split(',') : [],
            allowTeamGeneration: sourceEv.allowTeamGeneration !== false,
            categorie: sourceEv.categorie || 'régional'
          };
        }
      }

      if (tpl) {
        if (user?.role === 'admin' && tpl.formScope) {
          setFormScope(tpl.formScope);
        }
        const targetScope = user?.role === 'admin' ? (tpl.formScope || formScope) : 'team';

        setStartTime(tpl.startTime || '');
        setEndTime(tpl.endTime || '');

        const slotDiff = tpl.startTime && tpl.endTime ? getSlotDiffMinutes('', '', tpl.startTime, tpl.endTime) : null;
        if (tpl.effortDuration !== undefined && tpl.effortDuration !== '' && tpl.effortDuration !== null) {
          setEffortDuration(String(tpl.effortDuration));
          const durNum = parseInt(String(tpl.effortDuration), 10);
          setIsDurationCustom(slotDiff !== null ? durNum !== slotDiff : true);
          setIsEndTimeManual(Boolean(tpl.endTime));
        } else if (slotDiff !== null && slotDiff > 0) {
          setEffortDuration(String(slotDiff));
          setIsDurationCustom(false);
          setIsEndTimeManual(false);
        } else {
          setEffortDuration('');
          setIsDurationCustom(false);
          setIsEndTimeManual(Boolean(tpl.endTime));
        }

        setLieu(tpl.lieu !== undefined ? tpl.lieu : '');
        setLieuLink(tpl.lieuLink !== undefined ? tpl.lieuLink : '');
        setCommentaire(tpl.commentaire !== undefined ? tpl.commentaire : '');
        setVideoLink(tpl.videoLink !== undefined ? tpl.videoLink : '');
        setChampionnatSubtype(tpl.categorie || 'régional');
        setAllowTeamGeneration(tpl.allowTeamGeneration !== undefined ? Boolean(tpl.allowTeamGeneration) : true);
        setInvitedTeamIds(Array.isArray(tpl.invitedTeamIds) ? tpl.invitedTeamIds : []);

        if (targetScope === 'club') {
          setAllowTeamGeneration(true);
    setOpenToGuests(false);
    setVisibilityType('club');
          setFormTeamIds([]);
          setVisibilityUserIds([]);
        } else {
          setVisibilityType(tpl.visibilityType || 'club');
          setFormTeamIds(Array.isArray(tpl.formTeamIds) ? tpl.formTeamIds : []);
          setVisibilityUserIds(Array.isArray(tpl.visibilityUserIds) ? tpl.visibilityUserIds : []);
        }

        if (showFeedback) {
          setTemplateNotice(`Paramètres pré-remplis depuis ta dernière séance "${cleanTitle}"`);
        }
        return true;
      } else {
        resetTemplateFields();
      }
    } catch (e) {
      console.error("Error reading title template", e);
    }
    return false;
  };

  const saveTitleTemplate = (titleName: string, templateData: any) => {
    const cleanTitle = (titleName || '').replace(/^\u200B/, '').trim();
    if (!cleanTitle) return;
    const keyLower = cleanTitle.toLowerCase();
    try {
      const raw = localStorage.getItem('eventTitleTemplates');
      const templates = raw ? JSON.parse(raw) : {};
      templates[cleanTitle] = templateData;
      templates[keyLower] = templateData;
      if (user?.id) {
        templates[`${user.id}__${keyLower}`] = templateData;
      }
      localStorage.setItem('eventTitleTemplates', JSON.stringify(templates));
      localStorage.setItem('lastEventTitle', cleanTitle);

      // Mettre à jour la liste des 3 derniers titres utilisés par cet utilisateur
      const storageKey = `recentEventTitles_${user?.id || 'anon'}`;
      const existingRaw = localStorage.getItem(storageKey);
      const existingList: string[] = existingRaw ? JSON.parse(existingRaw) : [];
      const updatedList = [
        cleanTitle,
        ...existingList.filter(t => (t || '').toLowerCase() !== keyLower)
      ].slice(0, 3);
      localStorage.setItem(storageKey, JSON.stringify(updatedList));
    } catch (e) {
      console.error("Error saving title template", e);
    }
  };

  // Gérer l'ouverture en mode création
  const handleOpenCreate = () => {
    const now = new Date();
    const pad = (n: number) => n < 10 ? '0' + n : n;
    const dateStr = now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate());
    
    setDate(dateStr);
    setDateEnd('');
    
    const savedStartTime = localStorage.getItem('lastEventStartTime');
    const h = now.getHours();
    const m = now.getMinutes();
    if (savedStartTime) {
      setStartTime(savedStartTime);
    } else {
      setStartTime(pad(h) + ':' + pad(m));
    }
    setEndTime('');
    setEffortDuration('');
    setIsDurationCustom(false);
    setIsEndTimeManual(false);
    setTemplateNotice(null);
    
    const defaultType = recentUserActivityTypes[0] || dynamicActivityTypes[0] || "Course";
    setType(defaultType);
    setCustomTypeMode('none');
    setCustomType('');
    setChampionnatSubtype('régional');
    setLieu('');
    setLieuLink('');
    setInvitedTeamIds([]);
    setVideoLink('');
    setCommentaire('');
    setRecurrence('none');
    setRecurrenceCount('');
    setRecurrenceEndDate('');
    setLastRecurrenceEdit(null);
    setEditingEventId(null);
    const initialScope = user?.role === 'admin' ? activeTab : 'team';
    setFormScope(initialScope);

    const initialTeamId = selectedTeamIdForTimeline && selectedTeamIdForTimeline !== 'all' 
      ? selectedTeamIdForTimeline 
      : (myTeams[0]?.id_equipe || data.teams[0]?.id_equipe || '');
    setFormTeamIds(initialScope === 'team' && initialTeamId ? [initialTeamId] : []);
    // Par défaut sur Club comme sur Hors Club : visible par tout le club (utilisateurs connectés)
    setAllowTeamGeneration(true);
    setOpenToGuests(false);
    setVisibilityType('club');
    setVisibilityUserIds([]);
    setAllowTeamGeneration(true);

    applyTitleTemplate(defaultType, true);

    setShowFormModal(true);
  };

  // Gérer l'ouverture en mode édition
  const handleOpenEdit = (event: EventData) => {
    setEditingEventId(event.id);
    setDate(event.date || '');
    setDateEnd(event.dateEnd || '');
    setStartTime(event.startTime || '');
    setEndTime(event.endTime || '');
    const slotDiff = event.startTime && event.endTime ? getSlotDiffMinutes(event.date || '', event.dateEnd || '', event.startTime, event.endTime) : null;
    if (event.effortDuration !== undefined && event.effortDuration !== null) {
      setEffortDuration(String(event.effortDuration));
      setIsDurationCustom(slotDiff !== null ? event.effortDuration !== slotDiff : true);
    } else if (slotDiff !== null && slotDiff > 0) {
      setEffortDuration(String(slotDiff));
      setIsDurationCustom(false);
    } else {
      setEffortDuration('');
      setIsDurationCustom(false);
    }
    setIsEndTimeManual(Boolean(event.endTime));
    setTemplateNotice(null);

    setLieu(event.lieu || '');
    setLieuLink(event.lieuLink || '');
    setInvitedTeamIds(event.id_equipe_convié ? event.id_equipe_convié.split(',') : []);
    setVideoLink(event.videoLink || '');
    setCommentaire(event.commentaire || '');
    setRecurrence(event.recurrence || 'none');
    setRecurrenceCount(event.recurrenceCount || '');
    setRecurrenceEndDate(event.recurrenceEndDate || '');
    setVisibilityType(event.scope === 'club' ? 'club' : (event.visibilityType || 'club'));
    setVisibilityUserIds(event.visibilityUserIds || []);
    setFormTeamIds(event.team_id ? event.team_id.split(',') : []);
    setAllowTeamGeneration(event.allowTeamGeneration !== false);
    setOpenToGuests(Boolean(event.openToGuests));
    setFormScope(event.scope === 'team' ? 'team' : 'club');
    
    const eventType = event.type || "Course";
    if (eventType.startsWith('\u200B')) {
      setCustomTypeMode('Autre');
      setCustomType(eventType.substring(1));
      setType('Autre');
    } else if (!dynamicActivityTypes.includes(eventType) && eventType !== 'Autre') {
      setCustomTypeMode('NewType');
      setCustomType(eventType);
      setType('NewType');
    } else {
      setCustomTypeMode('none');
      setCustomType('');
      setType(eventType);
    }
    setChampionnatSubtype(event.categorie || 'régional');
    
    setSelectedEvent(null); // fermer la modale de détails
    setShowFormModal(true);
  };

  // Synchronisation entre occurrences et date de fin de récurrence
  const getRecurrenceStep = () => {
    if (recurrence === 'weekly') return 7;
    if (recurrence === 'biweekly') return 14;
    return 0;
  };

  const handleRecurrenceCountChange = (countVal: string) => {
    setRecurrenceCount(countVal);
    if (!countVal || !date) return;
    setLastRecurrenceEdit('count');

    const startDate = new Date(date);
    const step = getRecurrenceStep();
    const n = parseInt(countVal);
    if (isNaN(n) || n < 1 || step === 0) return;

    const lastDate = new Date(startDate);
    lastDate.setDate(startDate.getDate() + step * (n - 1));
    setRecurrenceEndDate(lastDate.toISOString().slice(0, 10));
  };

  const handleRecurrenceEndDateChange = (endDateVal: string) => {
    setRecurrenceEndDate(endDateVal);
    if (!endDateVal || !date) return;
    setLastRecurrenceEdit('date');

    const startDate = new Date(date);
    const endDate = new Date(endDateVal);
    const step = getRecurrenceStep();
    if (step === 0) return;
    if (endDate < startDate) {
      setRecurrenceCount('1');
      return;
    }

    let n = 1;
    const d = new Date(startDate);
    while (d < endDate) {
      d.setDate(d.getDate() + step);
      if (d <= endDate) n++;
    }
    setRecurrenceCount(n.toString());
  };

  // Adapter les calculs si la date de début change
  useEffect(() => {
    if (recurrence === 'none') return;
    if (lastRecurrenceEdit === 'count') {
      handleRecurrenceCountChange(recurrenceCount);
    } else if (lastRecurrenceEdit === 'date') {
      handleRecurrenceEndDateChange(recurrenceEndDate);
    }
  }, [date]);

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    const finalType = customTypeMode === 'Autre' ? '\u200B' + customType.trim() : customTypeMode === 'NewType' ? customType.trim() : type;
    if (!finalType) {
      alert("Veuillez saisir un titre d'événement.");
      return;
    }

    if (timeWarning) {
      alert(timeWarning);
      return;
    }

    const sMin = parseTimeToMinutes(startTime);
    const durNum = effortDuration ? parseInt(effortDuration, 10) : NaN;
    let computedEndTime = endTime;
    if (!computedEndTime && sMin !== null && !isNaN(durNum) && durNum > 0) {
      computedEndTime = formatMinutesToTime(sMin + durNum);
    }
    if (!computedEndTime) {
      alert("Veuillez renseigner soit l'heure de fin, soit la durée de sport.");
      return;
    }

    const finalSlotDiff = getSlotDiffMinutes(date, dateEnd, startTime, computedEndTime);
    const finalEffortDuration = (!isNaN(durNum) && durNum > 0)
      ? durNum
      : (finalSlotDiff !== null && finalSlotDiff > 0 ? finalSlotDiff : undefined);

    // Sur la Timeline Club, la visibilité est toujours "club"
    const effectiveVisibilityType = formScope === 'club' ? 'club' : (visibilityType || 'club');

    if (startTime) {
      localStorage.setItem('lastEventStartTime', startTime);
    }

    const titleKey = (customTypeMode !== 'none' ? customType.trim() : type).trim();
    if (titleKey) {
      saveTitleTemplate(titleKey, {
        formScope,
        startTime,
        endTime: computedEndTime,
        effortDuration: finalEffortDuration !== undefined ? String(finalEffortDuration) : '',
        lieu,
        lieuLink,
        commentaire,
        videoLink,
        visibilityType: effectiveVisibilityType,
        visibilityUserIds: effectiveVisibilityType === 'manual' ? visibilityUserIds : [],
        formTeamIds,
        invitedTeamIds,
        allowTeamGeneration,
        categorie: finalType === 'championnat' ? championnatSubtype : undefined
      });
    }

    const baseEvent: Omit<EventData, 'id'> = {
      date,
      dateEnd: dateEnd || undefined,
      startTime,
      endTime: computedEndTime,
      effortDuration: finalEffortDuration,
      type: finalType,
      categorie: finalType === 'championnat' ? championnatSubtype : undefined,
      lieu: lieu || undefined,
      lieuLink: lieuLink.trim() || undefined,
      id_equipe_convié: invitedTeamIds.length > 0 ? invitedTeamIds.join(',') : undefined,
      recurrence,
      recurrenceCount: recurrenceCount || undefined,
      recurrenceEndDate: recurrenceEndDate || undefined,
      videoLink: videoLink || undefined,
      commentaire,
      allowTeamGeneration,
      openToGuests,
      clubId: editingEventId
        ? (data.events.find(ev => ev.id === editingEventId)?.clubId || 'club_lagny')
        : (activeSpace.type === 'club' ? activeSpace.id : 'club_lagny')
    };

    if (editingEventId) {
      const original = data.events.find(ev => ev.id === editingEventId);
      const updatedEvent: EventData = {
        ...(original as EventData),
        ...baseEvent,
        id: editingEventId,
        scope: formScope,
        team_id: formScope === 'team' && effectiveVisibilityType === 'team' && formTeamIds.length > 0 ? formTeamIds.join(',') : undefined,
        visibilityType: effectiveVisibilityType,
        visibilityUserIds: effectiveVisibilityType === 'manual' ? visibilityUserIds : undefined,
        seriesId: original?.seriesId
      };

      let updateWholeSeries = false;
      if (original?.seriesId) {
        updateWholeSeries = window.confirm("Cet événement fait partie d'une série récurrente.\n\nVoulez-vous propager ces modifications (nom/type, horaires, lieu, commentaire, visibilité) à TOUTE la série d'événements ?\n\nCliquez sur OK pour modifier toute la série, ou sur Annuler pour modifier uniquement cet événement.");
      }
      
      updateEvent(updatedEvent, updateWholeSeries);
    } else {
      // Générer les occurrences en création
      const step = getRecurrenceStep();
      const count = recurrence === 'none' ? 1 : (parseInt(recurrenceCount) || 1);
      const startDate = new Date(baseEvent.date);
      const limitDate = recurrenceEndDate ? new Date(recurrenceEndDate) : null;
      const generatedSeriesId = count > 1 ? 'series_' + Date.now() + '_' + Math.floor(Math.random() * 100000) : undefined;

      for (let i = 0; i < count; i++) {
        const evDate = new Date(startDate);
        if (i > 0 && step > 0) {
          evDate.setDate(startDate.getDate() + step * i);
        }
        if (limitDate && evDate > limitDate) break;

        const newEv: EventData = {
          ...baseEvent,
          id: 'ev_' + Date.now() + '_' + Math.floor(Math.random() * 100000) + '_' + i + (user ? `_${user.id}` : ''),
          date: evDate.toISOString().slice(0, 10),
          scope: formScope,
          team_id: formScope === 'team' && effectiveVisibilityType === 'team' && formTeamIds.length > 0 ? formTeamIds.join(',') : undefined,
          joueursPresents: [],
          equipesPresents: [],
          matchs: [],
          seriesId: generatedSeriesId,
          creatorId: user?.playerId || undefined,
          visibilityType: effectiveVisibilityType,
          visibilityUserIds: effectiveVisibilityType === 'manual' ? visibilityUserIds : undefined
        };
        addEvent(newEv);
      }
    }

    setShowFormModal(false);
  };

  const handleDeleteFromForm = () => {
    if (editingEventId && window.confirm("Supprimer cet événement ? Il sera placé dans la corbeille.")) {
      deleteEvent(editingEventId);
      setShowFormModal(false);
    }
  };

  return (
    <div className="tab active" onClick={handleTap} ref={rootRef} style={{ userSelect: 'none', position: 'relative' }}>
      <div style={{
        position: 'sticky',
        top: 0,
        margin: '0 0 16px 0',
        padding: '16px',
        paddingTop: 'env(safe-area-inset-top, 16px)',
        zIndex: 50,
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        background: 'transparent',
        backdropFilter: 'none',
        borderBottom: 'none',
        transform: 'translateZ(0)' // Hardware acceleration
      }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <h2 style={{ margin: 0, fontSize: '1.25rem' }}>{activeTab === 'club' ? 'Timeline Club' : 'Timeline Hors Club'}</h2>
            <OnlineBadge />
          </div>
        <button
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const cx = rect.left + rect.width / 2;
            const cy = rect.top + rect.height / 2;
            window.dispatchEvent(new CustomEvent('toggle-videos', { detail: { cx, cy } }));
          }}
          style={{
            background: 'linear-gradient(135deg, #ef4444, #dc2626)',
            border: 'none',
            color: '#fff',
            borderRadius: '50%',
            width: '38px',
            height: '38px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
            boxShadow: '0 4px 12px rgba(239, 68, 68, 0.4)',
            transition: 'transform 0.2s'
          }}
          onMouseEnter={(e) => e.currentTarget.style.transform = 'scale(1.05)'}
          onMouseLeave={(e) => e.currentTarget.style.transform = 'scale(1)'}
        >
          <Film size={20} />
        </button>
      </div>

      {/* Hors Club Team Selector Removed */}

      {activeTab === 'team' && !user ? (
        <div className="event-card" style={{ textAlign: 'center', padding: '36px 20px', maxWidth: '440px', margin: '40px auto' }}>
          <div style={{ width: '60px', height: '60px', borderRadius: '50%', background: 'rgba(56, 189, 248, 0.15)', color: '#38bdf8', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px auto', fontSize: '1.8rem' }}>
            🔒
          </div>
          <h3 style={{ margin: '0 0 10px 0', fontSize: '1.2rem', color: 'var(--text-primary)' }}>
            Timeline Hors-Club
          </h3>
          <p style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', lineHeight: '1.5', margin: '0 0 22px 0' }}>
            La timeline Hors-Club (séances informelles, tournois amicaux) est réservée aux membres connectés.
          </p>
          <a
            href="/settings?section=profile"
            className="btn-primary"
            style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', textDecoration: 'none', padding: '10px 20px', borderRadius: '10px', fontSize: '0.92rem', fontWeight: 600 }}
          >
            Se connecter au club
          </a>
        </div>
      ) : (
        <div id="timeline-content">
          {eventsToDisplay.length === 0 ? (
            <p className="text-center text-secondary">
              {viewMode === 'no-series'
                ? "Aucun événement hors entraînement."
                : (activeTab === 'club' 
                    ? "Aucun événement club pour l'instant." 
                    : "Aucune séance ou carnet d'entraînement pour cette équipe.")}
            </p>
          ) : (
            <>
              {/* Prochains entraînements */}
              {upcomingEvents.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', marginBottom: '24px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px', margin: '8px 0' }}>
                    <span style={{ color: 'var(--primary-color)', fontWeight: 'bold', fontSize: '0.9rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>À venir</span>
                    <div style={{ flex: 1, height: '1px', background: 'linear-gradient(to right, rgba(59, 130, 246, 0.5), transparent)' }} />
                  </div>
                  {upcomingEvents.map((event, index) => {
                    const isNextEvent = index === upcomingEvents.length - 1;
                    return (
                      <div key={event.id} ref={isNextEvent ? nextEventRef : null} data-event-id={event.id}>
                        <EventCard 
                          event={event} 
                          onClick={user ? () => handleOpenEvent(event) : undefined}
                          viewMode={effectiveViewMode}
                        />
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Démarcation entre Prochain et Précédent */}
              {upcomingEvents.length > 0 && pastEvents.length > 0 && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '16px', margin: '32px 0 24px 0' }}>
                  <div style={{ flex: 1, height: '1px', background: 'linear-gradient(to left, rgba(239, 68, 68, 0.4), transparent)' }} />
                  <span style={{ 
                    color: '#ef4444', 
                    fontSize: '0.8rem', 
                    fontWeight: '700', 
                    textTransform: 'uppercase', 
                    letterSpacing: '0.1em',
                    background: 'rgba(239, 68, 68, 0.1)',
                    padding: '6px 16px',
                    borderRadius: '20px',
                    border: '1px solid rgba(239, 68, 68, 0.2)'
                  }}>
                    Séances passées
                  </span>
                  <div style={{ flex: 1, height: '1px', background: 'linear-gradient(to right, rgba(239, 68, 68, 0.4), transparent)' }} />
                </div>
              )}

              {/* Entraînements passés */}
              {pastEvents.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                  {upcomingEvents.length === 0 && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px', margin: '8px 0' }}>
                      <span style={{ color: 'var(--text-secondary)', fontWeight: 'bold', fontSize: '0.9rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Passés</span>
                      <div style={{ flex: 1, height: '1px', background: 'linear-gradient(to right, var(--surface-border), transparent)' }} />
                    </div>
                  )}
                  {pastEvents.map(event => (
                    <div key={event.id} style={{ opacity: 0.75 }} data-event-id={event.id}>
                      <EventCard 
                        event={event} 
                        onClick={user ? () => handleOpenEvent(event) : undefined}
                        viewMode={effectiveViewMode}
                      />
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Floating View Mode Toggle (uniquement pour les utilisateurs connectés ; en non connecté la vue reste exclusivement compacte) */}
      {user && isActiveView && !selectedEvent && !showFormModal && (
        <div style={{ 
          position: 'fixed',
          bottom: '90px',
          left: '24px',
          zIndex: 101,
          display: 'flex', 
          background: 'var(--surface-color)', 
          backdropFilter: 'var(--glass-blur)',
          WebkitBackdropFilter: 'var(--glass-blur)',
          padding: '4px', 
          borderRadius: '12px', 
          border: '1px solid var(--surface-border)',
          boxShadow: 'var(--shadow-lg), var(--shadow-glow)',
          maxWidth: 'calc(100vw - 110px)'
        }}>
          <button 
            type="button"
            onClick={() => handleToggleViewMode('detailed')}
            style={{ 
              background: viewMode === 'detailed' ? 'var(--primary-color)' : 'transparent',
              color: 'var(--text-primary)',
              border: 'none',
              padding: '7px 12px',
              borderRadius: '8px',
              cursor: 'pointer',
              fontSize: '0.82rem',
              fontWeight: '600',
              transition: 'all 0.2s ease',
              margin: 0,
              whiteSpace: 'nowrap'
            }}
          >
            Détaillée
          </button>
          <button 
            type="button"
            onClick={() => handleToggleViewMode('compact')}
            style={{ 
              background: viewMode === 'compact' ? 'var(--primary-color)' : 'transparent',
              color: 'var(--text-primary)',
              border: 'none',
              padding: '7px 12px',
              borderRadius: '8px',
              cursor: 'pointer',
              fontSize: '0.82rem',
              fontWeight: '600',
              transition: 'all 0.2s ease',
              margin: 0,
              whiteSpace: 'nowrap'
            }}
          >
            Compacte
          </button>
          <button 
            type="button"
            onClick={() => handleToggleViewMode('no-series')}
            style={{ 
              background: viewMode === 'no-series' ? 'var(--primary-color)' : 'transparent',
              color: 'var(--text-primary)',
              border: 'none',
              padding: '7px 12px',
              borderRadius: '8px',
              cursor: 'pointer',
              fontSize: '0.82rem',
              fontWeight: '600',
              transition: 'all 0.2s ease',
              margin: 0,
              whiteSpace: 'nowrap'
            }}
            title="Afficher les événements hors série (compétitions, tournois, stages...)"
          >
            Hors entraînement
          </button>
        </div>
      )}

      {/* Floating Navigation Tabs */}
      {/* Tab Switcher Removed */}

      {canCreateEvent && !selectedEvent && !showFormModal && (
        <button 
          className="add-btn" 
          onClick={handleOpenCreate}
          style={{
            opacity: isActiveView ? 1 : 0,
            pointerEvents: isActiveView ? 'auto' : 'none',
            transition: 'opacity 0.2s'
          }}
        >
          <Plus size={32} />
        </button>
      )}

      {/* Modale de Détails, Présences et Matchs */}
      {selectedEvent && (
        <EventDetailModal 
          event={selectedEvent}
          onClose={handleCloseEvent}
          onEdit={() => handleOpenEdit(selectedEvent)}
        />
      )}

      {/* Timeline Scrubber */}
      {!selectedEvent && !showFormModal && (
        <TimelineScrubber 
          events={[...upcomingEvents, ...pastEvents]}
          getScrollContainer={() => rootRef.current?.parentElement || null}
          isActiveView={isActiveView}
          headerOffset={80}
        />
      )}

      {/* Modale complète de Création / Modification d'événement */}
      {showFormModal && (
        <div className="modal" style={{ display: 'flex' }}>
          <div className="modal-backdrop" onClick={() => setShowFormModal(false)}></div>
          <div className="modal-content" style={{ maxWidth: '620px', padding: '24px 20px' }}>
            <h3 style={{ marginBottom: '18px' }}>
              {editingEventId ? "Modifier l'événement" : "Nouvel événement"}
            </h3>
            
            <form onSubmit={handleFormSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
              {/* BLOC 1 : TITRE DE L'ÉVÉNEMENT & TIMELINE */}
              <div style={{
                background: 'rgba(255, 255, 255, 0.03)',
                border: '1px solid var(--surface-border)',
                borderRadius: '14px',
                padding: '16px',
                display: 'flex',
                flexDirection: 'column',
                gap: '16px'
              }}>
                {/* 1. Titre de l'événement */}
                <div>
                  <label htmlFor="event-type-select" style={{ fontWeight: 600, color: 'var(--text-primary)', marginBottom: '8px' }}>
                    Titre de l'événement* :
                  </label>

                  {/* Pastilles rapides : uniquement les 3 derniers titres créés par l'utilisateur */}
                  {recentUserActivityTypes.length > 0 && (
                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '10px' }}>
                      {recentUserActivityTypes.map(t => {
                        const isSelected = customTypeMode === 'none' && type === t;
                        return (
                          <button
                            key={t}
                            type="button"
                            onClick={() => {
                              setCustomTypeMode('none');
                              setCustomType('');
                              setType(t);
                              applyTitleTemplate(t, true);
                            }}
                            style={{
                              padding: '6px 12px',
                              fontSize: '0.84rem',
                              fontWeight: isSelected ? 600 : 500,
                              borderRadius: '20px',
                              border: isSelected ? '1px solid var(--primary-color)' : '1px solid var(--surface-border)',
                              background: isSelected ? 'rgba(59, 130, 246, 0.22)' : 'var(--input-bg)',
                              color: isSelected ? 'var(--primary-color)' : 'var(--text-secondary)',
                              cursor: 'pointer'
                            }}
                          >
                            {t}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <select 
                    id="event-type-select"
                    value={customTypeMode !== 'none' ? customTypeMode : type} 
                    onChange={(e) => {
                      if (e.target.value === 'NewType') {
                        setCustomTypeMode('NewType');
                        setType('NewType');
                        setCustomType('');
                        resetTemplateFields();
                      } else if (e.target.value === 'Autre') {
                        setCustomTypeMode('Autre');
                        setType('Autre');
                        setCustomType('');
                        resetTemplateFields();
                      } else {
                        setCustomTypeMode('none');
                        setCustomType('');
                        setType(e.target.value);
                        applyTitleTemplate(e.target.value, true);
                      }
                    }} 
                    style={{ marginBottom: 0 }}
                    required
                  >
                    {Array.from(new Set([...recentUserActivityTypes, ...dynamicActivityTypes])).map(t => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                    <option value="Autre">Autre (ponctuel)</option>
                    <option value="NewType">Créer un nouveau titre...</option>
                  </select>

                  {customTypeMode !== 'none' && (
                    <div style={{ marginTop: '12px' }}>
                      <label htmlFor="event-custom-type-input">Saisir le titre* :</label>
                      <input 
                        type="text" 
                        id="event-custom-type-input"
                        value={customType} 
                        onChange={(e) => {
                          setCustomType(e.target.value);
                        }} 
                        placeholder="Ex: Footing, Muscu, Boxe..."
                        style={{ marginBottom: 0 }}
                        required 
                      />
                    </div>
                  )}

                  {type === 'championnat' && customTypeMode === 'none' && (
                    <div style={{ marginTop: '12px' }}>
                      <label htmlFor="championship-subtype">Catégorie Championnat :</label>
                      <select 
                        id="championship-subtype"
                        value={championnatSubtype} 
                        onChange={(e) => setChampionnatSubtype(e.target.value)}
                        style={{ marginBottom: 0 }}
                      >
                        <option value="régional">Régional</option>
                        <option value="national">National</option>
                      </select>
                    </div>
                  )}

                  {!editingEventId && templateNotice && (
                    <div style={{
                      marginTop: '10px',
                      padding: '7px 11px',
                      borderRadius: '8px',
                      background: 'rgba(59, 130, 246, 0.12)',
                      border: '1px solid rgba(59, 130, 246, 0.25)',
                      color: '#60a5fa',
                      fontSize: '0.8rem',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px'
                    }}>
                      <span>✨</span>
                      <span>{templateNotice}</span>
                    </div>
                  )}
                </div>

                {/* 2. Choix de la Timeline */}
                <div>
                  <label style={{ fontWeight: 600, color: 'var(--text-primary)', marginBottom: '8px' }}>
                    Timeline :
                  </label>
                  {user?.role === 'admin' ? (
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                      <button
                        type="button"
                        onClick={() => {
                          setFormScope('club');
                          setAllowTeamGeneration(true);
    setOpenToGuests(false);
    setVisibilityType('club');
                          setFormTeamIds([]);
                        }}
                        style={{
                          padding: '10px 12px',
                          borderRadius: '10px',
                          border: formScope === 'club' ? '2px solid var(--primary-color)' : '1px solid var(--surface-border)',
                          background: formScope === 'club' ? 'rgba(59, 130, 246, 0.2)' : 'var(--input-bg)',
                          color: formScope === 'club' ? 'var(--text-primary)' : 'var(--text-secondary)',
                          fontWeight: formScope === 'club' ? 700 : 500,
                          fontSize: '0.9rem',
                          cursor: 'pointer'
                        }}
                      >
                        🏛️ Timeline Club
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setFormScope('team');
                          // Par défaut sur Hors Club : visible par tout le club (utilisateurs connectés)
                          setAllowTeamGeneration(true);
    setOpenToGuests(false);
    setVisibilityType('club');
                        }}
                        style={{
                          padding: '10px 12px',
                          borderRadius: '10px',
                          border: formScope === 'team' ? '2px solid var(--primary-color)' : '1px solid var(--surface-border)',
                          background: formScope === 'team' ? 'rgba(59, 130, 246, 0.2)' : 'var(--input-bg)',
                          color: formScope === 'team' ? 'var(--text-primary)' : 'var(--text-secondary)',
                          fontWeight: formScope === 'team' ? 700 : 500,
                          fontSize: '0.9rem',
                          cursor: 'pointer'
                        }}
                      >
                        🏃 Timeline Hors Club
                      </button>
                    </div>
                  ) : (
                    <div style={{
                      padding: '10px 14px',
                      borderRadius: '10px',
                      background: 'var(--input-bg)',
                      border: '1px solid var(--surface-border)',
                      color: 'var(--text-primary)',
                      fontSize: '0.9rem',
                      fontWeight: 600
                    }}>
                      🏃 Timeline Hors Club
                    </div>
                  )}
                </div>
              </div>

              {/* BLOC 2 : DATES, HORAIRES & TEMPS DE SPORT */}
              <div style={{
                background: 'rgba(255, 255, 255, 0.03)',
                border: '1px solid var(--surface-border)',
                borderRadius: '14px',
                padding: '16px',
                display: 'flex',
                flexDirection: 'column',
                gap: '16px'
              }}>
                {/* 3. Date début & Date fin */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                  <div>
                    <label htmlFor="event-date-input" style={{ fontWeight: 600, color: 'var(--text-primary)' }}>Date début* :</label>
                    <input 
                      type="date" 
                      id="event-date-input"
                      value={date} 
                      onChange={(e) => setDate(e.target.value)} 
                      onClick={(e) => {
                        try { (e.currentTarget as any).showPicker?.(); } catch {}
                      }}
                      onFocus={(e) => {
                        try { (e.currentTarget as any).showPicker?.(); } catch {}
                      }}
                      style={{ cursor: 'pointer', marginBottom: 0 }}
                      required 
                    />
                  </div>
                  <div>
                    <label htmlFor="event-date-end-input">Date fin (optionnel) :</label>
                    <input 
                      type="date" 
                      id="event-date-end-input"
                      value={dateEnd} 
                      onChange={(e) => setDateEnd(e.target.value)} 
                      onClick={(e) => {
                        try { (e.currentTarget as any).showPicker?.(); } catch {}
                      }}
                      onFocus={(e) => {
                        try { (e.currentTarget as any).showPicker?.(); } catch {}
                      }}
                      style={{ cursor: 'pointer', marginBottom: 0 }}
                    />
                  </div>
                </div>

                {/* 4. Heure début & [Heure fin / Durée] */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                  <div>
                    <label htmlFor="event-start-time-input" style={{ fontWeight: 600, color: 'var(--text-primary)' }}>Heure début* :</label>
                    <input 
                      type="time" 
                      id="event-start-time-input"
                      value={startTime} 
                      onChange={(e) => handleStartTimeChange(e.target.value)} 
                      onClick={(e) => {
                        try { (e.currentTarget as any).showPicker?.(); } catch {}
                      }}
                      onFocus={(e) => {
                        try { (e.currentTarget as any).showPicker?.(); } catch {}
                      }}
                      style={{ cursor: 'pointer', marginBottom: 0 }}
                      required 
                    />
                  </div>
                  <div>
                    <label htmlFor="event-end-time-input" style={{ fontWeight: 600, color: 'var(--text-primary)' }}>Heure fin :</label>
                    <input 
                      type="time" 
                      id="event-end-time-input"
                      value={endTime} 
                      onChange={(e) => handleEndTimeChange(e.target.value)} 
                      onClick={(e) => {
                        try { (e.currentTarget as any).showPicker?.(); } catch {}
                      }}
                      onFocus={(e) => {
                        try { (e.currentTarget as any).showPicker?.(); } catch {}
                      }}
                      style={{ cursor: 'pointer', marginBottom: 0 }}
                    />
                  </div>
                </div>

                {/* Durée / Temps de sport */}
                <div>
                  <label htmlFor="event-effort-duration" style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                    Durée / Temps de sport (minutes) :
                  </label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px' }}>
                    <input 
                      type="number" 
                      id="event-effort-duration"
                      value={effortDuration} 
                      onChange={(e) => handleDurationChange(e.target.value)} 
                      placeholder="Ex: 45, 60, 90..."
                      min={1}
                      style={{ width: '100%', marginBottom: 0 }}
                    />
                    <span style={{ fontSize: '0.88rem', color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>min</span>
                  </div>

                  {/* Pastilles de durée prédéfinies */}
                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                    {[
                      { label: '30 min', val: '30' },
                      { label: '45 min', val: '45' },
                      { label: '1h (60m)', val: '60' },
                      { label: '1h15 (75m)', val: '75' },
                      { label: '1h30 (90m)', val: '90' },
                      { label: '2h (120m)', val: '120' }
                    ].map(d => {
                      const isActive = effortDuration === d.val;
                      return (
                        <button
                          key={d.val}
                          type="button"
                          onClick={() => handleDurationChange(d.val)}
                          style={{
                            padding: '5px 10px',
                            fontSize: '0.78rem',
                            fontWeight: isActive ? 600 : 500,
                            borderRadius: '8px',
                            border: isActive ? '1px solid var(--primary-color)' : '1px solid var(--surface-border)',
                            background: isActive ? 'rgba(59, 130, 246, 0.25)' : 'var(--input-bg)',
                            color: isActive ? 'var(--primary-color)' : 'var(--text-secondary)',
                            cursor: 'pointer'
                          }}
                        >
                          {d.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Warning si l'heure de fin ou la date de fin est incohérente */}
                {timeWarning && (
                  <div style={{
                    padding: '10px 12px',
                    borderRadius: '10px',
                    background: 'rgba(245, 158, 11, 0.15)',
                    border: '1px solid rgba(245, 158, 11, 0.45)',
                    color: '#fbbf24',
                    fontSize: '0.86rem',
                    fontWeight: 500,
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px'
                  }}>
                    <span>⚠️</span>
                    <span>{timeWarning}</span>
                  </div>
                )}
              </div>

              {/* BLOC 3 : LIEU, COMMENTAIRE & LIEN VIDÉO */}
              <div style={{
                background: 'rgba(255, 255, 255, 0.03)',
                border: '1px solid var(--surface-border)',
                borderRadius: '14px',
                padding: '16px',
                display: 'flex',
                flexDirection: 'column',
                gap: '14px'
              }}>
                {/* 5. Lieu & Lien de localisation */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '12px' }}>
                  <div>
                    <label htmlFor="event-lieu-input">📍 Lieu (optionnel) :</label>
                    <input 
                      type="text" 
                      id="event-lieu-input"
                      value={lieu} 
                      onChange={(e) => setLieu(e.target.value)} 
                      placeholder="Ex: Piscine de Fontenay, Parc..."
                      maxLength={100}
                      style={{ marginBottom: 0 }}
                    />
                  </div>
                  <div>
                    <label htmlFor="event-lieu-link-input">🔗 Lien du lieu / Google Maps (optionnel) :</label>
                    <input 
                      type="url" 
                      id="event-lieu-link-input"
                      value={lieuLink} 
                      onChange={(e) => setLieuLink(e.target.value)} 
                      placeholder="https://maps.app.goo.gl/..."
                      style={{ marginBottom: 0 }}
                    />
                  </div>
                </div>

                {/* 6. Commentaire & Lien vidéo */}
                <div>
                  <label htmlFor="event-comment-textarea">💬 Commentaire (programme / infos) :</label>
                  <textarea 
                    id="event-comment-textarea"
                    value={commentaire} 
                    onChange={(e) => setCommentaire(e.target.value)} 
                    rows={3}
                    placeholder="Programme de la séance, consignes, liens..."
                    style={{ marginBottom: 0 }}
                  />
                </div>

                <div>
                  <label htmlFor="event-video-link-input">🎬 Lien vidéo (optionnel) :</label>
                  <input 
                    type="url" 
                    id="event-video-link-input"
                    value={videoLink} 
                    onChange={(e) => setVideoLink(e.target.value)} 
                    placeholder="https://..."
                    style={{ marginBottom: 0 }}
                  />
                </div>

                {/* Équipes conviées */}
                <div>
                  <label style={{ marginBottom: '4px' }}>🤝 Équipes conviées (optionnel) :</label>
                  <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', fontStyle: 'italic', margin: '0 0 8px 0', lineHeight: '1.3' }}>
                    🔔 Ce sont les personnes de ces équipes qui recevront potentiellement des notifications si on les relance.
                  </p>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                    {data.teams.map(team => {
                      const isChecked = invitedTeamIds.includes(team.id_equipe);
                      return (
                        <label
                          key={team.id_equipe}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '8px',
                            margin: 0,
                            padding: '7px 12px',
                            borderRadius: '10px',
                            border: isChecked ? '1px solid var(--primary-color)' : '1px solid var(--surface-border)',
                            background: isChecked ? 'rgba(59, 130, 246, 0.2)' : 'var(--input-bg)',
                            color: isChecked ? 'var(--text-primary)' : 'var(--text-secondary)',
                            fontWeight: isChecked ? 600 : 500,
                            fontSize: '0.88rem',
                            cursor: 'pointer'
                          }}
                        >
                          <input 
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => {
                              if (isChecked) {
                                setInvitedTeamIds(invitedTeamIds.filter(id => id !== team.id_equipe));
                              } else {
                                setInvitedTeamIds([...invitedTeamIds, team.id_equipe]);
                              }
                            }}
                            style={{ width: '16px', height: '16px', margin: 0, cursor: 'pointer' }}
                          />
                          {team.name}
                        </label>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* BLOC 4 : VISIBILITÉ, ÉQUIPES & RÉCURRENCE */}
              <div style={{
                background: 'rgba(255, 255, 255, 0.03)',
                border: '1px solid var(--surface-border)',
                borderRadius: '14px',
                padding: '16px',
                display: 'flex',
                flexDirection: 'column',
                gap: '16px'
              }}>
                {/* 7. Qui peut voir cet événement (Uniquement sur la Timeline Hors Club) */}
                {formScope === 'team' && (
                  <div>
                    <label htmlFor="event-visibility-select" style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                      👁️ Qui peut voir cet événement ?
                    </label>
                    <select
                      id="event-visibility-select"
                      value={visibilityType === 'team' && formTeamIds[0] ? `team_${formTeamIds[0]}` : visibilityType}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val.startsWith('team_')) {
                          const teamId = val.replace('team_', '');
                          setVisibilityType('team');
                          setFormTeamIds([teamId]);
                        } else {
                          setVisibilityType(val as any);
                          if (val === 'club') {
                            setFormTeamIds([]);
                          }
                        }
                      }}
                      style={{ width: '100%', marginBottom: 0 }}
                    >
                      <option value="club">🏛️ Tout le club (utilisateurs connectés)</option>
                      {(myTeams.length > 0 ? myTeams : data.teams).map(t => (
                        <option key={t.id_equipe} value={`team_${t.id_equipe}`}>
                          🏃 Équipe {t.name}
                        </option>
                      ))}
                      <option value="coaches">🧢 Mes coachs</option>
                      <option value="me">🔒 Uniquement moi</option>
                      <option value="manual">👥 Sélection manuelle...</option>
                    </select>
                    <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', fontStyle: 'italic', margin: '6px 0 0 0', lineHeight: '1.3' }}>
                      💡 Les statistiques de cet événement ne seront comptabilisées que pour les personnes autorisées à le voir.
                    </p>

                    {visibilityType === 'manual' && (
                      <div style={{ marginTop: '12px' }}>
                        <label>Joueurs autorisés à voir l'événement :</label>
                        <input
                          ref={manualSearchInputRef}
                          type="search"
                          placeholder="🔍 Saisie rapide des joueurs..."
                          value={manualVisibilityQuery}
                          onChange={(e) => setManualVisibilityQuery(e.target.value)}
                          style={{
                            width: '100%',
                            padding: '8px 10px',
                            borderRadius: '6px',
                            background: 'var(--input-bg)',
                            border: '1px solid var(--surface-border)',
                            color: 'var(--text-primary)',
                            fontSize: '0.88rem',
                            marginBottom: '8px'
                          }}
                        />
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', padding: '10px', background: 'var(--list-bg)', borderRadius: '8px', border: '1px solid var(--surface-border)', maxHeight: '160px', overflowY: 'auto' }}>
                          {data.players
                            .filter(p => p.id !== user?.playerId)
                            .filter(p => {
                              if (!manualVisibilityQuery.trim()) return true;
                              const q = manualVisibilityQuery.toLowerCase().trim();
                              const name = `${p.firstName} ${p.lastName || ''} ${shortNamesMap[p.id] || ''}`.toLowerCase();
                              return name.includes(q);
                            })
                            .map(p => {
                              const isChecked = visibilityUserIds.includes(p.id);
                              return (
                                <label 
                                  key={p.id} 
                                  style={{ display: 'flex', alignItems: 'center', gap: '8px', margin: 0, cursor: 'pointer', color: 'var(--text-primary)', fontSize: '0.9rem' }}
                                  onClick={() => selectManualSearchInput()}
                                >
                                  <input
                                    type="checkbox"
                                    checked={isChecked}
                                    onChange={() => {
                                      if (isChecked) {
                                        setVisibilityUserIds(visibilityUserIds.filter(id => id !== p.id));
                                      } else {
                                        setVisibilityUserIds([...visibilityUserIds, p.id]);
                                      }
                                      selectManualSearchInput();
                                    }}
                                    style={{ width: '16px', height: '16px', margin: 0 }}
                                  />
                                  {shortNamesMap[p.id] || `${p.firstName} ${p.lastName || ''}`}
                                </label>
                              );
                            })}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* 8. Case à cocher : Permettre de générer des équipes */}
                <label style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '12px',
                  padding: '12px 14px',
                  borderRadius: '10px',
                  background: allowTeamGeneration ? 'rgba(59, 130, 246, 0.12)' : 'var(--input-bg)',
                  border: allowTeamGeneration ? '1px solid rgba(59, 130, 246, 0.35)' : '1px solid var(--surface-border)',
                  cursor: 'pointer',
                  margin: 0
                }}>
                  <span style={{ fontWeight: 600, color: 'var(--text-primary)', fontSize: '0.92rem' }}>
                    👥 Permettre de générer des équipes
                  </span>
                  <input 
                    type="checkbox"
                    checked={allowTeamGeneration}
                    onChange={(e) => setAllowTeamGeneration(e.target.checked)}
                    style={{ width: '20px', height: '20px', margin: 0, cursor: 'pointer' }}
                  />
                </label>

                {/* 8b. Case à cocher : Ouvrir la séance aux extérieurs (autres clubs) */}
                {formScope === 'club' && (
                  <label style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '12px',
                    padding: '12px 14px',
                    borderRadius: '10px',
                    background: openToGuests ? 'rgba(16, 185, 129, 0.12)' : 'var(--input-bg)',
                    border: openToGuests ? '1px solid rgba(16, 185, 129, 0.35)' : '1px solid var(--surface-border)',
                    cursor: 'pointer',
                    margin: 0
                  }}>
                    <span style={{ fontWeight: 600, color: 'var(--text-primary)', fontSize: '0.92rem' }}>
                      🌐 Ouvrir cette séance aux extérieurs (autres clubs)
                    </span>
                    <input
                      type="checkbox"
                      checked={openToGuests}
                      onChange={(e) => setOpenToGuests(e.target.checked)}
                      style={{ width: '20px', height: '20px', margin: 0, cursor: 'pointer' }}
                    />
                  </label>
                )}

                {/* 9. Récurrence */}
                {!editingEventId && (
                  <div>
                    <label htmlFor="event-recurrence-select">🔁 Récurrence :</label>
                    <select 
                      id="event-recurrence-select"
                      value={recurrence} 
                      onChange={(e) => setRecurrence(e.target.value)}
                      style={{ marginBottom: 0 }}
                    >
                      <option value="none">Aucune (événement unique)</option>
                      <option value="weekly">Chaque semaine</option>
                      <option value="biweekly">Toutes les 2 semaines</option>
                    </select>

                    {recurrence !== 'none' && (
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px', marginTop: '12px' }}>
                        <div>
                          <label htmlFor="recurrence-count-input">Nb d'occurrences :</label>
                          <input 
                            type="number" 
                            id="recurrence-count-input"
                            value={recurrenceCount} 
                            onChange={(e) => handleRecurrenceCountChange(e.target.value)} 
                            min={1} 
                            max={52}
                            style={{ marginBottom: 0 }}
                          />
                        </div>
                        <div>
                          <label htmlFor="recurrence-end-date-input">Date de fin :</label>
                          <input 
                            type="date" 
                            id="recurrence-end-date-input"
                            value={recurrenceEndDate} 
                            onChange={(e) => handleRecurrenceEndDateChange(e.target.value)}
                            style={{ marginBottom: 0 }}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="buttons-row" style={{ marginTop: '6px' }}>
                {editingEventId && (user?.role === 'admin' || (user?.playerId && data.events.find(ev => ev.id === editingEventId)?.creatorId === user.playerId)) && (
                  <button 
                    type="button" 
                    onClick={handleDeleteFromForm} 
                    style={{ background: 'var(--danger-color)', color: '#fff', marginRight: 'auto' }}
                  >
                    Supprimer
                  </button>
                )}
                
                <button type="button" onClick={() => setShowFormModal(false)}>
                  Annuler
                </button>
                
                <button type="submit" className="btn-primary">
                  Enregistrer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
