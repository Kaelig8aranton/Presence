import React, { useState, useEffect, useRef, useLayoutEffect } from 'react';
import { useData } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';
import { EventCard } from '../components/EventCard';
import { EventDetailModal } from '../components/EventDetailModal';
import { TimelineScrubber } from '../components/TimelineScrubber';
import { OnlineBadge } from '../components/OnlineBadge';
import { Plus, Film } from 'lucide-react';
import type { EventData } from '../types';
import { getPlayerShortNamesMap } from '../utils/nameUtils';
import { parseComment } from '../utils/commentUtils';


import { useSearchParams } from 'react-router-dom';

export const Timeline: React.FC<{ tabProp?: 'club' | 'team', isActiveView?: boolean }> = ({ tabProp, isActiveView = true }) => {
  const { data, addEvent, updateEvent, deleteEvent } = useData();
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
    if (selectedEvent || showFormModal) {
      return;
    }
    const target = e.target as HTMLElement;
    if (target.closest('.modal') || target.closest('.event-card') || target.closest('button') || target.closest('.modal-content')) {
      return;
    }
    
    const now = Date.now();
    if (now - lastTapRef.current < 300) {
      const nextMode = viewMode === 'detailed' ? 'compact' : viewMode === 'compact' ? 'comments' : 'detailed';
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

  const canCreateEvent = (() => {
    if (!user) return false;
    if (user.role === 'admin') return true;
    return activeTab === 'team';
  })();

  const [viewMode, setViewMode] = useState<'detailed' | 'compact' | 'comments'>(() => {
    return (localStorage.getItem('timelineViewMode') as 'detailed' | 'compact' | 'comments') || 'detailed';
  });

  useEffect(() => {
    const handleStorage = () => {
      const mode = localStorage.getItem('timelineViewMode') as 'detailed' | 'compact' | 'comments';
      if (mode && mode !== viewMode) setViewMode(mode);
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
  const [invitedTeamIds, setInvitedTeamIds] = useState<string[]>([]);
  const [videoLink, setVideoLink] = useState('');
  const [commentaire, setCommentaire] = useState('');
  const [visibilityType, setVisibilityType] = useState<'club' | 'team' | 'coaches' | 'me' | 'manual'>('club');
  const [visibilityUserIds, setVisibilityUserIds] = useState<string[]>([]);
  const [formTeamIds, setFormTeamIds] = useState<string[]>([]);
  const [allowTeamGeneration, setAllowTeamGeneration] = useState(true);
  const [formScope, setFormScope] = useState<'club' | 'team'>('club');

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

  // Filtrer les événements par scope
  const filteredEvents = data.events.filter(ev => {
    if (activeTab === 'club') {
      return !ev.scope || ev.scope === 'club';
    } else {
      // Pour les événements "Hors Club" (scope === 'team')
      if (ev.scope !== 'team') return false;
      
      // Si l'utilisateur est admin, il voit tout
      if (user?.role === 'admin') return true;
      
      // Si l'utilisateur est le créateur
      if (ev.creatorId && ev.creatorId === user?.playerId) return true;
      
      // Filtrage selon la confidentialité
      if (ev.visibilityType === 'club') return true;
      if (ev.visibilityType === 'team') {
        return myTeams.some(t => ev.team_id?.split(',').includes(t.id_equipe));
      }
      if (ev.visibilityType === 'coaches') {
        return myTeams.some(t => ev.team_id?.split(',').includes(t.id_equipe) && t.coaches?.includes(user?.playerId || ''));
      }
      if (ev.visibilityType === 'me') {
        return ev.creatorId === user?.playerId;
      }
      if (ev.visibilityType === 'manual') {
        return ev.visibilityUserIds?.includes(user?.playerId || '');
      }
      
      // Rétrocompatibilité pour les anciens événements sans visibilityType
      return myTeams.some(t => ev.team_id?.split(',').includes(t.id_equipe));
    }
  });

  const eventsToDisplay = viewMode === 'comments'
    ? filteredEvents.filter(ev => {
        const parsed = parseComment(ev.commentaire);
        return (parsed.text && parsed.text.trim().length > 0) || (parsed.images && parsed.images.length > 0);
      })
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

  const handleToggleViewMode = (newMode: 'detailed' | 'compact' | 'comments') => {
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

  const applyTitleTemplate = (titleName: string) => {
    if (!titleName) return;
    try {
      const raw = localStorage.getItem('eventTitleTemplates');
      if (raw) {
        const templates = JSON.parse(raw);
        const tpl = templates[titleName];
        if (tpl) {
          if (tpl.startTime) setStartTime(tpl.startTime);
          if (tpl.endTime) setEndTime(tpl.endTime);
          if (tpl.effortDuration !== undefined) setEffortDuration(tpl.effortDuration);
          if (tpl.lieu !== undefined) setLieu(tpl.lieu);
          if (tpl.visibilityType) setVisibilityType(tpl.visibilityType);
          if (tpl.formTeamIds && tpl.formTeamIds.length > 0) setFormTeamIds(tpl.formTeamIds);
          if (tpl.videoLink !== undefined) setVideoLink(tpl.videoLink);
        }
      }
    } catch (e) {
      console.error("Error reading title template", e);
    }
  };

  const saveTitleTemplate = (titleName: string, templateData: any) => {
    if (!titleName) return;
    try {
      const raw = localStorage.getItem('eventTitleTemplates');
      const templates = raw ? JSON.parse(raw) : {};
      templates[titleName] = templateData;
      localStorage.setItem('eventTitleTemplates', JSON.stringify(templates));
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
    setEndTime(pad(h + 1 > 23 ? 23 : h + 1) + ':' + pad(m));
    setEffortDuration('');
    
    const defaultType = dynamicActivityTypes[0] || "sous l'eau";
    setType(defaultType);
    setCustomTypeMode('none');
    setCustomType('');
    setChampionnatSubtype('régional');
    setLieu('');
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
    setFormTeamIds([initialTeamId]);
    setVisibilityType(initialScope === 'club' ? 'club' : 'team');
    setVisibilityUserIds([]);
    setAllowTeamGeneration(true);

    applyTitleTemplate(defaultType);

    setShowFormModal(true);
  };

  // Gérer l'ouverture en mode édition
  const handleOpenEdit = (event: EventData) => {
    setEditingEventId(event.id);
    setDate(event.date || '');
    setDateEnd(event.dateEnd || '');
    setStartTime(event.startTime || '');
    setEndTime(event.endTime || '');
    setEffortDuration(event.effortDuration !== undefined && event.effortDuration !== null ? String(event.effortDuration) : '');
    setLieu(event.lieu || '');
    setInvitedTeamIds(event.id_equipe_convié ? event.id_equipe_convié.split(',') : []);
    setVideoLink(event.videoLink || '');
    setCommentaire(event.commentaire || '');
    setRecurrence(event.recurrence || 'none');
    setRecurrenceCount(event.recurrenceCount || '');
    setRecurrenceEndDate(event.recurrenceEndDate || '');
    setVisibilityType(event.visibilityType || 'club');
    setVisibilityUserIds(event.visibilityUserIds || []);
    setFormTeamIds(event.team_id ? event.team_id.split(',') : []);
    setAllowTeamGeneration(event.allowTeamGeneration !== false);
    setFormScope(event.scope === 'team' ? 'team' : 'club');
    
    const eventType = event.type || "sous l'eau";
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
      alert("Veuillez saisir un type d'activité.");
      return;
    }

    if (startTime) {
      localStorage.setItem('lastEventStartTime', startTime);
    }

    const titleKey = (customTypeMode !== 'none' ? customType.trim() : type).trim();
    if (titleKey) {
      saveTitleTemplate(titleKey, {
        startTime,
        endTime,
        effortDuration,
        lieu,
        visibilityType,
        formTeamIds,
        videoLink
      });
    }

    const baseEvent: Omit<EventData, 'id'> = {
      date,
      dateEnd: dateEnd || undefined,
      startTime,
      endTime,
      effortDuration: effortDuration ? parseInt(effortDuration, 10) : undefined,
      type: finalType,
      categorie: finalType === 'championnat' ? championnatSubtype : undefined,
      lieu: lieu || undefined,
      id_equipe_convié: formScope === 'club' && invitedTeamIds.length > 0 ? invitedTeamIds.join(',') : undefined,
      recurrence,
      recurrenceCount: recurrenceCount || undefined,
      recurrenceEndDate: recurrenceEndDate || undefined,
      videoLink: videoLink || undefined,
      commentaire,
      allowTeamGeneration
    };

    if (editingEventId) {
      const original = data.events.find(ev => ev.id === editingEventId);
      const updatedEvent: EventData = {
        ...(original as EventData),
        ...baseEvent,
        id: editingEventId,
        scope: formScope,
        team_id: formScope === 'team' && formTeamIds.length > 0 ? formTeamIds.join(',') : undefined,
        visibilityType,
        visibilityUserIds: visibilityType === 'manual' ? visibilityUserIds : undefined,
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
          team_id: formScope === 'team' && formTeamIds.length > 0 ? formTeamIds.join(',') : undefined,
          joueursPresents: [],
          equipesPresents: [],
          matchs: [],
          seriesId: generatedSeriesId,
          creatorId: user?.playerId || undefined,
          visibilityType,
          visibilityUserIds: visibilityType === 'manual' ? visibilityUserIds : undefined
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
              {viewMode === 'comments'
                ? "Aucun événement avec commentaire."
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
                          viewMode={viewMode}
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
                        viewMode={viewMode}
                      />
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Floating View Mode Toggle */}
      {isActiveView && !selectedEvent && !showFormModal && (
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
          boxShadow: 'var(--shadow-lg), var(--shadow-glow)'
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
              margin: 0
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
              margin: 0
            }}
          >
            Compacte
          </button>
          <button 
            type="button"
            onClick={() => handleToggleViewMode('comments')}
            style={{ 
              background: viewMode === 'comments' ? 'var(--primary-color)' : 'transparent',
              color: 'var(--text-primary)',
              border: 'none',
              padding: '7px 12px',
              borderRadius: '8px',
              cursor: 'pointer',
              fontSize: '0.82rem',
              fontWeight: '600',
              transition: 'all 0.2s ease',
              margin: 0
            }}
          >
            Commentaires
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
          <div className="modal-content">
            <h3>{editingEventId ? "Modifier l'événement" : "Nouvel événement"}</h3>
            
            <form onSubmit={handleFormSubmit}>
              {/* Choix de la timeline (Club vs Hors Club) - Admins seulement */}
              {user?.role === 'admin' && (
                <div style={{ marginBottom: '12px' }}>
                  <label htmlFor="event-scope-select" style={{ display: 'block', marginBottom: '6px', color: '#ccc', fontWeight: 'bold' }}>
                    Timeline :
                  </label>
                  <select
                    id="event-scope-select"
                    value={formScope}
                    onChange={(e) => {
                      const nextScope = e.target.value as 'club' | 'team';
                      setFormScope(nextScope);
                      if (nextScope === 'team') {
                        setVisibilityType('team');
                        if (formTeamIds.length === 0) {
                          setFormTeamIds([myTeams[0]?.id_equipe || data.teams[0]?.id_equipe || '']);
                        }
                      } else {
                        setVisibilityType('club');
                        setFormTeamIds([]);
                      }
                    }}
                    style={{ width: '100%', padding: '8px 12px', borderRadius: '8px', background: 'var(--input-bg)', border: '1px solid var(--surface-border)', color: 'var(--text-primary)', fontSize: '0.95rem' }}
                  >
                    <option value="club">🏛️ Timeline Club</option>
                    <option value="team">🏃 Timeline Hors Club</option>
                  </select>
                </div>
              )}

              {/* 1. Titre de l'événement */}
              <div style={{ marginBottom: '12px' }}>
                <label htmlFor="event-type-select">Titre de l'événement* :</label>
                <select 
                  id="event-type-select"
                  value={customTypeMode !== 'none' ? customTypeMode : type} 
                  onChange={(e) => {
                    let newTitle = '';
                    if (e.target.value === 'NewType') {
                      setCustomTypeMode('NewType');
                      setType('NewType');
                    } else if (e.target.value === 'Autre') {
                      setCustomTypeMode('Autre');
                      setType('Autre');
                    } else {
                      setCustomTypeMode('none');
                      setType(e.target.value);
                      newTitle = e.target.value;
                    }
                    if (newTitle) {
                      applyTitleTemplate(newTitle);
                    }
                  }} 
                  required
                >
                  {dynamicActivityTypes.map(t => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                  <option value="Autre">Autre</option>
                  <option value="NewType">Créer un nouveau titre...</option>
                </select>

                {customTypeMode !== 'none' && (
                  <div style={{ marginTop: '8px' }}>
                    <label htmlFor="event-custom-type-input">Nouveau titre* :</label>
                    <input 
                      type="text" 
                      id="event-custom-type-input"
                      value={customType} 
                      onChange={(e) => {
                        setCustomType(e.target.value);
                        if (e.target.value.trim()) {
                          applyTitleTemplate(e.target.value.trim());
                        }
                      }} 
                      placeholder="Ex: Footing, Muscu, Boxe..."
                      required 
                    />
                  </div>
                )}

                {type === 'championnat' && customTypeMode === 'none' && (
                  <div style={{ marginTop: '8px' }}>
                    <label htmlFor="championship-subtype">Catégorie Championnat :</label>
                    <select 
                      id="championship-subtype"
                      value={championnatSubtype} 
                      onChange={(e) => setChampionnatSubtype(e.target.value)}
                    >
                      <option value="régional">régional</option>
                      <option value="national">national</option>
                    </select>
                  </div>
                )}
              </div>

              {/* 2 & 3. Date & Date fin (optionnel) */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '12px' }}>
                <div>
                  <label htmlFor="event-date-input">Date* :</label>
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
                    style={{ cursor: 'pointer' }}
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
                    style={{ cursor: 'pointer' }}
                  />
                </div>
              </div>

              {/* 4 & 5. Heure de début, Heure de fin & Temps d'effort */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '12px' }}>
                <div>
                  <label htmlFor="event-start-time-input">Heure de début :</label>
                  <input 
                    type="time" 
                    id="event-start-time-input"
                    value={startTime} 
                    onChange={(e) => setStartTime(e.target.value)} 
                    onClick={(e) => {
                      try { (e.currentTarget as any).showPicker?.(); } catch {}
                    }}
                    onFocus={(e) => {
                      try { (e.currentTarget as any).showPicker?.(); } catch {}
                    }}
                    style={{ cursor: 'pointer', marginBottom: '6px' }}
                    required 
                  />
                  {/* Suggestions rapides horaires */}
                  <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                    {['18:30', '19:00', '19:30', '20:00', '20:30', '21:00'].map(t => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setStartTime(t)}
                        style={{
                          padding: '2px 5px',
                          fontSize: '0.72rem',
                          borderRadius: '4px',
                          border: startTime === t ? '1px solid var(--primary-color)' : '1px solid var(--surface-border)',
                          background: startTime === t ? 'rgba(59, 130, 246, 0.25)' : 'var(--input-bg)',
                          color: startTime === t ? 'var(--primary-color)' : 'var(--text-secondary)',
                          cursor: 'pointer'
                        }}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label htmlFor="event-end-time-input">Heure de fin :</label>
                  <input 
                    type="time" 
                    id="event-end-time-input"
                    value={endTime} 
                    onChange={(e) => setEndTime(e.target.value)} 
                    onClick={(e) => {
                      try { (e.currentTarget as any).showPicker?.(); } catch {}
                    }}
                    onFocus={(e) => {
                      try { (e.currentTarget as any).showPicker?.(); } catch {}
                    }}
                    style={{ cursor: 'pointer', marginBottom: '6px' }}
                  />
                  {/* Suggestions rapides horaires fin */}
                  <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                    {['20:00', '20:30', '21:00', '21:30', '22:00', '22:30'].map(t => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setEndTime(t)}
                        style={{
                          padding: '2px 5px',
                          fontSize: '0.72rem',
                          borderRadius: '4px',
                          border: endTime === t ? '1px solid var(--primary-color)' : '1px solid var(--surface-border)',
                          background: endTime === t ? 'rgba(59, 130, 246, 0.25)' : 'var(--input-bg)',
                          color: endTime === t ? 'var(--primary-color)' : 'var(--text-secondary)',
                          cursor: 'pointer'
                        }}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div style={{ marginBottom: '12px' }}>
                <label htmlFor="event-effort-duration">Temps de sport / effort (min) :</label>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <input 
                    type="number" 
                    id="event-effort-duration"
                    value={effortDuration} 
                    onChange={(e) => setEffortDuration(e.target.value)} 
                    placeholder="Laisser vide = durée totale"
                    style={{ width: '100%', marginBottom: 0 }}
                  />
                  <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>minutes</span>
                </div>
              </div>

              {/* 6. Qui peut voir l'événement */}
              <div style={{ marginBottom: '12px' }}>
                <label htmlFor="event-visibility-select">Qui peut voir cet événement ? :</label>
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
                  style={{ width: '100%', padding: '8px', borderRadius: '6px', background: 'var(--input-bg)', border: '1px solid var(--surface-border)', color: 'var(--input-color)', fontSize: '0.9rem' }}
                >
                  {(user?.role === 'admin' || activeTab === 'club') && (
                    <option value="club">🏛️ Tout le club</option>
                  )}
                  {(myTeams.length > 0 ? myTeams : data.teams).map(t => (
                    <option key={t.id_equipe} value={`team_${t.id_equipe}`}>
                      🏃 {t.name}
                    </option>
                  ))}
                  <option value="coaches">🧢 Mes coachs</option>
                  <option value="me">🔒 Uniquement moi</option>
                  <option value="manual">👥 Sélection manuelle...</option>
                </select>
                <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', fontStyle: 'italic', margin: '4px 0 0 0', lineHeight: '1.3' }}>
                  💡 Les statistiques de cet événement ne seront comptabilisées que pour les personnes autorisées à le voir.
                </p>
              </div>

              {visibilityType === 'manual' && (
                <div style={{ marginBottom: '12px' }}>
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
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', padding: '10px', background: 'var(--list-bg)', borderRadius: '8px', border: '1px solid var(--surface-border)', maxHeight: '160px', overflowY: 'auto', marginBottom: '12px' }}>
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

              {/* 7. Lieu */}
              <div style={{ marginBottom: '12px' }}>
                <label htmlFor="event-lieu-input">Lieu (optionnel) :</label>
                <input 
                  type="text" 
                  id="event-lieu-input"
                  value={lieu} 
                  onChange={(e) => setLieu(e.target.value)} 
                  maxLength={100} 
                />
              </div>

              {formScope === 'club' && user?.role === 'admin' && (
                <div style={{ marginBottom: '12px' }}>
                  <label>Équipes conviées (optionnel) :</label>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', padding: '10px', background: 'var(--list-bg)', borderRadius: '8px', border: '1px solid var(--surface-border)', maxHeight: '120px', overflowY: 'auto', marginBottom: '12px' }}>
                    {data.teams.map(team => {
                      const isChecked = invitedTeamIds.includes(team.id_equipe);
                      return (
                        <label key={team.id_equipe} style={{ display: 'flex', alignItems: 'center', gap: '8px', margin: 0, cursor: 'pointer', color: 'var(--text-primary)', fontSize: '0.9rem' }}>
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
                            style={{ width: '16px', height: '16px', margin: 0 }}
                          />
                          {team.name}
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* 8. Commentaire */}
              <div style={{ marginBottom: '12px' }}>
                <label htmlFor="event-comment-textarea">Commentaire (programme / info) :</label>
                <textarea 
                  id="event-comment-textarea"
                  value={commentaire} 
                  onChange={(e) => setCommentaire(e.target.value)} 
                  rows={3}
                  placeholder="Insérer du texte ou des liens..."
                />
              </div>

              {/* 9. Lien vidéo */}
              <div style={{ marginBottom: '12px' }}>
                <label htmlFor="event-video-link-input">Lien vidéo (optionnel) :</label>
                <input 
                  type="url" 
                  id="event-video-link-input"
                  value={videoLink} 
                  onChange={(e) => setVideoLink(e.target.value)} 
                  placeholder="https://example.com/video"
                />
              </div>

              {/* Options secondaires */}
              <div style={{ marginBottom: '12px' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', margin: 0 }}>
                  <input 
                    type="checkbox"
                    checked={allowTeamGeneration}
                    onChange={(e) => setAllowTeamGeneration(e.target.checked)}
                    style={{ width: '16px', height: '16px', margin: 0 }}
                  />
                  <span>Permettre de générer des équipes</span>
                </label>
              </div>

              {/* 10. Récurrence */}
              {!editingEventId && (
                <>
                  <label htmlFor="event-recurrence-select">Récurrence :</label>
                  <select 
                    id="event-recurrence-select"
                    value={recurrence} 
                    onChange={(e) => setRecurrence(e.target.value)}
                  >
                    <option value="none">Aucune</option>
                    <option value="weekly">Chaque semaine</option>
                    <option value="biweekly">Toutes les 2 semaines</option>
                  </select>

                  {recurrence !== 'none' && (
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginTop: '8px' }}>
                      <div>
                        <label htmlFor="recurrence-count-input">Nb d'occurrences :</label>
                        <input 
                          type="number" 
                          id="recurrence-count-input"
                          value={recurrenceCount} 
                          onChange={(e) => handleRecurrenceCountChange(e.target.value)} 
                          min={1} 
                          max={52} 
                        />
                      </div>
                      <div>
                        <label htmlFor="recurrence-end-date-input">Date de fin :</label>
                        <input 
                          type="date" 
                          id="recurrence-end-date-input"
                          value={recurrenceEndDate} 
                          onChange={(e) => handleRecurrenceEndDateChange(e.target.value)} 
                        />
                      </div>
                    </div>
                  )}
                </>
              )}

              <div className="buttons-row" style={{ marginTop: '16px' }}>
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
