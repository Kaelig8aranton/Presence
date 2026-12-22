import React, { useState, useEffect, useRef } from 'react';
import { useData } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, ArrowLeft, Calendar, FileDown, Search, X } from 'lucide-react';
import { getSeasonFromDate, getDurationMinutes, formatMinutes, parseLocalDate, getStartOfWeek, getWeekNumber, getEventTotalMinutes, isPastEvent } from '../utils/dateUtils';
import { parseComment } from '../utils/commentUtils';
import type { PlayerPdfSessionRow } from '../utils/pdfExport';
import { PlayerPdfExportModal } from '../components/PlayerPdfExportModal';
import { formatNotebookDate } from '../components/TeamPrismNotebookModal';
import { PositionBufferManager } from '../components/PositionBufferManager';
import type { PlayerData } from '../types';
import { getPlayerShortNamesMap } from '../utils/nameUtils';
import { OnlineBadge } from '../components/OnlineBadge';

const API_URL = '/api';

export const Players: React.FC<{ isActiveView?: boolean }> = ({ isActiveView = true }) => {
  const { data, addPlayer, updatePlayer, deletePlayer } = useData();
  const { user, token } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const shortNamesMap = getPlayerShortNamesMap(data.players);

  // États de vue
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null);
  const [playerSearchQuery, setPlayerSearchQuery] = useState('');
  const [showFormModal, setShowFormModal] = useState(false);
  const [editingPlayerId, setEditingPlayerId] = useState<string | null>(null);
  const [range, setRange] = useState<'week' | 'month' | 'season'>('week');
  const [statsFilter, setStatsFilter] = useState<'club' | 'les2' | 'hors_club'>('les2');

  // États du formulaire
  const [playerFirstName, setPlayerFirstName] = useState('');
  const [playerLastName, setPlayerLastName] = useState('');
  const [playerDob, setPlayerDob] = useState('');
  const [playerPhone, setPlayerPhone] = useState('');
  const [playerEmail, setPlayerEmail] = useState('');
  const [playerTeams, setPlayerTeams] = useState<string[]>([]); // Array of team names
  const [playerArbitre, setPlayerArbitre] = useState<'0' | 'AN1' | 'AN2' | 'AN3'>('0');
  const [playerBonnet, setPlayerBonnet] = useState('');
  const [playerLevel, setPlayerLevel] = useState('');
  const [playerPostesCompetition, setPlayerPostesCompetition] = useState<string[]>([]);
  const [playerPostesSouhaites, setPlayerPostesSouhaites] = useState<string[]>([]);

  const [sortOrder, setSortOrder] = useState<'alpha' | 'attendance' | 'sportTime' | 'personalTime' | 'bonnet' | 'team' | 'postes'>('alpha');
  const [previousSortOrder, setPreviousSortOrder] = useState<'alpha' | 'attendance' | 'sportTime' | 'personalTime' | 'bonnet' | 'team'>('alpha');
  const [swappingPlayerId, setSwappingPlayerId] = useState<string | null>(null);
  const [generatingTokenForPlayerId, setGeneratingTokenForPlayerId] = useState<string | null>(null);
  const [pdfModalData, setPdfModalData] = useState<{
    playerFirstName: string;
    playerLastName?: string;
    teamName?: string;
    sessions: PlayerPdfSessionRow[];
  } | null>(null);

  const formatPhoneForWhatsApp = (phone: string): string => {
    let cleaned = (phone || '').replace(/[^0-9+]/g, '');
    if (cleaned.startsWith('+')) {
      cleaned = cleaned.substring(1);
    } else if (cleaned.startsWith('00')) {
      cleaned = cleaned.substring(2);
    } else if (cleaned.startsWith('0') && cleaned.length === 10) {
      cleaned = '33' + cleaned.substring(1);
    }
    return cleaned;
  };

  const isMobileDevice = () => /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);

  const handleSendLoginTokenWhatsApp = async (player: PlayerData) => {
    if (!token) return;
    setGeneratingTokenForPlayerId(player.id);
    try {
      const res = await fetch(`${API_URL}/players/${player.id}/generate-login-token`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });
      const resData = await res.json();
      if (!res.ok) throw new Error(resData.error || 'Erreur lors de la génération du lien');

      const loginUrl = `${window.location.origin}/?token=${resData.token}`;
      const message = `Bonjour ${player.firstName}, voici ton lien d'accès sécurisé pour te connecter à ton compte Présence Hockey :\n${loginUrl}\nCe lien te permettra de te connecter directement et de définir ton mot de passe. (Lien sécurisé à usage unique)`;

      // Nettoyer le numéro de téléphone pour WhatsApp
      const cleanPhone = formatPhoneForWhatsApp(player.phone || '');

      // Copier dans le presse-papier
      if (navigator.clipboard) {
        try { await navigator.clipboard.writeText(message); } catch(e) {}
      }

      const isMobile = isMobileDevice();
      const encodedMsg = encodeURIComponent(message);
      let whatsappUrl = '';
      if (isMobile) {
        whatsappUrl = cleanPhone ? `https://wa.me/${cleanPhone}?text=${encodedMsg}` : `https://api.whatsapp.com/send?text=${encodedMsg}`;
      } else {
        whatsappUrl = cleanPhone ? `https://web.whatsapp.com/send?phone=${cleanPhone}&text=${encodedMsg}` : `https://web.whatsapp.com/send?text=${encodedMsg}`;
      }

      const win = window.open(whatsappUrl, '_blank');
      if (!win) window.location.href = whatsappUrl;

      if (cleanPhone) {
        alert(`Lien sécurisé généré avec succès pour ${player.firstName} !\nWhatsApp va s'ouvrir pour l'envoi au ${player.phone}.\n\n(Le message complet a également été copié dans votre presse-papier).`);
      } else {
        alert(`Lien sécurisé généré avec succès pour ${player.firstName} :\n\n${loginUrl}\n\n(Aucun numéro de téléphone renseigné : WhatsApp va s'ouvrir pour choisir un destinataire, et le message a été copié dans votre presse-papier).`);
      }
    } catch (err: any) {
      alert("Erreur : " + (err.message || err));
    } finally {
      setGeneratingTokenForPlayerId(null);
    }
  };
  const [swappingIndex, setSwappingIndex] = useState<number | null>(null);

  // État du tooltip graphique
  const [hoveredBarKey, setHoveredBarKey] = useState<string | null>(null);
  const chartContainerRef = useRef<HTMLDivElement>(null);

  // Scroll to top of the specific swipe-page container
  const scrollToTop = () => {
    // Try scrolling the swipe-page if present
    const container = document.getElementById('players-container');
    if (container) {
      const swipePage = container.closest('.swipe-page');
      if (swipePage) {
        swipePage.scrollTo(0, 0);
        return;
      }
    }
    // Fallback if not inside a swipe-page
    window.scrollTo(0, 0);
  };

  // Synchronisation avec les query params (ex: ?id=playerId)
  useEffect(() => {
    const id = searchParams.get('id');
    if (id) {
      const exists = data.players.some(p => p.id === id);
      if (exists) {
        setSelectedPlayerId(id);
        scrollToTop();
        return;
      }
    }
    setSelectedPlayerId(null);
  }, [searchParams, data.players]);

  const handleBack = () => {
    sessionStorage.removeItem('lastSelectedPlayerId');
    const from = searchParams.get('from');
    if (from) {
      navigate(`/teams?id=${from}`);
    } else {
      setSearchParams({});
      setSelectedPlayerId(null);
    }
    window.dispatchEvent(new CustomEvent('tour-back-to-list'));
  };

  const handleSelectPlayer = (id: string) => {
    setSearchParams({ id });
    sessionStorage.setItem('lastSelectedPlayerId', id);
    setSelectedPlayerId(id);
    scrollToTop();
  };

  const handleOpenCreate = () => {
    setEditingPlayerId(null);
    setPlayerFirstName('');
    setPlayerLastName('');
    setPlayerDob('');
    setPlayerPhone('');
    setPlayerEmail('');
    setPlayerTeams([]);
    setPlayerArbitre('0');
    setPlayerBonnet('');
    setPlayerLevel('');
    setPlayerPostesCompetition([]);
    setPlayerPostesSouhaites([]);
    setShowFormModal(true);
  };

  const handleOpenEdit = (player: PlayerData) => {
    setEditingPlayerId(player.id);
    setPlayerFirstName(player.firstName);
    setPlayerLastName(player.lastName || '');
    setPlayerDob(player.dob || '');
    setPlayerPhone(player.phone || '');
    
    if (Array.isArray(player.email)) {
      setPlayerEmail(player.email.join('\n'));
    } else {
      setPlayerEmail(player.email?.split(/, ?/).join('\n') || '');
    }
    
    setPlayerTeams(player.teams || []);
    setPlayerArbitre(player.arbitre || '0');
    setPlayerBonnet(player.bonnet || '');
    setPlayerLevel(player.level || '');
    setPlayerPostesCompetition(player.postes_competition || []);
    const defaultPos = ['A', 'P', 'Avc', 'Ar'];
    let rawSouh: string[] = (player.postes_souhaites || []).map(p => {
      if (['Ag', 'Ad'].includes(p)) return 'A';
      if (['Pg', 'Pd'].includes(p)) return 'P';
      return p;
    }).filter(p => defaultPos.includes(p));
    defaultPos.forEach(p => {
      if (!rawSouh.includes(p)) rawSouh.push(p);
    });
    setPlayerPostesSouhaites(rawSouh.slice(0, 4));
    setShowFormModal(true);
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!playerFirstName.trim()) return;

    // Traitement des e-mails
    const emailArr = playerEmail
      .split(/[,\n]+/)
      .map(mail => mail.trim())
      .filter(mail => mail);
    const email = emailArr.join(', ');

    const finalLevel = playerTeams.length === 0 ? (playerLevel || undefined) : undefined;

    if (editingPlayerId) {
      const original = data.players.find(p => p.id === editingPlayerId);
      const updatedPlayer: PlayerData = {
        ...(original || {}),
        id: editingPlayerId,
        firstName: playerFirstName.trim(),
        lastName: playerLastName.trim() || undefined,
        dob: playerDob || undefined,
        phone: playerPhone.trim() || undefined,
        email: email || undefined,
        teams: playerTeams,
        arbitre: playerArbitre,
        bonnet: playerBonnet.trim() || undefined,
        level: finalLevel,
        postes_competition: playerPostesCompetition,
        postes_souhaites: playerPostesSouhaites
      };
      updatePlayer(updatedPlayer);
    } else {
      const newPlayer: Omit<PlayerData, 'id'> = {
        firstName: playerFirstName.trim(),
        lastName: playerLastName.trim() || undefined,
        dob: playerDob || undefined,
        phone: playerPhone.trim() || undefined,
        email: email || undefined,
        teams: playerTeams,
        arbitre: playerArbitre,
        bonnet: playerBonnet.trim() || undefined,
        level: finalLevel,
        postes_competition: playerPostesCompetition,
        postes_souhaites: playerPostesSouhaites
      };
      addPlayer(newPlayer);
    }

    setShowFormModal(false);
  };

  const autoSavePlayer = (updatedFields: Partial<PlayerData>) => {
    if (!editingPlayerId) return;
    const original = data.players.find(p => p.id === editingPlayerId);
    if (!original) return;
    updatePlayer({
      ...original,
      ...updatedFields
    });
  };

  const handleDelete = () => {
    if (editingPlayerId && window.confirm("Supprimer ce joueur ? Il sera placé dans la corbeille.")) {
      deletePlayer(editingPlayerId);
      setShowFormModal(false);
      handleBack();
    }
  };

  const handleTeamCheckboxChange = (teamName: string, checked: boolean) => {
    let nextTeams;
    if (checked) {
      nextTeams = Array.from(new Set([...playerTeams, teamName]));
    } else {
      nextTeams = playerTeams.filter(name => name !== teamName);
    }
    setPlayerTeams(nextTeams);
    if (nextTeams.length > 0) {
      setPlayerLevel('');
      autoSavePlayer({ teams: nextTeams, level: '' });
    } else {
      autoSavePlayer({ teams: nextTeams });
    }
  };

  const getPlayerAttendance = (playerId: string) => {
    const today = new Date();
    const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    const currentSeason = getSeasonFromDate(todayStr);
    return data.events.reduce((count, ev) => {
      if (ev.is_canceled === 1) return count;
      if (isPastEvent(ev) && getSeasonFromDate(ev.date) === currentSeason && ev.joueursPresents?.includes(playerId)) {
        return count + 1;
      }
      return count;
    }, 0);
  };

  const getPlayerSeasonSportTime = (playerId: string) => {
    const today = new Date();
    const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    const currentSeason = getSeasonFromDate(todayStr);
    
    return data.events.reduce((totalMins, ev) => {
      if (ev.is_canceled === 1) return totalMins;
      if (isPastEvent(ev) && getSeasonFromDate(ev.date) === currentSeason && ev.joueursPresents?.includes(playerId)) {
        const totalMinsEvent = getEventTotalMinutes(ev);
        const isMatchBased = ev.type === 'Tournois' || ev.type === 'championnat';
        let baseSportMins = ev.effortDuration !== undefined && ev.effortDuration !== null ? ev.effortDuration : totalMinsEvent;
        if (isMatchBased && (ev.effortDuration === undefined || ev.effortDuration === null)) {
          const evMatchs = data.matchs.filter(m => m.event_id === ev.id && m.is_deleted !== 1);
          baseSportMins = evMatchs.reduce((sum, m) => sum + (m.halfTimeDuration * 2) + m.pauseDuration, 0);
        }
        const departureTime = ev.departAnticipe?.[playerId];
        const missedMins = departureTime ? getDurationMinutes(departureTime, ev.endTime) : 0;
        const lateMins = ev.retard?.[playerId] || 0;
        const totalAbsenceMins = missedMins + lateMins;
        const isNotPlaying = ev.joueursNonJoueurs?.includes(playerId);
        const actualMins = isNotPlaying ? 0 : Math.max(0, baseSportMins - totalAbsenceMins);
        return totalMins + actualMins;
      }
      return totalMins;
    }, 0);
  };

  const getPlayerSeasonPersonalTime = (playerId: string) => {
    const today = new Date();
    const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    const currentSeason = getSeasonFromDate(todayStr);
    
    return data.events.reduce((totalMins, ev) => {
      if (ev.is_canceled === 1) return totalMins;
      if (isPastEvent(ev) && getSeasonFromDate(ev.date) === currentSeason && ev.joueursPresents?.includes(playerId)) {
        const totalMinsEvent = getEventTotalMinutes(ev);
        const departureTime = ev.departAnticipe?.[playerId];
        const missedMins = departureTime ? getDurationMinutes(departureTime, ev.endTime) : 0;
        const lateMins = ev.retard?.[playerId] || 0;
        const totalAbsenceMins = missedMins + lateMins;
        const actualPersonalMins = Math.max(0, totalMinsEvent - totalAbsenceMins);
        return totalMins + actualPersonalMins;
      }
      return totalMins;
    }, 0);
  };

  // Liste globale triée selon l'option de tri active (mémorisée si affichage des postes)
  const activeSort = sortOrder === 'postes' ? previousSortOrder : sortOrder;

  const sortedPlayers = [...data.players].sort((a, b) => {
    if (activeSort === 'alpha' || activeSort === 'team') {
      return a.firstName.localeCompare(b.firstName);
    } else if (activeSort === 'attendance') {
      const attA = getPlayerAttendance(a.id);
      const attB = getPlayerAttendance(b.id);
      return attB - attA;
    } else if (activeSort === 'sportTime') {
      const timeA = getPlayerSeasonSportTime(a.id);
      const timeB = getPlayerSeasonSportTime(b.id);
      return timeB - timeA;
    } else if (activeSort === 'personalTime') {
      const timeA = getPlayerSeasonPersonalTime(a.id);
      const timeB = getPlayerSeasonPersonalTime(b.id);
      return timeB - timeA;
    } else if (activeSort === 'bonnet') {
      const numA = a.bonnet ? parseInt(a.bonnet, 10) : Infinity;
      const numB = b.bonnet ? parseInt(b.bonnet, 10) : Infinity;
      if (isNaN(numA) && isNaN(numB)) {
        return (a.bonnet || '').localeCompare(b.bonnet || '');
      }
      if (isNaN(numA)) return 1;
      if (isNaN(numB)) return -1;
      return numA - numB;
    }
    return 0;
  });

  const normalizedPlayerQuery = playerSearchQuery
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  const matchesPlayerSearch = (p: PlayerData): boolean => {
    if (!normalizedPlayerQuery) return true;
    const teamNames = data.teams
      .filter(t => t.players?.includes(p.id) || t.coaches?.includes(p.id))
      .map(t => t.name)
      .join(' ');
    const haystack = `${p.firstName || ''} ${p.lastName || ''} ${shortNamesMap[p.id] || ''} ${p.bonnet ? `#${p.bonnet} ${p.bonnet}` : ''} ${teamNames}`
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    return haystack.includes(normalizedPlayerQuery);
  };

  const filteredSortedPlayers = sortedPlayers.filter(matchesPlayerSearch);

  // Si un joueur est sélectionné, on calcule ses stats
  const activePlayer = data.players.find(p => p.id === selectedPlayerId);

  // Calculs statistiques
  let ageStr = '';
  let presencesRange = 0;
  let sportClubRange = 0;
  let sportPersoRange = 0;
  let retardRange = 0;
  let personalRange = 0;



  // Historique des prisons / pénalités du joueur
  interface PenaltyHistory {
    matchId: string;
    opponent: string;
    date: string;
    penalty: '1' | '2' | '5' | 'def';
  }
  const penaltyHistory: PenaltyHistory[] = [];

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

  if (activePlayer) {
    // Calcul de l'âge
    if (activePlayer.dob) {
      const birthDate = new Date(activePlayer.dob);
      const now = new Date();
      if (!isNaN(birthDate.getTime())) {
        let a = now.getFullYear() - birthDate.getFullYear();
        const m = now.getMonth() - birthDate.getMonth();
        if (m < 0 || (m === 0 && now.getDate() < birthDate.getDate())) a--;
        ageStr = `${a} ans`;
      }
    }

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

      const isPresent = ev.joueursPresents?.includes(activePlayer.id);
      if (isPresent) {
        const evDate = parseLocalDate(ev.date);
        if (isNaN(evDate.getTime())) return;

        // Calculate early departure missed minutes
        const departureTime = ev.departAnticipe?.[activePlayer.id];
        const missedMins = departureTime ? getDurationMinutes(departureTime, ev.endTime) : 0;

        // Calculate total mins
        const totalMins = getEventTotalMinutes(ev);
        const retardMins = ev.retard?.[activePlayer.id] || 0;
        const totalAbsenceMins = missedMins + retardMins;

        // Calculate base sport mins (effort)
        const isMatchBased = ev.type === 'Tournois' || ev.type === 'championnat';
        let baseSportMins = ev.effortDuration !== undefined && ev.effortDuration !== null ? ev.effortDuration : totalMins;
        
        if (isMatchBased && (ev.effortDuration === undefined || ev.effortDuration === null)) {
          const evMatchs = data.matchs.filter(m => m.event_id === ev.id && m.is_deleted !== 1);
          baseSportMins = evMatchs.reduce((sum, m) => sum + (m.halfTimeDuration * 2) + m.pauseDuration, 0);
        }

        const isTeamScope = ev.scope === 'team';
        const isNotPlaying = ev.joueursNonJoueurs?.includes(activePlayer.id);
        
        const adjustedSportMins = isNotPlaying ? 0 : Math.max(0, baseSportMins - totalAbsenceMins);
        const adjustedPersonalMins = Math.max(0, totalMins - totalAbsenceMins);

        // 1. Accumulate statistics ONLY if within the selected period range
        if (ev.date >= filterStartDateStr) {
          presencesRange++;
          personalRange += adjustedPersonalMins;
          if (isTeamScope) {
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



    // Chercher l'historique des pénalités (prisons)
    data.matchs.forEach(m => {
      const penaltyObj = m.penalties?.find(p => p.playerId === activePlayer.id);
      if (penaltyObj) {
        const ev = data.events.find(e => e.id === m.event_id);
        if (ev && ev.date > todayStr) return;
        penaltyHistory.push({
          matchId: m.id,
          opponent: m.opponent,
          date: ev ? ev.date : 'Date inconnue',
          penalty: penaltyObj.penalty
        });
      }
    });

    // Trier les pénalités par date décroissante
    penaltyHistory.sort((a, b) => b.date.localeCompare(a.date));
  }



  return (
    <div id="players-container" className="tab active">
      <div style={{ display: 'flex', alignItems: 'center', marginBottom: '16px' }}>
        <h2 style={{ margin: 0 }}>Joueurs</h2>
        <OnlineBadge />
      </div>

      {activePlayer ? (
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
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              {(() => {
                if (!user) return null;
                const canExportThisPlayerPdf =
                  user.role === 'admin' ||
                  user.playerId === activePlayer.id ||
                  Boolean(
                    user.playerId &&
                      data.teams.some(
                        t =>
                          (t.coaches || []).includes(user.playerId!) &&
                          ((t.players || []).includes(activePlayer.id) || (t.coaches || []).includes(activePlayer.id))
                      )
                  );
                if (!canExportThisPlayerPdf) return null;
                return (
              <button
                type="button"
                onClick={async () => {
                  let nbEntries: any[] = [];
                  try {
                    const res = await fetch('/api/notebook', {
                      headers: token ? { Authorization: `Bearer ${token}` } : {}
                    });
                    if (res.ok) {
                      const json = await res.json();
                      nbEntries = Array.isArray(json.entries) ? json.entries : [];
                    }
                  } catch {}

                  const metaMap = new Map<string, any>();
                  nbEntries.forEach(e => metaMap.set(e.id, e));

                  const pdfSessions = data.events
                    .filter(ev => ev.date && ev.is_canceled !== 1 && isPastEvent(ev) && ev.joueursPresents?.includes(activePlayer.id))
                    .map(ev => {
                      const meta = metaMap.get(`meta_${activePlayer.id}_${ev.id}`);
                      const totalMinsEvent = getEventTotalMinutes(ev);
                      const isMatchBased = ev.type === 'Tournois' || ev.type === 'championnat';
                      let baseSportMins =
                        ev.effortDuration !== undefined && ev.effortDuration !== null ? ev.effortDuration : totalMinsEvent;
                      if (isMatchBased && (ev.effortDuration === undefined || ev.effortDuration === null)) {
                        const evMatchs = data.matchs.filter(m => m.event_id === ev.id && m.is_deleted !== 1);
                        baseSportMins = evMatchs.reduce((sum, m) => sum + m.halfTimeDuration * 2 + m.pauseDuration, 0);
                      }
                      const isNotPlaying = ev.joueursNonJoueurs?.includes(activePlayer.id);
                      const departureTime = ev.departAnticipe?.[activePlayer.id];
                      const missedMins = departureTime ? getDurationMinutes(departureTime, ev.endTime) : 0;
                      const lateMins = ev.retard?.[activePlayer.id] || 0;
                      const base = baseSportMins > 0 ? baseSportMins : totalMinsEvent;
                      const actualMins = isNotPlaying ? 0 : Math.max(0, base - missedMins - lateMins);
                      const hasDeductions = lateMins > 0 || missedMins > 0 || isNotPlaying;
                      const duration =
                        meta?.duration && meta.duration > 0 && !(hasDeductions && meta.duration === base)
                          ? meta.duration
                          : actualMins;
                      const evComment = parseComment(ev.commentaire).text || '';

                      return {
                        date: ev.date,
                        formattedDate: formatNotebookDate(ev.date),
                        activity: (ev.type || '').replace(/^\u200B/, '').trim() || 'Séance',
                        duration,
                        rawDuration: isNotPlaying ? 0 : base,
                        lateMinutes: lateMins,
                        intensity: meta?.intensity !== undefined ? meta.intensity : 7,
                        comment: meta?.comment !== undefined && meta.comment !== '' ? meta.comment : evComment,
                        scope: (ev.scope === 'team' ? 'team' : 'club') as 'club' | 'team'
                      };
                    });

                  setPdfModalData({
                    playerFirstName: activePlayer.firstName,
                    playerLastName: activePlayer.lastName,
                    teamName: activePlayer.teams?.join(', '),
                    sessions: pdfSessions
                  });
                }}
                style={{
                  margin: 0,
                  padding: '8px 14px',
                  fontSize: '0.85rem',
                  fontWeight: 700,
                  borderRadius: '8px',
                  background: 'rgba(16, 185, 129, 0.16)',
                  color: '#34d399',
                  border: '1px solid rgba(16, 185, 129, 0.35)',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px'
                }}
                title="Extraire un PDF récapitulatif de toutes les séances du joueur"
              >
                <FileDown size={16} /> Extraire Carnet PDF
              </button>
                );
              })()}
              {user && (
                <button 
                  onClick={() => handleOpenEdit(activePlayer)} 
                  className="btn-primary"
                  style={{ margin: 0, padding: '8px 16px', fontSize: '0.85rem' }}
                >
                  Modifier le joueur
                </button>
              )}
            </div>
          </div>

          <h3 style={{ fontSize: '1.5rem', marginBottom: '8px' }}>
            {activePlayer.firstName} {activePlayer.lastName}
          </h3>

          <div style={{ marginBottom: '16px', color: 'var(--text-secondary)', fontSize: '0.95rem', lineHeight: '1.6' }}>
            {activePlayer.bonnet && (
              <div>🏊 Numéro de bonnet : <b style={{ color: 'var(--primary-color)' }}>{activePlayer.bonnet}</b></div>
            )}
            {user ? (
              <>
                {activePlayer.dob && (
                  <div>🎂 Né(e) le {activePlayer.dob} {ageStr && `(${ageStr})`}</div>
                )}
                {activePlayer.phone && (
                  <div>📞 <a href={`tel:${activePlayer.phone}`} style={{ color: 'inherit', textDecoration: 'none' }}>{activePlayer.phone}</a></div>
                )}
                {activePlayer.email && (
                  <div>
                    ✉️ {(Array.isArray(activePlayer.email) ? activePlayer.email : activePlayer.email.split(/, ?/)).map((em, idx, arr) => (
                      <React.Fragment key={idx}>
                        <a href={`mailto:${em}`} style={{ color: 'inherit', textDecoration: 'none' }}>{em}</a>
                        {idx < arr.length - 1 ? ', ' : ''}
                      </React.Fragment>
                    ))}
                  </div>
                )}
              </>
            ) : (
              (activePlayer.dob || activePlayer.phone || activePlayer.email) && (
                <div style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', fontStyle: 'italic', marginTop: '4px' }}>
                  🔒 Connectez-vous pour afficher les coordonnées.
                </div>
              )
            )}
            <div>
              🛡️ Arbitre : <b>{activePlayer.arbitre === '0' ? 'Non' : activePlayer.arbitre}</b>
            </div>
            {(!activePlayer.teams || activePlayer.teams.length === 0) && activePlayer.level && (
              <div style={{ marginTop: '4px' }}>
                🏷️ Niveau indicatif (Option D) : <b style={{ color: '#c084fc' }}>{activePlayer.level}</b>
              </div>
            )}
            {activePlayer.teams && activePlayer.teams.length > 0 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '8px' }}>
                <span>Équipes :</span>
                {activePlayer.teams.map(tName => {
                  const tObj = data.teams.find(team => team.name === tName);
                  if (tObj) {
                    return (
                      <span 
                        key={tObj.id_equipe} 
                        onClick={user ? () => navigate(`/teams?id=${tObj.id_equipe}`) : undefined}
                        className="badge"
                        style={{ cursor: user ? 'pointer' : 'default', textDecoration: user ? 'underline' : 'none', background: 'rgba(16, 185, 129, 0.15)', color: '#10b981', borderColor: 'rgba(16, 185, 129, 0.3)' }}
                      >
                        {tName}
                      </span>
                    );
                  }
                  return <span key={tName} className="badge">{tName}</span>;
                })}
              </div>
            )}
            
            {(() => {
              const defaultPos = ['A', 'P', 'Avc', 'Ar'];
              let souhaites = (activePlayer.postes_souhaites || []).map(p => {
                if (['Ag', 'Ad'].includes(p)) return 'A';
                if (['Pg', 'Pd'].includes(p)) return 'P';
                return p;
              }).filter(p => defaultPos.includes(p));

              defaultPos.forEach(p => {
                if (!souhaites.includes(p)) souhaites.push(p);
              });
              souhaites = souhaites.slice(0, 4);

              return (
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '8px', flexWrap: 'wrap' }}>
                  <span>Postes souhaités :</span>
                  {souhaites.map((pos, idx) => {
                    const rankLabels = ['⭐ Phare', '🥈 2e', '🥉 3e', '4️⃣ 4e'];
                    const label = rankLabels[idx] || `${idx + 1}.`;
                    return (
                      <span key={pos} className="badge" style={{ background: 'rgba(245, 158, 11, 0.15)', color: '#fbbf24', borderColor: 'rgba(245, 158, 11, 0.3)' }}>
                        <b>{label} :</b> {pos}
                      </span>
                    );
                  })}
                </div>
              );
            })()}

            {(() => {
              const normalizePos = (pos: string) => {
                if (['Ag', 'Ad'].includes(pos)) return 'A';
                if (['Pg', 'Pd'].includes(pos)) return 'P';
                return pos;
              };

              const hasComp = activePlayer.postes_competition && activePlayer.postes_competition.length > 0;
              const hasTeamComp = activePlayer.postes_competition_par_equipe && Object.keys(activePlayer.postes_competition_par_equipe).length > 0;
              
              if (hasComp) {
                return (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '8px', flexWrap: 'wrap' }}>
                    <span>Postes de compétition :</span>
                    {activePlayer.postes_competition!.map(pos => (
                      <span key={pos} className="badge" style={{ background: 'rgba(59, 130, 246, 0.15)', color: '#60a5fa', borderColor: 'rgba(59, 130, 246, 0.3)' }}>
                        {normalizePos(pos)}
                      </span>
                    ))}
                  </div>
                );
              }
              
              if (hasTeamComp) {
                return (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '8px', flexWrap: 'wrap' }}>
                    <span style={{ color: 'var(--text-secondary)' }}>Postes de compétition (via équipe) :</span>
                    {Object.entries(activePlayer.postes_competition_par_equipe!).map(([teamId, pos]) => {
                      const tObj = data.teams.find(team => team.id_equipe === teamId);
                      const tName = tObj ? tObj.name : teamId;
                      return (
                        <span key={teamId} className="badge" style={{ background: 'rgba(59, 130, 246, 0.15)', color: '#60a5fa', borderColor: 'rgba(59, 130, 246, 0.3)' }}>
                          {normalizePos(pos)} <span style={{ opacity: 0.6, fontSize: '0.7rem' }}>({tName})</span>
                        </span>
                      );
                    })}
                  </div>
                );
              }
              return null;
            })()}
          </div>

          {/* Sélecteur de période pour les statistiques */}
          <div style={{ 
            display: 'inline-flex', 
            background: 'var(--list-bg)', 
            padding: '4px', 
            borderRadius: '8px', 
            border: '1px solid var(--surface-border)',
            marginBottom: '16px',
            gap: '2px'
          }}>
            {(['week', 'month', 'season'] as const).map((r) => {
              const label = r === 'week' ? 'Semaine' : r === 'month' ? 'Mois' : 'Saison';
              return (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRange(r)}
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

          {/* Sélecteur de filtre d'activité à 5 états */}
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
              ] as const).map((item) => {
                return (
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
                );
              })}
            </div>
          </div>

          <div className="stats-container">
            <div className="stat-box">
              <div className="stat-value">{presencesRange}</div>
              <div className="stat-label">Présences</div>
            </div>
            <div className="stat-box">
              <div className="stat-value" style={{ fontSize: '1.25rem', paddingTop: '10px' }}>{formatMinutes(sportClubRange)}</div>
              <div className="stat-label">Sport Club</div>
            </div>
            <div className="stat-box">
              <div className="stat-value" style={{ fontSize: '1.25rem', paddingTop: '10px' }}>{formatMinutes(sportPersoRange)}</div>
              <div className="stat-label">Sport Perso</div>
            </div>
            <div className="stat-box">
              <div className="stat-value">{retardRange > 0 ? `${retardRange} min` : '0 min'}</div>
              <div className="stat-label">Retard accumulé</div>
            </div>
            <div className="stat-box">
              <div className="stat-value" style={{ fontSize: '1.25rem', paddingTop: '10px' }}>{formatMinutes(personalRange)}</div>
              <div className="stat-label">Investissement perso</div>
            </div>
          </div>
          {filterStartDateStr <= '2026-08-31' && todayStr >= '2025-09-01' && (
            <div style={{ fontSize: '0.85rem', fontStyle: 'italic', color: 'var(--text-secondary)', marginTop: '8px', marginBottom: '16px', lineHeight: '1.4' }}>
              Les données pour la saison 2025-2026 ne sont pas fidèles, le site était encore en version beta. Normalement il sera prêt pour la saison 2026-2027.
            </div>
          )}

          {/* HISTORIQUE DES PRISONS / PÉNALITÉS */}
          <div style={{ marginBottom: '24px' }}>
            <strong>Historique des pénalités (Prisons) :</strong>
            {penaltyHistory.length === 0 ? (
              <p className="text-secondary" style={{ fontSize: '0.9rem', marginTop: '8px' }}>Aucune pénalité reçue.</p>
            ) : (
              <div className="checkbox-list" style={{ marginTop: '8px' }}>
                {penaltyHistory.map((p, idx) => (
                  <div key={idx} className="checkbox-row justify-between items-center" style={{ padding: '10px 14px' }}>
                    <span style={{ fontSize: '0.9rem', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                      <Calendar size={14} style={{ flexShrink: 0 }} />
                      <b>{p.date}</b> vs <b>{p.opponent}</b>
                    </span>
                    <span className="badge" style={{ background: 'rgba(239, 68, 68, 0.15)', color: '#ef4444', borderColor: 'rgba(239, 68, 68, 0.3)' }}>
                      🛑 {p.penalty === 'def' ? 'Exclusion déf.' : `${p.penalty} min`}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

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
                                <span style={{ color: '#94a3b8' }}>Présences :</span> <strong style={{ color: '#60a5fa' }}>{bar.count}</strong><br />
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

          {/* Événements récents auxquels le joueur a participé */}
          {(() => {
            const isActuallyEarlyDeparture = (departTime: string | undefined, endTime: string): boolean => {
              if (!departTime) return false;
              const [dH, dM] = departTime.split(':').map(Number);
              const [eH, eM] = endTime.split(':').map(Number);
              if (isNaN(dH) || isNaN(dM) || isNaN(eH) || isNaN(eM)) return false;
              return (dH < eH) || (dH === eH && dM < eM);
            };

            const recentPassedEvents = data.events
              .filter(ev => {
                if (!ev.date || !isPastEvent(ev) || ev.is_canceled === 1) return false;
                const isPresent = ev.joueursPresents?.includes(activePlayer.id);
                if (!isPresent) return false;

                // statsFilter check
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
                return matchesFilter;
              })
              .sort((a, b) => b.date.localeCompare(a.date))
              .slice(0, 5);

            return (
              <div style={{ marginTop: '24px', marginBottom: '24px' }}>
                <strong style={{ display: 'block', marginBottom: '12px' }}>
                  5 dernières séances et événements passés
                </strong>
                {recentPassedEvents.length === 0 ? (
                  <p className="text-secondary" style={{ fontSize: '0.9rem' }}>Aucune séance récente trouvée avec ce filtre.</p>
                ) : (
                  <div className="checkbox-list" style={{ marginTop: '8px' }}>
                    {recentPassedEvents.map((ev) => {
                      const rawDepartsTime = ev.departAnticipe?.[activePlayer.id];
                      const departsTime = rawDepartsTime && isActuallyEarlyDeparture(rawDepartsTime, ev.endTime) ? rawDepartsTime : undefined;
                      const retardMins = ev.retard?.[activePlayer.id] || 0;
                      const typeLabel = ev.type.charAt(0).toUpperCase() + ev.type.slice(1);
                      
                      return (
                        <div key={ev.id} className="checkbox-row justify-between items-center" style={{ padding: '10px 14px' }}>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                            <span style={{ fontSize: '0.92rem', color: 'var(--text-primary)', fontWeight: '600', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                              <Calendar size={14} style={{ flexShrink: 0 }} />
                              {ev.date} - {typeLabel}
                            </span>
                            <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                              🕒 {ev.startTime} - {ev.endTime} {(ev.lieu || ev.lieuLink) && (
                                <>
                                  {'• '}
                                  {ev.lieuLink ? (
                                    <a
                                      href={/^https?:\/\//i.test(ev.lieuLink.trim()) ? ev.lieuLink.trim() : `https://${ev.lieuLink.trim()}`}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      onClick={(e) => e.stopPropagation()}
                                      style={{ color: '#60a5fa', textDecoration: 'underline', textUnderlineOffset: '2px' }}
                                      title="Ouvrir la localisation (Google Maps)"
                                    >
                                      📍 {ev.lieu || 'Localisation'}
                                    </a>
                                  ) : (
                                    `📍 ${ev.lieu}`
                                  )}
                                </>
                              )}
                            </span>
                          </div>
                          <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                            <span className="badge" style={{ background: 'rgba(16, 185, 129, 0.15)', color: '#10b981', borderColor: 'rgba(16, 185, 129, 0.3)' }}>
                              ✓ Présent
                            </span>
                            {retardMins > 0 && (
                              <span className="badge" style={{ background: 'rgba(245, 158, 11, 0.15)', color: '#fbbf24', borderColor: 'rgba(245, 158, 11, 0.3)' }}>
                                🕒 Retard {retardMins}m
                              </span>
                            )}
                            {departsTime && (
                              <span className="badge" style={{ background: 'rgba(239, 68, 68, 0.15)', color: '#ef4444', borderColor: 'rgba(239, 68, 68, 0.3)' }}>
                                🏃 Départ {departsTime}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })()}

          {user && user.role === 'admin' && (
            <div style={{ display: 'flex', gap: '12px', marginTop: '24px', flexWrap: 'wrap' }}>
              <button
                onClick={() => handleSendLoginTokenWhatsApp(activePlayer)}
                disabled={generatingTokenForPlayerId === activePlayer.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px',
                  padding: '10px 16px',
                  borderRadius: '8px',
                  background: 'rgba(37, 211, 102, 0.15)',
                  color: '#25D366',
                  border: '1px solid rgba(37, 211, 102, 0.3)',
                  fontWeight: 600,
                  cursor: 'pointer',
                  fontSize: '0.9rem',
                  flex: 1,
                  minWidth: '220px',
                  margin: 0
                }}
              >
                {generatingTokenForPlayerId === activePlayer.id ? 'Génération du lien...' : '💬 Envoyer lien sécurisé (WhatsApp)'}
              </button>
            </div>
          )}
        </div>
      ) : (
        // --- VUE LISTE ---
        <>
          {/* Barre de recherche dans la liste des joueurs */}
          <div style={{ position: 'relative', display: 'flex', alignItems: 'center', marginBottom: '12px' }}>
            <Search
              size={16}
              style={{
                position: 'absolute',
                left: '12px',
                color: 'var(--text-secondary)',
                pointerEvents: 'none'
              }}
            />
            <input
              type="text"
              value={playerSearchQuery}
              onChange={e => setPlayerSearchQuery(e.target.value)}
              placeholder="Rechercher un joueur (prénom, nom, bonnet, équipe)..."
              style={{
                width: '100%',
                padding: '9px 36px 9px 36px',
                borderRadius: '8px',
                border: '1px solid var(--surface-border)',
                background: 'var(--input-bg)',
                color: 'var(--input-color)',
                fontSize: '0.88rem',
                marginBottom: 0
              }}
            />
            {playerSearchQuery && (
              <button
                type="button"
                onClick={() => setPlayerSearchQuery('')}
                title="Effacer la recherche"
                style={{
                  position: 'absolute',
                  right: '8px',
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--text-secondary)',
                  cursor: 'pointer',
                  padding: '4px',
                  display: 'flex',
                  alignItems: 'center',
                  margin: 0
                }}
              >
                <X size={16} />
              </button>
            )}
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexWrap: 'wrap', gap: '8px' }}>
            <span style={{ fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
              {normalizedPlayerQuery ? (
                <>
                  <b>{filteredSortedPlayers.length}</b> / {sortedPlayers.length} joueur{sortedPlayers.length > 1 ? 's' : ''}
                </>
              ) : (
                <>
                  Total : <b>{sortedPlayers.length}</b> joueur{sortedPlayers.length > 1 ? 's' : ''}
                </>
              )}
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <label htmlFor="list-player-sort" style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', margin: 0 }}>Trier par :</label>
              <select
                id="list-player-sort"
                value={sortOrder}
                onChange={(e) => {
                  const val = e.target.value as 'alpha' | 'attendance' | 'sportTime' | 'personalTime' | 'bonnet' | 'team' | 'postes';
                  if (val !== 'postes') {
                    setPreviousSortOrder(val);
                  }
                  setSortOrder(val);
                  window.dispatchEvent(new CustomEvent('tour-player-sort-changed', { detail: { sortOrder: val } }));
                }}
                style={{
                  padding: '6px 12px',
                  fontSize: '0.85rem',
                  borderRadius: '6px',
                  border: '1px solid var(--surface-border)',
                  background: 'var(--input-bg)',
                  color: 'var(--text-primary)'
                }}
              >
                <option value="alpha">Alphabétique (prénom)</option>
                <option value="attendance">Assiduité (séances)</option>
                <option value="sportTime">Temps d'effort total (saison)</option>
                <option value="personalTime">Investissement perso (saison)</option>
                <option value="bonnet">Numéro de bonnet</option>
                <option value="team">Par équipe</option>
                <option value="postes">Priorités des postes</option>
              </select>
            </div>
          </div>

          {activeSort === 'personalTime' && (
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

          {sortOrder === 'postes' && user?.role === 'admin' && (
            <div style={{
              background: 'rgba(99, 102, 241, 0.1)',
              border: '1px solid rgba(99, 102, 241, 0.25)',
              borderRadius: '8px',
              padding: '8px 12px',
              marginBottom: '16px',
              fontSize: '0.82rem',
              color: '#a5b4fc',
              display: 'flex',
              alignItems: 'center',
              gap: '6px'
            }}>
              💡 <b>Mode Administrateur :</b> Cliquez successivement sur 2 badges d'un joueur pour échanger l'ordre de ses postes souhaités en direct.
            </div>
          )}

          {sortOrder === 'team' ? (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '20px', marginBottom: '24px' }}>
              {data.teams.map(team => {
                const playersInTeam = data.players.filter(p => team.players?.includes(p.id) && matchesPlayerSearch(p));
                if (normalizedPlayerQuery && playersInTeam.length === 0) return null;
                return (
                  <div 
                    key={team.id_equipe} 
                    className="event-card" 
                    style={{ margin: 0, display: 'flex', flexDirection: 'column', height: '100%', background: 'var(--list-bg)' }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', borderBottom: '1px solid var(--surface-border)', paddingBottom: '8px' }}>
                      <h4 style={{ color: 'var(--primary-color)', margin: 0, fontSize: '1.1rem', fontWeight: 'bold' }}>{team.name}</h4>
                      <span className="badge" style={{ background: 'rgba(59, 130, 246, 0.15)', color: '#60a5fa' }}>
                        {playersInTeam.length} joueur{playersInTeam.length > 1 ? 's' : ''}
                      </span>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', overflowY: 'auto', maxHeight: '250px' }}>
                      {playersInTeam.length === 0 ? (
                        <span className="text-secondary" style={{ fontSize: '0.85rem', padding: '8px 0', fontStyle: 'italic' }}>Aucun joueur</span>
                      ) : (
                        playersInTeam.map(player => (
                          <div
                            key={player.id}
                            onClick={() => handleSelectPlayer(player.id)}
                            style={{ 
                              display: 'flex', 
                              justifyContent: 'space-between', 
                              alignItems: 'center', 
                              padding: '8px 12px', 
                              background: 'var(--list-bg)', 
                              borderRadius: '6px', 
                              cursor: 'pointer',
                              border: '1px solid transparent',
                              transition: 'all 0.2s'
                            }}
                            onMouseEnter={(e) => {
                              e.currentTarget.style.background = 'var(--list-bg)';
                              e.currentTarget.style.borderColor = 'var(--surface-border)';
                            }}
                            onMouseLeave={(e) => {
                              e.currentTarget.style.background = 'var(--list-bg)';
                              e.currentTarget.style.borderColor = 'transparent';
                            }}
                          >
                            <span style={{ fontSize: '0.9rem', color: 'var(--text-primary)', fontWeight: '500' }}>
                              {shortNamesMap[player.id] || `${player.firstName} ${player.lastName || ''}`}
                            </span>
                            {player.bonnet && (
                              <span className="badge" style={{ background: 'rgba(59, 130, 246, 0.15)', color: '#60a5fa', borderColor: 'rgba(59, 130, 246, 0.3)' }}>
                                #{player.bonnet}
                              </span>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                );
              })}
              {/* Box for players without any team */}
              {(() => {
                const unassignedPlayers = data.players.filter(p => (!p.teams || p.teams.length === 0) && matchesPlayerSearch(p));
                if (unassignedPlayers.length === 0) return null;
                return (
                  <div 
                    className="event-card" 
                    style={{ margin: 0, display: 'flex', flexDirection: 'column', height: '100%', background: 'var(--list-bg)' }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', borderBottom: '1px solid var(--surface-border)', paddingBottom: '8px' }}>
                      <h4 style={{ color: '#94a3b8', margin: 0, fontSize: '1.1rem', fontWeight: 'bold' }}>Sans équipe</h4>
                      <span className="badge" style={{ background: 'rgba(148, 163, 184, 0.15)', color: '#94a3b8' }}>
                        {unassignedPlayers.length} joueur{unassignedPlayers.length > 1 ? 's' : ''}
                      </span>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', overflowY: 'auto', maxHeight: '250px' }}>
                      {unassignedPlayers.map(player => (
                        <div
                          key={player.id}
                          onClick={() => handleSelectPlayer(player.id)}
                          style={{ 
                            display: 'flex', 
                            justifyContent: 'space-between', 
                            alignItems: 'center', 
                            padding: '8px 12px', 
                            background: 'var(--list-bg)', 
                            borderRadius: '6px', 
                            cursor: 'pointer',
                            border: '1px solid transparent',
                            transition: 'all 0.2s'
                          }}
                          onMouseEnter={(e) => {
                            e.currentTarget.style.background = 'var(--list-bg)';
                            e.currentTarget.style.borderColor = 'var(--surface-border)';
                          }}
                          onMouseLeave={(e) => {
                            e.currentTarget.style.background = 'var(--list-bg)';
                            e.currentTarget.style.borderColor = 'transparent';
                          }}
                        >
                          <span style={{ fontSize: '0.9rem', color: 'var(--text-primary)', fontWeight: '500' }}>
                            {shortNamesMap[player.id] || `${player.firstName} ${player.lastName || ''}`}
                          </span>
                          <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
                            {player.level && (
                              <span className="badge" style={{ background: 'rgba(168, 85, 247, 0.15)', color: '#c084fc', borderColor: 'rgba(168, 85, 247, 0.3)', fontSize: '0.75rem' }}>
                                {player.level}
                              </span>
                            )}
                            {player.bonnet && (
                              <span className="badge" style={{ background: 'rgba(59, 130, 246, 0.15)', color: '#60a5fa', borderColor: 'rgba(59, 130, 246, 0.3)', fontSize: '0.75rem' }}>
                                #{player.bonnet}
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })()}
            </div>
          ) : (
            <div className="checkbox-list" style={{ marginBottom: '24px' }}>
              {sortedPlayers.length === 0 ? (
                <p className="text-center text-secondary" style={{ padding: '20px' }}>Aucun joueur enregistré.</p>
              ) : filteredSortedPlayers.length === 0 ? (
                <p className="text-center text-secondary" style={{ padding: '20px' }}>
                  Aucun joueur ne correspond à « {playerSearchQuery} ».
                </p>
              ) : (
                filteredSortedPlayers.map(player => (
                  <div 
                    key={player.id} 
                    className="checkbox-row justify-between items-center" 
                    onClick={() => handleSelectPlayer(player.id)}
                    style={{ cursor: 'pointer' }}
                  >
                    <div>
                      <label style={{ fontWeight: '600', color: 'var(--text-primary)', cursor: 'pointer' }}>
                        {shortNamesMap[player.id] || `${player.firstName} ${player.lastName || ''}`}
                      </label>
                      {(sortOrder === 'attendance' || (sortOrder === 'postes' && previousSortOrder === 'attendance')) && (
                        <span style={{ marginLeft: '12px', fontSize: '0.85rem', color: 'var(--primary-color)' }}>
                          ({getPlayerAttendance(player.id)} séances)
                        </span>
                      )}
                      {(sortOrder === 'sportTime' || (sortOrder === 'postes' && previousSortOrder === 'sportTime')) && (
                        <span style={{ marginLeft: '12px', fontSize: '0.85rem', color: '#10b981' }}>
                          ⏳ {formatMinutes(getPlayerSeasonSportTime(player.id))}
                        </span>
                      )}
                      {(sortOrder === 'personalTime' || (sortOrder === 'postes' && previousSortOrder === 'personalTime')) && (
                        <span style={{ marginLeft: '12px', fontSize: '0.85rem', color: '#60a5fa' }}>
                          ⏱️ {formatMinutes(getPlayerSeasonPersonalTime(player.id))}
                        </span>
                      )}
                    </div>
                    {sortOrder === 'postes' ? (
                      (() => {
                        const defaultPos = ['A', 'P', 'Avc', 'Ar'];
                        let playerPositions = (player.postes_souhaites || []).filter(Boolean);
                        defaultPos.forEach(p => {
                          if (!playerPositions.includes(p)) playerPositions.push(p);
                        });
                        playerPositions = playerPositions.slice(0, 4);

                        const handleBadgeSwapClick = (e: React.MouseEvent, idx: number) => {
                          e.stopPropagation();
                          if (user?.role !== 'admin') return;

                          if (swappingPlayerId === player.id && swappingIndex !== null) {
                            if (swappingIndex === idx) {
                              setSwappingPlayerId(null);
                              setSwappingIndex(null);
                              return;
                            }
                            const nextList = [...playerPositions];
                            const temp = nextList[swappingIndex];
                            nextList[swappingIndex] = nextList[idx];
                            nextList[idx] = temp;

                            updatePlayer({ ...player, postes_souhaites: nextList });
                            setSwappingPlayerId(null);
                            setSwappingIndex(null);
                          } else {
                            setSwappingPlayerId(player.id);
                            setSwappingIndex(idx);
                          }
                        };

                        return (
                          <div 
                            style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}
                            onClick={(e) => user?.role === 'admin' && e.stopPropagation()}
                          >
                            {playerPositions.map((pos, idx) => {
                              const isSwapping = swappingPlayerId === player.id && swappingIndex === idx;
                              const rankStyles = [
                                { label: '⭐ 1er', bg: 'rgba(245, 158, 11, 0.18)', color: '#fbbf24', border: 'rgba(245, 158, 11, 0.4)' },
                                { label: '🥈 2e', bg: 'rgba(148, 163, 184, 0.18)', color: '#cbd5e1', border: 'rgba(148, 163, 184, 0.4)' },
                                { label: '🥉 3e', bg: 'rgba(217, 119, 6, 0.18)', color: '#f59e0b', border: 'rgba(217, 119, 6, 0.4)' },
                                { label: '4️⃣ 4e', bg: 'rgba(100, 116, 139, 0.18)', color: '#94a3b8', border: 'rgba(100, 116, 139, 0.4)' }
                              ];
                              const r = rankStyles[idx] || rankStyles[3];

                              return (
                                <span
                                  key={pos + idx}
                                  onClick={(e) => handleBadgeSwapClick(e, idx)}
                                  className={`badge ${isSwapping ? 'shake-animation' : ''}`}
                                  title={user?.role === 'admin' ? "Admin : Cliquez sur 2 badges pour échanger l'ordre de priorité en direct" : undefined}
                                  style={{
                                    background: r.bg,
                                    color: r.color,
                                    border: isSwapping ? '2px solid #fff' : `1px solid ${r.border}`,
                                    boxShadow: isSwapping ? '0 0 10px #fbbf24' : 'none',
                                    cursor: user?.role === 'admin' ? 'pointer' : 'default',
                                    padding: '4px 8px',
                                    fontSize: '0.82rem',
                                    fontWeight: 600,
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '4px',
                                    userSelect: 'none',
                                    transition: 'all 0.15s ease'
                                  }}
                                >
                                  <span style={{ opacity: 0.85, fontSize: '0.75rem' }}>{r.label} :</span>
                                  <b>{pos}</b>
                                </span>
                              );
                            })}
                          </div>
                        );
                      })()
                    ) : (
                      (() => {
                        const playerTeamNames = data.teams
                          .filter(t => t.players?.includes(player.id) || player.teams?.includes(t.name))
                          .map(t => t.name);

                        const coachTeamNames = data.teams
                          .filter(t => t.coaches?.includes(player.id))
                          .map(t => t.name);

                        return (
                          <div className="event-badges" style={{ marginTop: 0, display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                            {/* Équipes où le joueur joue (Bleu) */}
                            {playerTeamNames.map(name => (
                              <span 
                                key={`player-${name}`} 
                                className="badge"
                                style={{
                                  background: 'rgba(59, 130, 246, 0.15)',
                                  color: '#60a5fa',
                                  borderColor: 'rgba(59, 130, 246, 0.3)'
                                }}
                              >
                                {name}
                              </span>
                            ))}
                            {/* Équipes où le joueur est coach (Violet) */}
                            {coachTeamNames.map(name => (
                              <span 
                                key={`coach-${name}`} 
                                className="badge"
                                title="Coach"
                                style={{
                                  background: 'rgba(139, 92, 246, 0.18)',
                                  color: '#c4b5fd',
                                  borderColor: 'rgba(139, 92, 246, 0.35)'
                                }}
                              >
                                {name}{playerTeamNames.includes(name) ? ' (Coach)' : ''}
                              </span>
                            ))}
                          </div>
                        );
                      })()
                    )}
                  </div>
                ))
              )}
            </div>
          )}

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

      {/* Modale d'Ajout / Modification de joueur */}
      {showFormModal && (
        <div className="modal" style={{ display: 'flex' }}>
          <div className="modal-backdrop" onClick={() => setShowFormModal(false)}></div>
          <div className="modal-content" style={{ maxWidth: '500px' }}>
            <h3>{editingPlayerId ? "Modifier le joueur" : "Nouveau joueur"}</h3>
            
            <form onSubmit={handleFormSubmit}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                <div>
                  <label htmlFor="player-firstname-input">Prénom* :</label>
                  <input 
                    type="text" 
                    id="player-firstname-input"
                    value={playerFirstName} 
                    onChange={(e) => setPlayerFirstName(e.target.value)} 
                    onBlur={() => autoSavePlayer({ firstName: playerFirstName.trim() })}
                    maxLength={40}
                    required 
                  />
                </div>
                <div>
                  <label htmlFor="player-lastname-input">Nom :</label>
                  <input 
                    type="text" 
                    id="player-lastname-input"
                    value={playerLastName} 
                    onChange={(e) => setPlayerLastName(e.target.value)} 
                    onBlur={() => autoSavePlayer({ lastName: playerLastName.trim() })}
                    maxLength={40}
                  />
                </div>
              </div>

              <label htmlFor="player-birth-input">Date de naissance (DOB) :</label>
              <input 
                type="date" 
                id="player-birth-input"
                value={playerDob} 
                onChange={(e) => setPlayerDob(e.target.value)} 
                onBlur={() => autoSavePlayer({ dob: playerDob })}
              />

              <label htmlFor="player-phone-input">Téléphone :</label>
              <input 
                type="tel" 
                id="player-phone-input"
                value={playerPhone} 
                onChange={(e) => setPlayerPhone(e.target.value)} 
                onBlur={() => autoSavePlayer({ phone: playerPhone.trim() })}
                maxLength={20}
              />

              <label htmlFor="player-email-input">Email(s) (mail) :</label>
              <textarea 
                id="player-email-input"
                value={playerEmail} 
                onChange={(e) => setPlayerEmail(e.target.value)} 
                onBlur={() => {
                  const emailArr = playerEmail
                    .split(/[,\n]+/)
                    .map(mail => mail.trim())
                    .filter(mail => mail);
                  const email = emailArr.join(', ');
                  autoSavePlayer({ email });
                }}
                rows={2}
                maxLength={200}
                placeholder="ex : alice@email.com, alice@club.fr&#10;(une adresse par ligne ou séparées par virgule)"
              />

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '8px' }}>
                <div>
                  <label htmlFor="player-arbitre-select">Grade d'arbitre :</label>
                  <select 
                    id="player-arbitre-select"
                    value={playerArbitre} 
                    onChange={(e) => {
                      const val = e.target.value as '0' | 'AN1' | 'AN2' | 'AN3';
                      setPlayerArbitre(val);
                      autoSavePlayer({ arbitre: val });
                    }}
                  >
                    <option value="0">0 (Non arbitre)</option>
                    <option value="AN1">AN1</option>
                    <option value="AN2">AN2</option>
                    <option value="AN3">AN3</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="player-bonnet-input">Numéro de bonnet :</label>
                  <input 
                    type="text" 
                    id="player-bonnet-input"
                    value={playerBonnet} 
                    onChange={(e) => setPlayerBonnet(e.target.value)} 
                    onBlur={() => autoSavePlayer({ bonnet: playerBonnet.trim() })}
                    maxLength={10}
                    placeholder="ex: 7"
                  />
                </div>
              </div>

              <PositionBufferManager 
                postesCompetition={playerPostesCompetition}
                postesSouhaites={playerPostesSouhaites}
                onChange={(comp, souh) => {
                  setPlayerPostesCompetition(comp);
                  setPlayerPostesSouhaites(souh);
                  autoSavePlayer({ postes_competition: comp, postes_souhaites: souh });
                }}
              />

              <label>Affectation équipe(s) :</label>
              {data.teams.length === 0 ? (
                <p className="text-secondary" style={{ fontSize: '0.9rem', marginBottom: '16px' }}>Aucune équipe enregistrée.</p>
              ) : (
                <div className="checkbox-list" style={{ maxHeight: '150px', overflowY: 'auto', marginBottom: playerTeams.length === 0 ? '12px' : '16px' }}>
                  {data.teams.map(team => (
                    <div key={team.id_equipe} className="checkbox-row">
                      <input 
                        type="checkbox" 
                        id={`team-select-${team.id_equipe}`}
                        checked={playerTeams.includes(team.name)}
                        onChange={(e) => handleTeamCheckboxChange(team.name, e.target.checked)}
                      />
                      <label htmlFor={`team-select-${team.id_equipe}`}>{team.name}</label>
                    </div>
                  ))}
                </div>
              )}

              {/* Le niveau indicatif n'est disponible et remplissable QUE pour les joueurs sans équipe club */}
              {playerTeams.length === 0 && (
                <div style={{ marginBottom: '16px', padding: '12px', background: 'rgba(168, 85, 247, 0.08)', borderRadius: '10px', border: '1px solid rgba(168, 85, 247, 0.25)' }}>
                  <label htmlFor="player-level-select" style={{ color: '#c084fc', fontWeight: 'bold', marginBottom: '6px', display: 'block' }}>
                    🏷️ Niveau indicatif (Joueur sans équipe / Invité) :
                  </label>
                  <select
                    id="player-level-select"
                    value={playerLevel}
                    onChange={(e) => {
                      const val = e.target.value;
                      setPlayerLevel(val);
                      autoSavePlayer({ level: val });
                    }}
                    style={{
                      background: 'var(--input-bg)',
                      border: '1px solid var(--surface-border)',
                      borderRadius: '8px',
                      padding: '10px 12px',
                      color: 'var(--text-primary)',
                      width: '100%',
                      margin: 0
                    }}
                  >
                    <option value="">Aucun niveau indicatif</option>
                    <option value="1M">1M (Division 1 Masculine / Haut Niveau)</option>
                    <option value="2M">2M (Division 2 Masculine)</option>
                    <option value="3">3 (Division 3)</option>
                    <option value="4">4 (Division 4 / Loisir)</option>
                    <option value="1F">1F (Division 1 Féminine)</option>
                    <option value="Junior">Junior (U19)</option>
                    <option value="Cadet">Cadet (U16)</option>
                  </select>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '6px' }}>
                    💡 Ce joueur n'a aucune équipe club : ce niveau permet à l'algorithme d'entraînement (Option D) de lui assigner un équivalent de niveau.
                  </div>
                </div>
              )}

              <div className="buttons-row" style={{ marginTop: '24px' }}>
                {editingPlayerId && (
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

      {pdfModalData && (
        <PlayerPdfExportModal
          playerFirstName={pdfModalData.playerFirstName}
          playerLastName={pdfModalData.playerLastName}
          teamName={pdfModalData.teamName}
          sessions={pdfModalData.sessions}
          onClose={() => setPdfModalData(null)}
        />
      )}
    </div>
  );
};
