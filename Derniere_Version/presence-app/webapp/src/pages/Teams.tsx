import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useData } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, ArrowLeft, Search, X } from 'lucide-react';
import { getSeasonFromDate, getDurationMinutes, formatMinutes, parseLocalDate, getStartOfWeek, getWeekNumber, getEventTotalMinutes, isPastEvent } from '../utils/dateUtils';
import type { TeamData, TransversalGroup } from '../types';
import { getPlayerShortNamesMap } from '../utils/nameUtils';
import { TacticalHexagonView } from '../components/TacticalHexagonView';
import { OnlineBadge } from '../components/OnlineBadge';
import { TeamPrismNotebookModal, DashedCircleIcon } from '../components/TeamPrismNotebookModal';

export const Teams: React.FC<{ isActiveView?: boolean }> = ({ isActiveView = true }) => {
  const { data, addTeam, updateTeam, deleteTeam, updatePlayer } = useData();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const shortNamesMap = getPlayerShortNamesMap(data.players);
  
  const [selectedTeamId, setSelectedTeamId] = useState<string | null>(null);
  const [prismNotebookTeamId, setPrismNotebookTeamId] = useState<string | null>(null);
  const [prismTransversalGroup, setPrismTransversalGroup] = useState<TransversalGroup | null>(null);
  const [teamPlayerSort, setTeamPlayerSort] = useState<'alpha' | 'sportTime'>('alpha');
  const [range, setRange] = useState<'week' | 'month' | 'season'>('week');
  const [statsFilter, setStatsFilter] = useState<'club' | 'les2' | 'hors_club'>('les2');
  const [showFormModal, setShowFormModal] = useState(false);
  const [editingTeamId, setEditingTeamId] = useState<string | null>(null);
  const [selectedPlayerForPos, setSelectedPlayerForPos] = useState<string | null>(null);
  const [coachSearch, setCoachSearch] = useState('');
  const [playerSearch, setPlayerSearch] = useState('');
  const [showCoachSearch, setShowCoachSearch] = useState(false);
  const [showPlayerSearch, setShowPlayerSearch] = useState(false);
  const [showRapidTeamSearch, setShowRapidTeamSearch] = useState(false);
  const [rapidQuery, setRapidQuery] = useState('');
  const rapidInputRef = useRef<HTMLInputElement>(null);

  const selectRapidInput = () => {
    const doSelect = () => {
      if (rapidInputRef.current) {
        rapidInputRef.current.focus({ preventScroll: true });
        try {
          rapidInputRef.current.setSelectionRange(0, rapidInputRef.current.value.length);
          rapidInputRef.current.select();
        } catch {
          rapidInputRef.current.select();
        }
      }
    };
    doSelect();
    setTimeout(doSelect, 50);
    setTimeout(doSelect, 150);
  };
  
  // États du formulaire
  const [teamName, setTeamName] = useState('');
  const [teamPlayers, setTeamPlayers] = useState<string[]>([]); // Array of player IDs (3 digits)
  const [teamCoaches, setTeamCoaches] = useState<string[]>([]); // Array of player IDs (3 digits)
  const teamPlayersRef = useRef<string[]>([]);
  const teamCoachesRef = useRef<string[]>([]);

  useEffect(() => {
    teamPlayersRef.current = teamPlayers;
  }, [teamPlayers]);

  useEffect(() => {
    teamCoachesRef.current = teamCoaches;
  }, [teamCoaches]);

  // État du tooltip graphique
  const [hoveredBarKey, setHoveredBarKey] = useState<string | null>(null);
  const chartContainerRef = useRef<HTMLDivElement>(null);

  // Tri de l'équipe et ordre personnalisé
  const [teamSortOrder, setTeamSortOrder] = useState<'alpha' | 'players' | 'attendance' | 'sportTime' | 'investmentTime' | 'custom'>('alpha');
  const [customTeamOrder, setCustomTeamOrder] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('custom_team_order');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    localStorage.setItem('custom_team_order', JSON.stringify(customTeamOrder));
  }, [customTeamOrder]);

  // Synchronisation avec les query params (ex: ?id=teamId)
  useEffect(() => {
    const id = searchParams.get('id');
    if (id) {
      const exists = data.teams.some(t => t.id_equipe === id);
      if (exists) {
        setSelectedTeamId(id);
        return;
      }
    }
    setSelectedTeamId(null);
  }, [searchParams, data.teams]);

  const rootRef = useRef<HTMLDivElement>(null);

  // Scroll to top when becoming active
  useEffect(() => {
    if (isActiveView && rootRef.current) {
      const parent = rootRef.current.parentElement;
      if (parent) {
        parent.scrollTo({ top: 0 });
      }
    }
  }, [isActiveView]);

  const handleBack = () => {
    setSearchParams({});
    sessionStorage.removeItem('lastSelectedTeamId');
    setSelectedTeamId(null);
    window.dispatchEvent(new CustomEvent('tour-back-to-list'));
  };

  const handleSelectTeam = (id: string) => {
    setSearchParams({ id });
    sessionStorage.setItem('lastSelectedTeamId', id);
    setSelectedTeamId(id);
    window.dispatchEvent(new CustomEvent('tour-team-selected', { detail: { teamId: id } }));
  };

  const handleOpenCreate = () => {
    setEditingTeamId(null);
    setTeamName('');
    setTeamPlayers([]);
    setTeamCoaches([]);
    setCoachSearch('');
    setPlayerSearch('');
    setShowCoachSearch(false);
    setShowPlayerSearch(false);
    setShowFormModal(true);
  };

  const handleOpenEdit = (team: TeamData) => {
    setEditingTeamId(team.id_equipe);
    setTeamName(team.name);
    setTeamPlayers(team.players || []);
    setTeamCoaches(team.coaches || []);
    setCoachSearch('');
    setPlayerSearch('');
    setShowCoachSearch(false);
    setShowPlayerSearch(false);
    setShowFormModal(true);
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!teamName.trim()) return;

    const id_equipe = editingTeamId || 'tm_' + Date.now() + '_' + Math.floor(Math.random() * 100000);
    const newTeam: TeamData = {
      id_equipe,
      name: teamName.trim(),
      players: teamPlayers,
      coaches: teamCoaches
    };

    if (editingTeamId) {
      updateTeam(newTeam);
    } else {
      addTeam(newTeam);
    }

    setShowFormModal(false);
  };

  const autoSaveTeam = (updatedFields: Partial<TeamData>) => {
    if (!editingTeamId) return;
    const original = data.teams.find(t => t.id_equipe === editingTeamId);
    if (!original) return;
    updateTeam({
      ...original,
      ...updatedFields
    });
  };

  const handleDelete = () => {
    if (editingTeamId && window.confirm("Supprimer cette équipe ? Elle sera placée dans la corbeille.")) {
      deleteTeam(editingTeamId);
      setShowFormModal(false);
      handleBack();
    }
  };

  const handlePlayerCheckboxChange = (playerId: string, checked: boolean) => {
    let nextPlayers;
    if (checked) {
      nextPlayers = Array.from(new Set([...teamPlayersRef.current, playerId]));
    } else {
      nextPlayers = teamPlayersRef.current.filter(id => id !== playerId);
    }
    teamPlayersRef.current = nextPlayers;
    setTeamPlayers(nextPlayers);
    autoSaveTeam({ players: nextPlayers });
  };

  const handleCoachCheckboxChange = (playerId: string, checked: boolean) => {
    let nextCoaches;
    if (checked) {
      nextCoaches = Array.from(new Set([...teamCoachesRef.current, playerId]));
    } else {
      nextCoaches = teamCoachesRef.current.filter(id => id !== playerId);
    }
    teamCoachesRef.current = nextCoaches;
    setTeamCoaches(nextCoaches);
    autoSaveTeam({ coaches: nextCoaches });
  };

  const todayDateObj = new Date();
  const currentSeasonStr = `${todayDateObj.getFullYear()}-${String(todayDateObj.getMonth() + 1).padStart(2, '0')}-${String(todayDateObj.getDate()).padStart(2, '0')}`;
  const currentSeason = getSeasonFromDate(currentSeasonStr);

  const getTeamSeasonAttendance = (team: TeamData) => {
    const playerIds = Array.from(new Set([
      ...(team.players || []),
      ...(team.coaches || [])
    ])).filter(Boolean);
    let count = 0;
    data.events.forEach(ev => {
      if (ev.is_canceled === 1) return;
      if (isPastEvent(ev) && getSeasonFromDate(ev.date) === currentSeason) {
        playerIds.forEach(pid => {
          if (ev.joueursPresents?.includes(pid)) {
            count++;
          }
        });
      }
    });
    return count;
  };

  const getTeamSeasonSportTime = (team: TeamData) => {
    const playerIds = Array.from(new Set([
      ...(team.players || []),
      ...(team.coaches || [])
    ])).filter(Boolean);
    
    let totalMins = 0;
    data.events.forEach(ev => {
      if (ev.is_canceled === 1) return;
      if (isPastEvent(ev) && getSeasonFromDate(ev.date) === currentSeason) {
        playerIds.forEach(pid => {
          if (ev.joueursPresents?.includes(pid)) {
            const totalMinsEvent = getEventTotalMinutes(ev);
            const isMatchBased = ev.type === 'Tournois' || ev.type === 'championnat';
            let sportMins = ev.effortDuration !== undefined && ev.effortDuration !== null ? ev.effortDuration : totalMinsEvent;
            if (isMatchBased && (ev.effortDuration === undefined || ev.effortDuration === null)) {
              const evMatchs = data.matchs.filter(m => m.event_id === ev.id && m.is_deleted !== 1);
              sportMins = evMatchs.reduce((sum, m) => sum + (m.halfTimeDuration * 2) + m.pauseDuration, 0);
            }
            const departureTime = ev.departAnticipe?.[pid];
            const missedMins = departureTime ? getDurationMinutes(departureTime, ev.endTime) : 0;
            const lateMins = ev.retard?.[pid] || 0;
            const totalAbsenceMins = missedMins + lateMins;
            const isNotPlaying = ev.joueursNonJoueurs?.includes(pid);
            if (!isNotPlaying) {
              totalMins += Math.max(0, sportMins - totalAbsenceMins);
            }
          }
        });
      }
    });
    return totalMins;
  };

  const getTeamSeasonInvestmentTime = (team: TeamData) => {
    const playerIds = Array.from(new Set([
      ...(team.players || []),
      ...(team.coaches || [])
    ])).filter(Boolean);
    let totalMins = 0;

    data.events.forEach(ev => {
      if (ev.is_canceled === 1) return;
      if (isPastEvent(ev) && getSeasonFromDate(ev.date) === currentSeason) {
        playerIds.forEach(pid => {
          if (ev.joueursPresents?.includes(pid)) {
            const totalMinsEvent = getEventTotalMinutes(ev);
            const departureTime = ev.departAnticipe?.[pid];
            const missedMins = departureTime ? getDurationMinutes(departureTime, ev.endTime) : 0;
            const lateMins = ev.retard?.[pid] || 0;
            const totalAbsenceMins = missedMins + lateMins;
            const actualPersonalMins = Math.max(0, totalMinsEvent - totalAbsenceMins);
            totalMins += actualPersonalMins;
          }
        });
      }
    });
    return totalMins;
  };

  // Statistiques cumulées de l'ensemble du club (somme de toutes les personnes)
  const clubSeasonStats = useMemo(() => {
    const clubPlayerIds = new Set(data.players.map(p => p.id));

    let totalSessions = 0;
    let totalSportMins = 0;
    let totalPersonalMins = 0;

    data.events.forEach(ev => {
      if (ev.is_canceled === 1) return;
      if (isPastEvent(ev) && getSeasonFromDate(ev.date) === currentSeason) {
        const totalMinsEvent = getEventTotalMinutes(ev);
        const isMatchBased = ev.type === 'Tournois' || ev.type === 'championnat';
        
        let baseSportMins = ev.effortDuration !== undefined && ev.effortDuration !== null 
          ? ev.effortDuration 
          : totalMinsEvent;

        if (isMatchBased && (ev.effortDuration === undefined || ev.effortDuration === null)) {
          const evMatchs = data.matchs.filter(m => m.event_id === ev.id && m.is_deleted !== 1);
          baseSportMins = evMatchs.reduce((sum, m) => sum + (m.halfTimeDuration * 2) + m.pauseDuration, 0);
        }

        (ev.joueursPresents || []).forEach(pid => {
          if (clubPlayerIds.has(pid)) {
            totalSessions++;

            const departureTime = ev.departAnticipe?.[pid];
            const missedMins = departureTime ? getDurationMinutes(departureTime, ev.endTime) : 0;
            const lateMins = ev.retard?.[pid] || 0;
            const totalAbsenceMins = missedMins + lateMins;

            const isNotPlaying = ev.joueursNonJoueurs?.includes(pid);
            const actualSportMins = isNotPlaying ? 0 : Math.max(0, baseSportMins - totalAbsenceMins);
            totalSportMins += actualSportMins;

            const actualPersonalMins = Math.max(0, totalMinsEvent - totalAbsenceMins);
            totalPersonalMins += actualPersonalMins;
          }
        });
      }
    });

    return {
      sessions: totalSessions,
      sportMins: totalSportMins,
      personalMins: totalPersonalMins
    };
  }, [data.events, data.players, data.matchs, currentSeason]);

  const moveTeam = (teamId: string, direction: 'up' | 'down', currentList: TeamData[]) => {
    const orderedIds = currentList.map(t => t.id_equipe);
    const index = orderedIds.indexOf(teamId);
    if (index === -1) return;
    
    if (direction === 'up' && index > 0) {
      const temp = orderedIds[index];
      orderedIds[index] = orderedIds[index - 1];
      orderedIds[index - 1] = temp;
    } else if (direction === 'down' && index < orderedIds.length - 1) {
      const temp = orderedIds[index];
      orderedIds[index] = orderedIds[index + 1];
      orderedIds[index + 1] = temp;
    }
    setCustomTeamOrder(orderedIds);
  };

  const myPrimaryClubId = useMemo(() => {
    const me = data.players.find(p => p.id === user?.playerId);
    return me?.primaryClubId || 'club_lagny';
  }, [data.players, user?.playerId]);

  const myTransversalGroups = useMemo(() => {
    const myPid = user?.playerId || '';
    return (data.transversalGroups || []).filter(g => g.members.some(m => m.playerId === myPid));
  }, [data.transversalGroups, user?.playerId]);

  // Liste des équipes de MON club uniquement, triée selon l'option active
  const sortedTeams = data.teams
    .filter(t => (t.clubId || 'club_lagny') === myPrimaryClubId)
    .sort((a, b) => {
    if (teamSortOrder === 'alpha') {
      return a.name.localeCompare(b.name);
    } else if (teamSortOrder === 'players') {
      return (b.players?.length || 0) - (a.players?.length || 0);
    } else if (teamSortOrder === 'attendance') {
      return getTeamSeasonAttendance(b) - getTeamSeasonAttendance(a);
    } else if (teamSortOrder === 'sportTime') {
      return getTeamSeasonSportTime(b) - getTeamSeasonSportTime(a);
    } else if (teamSortOrder === 'investmentTime') {
      return getTeamSeasonInvestmentTime(b) - getTeamSeasonInvestmentTime(a);
    } else if (teamSortOrder === 'custom') {
      const indexA = customTeamOrder.indexOf(a.id_equipe);
      const indexB = customTeamOrder.indexOf(b.id_equipe);
      if (indexA === -1 && indexB === -1) return a.name.localeCompare(b.name);
      if (indexA === -1) return 1;
      if (indexB === -1) return -1;
      return indexA - indexB;
    }
    return 0;
  });
  
  // Si une équipe est sélectionnée, on calcule ses stats
  const activeTeam = data.teams.find(t => t.id_equipe === selectedTeamId);
  
  // Range statistics (cumulative for all players in team)
  let presencesRange = 0;
  let sportClubRange = 0;
  let sportPersoRange = 0;
  let retardRange = 0;
  let personalRange = 0;
  let togetherRange = 0; // Nombre d'événements où tous les joueurs présents de l'équipe club ont joué ensemble
  const playerSportMinsInRange: Record<string, number> = {};


  
  const playerIdsInActiveTeam = activeTeam
    ? Array.from(new Set([
        ...(activeTeam.players || []),
        ...(activeTeam.coaches || [])
      ])).filter(Boolean)
    : [];

  // Initialize dynamic chart bars
  interface ChartBar {
    key: string;
    label: string;
    count: number;
    mins: number;
  }
  const chartBars: ChartBar[] = [];

  let filterStartDateStr = '';
  const today = new Date();
  const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

  if (activeTeam) {
    // Calculer la date de début pour le filtrage des 5 vignettes
    if (range === 'week') {
      const d = new Date(today);
      d.setDate(d.getDate() - 7);
      filterStartDateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    } else if (range === 'month') {
      const d = new Date(today);
      d.setDate(d.getDate() - 30);
      filterStartDateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    } else if (range === 'season') {
      const currentSeason = getSeasonFromDate(todayStr);
      const startYear = parseInt(currentSeason.split('-')[0], 10);
      filterStartDateStr = `${startYear}-09-01`;
    }

    // Find the first event date to establish the start of history
    const sortedEventDates = data.events
      .map(ev => ev.date)
      .filter(d => d && d <= todayStr)
      .sort();
    const firstDateStr = sortedEventDates[0] || todayStr;

    // Generate dynamic chart bars in reverse-chronological order based on scale
    if (range === 'week') {
      let currentMonday = getStartOfWeek(parseLocalDate(todayStr));
      const limitMonday = getStartOfWeek(parseLocalDate(firstDateStr));
      if (!isNaN(currentMonday.getTime()) && !isNaN(limitMonday.getTime())) {
        let safety = 0;
        while (currentMonday >= limitMonday && safety < 1000) {
          safety++;
          const y = currentMonday.getFullYear();
          const m = String(currentMonday.getMonth() + 1).padStart(2, '0');
          const d = String(currentMonday.getDate()).padStart(2, '0');
          const key = `${y}-${m}-${d}`;
          const weekNum = getWeekNumber(currentMonday);
          const label = `Sem. ${weekNum} (${String(y).slice(-2)})`;
          chartBars.push({ key, label, count: 0, mins: 0 });
          currentMonday.setDate(currentMonday.getDate() - 7);
        }
      }
    } else if (range === 'month') {
      let currentMonthDate = new Date(parseLocalDate(todayStr).getFullYear(), parseLocalDate(todayStr).getMonth(), 1);
      const limitMonthDate = new Date(parseLocalDate(firstDateStr).getFullYear(), parseLocalDate(firstDateStr).getMonth(), 1);
      if (!isNaN(currentMonthDate.getTime()) && !isNaN(limitMonthDate.getTime())) {
        let safety = 0;
        while (currentMonthDate >= limitMonthDate && safety < 500) {
          safety++;
          const y = currentMonthDate.getFullYear();
          const m = currentMonthDate.getMonth();
          const key = `${y}-${String(m + 1).padStart(2, '0')}`;
          const monthNames = ['Janv', 'Fév', 'Mars', 'Avr', 'Mai', 'Juin', 'Juil', 'Août', 'Sept', 'Oct', 'Nov', 'Déc'];
          const label = `${monthNames[m]} ${String(y).slice(-2)}`;
          chartBars.push({ key, label, count: 0, mins: 0 });
          currentMonthDate.setMonth(currentMonthDate.getMonth() - 1);
        }
      }
    } else if (range === 'season') {
      const currentSeason = getSeasonFromDate(todayStr);
      const firstSeason = getSeasonFromDate(firstDateStr);
      if (currentSeason && firstSeason) {
        const [startYearCurrent] = currentSeason.split('-').map(Number);
        const [startYearFirst] = firstSeason.split('-').map(Number);
        if (!isNaN(startYearCurrent) && !isNaN(startYearFirst)) {
          for (let y = startYearCurrent; y >= startYearFirst; y--) {
            const seasonKey = `${y}-${y + 1}`;
            chartBars.push({ key: seasonKey, label: seasonKey, count: 0, mins: 0 });
          }
        }
      }
    }

    data.events.forEach(ev => {
      if (!ev.date || !isPastEvent(ev) || ev.is_canceled === 1) return;

      const visibility = ev.visibilityType || 'club';
      const isClubEvent = (ev.scope === 'club' || !ev.scope) && (visibility === 'club');
      const isTeamEvent = (ev.scope === 'team') || (visibility === 'team' || visibility === 'coaches');
      const isIndividualEvent = (visibility === 'me' || visibility === 'manual');

      let matchesFilter = false;
      if (statsFilter === 'club') {
        matchesFilter = isClubEvent;
      } else if (statsFilter === 'hors_club') {
        matchesFilter = isTeamEvent || isIndividualEvent;
      } else if (statsFilter === 'les2') {
        matchesFilter = isClubEvent || isTeamEvent || isIndividualEvent;
      }

      if (!matchesFilter) return;

      const evDate = parseLocalDate(ev.date);
      if (isNaN(evDate.getTime())) return;

      // --- Calcul stat "Entraînés ensemble" (filtré par période) ---
      if (
        ev.date >= filterStartDateStr &&
        ev.trainingTeams &&
        ev.trainingTeams.length > 0
      ) {
        // Joueurs de l'équipe club (joueurs et coachs) qui étaient présents ET jouaient
        const clubPlayersPresent = playerIdsInActiveTeam.filter(
          pid =>
            (ev.joueursPresents || []).includes(pid) &&
            !(ev.joueursNonJoueurs || []).includes(pid)
        );
        if (clubPlayersPresent.length > 0) {
          // Normaliser trainingTeams (peut contenir des strings ou des objets {id, position})
          const normalizedGroups: string[][] = (ev.trainingTeams as any[]).map(group =>
            group.map((item: any) => (typeof item === 'string' ? item : item.id))
          );
          // Vérifier si TOUS les joueurs présents sont dans le MÊME groupe
          const foundGroupIndex = normalizedGroups.findIndex(group =>
            clubPlayersPresent.every(pid => group.includes(pid))
          );
          if (foundGroupIndex !== -1) {
            togetherRange++;
          }
        }
      }

      // Sommer le temps pour chaque joueur présent de l'équipe
      playerIdsInActiveTeam.forEach(pid => {
        if (ev.joueursPresents?.includes(pid)) {


          // Calculer les durées de cet événement
          const totalMins = getEventTotalMinutes(ev);
          const isMatchBased = ev.type === 'Tournois' || ev.type === 'championnat';
          
          let sportMins = ev.effortDuration !== undefined && ev.effortDuration !== null ? ev.effortDuration : totalMins;

          if (isMatchBased && (ev.effortDuration === undefined || ev.effortDuration === null)) {
            // Sommer les durées de matchs réels
            const evMatchs = data.matchs.filter(m => m.event_id === ev.id && m.is_deleted !== 1);
            sportMins = evMatchs.reduce((sum, m) => sum + (m.halfTimeDuration * 2) + m.pauseDuration, 0);
          }

          const departureTime = ev.departAnticipe?.[pid];
          const missedMins = departureTime ? getDurationMinutes(departureTime, ev.endTime) : 0;
          const retardMins = ev.retard?.[pid] || 0;
          const totalAbsenceMins = missedMins + retardMins;
          const isTeamScope = ev.scope === 'team';
          const teamClubId = activeTeam.clubId || 'club_lagny';
          const isOtherClubEvent = Boolean(ev.clubId && ev.clubId !== teamClubId);
          
          const isNotPlaying = ev.joueursNonJoueurs?.includes(pid);
          const adjustedSportMins = isNotPlaying ? 0 : Math.max(0, sportMins - totalAbsenceMins);
          const adjustedPersonalMins = Math.max(0, totalMins - totalAbsenceMins);

          // 1. Accumulate statistics ONLY if within the selected period range
          if (ev.date >= filterStartDateStr) {
            presencesRange++;
            personalRange += adjustedPersonalMins;
            playerSportMinsInRange[pid] = (playerSportMinsInRange[pid] || 0) + adjustedSportMins;
            if (isTeamScope || isOtherClubEvent) {
              sportPersoRange += adjustedSportMins;
            } else {
              sportClubRange += adjustedSportMins;
            }
            retardRange += retardMins;
          }

          // 2. Accumulate chart bars depending on the range scale
          if (range === 'week') {
            const evMonday = getStartOfWeek(evDate);
            const y = evMonday.getFullYear();
            const m = String(evMonday.getMonth() + 1).padStart(2, '0');
            const d = String(evMonday.getDate()).padStart(2, '0');
            const keyVal = `${y}-${m}-${d}`;
            const bar = chartBars.find(b => b.key === keyVal);
            if (bar) {
              bar.count++;
              bar.mins += adjustedSportMins;
            }
          } else if (range === 'month') {
            const keyVal = `${evDate.getFullYear()}-${String(evDate.getMonth() + 1).padStart(2, '0')}`;
            const bar = chartBars.find(b => b.key === keyVal);
            if (bar) {
              bar.count++;
              bar.mins += adjustedSportMins;
            }
          } else if (range === 'season') {
            const keyVal = getSeasonFromDate(ev.date);
            const bar = chartBars.find(b => b.key === keyVal);
            if (bar) {
              bar.count++;
              bar.mins += adjustedSportMins;
            }
          }
        }
      });
    });
  }



  const handlePositionClick = (pos: string) => {
    if (!selectedPlayerForPos || !activeTeam) return;
    const player = data.players.find(p => p.id === selectedPlayerForPos);
    if (!player) return;
    
    const currentPositions = player.postes_competition_par_equipe || {};
    const updatedPositions = { ...currentPositions, [activeTeam.id_equipe]: pos };
    
    updatePlayer({ ...player, postes_competition_par_equipe: updatedPositions });
    setSelectedPlayerForPos(null);
  };

  let teamPositionsMap: Record<string, string> = {};
  if (activeTeam) {
    (activeTeam.players || []).forEach(pid => {
      const p = data.players.find(pl => pl.id === pid);
      if (p) {
        teamPositionsMap[pid] = p.postes_competition_par_equipe?.[activeTeam.id_equipe] || 'Unknown';
      }
    });
  }

  return (
    <div className="tab active" ref={rootRef}>
      <div style={{ display: 'flex', alignItems: 'center', marginBottom: '16px' }}>
        <h2 style={{ margin: 0 }}>Équipes</h2>
        <OnlineBadge />
      </div>

      {activeTeam ? (
        // --- VUE DÉTAILLÉE ---
        <div className="event-card active-detail">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexWrap: 'wrap', gap: '8px' }}>
            <button 
              onClick={handleBack} 
              style={{ 
                display: 'flex', 
                alignItems: 'center', 
                gap: '8px', 
                margin: 0, 
                padding: '8px 16px',
                fontSize: '0.85rem',
                fontWeight: 600,
                borderRadius: '8px',
                background: 'var(--list-bg)', 
                color: 'var(--text-primary)', 
                border: '1px solid var(--surface-border)',
                cursor: 'pointer'
              }}
            >
              <ArrowLeft size={16} /> Retour
            </button>
            {user && (
              <button 
                onClick={() => handleOpenEdit(activeTeam)} 
                className="btn-primary"
                style={{ margin: 0, padding: '8px 16px', fontSize: '0.85rem' }}
              >
                Modifier l'équipe
              </button>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '16px' }}>
            <h3 style={{ fontSize: '1.5rem', margin: 0 }}>{activeTeam.name}</h3>
            <button
              type="button"
              onClick={() => setPrismNotebookTeamId(activeTeam.id_equipe)}
              title={`Ouvrir le carnet d'entraînement 3D de ${activeTeam.name}`}
              style={{
                width: '36px',
                height: '36px',
                borderRadius: '10px',
                background: 'rgba(59, 130, 246, 0.14)',
                border: '1px solid rgba(59, 130, 246, 0.38)',
                color: '#60a5fa',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                padding: 0,
                margin: 0,
                transition: 'transform 0.15s, background 0.15s'
              }}
            >
              <DashedCircleIcon size={20} />
            </button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '20px', marginBottom: '16px', alignItems: 'start' }}>
            <div style={{ flex: 1 }}>
              <strong>Coachs affectés :</strong>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '8px' }}>
                {activeTeam.coaches && activeTeam.coaches.length > 0 ? (
                  activeTeam.coaches.map(cid => {


                    const c = data.players.find(pl => pl.id === cid);
                    if (!c) return null;
                    return (
                      <span 
                        key={cid} 
                        onClick={user ? () => navigate(`/players?id=${cid}`) : undefined}
                        className="badge"
                        style={{ cursor: user ? 'pointer' : 'default', textDecoration: user ? 'underline' : 'none', background: 'rgba(139, 92, 246, 0.15)', color: '#a78bfa' }}
                      >
                        {shortNamesMap[cid] || `${c.firstName} ${c.lastName || ''}`}
                      </span>
                    );
                  })
                ) : (
                  <span className="text-secondary" style={{ fontSize: '0.9rem' }}>Aucun coach affecté.</span>
                )}
              </div>
            </div>

            <div style={{ flex: 2, minWidth: '300px' }}>
              <strong>Postes de l'équipe :</strong>
              <div style={{ marginTop: '8px', borderRadius: '12px', overflow: 'hidden' }}>
                <TacticalHexagonView 
                  group={activeTeam.players || []}
                  trainingPositions={teamPositionsMap}
                  data={data}
                  guestPlayers={[]}
                  departAnticipes={{}}
                  isActuallyEarlyDeparture={() => false}
                  color={{ header: '#3b82f6' }}
                  selectedSwapPlayerId={selectedPlayerForPos}
                  swappingPlayerIds={[]}
                  userRole={user?.role}
                  onPlayerClick={(pid) => setSelectedPlayerForPos(selectedPlayerForPos === pid ? null : pid)}
                  onPositionClick={handlePositionClick}
                  shortNamesMap={shortNamesMap}
                />
              </div>
            </div>

            <div style={{ flex: 1 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                <strong>Joueurs affectés :</strong>
                <div style={{ display: 'inline-flex', background: 'var(--list-bg)', padding: '2px', borderRadius: '7px', border: '1px solid var(--surface-border)', gap: '2px' }}>
                  <button
                    type="button"
                    onClick={() => setTeamPlayerSort('alpha')}
                    style={{
                      padding: '4px 8px',
                      borderRadius: '5px',
                      fontSize: '0.74rem',
                      fontWeight: 600,
                      border: 'none',
                      cursor: 'pointer',
                      background: teamPlayerSort === 'alpha' ? 'var(--primary-color)' : 'transparent',
                      color: teamPlayerSort === 'alpha' ? '#fff' : 'var(--text-secondary)',
                      margin: 0
                    }}
                  >
                    A–Z
                  </button>
                  <button
                    type="button"
                    onClick={() => setTeamPlayerSort('sportTime')}
                    style={{
                      padding: '4px 8px',
                      borderRadius: '5px',
                      fontSize: '0.74rem',
                      fontWeight: 600,
                      border: 'none',
                      cursor: 'pointer',
                      background: teamPlayerSort === 'sportTime' ? '#10b981' : 'transparent',
                      color: teamPlayerSort === 'sportTime' ? '#06281e' : 'var(--text-secondary)',
                      margin: 0
                    }}
                  >
                    ⏳ Temps d'effort
                  </button>
                </div>
              </div>
              <div
                id="team-players-list"
                style={
                  teamPlayerSort === 'sportTime'
                    ? { display: 'flex', flexDirection: 'column', gap: '6px', marginTop: '8px' }
                    : { display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '8px' }
                }
              >
                {activeTeam.players && activeTeam.players.length > 0 ? (
                  [...activeTeam.players]
                    .sort((aId, bId) => {
                      if (teamPlayerSort === 'sportTime') {
                        const diff = (playerSportMinsInRange[bId] || 0) - (playerSportMinsInRange[aId] || 0);
                        if (diff !== 0) return diff;
                      }
                      const pa = data.players.find(pl => pl.id === aId);
                      const pb = data.players.find(pl => pl.id === bId);
                      return (pa?.firstName || '').localeCompare(pb?.firstName || '', 'fr');
                    })
                    .map((pid, idx) => {
                      const p = data.players.find(pl => pl.id === pid);
                      if (!p) return null;
                      const mins = playerSportMinsInRange[pid] || 0;
                      if (teamPlayerSort === 'sportTime') {
                        return (
                          <div
                            key={pid}
                            onClick={user ? () => {
                              window.dispatchEvent(new CustomEvent('tour-player-selected', { detail: { playerId: pid } }));
                              navigate(`/players?id=${pid}&from=${activeTeam.id_equipe}`);
                            } : undefined}
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              padding: '7px 10px',
                              borderRadius: '8px',
                              background: 'var(--list-bg)',
                              border: '1px solid var(--surface-border)',
                              cursor: user ? 'pointer' : 'default'
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                              <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)', minWidth: '22px' }}>
                                #{idx + 1}
                              </span>
                              <span style={{ fontWeight: 600, color: '#60a5fa', textDecoration: user ? 'underline' : 'none', fontSize: '0.88rem' }}>
                                {shortNamesMap[pid] || `${p.firstName} ${p.lastName || ''}`}
                              </span>
                            </div>
                            <span style={{ fontSize: '0.84rem', fontWeight: 700, color: mins > 0 ? '#10b981' : 'var(--text-secondary)' }}>
                              ⏳ {formatMinutes(mins)}
                            </span>
                          </div>
                        );
                      }
                      return (
                        <span 
                          key={pid} 
                          onClick={user ? () => {
                            window.dispatchEvent(new CustomEvent('tour-player-selected', { detail: { playerId: pid } }));
                            navigate(`/players?id=${pid}&from=${activeTeam.id_equipe}`);
                          } : undefined}
                          className="badge team-player-badge"
                          style={{ cursor: user ? 'pointer' : 'default', textDecoration: user ? 'underline' : 'none', background: 'rgba(59, 130, 246, 0.15)', color: '#60a5fa' }}
                        >
                          {shortNamesMap[pid] || `${p.firstName} ${p.lastName || ''}`}
                        </span>
                      );
                    })
                ) : (
                  <span className="text-secondary" style={{ fontSize: '0.9rem' }}>Aucun joueur dans cette équipe.</span>
                )}
              </div>
            </div>
          </div>

          {/* Sélecteur de période pour les statistiques */}
          <div id="team-stats-period-selector" style={{ 
            display: 'inline-flex', 
            background: 'var(--list-bg)', 
            padding: '4px', 
            borderRadius: '8px', 
            border: '1px solid var(--surface-border)',
            marginTop: '24px',
            marginBottom: '16px',
            gap: '2px'
          }}>
            {(['week', 'month', 'season'] as const).map((r) => {
              const label = r === 'week' ? 'Semaine' : r === 'month' ? 'Mois' : 'Saison';
              return (
                <button
                  key={r}
                  type="button"
                  onClick={() => {
                    setRange(r);
                    window.dispatchEvent(new CustomEvent('tour-stats-filter-changed', { detail: { range: r } }));
                  }}
                  style={{
                    background: range === r ? 'var(--primary-color)' : 'transparent',
                    color: 'var(--text-primary)',
                    border: 'none',
                    padding: '6px 12px',
                    borderRadius: '6px',
                    cursor: 'pointer',
                    fontSize: '0.85rem',
                    fontWeight: '600',
                    transition: 'all 0.2s ease',
                    margin: 0
                  }}
                >
                  {label}
                </button>
              );
            })}
          </div>

          {/* Sélecteur de filtre d'activité : Club / Les 2 / Hors créneaux club */}
          <div style={{ marginBottom: '16px' }}>
            <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', display: 'block', marginBottom: '6px' }}>
              Filtre d'activité :
            </span>
            <div style={{ 
              display: 'inline-flex', 
              background: 'var(--list-bg)', 
              padding: '4px', 
              borderRadius: '8px', 
              border: '1px solid var(--surface-border)',
              flexWrap: 'wrap',
              gap: '2px'
            }}>
              {([
                { key: 'club', label: 'Club' },
                { key: 'les2', label: 'Les 2' },
                { key: 'hors_club', label: 'Hors créneaux club' }
              ] as const).map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setStatsFilter(item.key)}
                  style={{
                    background: statsFilter === item.key ? 'var(--primary-color)' : 'transparent',
                    color: 'var(--text-primary)',
                    border: 'none',
                    padding: '6px 12px',
                    borderRadius: '6px',
                    cursor: 'pointer',
                    fontSize: '0.82rem',
                    fontWeight: '600',
                    transition: 'all 0.2s ease',
                    margin: 0
                  }}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="stats-container" style={{ marginBottom: '24px' }}>
            <div className="stat-box">
              <div className="stat-value">{presencesRange}</div>
              <div className="stat-label">Présences cumulées</div>
            </div>
            <div className="stat-box">
              <div className="stat-value" style={{ fontSize: '1.25rem', paddingTop: '10px' }}>{formatMinutes(sportClubRange + sportPersoRange)}</div>
              <div className="stat-label">Sport total</div>
            </div>
            <div className="stat-box">
              <div className="stat-value" style={{ fontSize: '1.25rem', paddingTop: '10px' }}>{formatMinutes(sportPersoRange)}</div>
              <div className="stat-label">Sport perso</div>
            </div>
            <div className="stat-box">
              <div className="stat-value">{retardRange > 0 ? `${retardRange} min` : '0 min'}</div>
              <div className="stat-label">Retard accumulé</div>
            </div>
            <div className="stat-box">
              <div className="stat-value" style={{ fontSize: '1.25rem', paddingTop: '10px' }}>{formatMinutes(personalRange)}</div>
              <div className="stat-label">Investissement perso</div>
            </div>
            <div
              className="stat-box"
              title="Nombre d'événements où tous les joueurs présents de cette équipe club ont joué dans le même groupe d'entraînement (sur la période sélectionnée)"
              style={{ borderColor: 'rgba(139, 92, 246, 0.4)', background: 'rgba(139, 92, 246, 0.06)' }}
            >
              <div className="stat-value" style={{ color: '#c4b5fd' }}>{togetherRange}</div>
              <div className="stat-label">🛡️ Entraînés ensemble</div>
            </div>
          </div>
          {filterStartDateStr <= '2026-08-31' && todayStr >= '2025-09-01' && (
            <div style={{ fontSize: '0.85rem', fontStyle: 'italic', color: 'var(--text-secondary)', marginTop: '-8px', marginBottom: '24px', lineHeight: '1.4' }}>
              Les données pour la saison 2025-2026 ne sont pas fidèles, le site était encore en version beta. Normalement il sera prêt pour la saison 2026-2027.
            </div>
          )}

          {/* Graphique hebdomadaire/mensuel/saison SVG */}
          <div style={{ marginBottom: '24px' }}>
            <strong style={{ display: 'block', marginBottom: '12px' }}>
              {range === 'week' 
                ? 'Présences sportives par semaine (historique global) :' 
                : range === 'month' 
                  ? 'Présences sportives par mois (historique global) :' 
                  : 'Présences sportives par saison (historique global) :'}
            </strong>
            {chartBars.length === 0 ? (
              <p className="text-secondary" style={{ fontSize: '0.9rem' }}>Aucune donnée disponible.</p>
) : (
              <div 
                ref={chartContainerRef}
                style={{ width: '100%', background: 'var(--list-bg)', padding: '16px', borderRadius: '12px', border: '1px solid var(--surface-border)', position: 'relative' }}
              >
                {(() => {
                  const maxCount = Math.max(...chartBars.map(b => b.count), 1);
                  const H = 60; // Max bar height
                  return (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '16px 12px', width: '100%' }}>
                      {chartBars.map((bar) => {
                        const h = Math.round((bar.count / maxCount) * H);
                        const isHovered = hoveredBarKey === bar.key;
                        return (
                          <div 
                            key={bar.key}
                            onMouseEnter={() => setHoveredBarKey(bar.key)}
                            onMouseLeave={() => setHoveredBarKey(null)}
                            style={{ 
                              display: 'flex', 
                              flexDirection: 'column', 
                              alignItems: 'center', 
                              width: '48px', 
                              position: 'relative',
                              cursor: 'pointer'
                            }}
                          >
                            {/* Tooltip */}
                            {isHovered && (
                              <div 
                                style={{ 
                                  position: 'absolute', 
                                  bottom: '100%', 
                                  left: '50%', 
                                  transform: 'translateX(-50%) translateY(-8px)',
                                  background: 'var(--input-bg)',
                                  color: 'var(--text-primary)',
                                  border: '1px solid var(--primary-color)',
                                  boxShadow: '0 4px 12px rgba(0,0,0,0.5)',
                                  borderRadius: '8px',
                                  padding: '8px 12px',
                                  fontSize: '0.85rem',
                                  zIndex: 50,
                                  whiteSpace: 'nowrap',
                                  pointerEvents: 'none'
                                }}
                              >
                                <strong style={{ color: 'var(--text-primary)' }}>{bar.label}</strong><br />
                                <span style={{ color: '#94a3b8' }}>Présences cumulées :</span> <strong style={{ color: '#60a5fa' }}>{bar.count}</strong><br />
                                <span style={{ color: '#94a3b8' }}>Temps d'effort :</span> <strong style={{ color: '#10b981' }}>{formatMinutes(bar.mins)}</strong>
                              </div>
                            )}

                            {/* Bar Area */}
                            <div style={{ height: `${H}px`, display: 'flex', alignItems: 'end', width: '100%', justifyContent: 'center', background: 'var(--list-bg)', borderRadius: '4px', padding: '2px 0' }}>
                              <div 
                                style={{ 
                                  width: '28px', 
                                  height: `${Math.max(4, h)}px`, 
                                  background: 'var(--primary-color)', 
                                  borderRadius: '4px',
                                  transition: 'all 0.2s ease',
                                  opacity: isHovered ? 1 : 0.85,
                                  boxShadow: isHovered ? '0 0 10px var(--primary-color)' : 'none'
                                }}
                              />
                            </div>

                            {/* Label */}
                            <span 
                              style={{ 
                                fontSize: '0.75rem', 
                                color: 'var(--text-secondary)', 
                                marginTop: '6px', 
                                textAlign: 'center', 
                                whiteSpace: 'nowrap',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                width: '100%'
                              }}
                              title={bar.label}
                            >
                              {bar.label}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
              </div>
            )}
          </div>
        </div>
      ) : (
        // --- VUE LISTE ---
        <>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexWrap: 'wrap', gap: '8px' }}>
            <span style={{ fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
              Total : <b>{sortedTeams.length}</b> équipe{sortedTeams.length > 1 ? 's' : ''}
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <label htmlFor="list-team-sort" style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', margin: 0 }}>Trier par :</label>
              <select
                id="list-team-sort"
                value={teamSortOrder}
                onChange={(e) => setTeamSortOrder(e.target.value as 'alpha' | 'players' | 'attendance' | 'sportTime' | 'investmentTime' | 'custom')}
                style={{
                  padding: '6px 12px',
                  fontSize: '0.85rem',
                  borderRadius: '6px',
                  border: '1px solid var(--surface-border)',
                  background: 'var(--input-bg)',
                  color: 'var(--text-primary)'
                }}
              >
                <option value="alpha">Alphabétique</option>
                <option value="players">Nombre de joueurs</option>
                <option value="attendance">Assiduité (séances cum. saison)</option>
                <option value="sportTime">Temps d'effort total (saison)</option>
                <option value="investmentTime">Investissement perso (saison)</option>
                <option value="custom">Personnalisé</option>
              </select>
            </div>
          </div>

          {teamSortOrder === 'investmentTime' && (
            <div style={{
              fontStyle: 'italic',
              fontSize: '0.82rem',
              color: 'var(--text-secondary)',
              marginTop: '-6px',
              marginBottom: '14px',
              lineHeight: '1.4'
            }}>
              ℹ️ L'investissement personnel correspond à la durée totale de présence aux événements (le temps d'effort y est inclus, déduction faite des retards et départs anticipés).
            </div>
          )}

          <div className="checkbox-list">
            {sortedTeams.length === 0 ? (
              <p className="text-center text-secondary" style={{ padding: '20px' }}>Aucune équipe enregistrée.</p>
            ) : (
              sortedTeams.map(team => (
                <div 
                  key={team.id_equipe} 
                  className="checkbox-row justify-between items-center" 
                  style={{ cursor: 'pointer', padding: '10px 14px' }}
                  onClick={() => handleSelectTeam(team.id_equipe)}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    {teamSortOrder === 'custom' && (
                      <div style={{ display: 'flex', gap: '4px', marginRight: '8px' }} onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => moveTeam(team.id_equipe, 'up', sortedTeams)}
                          style={{ padding: '2px 6px', fontSize: '0.75rem', background: 'var(--list-bg)', color: 'var(--text-primary)', border: '1px solid var(--surface-border)', borderRadius: '4px' }}
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          onClick={() => moveTeam(team.id_equipe, 'down', sortedTeams)}
                          style={{ padding: '2px 6px', fontSize: '0.75rem', background: 'var(--list-bg)', color: 'var(--text-primary)', border: '1px solid var(--surface-border)', borderRadius: '4px' }}
                        >
                          ↓
                        </button>
                      </div>
                    )}
                    <label style={{ fontWeight: '600', color: 'var(--text-primary)', cursor: 'pointer', margin: 0 }}>{team.name}</label>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setPrismNotebookTeamId(team.id_equipe);
                      }}
                      title={`Carnet d'entraînement 3D — ${team.name}`}
                      style={{
                        width: '30px',
                        height: '30px',
                        borderRadius: '8px',
                        background: 'rgba(59, 130, 246, 0.13)',
                        border: '1px solid rgba(59, 130, 246, 0.35)',
                        color: '#60a5fa',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                        padding: 0,
                        margin: 0,
                        flexShrink: 0
                      }}
                    >
                      <DashedCircleIcon size={17} />
                    </button>
                  </div>
                  
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    {teamSortOrder === 'attendance' && (
                      <span style={{ fontSize: '0.85rem', color: 'var(--primary-color)' }}>
                        📅 {getTeamSeasonAttendance(team)} séance{getTeamSeasonAttendance(team) > 1 ? 's' : ''}
                      </span>
                    )}
                    {teamSortOrder === 'sportTime' && (
                      <span style={{ fontSize: '0.85rem', color: '#10b981' }}>
                        ⏳ {formatMinutes(getTeamSeasonSportTime(team))}
                      </span>
                    )}
                    {teamSortOrder === 'investmentTime' && (
                      <span style={{ fontSize: '0.85rem', color: '#60a5fa' }}>
                        ⏱️ {formatMinutes(getTeamSeasonInvestmentTime(team))}
                      </span>
                    )}
                    <span className="badge">
                      {team.players?.length || 0} joueur{team.players?.length > 1 ? 's' : ''}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Mes équipes transverses (ex : Équipe de France U24M) */}
          {myTransversalGroups.length > 0 && (
            <div style={{ marginTop: '20px' }}>
              <div style={{ fontSize: '0.82rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', color: '#f59e0b', marginBottom: '8px' }}>
                🌐 Mes équipes transverses
              </div>
              <div className="checkbox-list">
                {myTransversalGroups.map(grp => {
                  const playerCount = grp.members.filter(m => m.role === 'player').length;
                  const coachCount = grp.members.filter(m => m.role === 'coach').length;
                  return (
                    <div
                      key={grp.id}
                      className="checkbox-row justify-between items-center"
                      style={{ cursor: 'pointer', padding: '10px 14px', borderLeft: `3px solid ${grp.color || '#f59e0b'}` }}
                      onClick={() => setPrismTransversalGroup(grp)}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                        <label style={{ fontWeight: 700, color: 'var(--text-primary)', cursor: 'pointer', margin: 0 }}>
                          {grp.name}
                        </label>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setPrismTransversalGroup(grp);
                          }}
                          title={`Carnet d'entraînement — ${grp.name}`}
                          style={{
                            width: '30px',
                            height: '30px',
                            borderRadius: '8px',
                            background: 'rgba(245, 158, 11, 0.15)',
                            border: '1px solid rgba(245, 158, 11, 0.4)',
                            color: '#f59e0b',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            cursor: 'pointer',
                            padding: 0,
                            margin: 0,
                            flexShrink: 0
                          }}
                        >
                          <DashedCircleIcon size={17} />
                        </button>
                      </div>
                      <span className="badge" style={{ background: 'rgba(245, 158, 11, 0.15)', color: '#f59e0b' }}>
                        {playerCount} joueur{playerCount > 1 ? 's' : ''}{coachCount > 0 ? ` • ${coachCount} coach${coachCount > 1 ? 's' : ''}` : ''}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Encadré statistiques globales du club (somme de toutes les personnes) */}
          <div style={{
            marginTop: '24px',
            marginBottom: '16px',
            padding: '16px 18px',
            borderRadius: '14px',
            background: 'var(--card-bg)',
            border: '1px solid rgba(99, 102, 241, 0.3)',
            boxShadow: '0 4px 16px rgba(0, 0, 0, 0.15)'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px', flexWrap: 'wrap', gap: '8px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ fontSize: '1.25rem' }}>🏛️</span>
                <span style={{ fontWeight: 700, fontSize: '1rem', color: 'var(--text-primary)' }}>
                  Total du club (cette saison)
                </span>
              </div>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                Somme de toutes les personnes du club
              </span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <div style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '10px 14px',
                borderRadius: '10px',
                background: 'var(--surface-bg, rgba(255, 255, 255, 0.03))',
                border: '1px solid var(--surface-border)',
                flexWrap: 'wrap',
                gap: '6px'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <span style={{ fontSize: '1.1rem' }}>📅</span>
                  <span style={{ fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
                    Nb séances cette saison :
                  </span>
                </div>
                <strong style={{ fontSize: '1.05rem', color: 'var(--primary-color)' }}>
                  {clubSeasonStats.sessions} {clubSeasonStats.sessions > 1 ? 'séances' : 'séance'}
                </strong>
              </div>

              <div style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '10px 14px',
                borderRadius: '10px',
                background: 'var(--surface-bg, rgba(255, 255, 255, 0.03))',
                border: '1px solid var(--surface-border)',
                flexWrap: 'wrap',
                gap: '6px'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <span style={{ fontSize: '1.1rem' }}>⏱️</span>
                  <span style={{ fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
                    Temps d'investissement perso cette saison :
                  </span>
                </div>
                <strong style={{ fontSize: '1.05rem', color: '#60a5fa' }}>
                  {formatMinutes(clubSeasonStats.personalMins)}
                </strong>
              </div>

              <div style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '10px 14px',
                borderRadius: '10px',
                background: 'var(--surface-bg, rgba(255, 255, 255, 0.03))',
                border: '1px solid var(--surface-border)',
                flexWrap: 'wrap',
                gap: '6px'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <span style={{ fontSize: '1.1rem' }}>⏳</span>
                  <span style={{ fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
                    Temps d'effort cette saison :
                  </span>
                </div>
                <strong style={{ fontSize: '1.05rem', color: '#10b981' }}>
                  {formatMinutes(clubSeasonStats.sportMins)}
                </strong>
              </div>
            </div>
          </div>

          {user && (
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
        </>
      )}

      {/* Modale d'Ajout / Modification d'équipe */}
      {showFormModal && (
        <div className="modal" style={{ display: 'flex' }}>
          <div className="modal-backdrop" onClick={() => setShowFormModal(false)}></div>
          <div className="modal-content" style={{ maxWidth: '500px' }}>
            <h3>{editingTeamId ? "Modifier l'équipe" : "Nouvelle équipe"}</h3>
            
            <form onSubmit={handleFormSubmit}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <label htmlFor="team-name-input" style={{ margin: 0 }}>Appellation de l'équipe* :</label>
                <button
                  type="button"
                  onClick={() => setShowRapidTeamSearch(true)}
                  style={{
                    background: 'rgba(59, 130, 246, 0.18)',
                    border: '1px solid rgba(59, 130, 246, 0.4)',
                    color: '#60a5fa',
                    padding: '4px 10px',
                    borderRadius: '6px',
                    cursor: 'pointer',
                    fontSize: '0.8rem',
                    fontWeight: 600,
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px'
                  }}
                >
                  <Search size={13} /> Saisie rapide
                </button>
              </div>
              <input 
                type="text" 
                id="team-name-input"
                value={teamName} 
                onChange={(e) => setTeamName(e.target.value)} 
                onBlur={() => autoSaveTeam({ name: teamName.trim() })}
                maxLength={40}
                required 
              />

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', marginTop: '16px' }}>
                <label style={{ margin: 0 }}>Coachs affectés :</label>
                <button
                  type="button"
                  onClick={() => setShowCoachSearch(prev => !prev)}
                  style={{
                    background: showCoachSearch || coachSearch ? 'rgba(59, 130, 246, 0.25)' : 'rgba(59, 130, 246, 0.15)',
                    border: '1px solid rgba(59, 130, 246, 0.3)',
                    color: '#60a5fa',
                    padding: '4px 10px',
                    borderRadius: '6px',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    fontSize: '0.8rem',
                    transition: 'all 0.2s',
                    margin: 0
                  }}
                >
                  <Search size={13} /> Rechercher
                </button>
              </div>

              {(showCoachSearch || coachSearch) && (
                <div style={{ position: 'relative', marginBottom: '8px' }}>
                  <input
                    type="search"
                    autoFocus
                    placeholder="Rechercher un coach..."
                    value={coachSearch}
                    onChange={(e) => setCoachSearch(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '6px 28px 6px 10px',
                      borderRadius: '6px',
                      border: '1px solid var(--primary-color)',
                      background: 'var(--input-bg)',
                      color: 'var(--text-primary)',
                      fontSize: '0.85rem',
                      margin: 0
                    }}
                  />
                  {coachSearch && (
                    <button
                      type="button"
                      onClick={() => setCoachSearch('')}
                      style={{
                        position: 'absolute',
                        right: '6px',
                        top: '50%',
                        transform: 'translateY(-50%)',
                        background: 'none',
                        border: 'none',
                        color: 'var(--text-secondary)',
                        cursor: 'pointer',
                        padding: '2px',
                        display: 'flex',
                        alignItems: 'center'
                      }}
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>
              )}

              {data.players.length === 0 ? (
                <p className="text-secondary" style={{ fontSize: '0.9rem', marginBottom: '16px' }}>Aucun joueur enregistré.</p>
              ) : (
                <div className="checkbox-list" style={{ maxHeight: '120px', overflowY: 'auto', marginBottom: '16px' }}>
                  {data.players
                    .filter(p => {
                      if (!coachSearch.trim()) return true;
                      const q = coachSearch.toLowerCase().trim();
                      const name = `${p.firstName} ${p.lastName || ''} ${shortNamesMap[p.id] || ''}`.toLowerCase();
                      return name.includes(q);
                    })
                    .map(p => (
                      <div key={p.id} className="checkbox-row">
                        <input 
                          type="checkbox" 
                          id={`coach-select-${p.id}`}
                          checked={teamCoaches.includes(p.id)}
                          onChange={(e) => handleCoachCheckboxChange(p.id, e.target.checked)}
                        />
                        <label htmlFor={`coach-select-${p.id}`}>{shortNamesMap[p.id] || `${p.firstName} ${p.lastName || ''}`}</label>
                      </div>
                    ))}
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', marginTop: '16px' }}>
                <label style={{ margin: 0 }}>Joueurs affectés :</label>
                <button
                  type="button"
                  onClick={() => setShowPlayerSearch(prev => !prev)}
                  style={{
                    background: showPlayerSearch || playerSearch ? 'rgba(59, 130, 246, 0.25)' : 'rgba(59, 130, 246, 0.15)',
                    border: '1px solid rgba(59, 130, 246, 0.3)',
                    color: '#60a5fa',
                    padding: '4px 10px',
                    borderRadius: '6px',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    fontSize: '0.8rem',
                    transition: 'all 0.2s',
                    margin: 0
                  }}
                >
                  <Search size={13} /> Rechercher
                </button>
              </div>

              {(showPlayerSearch || playerSearch) && (
                <div style={{ position: 'relative', marginBottom: '8px' }}>
                  <input
                    type="search"
                    autoFocus
                    placeholder="Rechercher un joueur..."
                    value={playerSearch}
                    onChange={(e) => setPlayerSearch(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '6px 28px 6px 10px',
                      borderRadius: '6px',
                      border: '1px solid var(--primary-color)',
                      background: 'var(--input-bg)',
                      color: 'var(--text-primary)',
                      fontSize: '0.85rem',
                      margin: 0
                    }}
                  />
                  {playerSearch && (
                    <button
                      type="button"
                      onClick={() => setPlayerSearch('')}
                      style={{
                        position: 'absolute',
                        right: '6px',
                        top: '50%',
                        transform: 'translateY(-50%)',
                        background: 'none',
                        border: 'none',
                        color: 'var(--text-secondary)',
                        cursor: 'pointer',
                        padding: '2px',
                        display: 'flex',
                        alignItems: 'center'
                      }}
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>
              )}

              {data.players.length === 0 ? (
                <p className="text-secondary" style={{ fontSize: '0.9rem', marginBottom: '16px' }}>Aucun joueur enregistré.</p>
              ) : (
                <div className="checkbox-list" style={{ maxHeight: '180px', overflowY: 'auto' }}>
                  {data.players
                    .filter(p => {
                      if (!playerSearch.trim()) return true;
                      const q = playerSearch.toLowerCase().trim();
                      const name = `${p.firstName} ${p.lastName || ''} ${shortNamesMap[p.id] || ''}`.toLowerCase();
                      return name.includes(q);
                    })
                    .map(p => (
                      <div key={p.id} className="checkbox-row">
                        <input 
                          type="checkbox" 
                          id={`player-select-${p.id}`}
                          checked={teamPlayers.includes(p.id)}
                          onChange={(e) => handlePlayerCheckboxChange(p.id, e.target.checked)}
                        />
                        <label htmlFor={`player-select-${p.id}`}>{shortNamesMap[p.id] || `${p.firstName} ${p.lastName || ''}`}</label>
                      </div>
                    ))}
                </div>
              )}

              <div className="buttons-row">
                {editingTeamId && (
                  <button 
                    type="button" 
                    onClick={handleDelete} 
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

      {/* Saisie rapide composition d'équipe */}
      {showRapidTeamSearch && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          height: '100dvh',
          maxHeight: '100dvh',
          background: 'var(--modal-bg)',
          zIndex: 9999,
          display: 'flex',
          flexDirection: 'column',
          padding: '16px',
          paddingTop: 'calc(12px + env(safe-area-inset-top, 12px))'
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
            <h4 style={{ color: 'var(--text-primary)', fontSize: '1.05rem', margin: 0 }}>🔍 Saisie rapide des membres</h4>
            <button
              type="button"
              onClick={() => {
                setShowRapidTeamSearch(false);
                setRapidQuery('');
              }}
              style={{ background: 'transparent', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer', padding: '4px' }}
            >
              <X size={20} />
            </button>
          </div>

          <input
            ref={rapidInputRef}
            type="search"
            autoFocus
            placeholder="Rechercher un membre ou joueur..."
            value={rapidQuery}
            onChange={(e) => setRapidQuery(e.target.value)}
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

          <div className="checkbox-list" style={{ flex: 1, overflowY: 'auto', marginBottom: 0 }}>
            {data.players
              .filter(p => {
                if (!rapidQuery.trim()) return true;
                const q = rapidQuery.toLowerCase().trim();
                const name = `${p.firstName} ${p.lastName || ''} ${shortNamesMap[p.id] || ''}`.toLowerCase();
                return name.includes(q);
              })
              .sort((a, b) => a.firstName.localeCompare(b.firstName))
              .map(p => {
                const isPlayer = teamPlayers.includes(p.id);
                const isCoach = teamCoaches.includes(p.id);
                return (
                  <div key={p.id} className="checkbox-row" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 10px' }}>
                    <span style={{ fontWeight: 500, fontSize: '0.92rem', color: 'var(--text-primary)' }}>
                      {shortNamesMap[p.id] || `${p.firstName} ${p.lastName || ''}`}
                    </span>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button
                        type="button"
                        onClick={() => {
                          handleCoachCheckboxChange(p.id, !isCoach);
                          selectRapidInput();
                        }}
                        style={{
                          padding: '4px 10px',
                          borderRadius: '6px',
                          border: isCoach ? '1px solid #3b82f6' : '1px solid var(--surface-border)',
                          background: isCoach ? 'rgba(59, 130, 246, 0.25)' : 'var(--hover-bg)',
                          color: isCoach ? '#60a5fa' : 'var(--text-secondary)',
                          fontSize: '0.8rem',
                          fontWeight: isCoach ? 'bold' : 'normal',
                          cursor: 'pointer'
                        }}
                      >
                        {isCoach ? '✓ Coach' : '+ Coach'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          handlePlayerCheckboxChange(p.id, !isPlayer);
                          selectRapidInput();
                        }}
                        style={{
                          padding: '4px 10px',
                          borderRadius: '6px',
                          border: isPlayer ? '1px solid #10b981' : '1px solid var(--surface-border)',
                          background: isPlayer ? 'rgba(16, 185, 129, 0.25)' : 'var(--hover-bg)',
                          color: isPlayer ? '#34d399' : 'var(--text-secondary)',
                          fontSize: '0.8rem',
                          fontWeight: isPlayer ? 'bold' : 'normal',
                          cursor: 'pointer'
                        }}
                      >
                        {isPlayer ? '✓ Joueur' : '+ Joueur'}
                      </button>
                    </div>
                  </div>
                );
              })}
          </div>
        </div>
      )}
      {prismNotebookTeamId && (() => {
        const prismTeam = data.teams.find(t => t.id_equipe === prismNotebookTeamId);
        if (!prismTeam) return null;
        return (
          <TeamPrismNotebookModal
            team={prismTeam}
            onClose={() => setPrismNotebookTeamId(null)}
          />
        );
      })()}
      {prismTransversalGroup && (() => {
        const myPid = user?.playerId || '';
        const isViewerCoach = Boolean(user?.isSuperAdmin) || prismTransversalGroup.members.some(m => m.playerId === myPid && m.role === 'coach');
        const membersById: Record<string, { shareWithCoaches: boolean; shareWithPlayers: boolean; shareComments: boolean }> = {};
        prismTransversalGroup.members.forEach(m => {
          membersById[m.playerId] = {
            shareWithCoaches: m.shareWithCoaches,
            shareWithPlayers: m.shareWithPlayers,
            shareComments: m.shareComments
          };
        });
        const virtualTeam: TeamData = {
          id_equipe: prismTransversalGroup.id,
          name: prismTransversalGroup.name,
          players: prismTransversalGroup.members.filter(m => m.role === 'player').map(m => m.playerId),
          coaches: prismTransversalGroup.members.filter(m => m.role === 'coach').map(m => m.playerId)
        };
        return (
          <TeamPrismNotebookModal
            team={virtualTeam}
            groupPrivacy={{ isViewerCoach, membersById }}
            onClose={() => setPrismTransversalGroup(null)}
          />
        );
      })()}
    </div>
  );
};
