import React, { useState, useEffect, useLayoutEffect, useRef, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useData } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';
import { Login } from './Login';
import { EventCard } from '../components/EventCard';
import { EventDetailModal } from '../components/EventDetailModal';
import type { EventData } from '../types';
import { 
  Shield, History, Users, LogOut, KeyRound, Brain,
  ChevronLeft, ChevronRight, Smartphone, Palette, Bell, Database, Bug, Trash2, LogIn,
  Sparkles, MoveHorizontal, ExternalLink, ArrowRight, CheckCircle2, Activity,
  X, UserCheck, ArrowUpDown, AlertTriangle, User, Eye, EyeOff, Globe, Search, Building2, SlidersHorizontal
} from 'lucide-react';
import { MultiClubGroupsManager } from '../components/MultiClubGroupsManager';
import { TimelineDisplaySettings } from '../components/TimelineDisplaySettings';
import { useLanguage, LANGUAGE_OPTIONS, type AppLanguage } from '../context/LanguageContext';
import { ServerTrafficSection } from '../components/ServerTrafficSection';
import { getPlayerShortNamesMap } from '../utils/nameUtils';
import { PositionBufferManager } from '../components/PositionBufferManager';
import { OnlineBadge } from '../components/OnlineBadge';
import { PasswordRequirementsIndicator } from '../components/PasswordRequirementsIndicator';
import { checkPasswordStrength } from '../utils/passwordPolicy';



function urlBase64ToUint8Array(base64String: string) {
  const padding = '='.repeat((4 - base64String.length % 4) % 4);
  const base64 = (base64String + padding)
    .replace(/\-/g, '+')
    .replace(/_/g, '/');

  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);

  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

// Chargement paresseux de SheetJS depuis le CDN officiel (version >=0.20 patchee :
// evite les CVE prototype-pollution/ReDoS de xlsx@0.18.5 sur npm). Aucune dependance
// bundlee, aucun impact sur le build ; necessite une connexion au 1er import .xlsx.
// (Durcissement possible : ajouter un attribut integrity SRI + basculer sur une dep
//  bundlee si un import hors-ligne devient necessaire.)
let sheetJsPromise: Promise<any> | null = null;
const loadSheetJS = (): Promise<any> => {
  if ((window as any).XLSX) return Promise.resolve((window as any).XLSX);
  if (sheetJsPromise) return sheetJsPromise;
  sheetJsPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js';
    script.async = true;
    script.onload = () => {
      if ((window as any).XLSX) resolve((window as any).XLSX);
      else reject(new Error('SheetJS charge mais indisponible.'));
    };
    script.onerror = () => {
      sheetJsPromise = null;
      reject(new Error('Impossible de charger SheetJS (connexion requise pour le 1er import .xlsx).'));
    };
    document.head.appendChild(script);
  });
  return sheetJsPromise;
};

const extractEntityNameFromLog = (log: any, type: string) => {
  let val: any = null;
  try {
    val = JSON.parse(log.new_value || log.old_value || '{}');
  } catch(e) {}
  if (!val) return '';
  if (type === 'player') return `${val.firstName || ''} ${val.lastName || ''}`.trim();
  if (type === 'team') return val.name || '';
  if (type === 'event') return `${val.type || 'Événement'} ${val.date || ''}`.trim();
  if (type === 'match') return `${val.date || ''} vs ${val.opponent || ''}`;
  return '';
};

export const Settings: React.FC<{ isActiveView?: boolean }> = () => {
  const { 
    data, 
    trash, 
    addTeam,
    importData, 
    restoreEvent, 
    restorePlayer, 
    restoreTeam, 
    restoreMatch,
    restoreAll, 
    clearTrash, 
    deleteAllData,
    rollbackLog,
    notifBrowser,
    notifReminderHours,
    notifCancel,
    notifReminder,
    notifReminderTime,
    notifCancelIfResponded,
    notifVideo,
    updateNotificationSettings
  } = useData();

  const { user, token, logout, updateUserSession } = useAuth();
  const { language, setLanguage, t, currentLanguageOption } = useLanguage();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const sqlFileInputRef = useRef<HTMLInputElement>(null);
  const notesFileInputRef = useRef<HTMLInputElement>(null);

  const [selectedLogEvent, setSelectedLogEvent] = useState<EventData | null>(null);

  // Mettre à jour l'événement sélectionné si les données changent en arrière-plan
  useEffect(() => {
    if (selectedLogEvent) {
      const updatedEvent = data.events.find(e => e.id === selectedLogEvent.id);
      if (updatedEvent && JSON.stringify(updatedEvent) !== JSON.stringify(selectedLogEvent)) {
        setSelectedLogEvent(updatedEvent);
      }
    }
  }, [data.events, selectedLogEvent]);

  // Thème visuel
  const [theme, setTheme] = useState(() => { return localStorage.getItem('theme') || 'system'; });
  // Couleur secondaire
  const [secondaryColor] = useState(() => localStorage.getItem('secondaryColor') || '#3b82f6');
  // Mode d'importation
  const [importMode, setImportMode] = useState<'replace' | 'merge'>('replace');

  // Bug Report states
  const [bugReportText, setBugReportText] = useState('');
  const [bugReportFile, setBugReportFile] = useState<File | null>(null);
  const [bugReportsList, setBugReportsList] = useState<any[]>([]);
  const [bugReportsLoading, setBugReportsLoading] = useState(false);

  const isKaelig = (name?: string) => Boolean(name && name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "") === 'kaelig');
  const canViewBugReports = Boolean(user && (user.role === 'admin' || isKaelig(user.username)));

  const fetchBugReports = async () => {
    if (!canViewBugReports) return;
    setBugReportsLoading(true);
    try {
      const res = await fetch(`${API_URL}/admin/bug-reports`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setBugReportsList(data.reports || []);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setBugReportsLoading(false);
    }
  };

  useEffect(() => {
    if (canViewBugReports) {
      fetchBugReports();
    }
  }, [user, token]);

  const handleBugReportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bugReportText.trim() && !bugReportFile) {
      alert("Veuillez fournir une description ou une pièce jointe.");
      return;
    }

    try {
      let attachment_b64 = '';
      let attachment_name = '';

      if (bugReportFile) {
        const reader = new FileReader();
        const base64Promise = new Promise<string>((resolve) => {
          reader.onload = () => resolve(reader.result as string);
        });
        reader.readAsDataURL(bugReportFile);
        attachment_b64 = await base64Promise;
        attachment_name = bugReportFile.name;
      }

      const res = await fetch(`${API_URL}/bug-report`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ text: bugReportText, attachment_b64, attachment_name })
      });

      if (res.ok) {
        alert("Rapport envoyé avec succès !");
        setBugReportText('');
        setBugReportFile(null);
      } else {
        throw new Error("Erreur serveur");
      }
    } catch (err) {
      console.error(err);
      alert("Erreur lors de l'envoi du rapport.");
    }
  };

  // Web Push states
  const [isPushSubscribed, setIsPushSubscribed] = useState(false);
  const [pushSupported, setPushSupported] = useState(false);
  const [pushLoading, setPushLoading] = useState(true);

  // Self account deletion states
  const [showDeleteAccountModal, setShowDeleteAccountModal] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);

  const handleDeleteOwnAccount = async () => {
    if (deleteConfirmText.trim().toUpperCase() !== 'SUPPRIMER') {
      alert("Veuillez saisir exactement 'SUPPRIMER' pour confirmer la suppression.");
      return;
    }
    setIsDeletingAccount(true);
    try {
      const res = await fetch(`${API_URL}/users/me`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });
      const result = await res.json();
      if (res.ok) {
        alert("Votre compte et vos données personnelles ont été supprimés avec succès.");
        setShowDeleteAccountModal(false);
        logout();
      } else {
        alert(`Erreur : ${result.error || 'Impossible de supprimer le compte.'}`);
      }
    } catch (err: any) {
      alert(`Erreur réseau : ${err.message}`);
    } finally {
      setIsDeletingAccount(false);
    }
  };

  // Check support and subscription status on load
  useEffect(() => {
    if ('serviceWorker' in navigator && 'PushManager' in window) {
      setPushSupported(true);
      navigator.serviceWorker.ready.then(async (reg) => {
        const sub = await reg.pushManager.getSubscription();
        setIsPushSubscribed(!!sub);
        setPushLoading(false);
      }).catch(err => {
        console.error('Error checking push subscription:', err);
        setPushLoading(false);
      });
    } else {
      setPushSupported(false);
      setPushLoading(false);
    }
  }, []);

  const handlePushToggle = async (checked: boolean) => {
    if (!pushSupported) {
      alert("Les notifications Push ne sont pas supportées par ce navigateur.");
      return;
    }
    setPushLoading(true);
    try {
      if (checked) {
        // Request permission FIRST to keep the user gesture context alive
        const permission = await Notification.requestPermission();
        if (permission !== 'granted') {
          alert("L'autorisation de notification a été refusée par votre navigateur (ou bloquée par Android). Allez dans Paramètres d'Android > Applications > Chrome > Notifications pour vérifier que Chrome a bien le droit d'envoyer des notifications.");
          setPushLoading(false);
          return;
        }

        const reg = await navigator.serviceWorker.ready;

        // Fetch VAPID key
        const keyRes = await fetch(`${API_URL}/notifications/vapid-key`, {
          headers: { 'Authorization': `Bearer ${token}` }
        });
        if (!keyRes.ok) {
          throw new Error("Impossible de récupérer la clé de notification.");
        }
        const { publicKey } = await keyRes.json();
        if (!publicKey) {
          throw new Error("Clé publique de notification manquante.");
        }

        const applicationServerKey = urlBase64ToUint8Array(publicKey);
        const sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey
        });

        // Send to backend
        const subRes = await fetch(`${API_URL}/notifications/subscribe`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify({ subscription: sub })
        });
        if (!subRes.ok) {
          throw new Error("Erreur lors de l'enregistrement de l'abonnement côté serveur.");
        }

        setIsPushSubscribed(true);
        alert("Appareil bien inscrit pour les notifications push !");
      } else {
        // Unsubscribe
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.getSubscription();
        if (sub) {
          await sub.unsubscribe();
          
          // Send to backend
          await fetch(`${API_URL}/notifications/unsubscribe`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({ subscription: sub })
          });
        }
        setIsPushSubscribed(false);
      }
    } catch (err: any) {
      console.error(err);
      alert("Erreur push : " + err.message);
    } finally {
      setPushLoading(false);
    }
  };

  const handleTestNotification = async () => {
    try {
      const res = await fetch(`${API_URL}/notifications/test`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (!res.ok) throw new Error("Erreur serveur lors de l'envoi");
      window.dispatchEvent(new CustomEvent('tour-notification-tested'));
      alert("Notification de test envoyée au serveur ! Vérifiez votre appareil.");
    } catch (err: any) {
      window.dispatchEvent(new CustomEvent('tour-notification-tested'));
      alert("Erreur: " + err.message);
    }
  };

  // Appliquer le thème visuel
  useEffect(() => {
    localStorage.setItem('theme', theme);
    if (theme === 'system') {
      document.documentElement.removeAttribute('data-theme');
    } else {
      document.documentElement.setAttribute('data-theme', theme);
    }
  }, [theme]);

  // Appliquer la couleur secondaire
  useEffect(() => {
    localStorage.setItem('secondaryColor', secondaryColor);
    document.documentElement.style.setProperty('--secondary', secondaryColor);
    document.documentElement.style.setProperty('--primary-color', secondaryColor);
  }, [secondaryColor]);



  // Exporter les données au format JSON
  const handleExport = () => {
    if (!user) {
      alert("Vous devez être connecté pour exporter les données.");
      return;
    }
    const exportObj: any = {
      events: data.events,
      players: data.players,
      teams: data.teams,
      matchs: data.matchs
    };
    if (user?.role === 'admin') {
      exportObj.users = usersList;
    }
    const blob = new Blob([JSON.stringify(exportObj, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    
    const now = new Date();
    const pad = (n: number) => n.toString().padStart(2, '0');
    const dateStr = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}-${pad(now.getHours())}-${pad(now.getMinutes())}-${pad(now.getSeconds())}`;
    
    a.download = `sport_presence_data_${dateStr}.json`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 100);
  };

  // Importer les données
  const handleImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const json = JSON.parse(event.target?.result as string);
        await importData(json, importMode);
        alert("Données importées avec succès !");
      } catch (error: any) {
        alert("Erreur lors de l'importation : " + (error.message || error));
      }
    };
    reader.readAsText(file);
  };

  const handleClearTrash = () => {
    if (window.confirm("Vider définitivement la corbeille ?")) {
      clearTrash();
    }
  };

  const handleRestoreAll = () => {
    restoreAll();
    alert("Tous les éléments ont été restaurés !");
  };

  const handleDeleteAllData = () => {
    if (window.confirm("Supprimer définitivement TOUTES les données et vider la corbeille ? Cette action est irréversible !")) {
      deleteAllData();
      alert("Toutes les données ont été effacées.");
    }
  };



  // User management states
  const [usersList, setUsersList] = useState<any[]>([]);
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<'player' | 'admin'>('player');
  const [newPlayerId, setNewPlayerId] = useState<string>('');
  const [newFirstName, setNewFirstName] = useState('');
  const [newLastName, setNewLastName] = useState('');
  const [newUserClubId, setNewUserClubId] = useState('');
  const [firstNameTouched, setFirstNameTouched] = useState(false);

  const handleUsernameChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setNewUsername(e.target.value);
    if (!firstNameTouched) {
      setNewFirstName(e.target.value);
    }
  };
  const [userMsg, setUserMsg] = useState({ text: '', type: '' });
  const [syncingPlayers, setSyncingPlayers] = useState(false);

  const shortNamesMap = getPlayerShortNamesMap(data.players);

  const teamNamesMap = useMemo(() => {
    const map: Record<string, string> = {};
    if (data?.teams) {
      data.teams.forEach(t => {
        if (t.id_equipe && t.name) map[t.id_equipe] = t.name;
        if ((t as any).id && t.name) map[(t as any).id] = t.name;
      });
    }
    if (trash?.teams) {
      trash.teams.forEach(t => {
        if (t.id_equipe && t.name) map[t.id_equipe] = t.name;
        if ((t as any).id && t.name) map[(t as any).id] = t.name;
      });
    }
    return map;
  }, [data?.teams, trash?.teams]);

  // Joueurs triés par ordre alphabétique
  const sortedPlayers = useMemo(() => {
    return [...data.players].sort((a, b) => {
      const nameA = (shortNamesMap[a.id] || `${a.firstName} ${a.lastName || ''}`).toLowerCase();
      const nameB = (shortNamesMap[b.id] || `${b.firstName} ${b.lastName || ''}`).toLowerCase();
      return nameA.localeCompare(nameB, 'fr', { sensitivity: 'base' });
    });
  }, [data.players, shortNamesMap]);

  // Comptes utilisateurs triés par ordre alphabétique + recherche
  const [userSearchQuery, setUserSearchQuery] = useState('');
  const [dataManagementTab, setDataManagementTab] = useState<'players' | 'teams' | 'clubs' | 'groups'>('players');
  // Création d'équipe depuis Paramètres > Gestion des données > Équipes
  const [newSettingsTeamName, setNewSettingsTeamName] = useState('');
  const [newSettingsTeamClubId, setNewSettingsTeamClubId] = useState('');
  const [newSettingsTeamPlayerIds, setNewSettingsTeamPlayerIds] = useState<string[]>([]);
  const [newSettingsTeamCoachIds, setNewSettingsTeamCoachIds] = useState<string[]>([]);
  const [newSettingsTeamSearch, setNewSettingsTeamSearch] = useState('');
  const [newSettingsTeamMsg, setNewSettingsTeamMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const sortedUsersList = useMemo(() => {
    return [...usersList].sort((a, b) => {
      const nameA = (a.username || a.first_name || '').toLowerCase();
      const nameB = (b.username || b.first_name || '').toLowerCase();
      return nameA.localeCompare(nameB, 'fr', { sensitivity: 'base' });
    });
  }, [usersList]);

  const filteredUsersList = useMemo(() => {
    const q = userSearchQuery
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    if (!q) return sortedUsersList;
    return sortedUsersList.filter((u: any) => {
      const linkedName = u.player_id
        ? shortNamesMap[u.player_id] || `${u.first_name || ''} ${u.last_name || ''}`
        : `${u.first_name || ''} ${u.last_name || ''}`;
      const roleStr = u.role === 'admin' ? 'admin administrateur' : 'joueur player';
      const haystack = `${u.username || ''} ${linkedName} ${u.first_name || ''} ${u.last_name || ''} ${roleStr}`
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
      return haystack.includes(q);
    });
  }, [sortedUsersList, userSearchQuery, shortNamesMap]);

  // Nombre de joueurs de la base sans compte utilisateur lié
  const unlinkedPlayersCount = useMemo(() => {
    const linkedPlayerIds = new Set(usersList.map((u: any) => u.player_id).filter(Boolean));
    return data.players.filter(p => !linkedPlayerIds.has(p.id)).length;
  }, [usersList, data.players]);

  // Audit log states
  const [logsList, setLogsList] = useState<any[]>([]);
  const [logsLoading, setLogsLoading] = useState(false);
  const [logUserFilter, setLogUserFilter] = useState<string>('');
  const [logTargetPlayerFilter, setLogTargetPlayerFilter] = useState<string>('');
  const [logOnlyThirdParty, setLogOnlyThirdParty] = useState<boolean>(false);
  const [logSortOrder, setLogSortOrder] = useState<'desc' | 'asc'>('desc');

  // Edit user password states
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [editPassword, setEditPassword] = useState('');
  const [showEditPassword, setShowEditPassword] = useState(false);
  const [showNewUserPassword, setShowNewUserPassword] = useState(false);

  // Own profile & password change states
  const [ownUsername, setOwnUsername] = useState('');
  const [ownFirstName, setOwnFirstName] = useState('');
  const [ownLastName, setOwnLastName] = useState('');
  const [ownDob, setOwnDob] = useState('');
  const [ownEmail, setOwnEmail] = useState('');
  const [ownPhone, setOwnPhone] = useState('');
  const [ownBonnet, setOwnBonnet] = useState('');
  const [ownArbitreLevel, setOwnArbitreLevel] = useState('');
  const [ownPostesCompetition, setOwnPostesCompetition] = useState<string[]>([]);
  const [ownPostesSouhaites, setOwnPostesSouhaites] = useState<string[]>([]);
  const [ownNewPassword, setOwnNewPassword] = useState('');
  const [ownConfirmPassword, setOwnConfirmPassword] = useState('');
  const [showOwnPassword, setShowOwnPassword] = useState(false);
  const [ownProfileMsg, setOwnProfileMsg] = useState({ text: '', type: '' });

  useEffect(() => {
    if (user) {
      setOwnUsername(user.username || '');
      if (user.playerId) {
        const player = data.players.find(p => p.id === user.playerId);
        if (player) {
          setOwnFirstName(player.firstName || '');
          setOwnLastName(player.lastName || '');
          setOwnDob(player.dob || '');
          setOwnEmail((Array.isArray(player.email) ? player.email[0] : player.email) || '');
          setOwnPhone(player.phone || '');
          setOwnBonnet(player.bonnet || '');
          setOwnArbitreLevel(player.arbitre || '0');
          setOwnPostesCompetition(player.postes_competition ? (typeof player.postes_competition === 'string' ? JSON.parse(player.postes_competition) : player.postes_competition) : []);
          setOwnPostesSouhaites(player.postes_souhaites ? (typeof player.postes_souhaites === 'string' ? JSON.parse(player.postes_souhaites) : player.postes_souhaites) : []);
        }
      }
    }
  }, [user, data.players]);

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (ownNewPassword) {
      const strength = checkPasswordStrength(ownNewPassword);
      if (!strength.isValid) {
        setOwnProfileMsg({ text: strength.errorMessage || 'Le mot de passe ne respecte pas les critères de sécurité.', type: 'error' });
        return;
      }
    }
    if (ownNewPassword && ownNewPassword !== ownConfirmPassword) {
      setOwnProfileMsg({ text: 'Les mots de passe ne correspondent pas', type: 'error' });
      return;
    }
    try {
      const res = await fetch(`${API_URL}/users/me/profile`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ 
          username: ownUsername,
          password: ownNewPassword || undefined,
          firstName: ownFirstName,
          lastName: ownLastName,
          dob: ownDob,
          email: ownEmail,
          phone: ownPhone,
          bonnet: ownBonnet,
          arbitreLevel: ownArbitreLevel,
          postesCompetition: ownPostesCompetition,
          postesSouhaites: ownPostesSouhaites
        })
      });
      const resData = await res.json();
      if (!res.ok) {
        throw new Error(resData.error || 'Erreur lors de la modification');
      }
      if (resData.token && resData.user) {
        updateUserSession(resData.token, resData.user);
      }
      setOwnProfileMsg({ text: 'Profil et mot de passe modifiés avec succès !', type: 'success' });
      setOwnNewPassword('');
      setOwnConfirmPassword('');
      // Optionally wait a bit then refresh window if critical info changed, but user can just logout.
    } catch (err: any) {
      setOwnProfileMsg({ text: err.message, type: 'error' });
    }
  };

  const API_URL = '/api';

  const fetchUsers = async () => {
    if (!token) return;
    try {
      const res = await fetch(`${API_URL}/auth/users`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setUsersList(data.users || data || []);
      }
    } catch (e) {
      console.error("Failed to fetch users", e);
    }
  };

  // Export CSV des resultats de matchs entre equipes d'entrainement (19/07/2026,
  // idee de Lucas + Kaelig) : compositions + scores, pour constituer une base de
  // donnees long terme (cf. table training_matches).
  const handleExportTrainingMatches = async () => {
    try {
      const res = await fetch(`${API_URL}/training-matches/export`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new Error(text || `Erreur serveur (${res.status})`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const now = new Date();
      const pad = (n: number) => n.toString().padStart(2, '0');
      a.download = `resultats_matchs_${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.csv`;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => {
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      }, 100);
    } catch (err: any) {
      alert("Erreur lors de l'export des résultats de matchs : " + err.message);
    }
  };

  const handleExportSql = async () => {
    try {
      const res = await fetch(`${API_URL}/database/download`, {
        headers: {
          ...(token ? { 'Authorization': `Bearer ${token}` } : {})
        }
      });
      if (!res.ok) {
        const errorText = await res.text();
        throw new Error(errorText || "Erreur de téléchargement");
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      
      const now = new Date();
      const pad = (n: number) => n.toString().padStart(2, '0');
      const dateStr = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}-${pad(now.getHours())}-${pad(now.getMinutes())}`;
      
      a.download = `sport_presence_${dateStr}.db`;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => {
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      }, 100);
    } catch (err: any) {
      alert("Erreur lors de l'export SQL : " + err.message);
    }
  };

  const handleImportSql = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!window.confirm("Attention : cette action va REMPLACER l'intégralité de la base de données actuelle par celle-ci. Êtes-vous sûr de vouloir continuer ?")) {
      e.target.value = '';
      return;
    }

    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const arrayBuffer = event.target?.result as ArrayBuffer;

        // Send as raw binary (application/octet-stream) — 33% smaller than base64 JSON,
        // avoiding Nginx 413 "Request Entity Too Large" errors.
        const res = await fetch(`${API_URL}/database/import-binary`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/octet-stream',
            ...(token ? { 'Authorization': `Bearer ${token}` } : {})
          },
          body: arrayBuffer
        });

        if (!res.ok) {
          // Try JSON first, fall back to text (covers HTML 413/502 from Nginx)
          let errMsg = `Erreur HTTP ${res.status}`;
          const contentType = res.headers.get('content-type') || '';
          if (contentType.includes('application/json')) {
            const errData = await res.json();
            errMsg = errData.error || errMsg;
          } else {
            const text = await res.text();
            if (res.status === 413) {
              errMsg = "Fichier trop volumineux pour le serveur (limite dépassée). Contactez l'administrateur serveur pour augmenter client_max_body_size dans Nginx.";
            } else {
              errMsg = `Erreur serveur (${res.status}) : réponse inattendue. Vérifiez les logs du serveur.`;
            }
            console.error('Non-JSON error response:', text.slice(0, 500));
          }
          throw new Error(errMsg);
        }

        alert("Base de données SQL importée et rechargée avec succès ! L'application va se recharger.");
        window.location.reload();
      } catch (error: any) {
        alert("Erreur lors de l'importation SQL : " + error.message);
      } finally {
        e.target.value = '';
      }
    };
    reader.readAsArrayBuffer(file);
  };

  // Import des notes de niveau (/20) depuis le fichier Excel maitre.
  // Parsing cote client (SheetJS via CDN) -> POST JSON [{ id, note }] a l'API admin.
  // Colonnes detectees de facon tolerante : "ID" et une colonne commencant par "note".
  const handleNotesImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const XLSX = await loadSheetJS();
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const sheet = wb.Sheets[wb.SheetNames[0]];
      // array-of-arrays : le fichier maitre a un titre + des consignes avant l'en-tete,
      // donc l'en-tete n'est PAS en ligne 1 (il est en ligne 6). On le localise dynamiquement.
      const aoa: any[][] = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });

      const norm = (s: any) => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
      let idCol = -1, noteCol = -1, headerRow = -1;
      for (let i = 0; i < aoa.length; i++) {
        const cells = (aoa[i] || []).map(norm);
        const ci = cells.findIndex(c => c === 'id');
        const cn = cells.findIndex(c => c.startsWith('note'));
        if (ci !== -1 && cn !== -1) { headerRow = i; idCol = ci; noteCol = cn; break; }
      }
      if (headerRow === -1) {
        throw new Error('En-tete introuvable : il faut une colonne "ID" et une colonne "Note".');
      }

      // On n'envoie que les lignes avec un ID ET une note renseignee.
      // Case vide => ligne ignoree => la note precedente est conservee en base.
      // Le serveur valide ensuite l'existence de l'ID et la borne 0-20.
      const notes: { id: string; note: any }[] = [];
      for (let i = headerRow + 1; i < aoa.length; i++) {
        const row = aoa[i] || [];
        const id = String(row[idCol] ?? '').trim();
        const rawNote = row[noteCol];
        if (id === '' || rawNote === '' || rawNote == null) continue;
        notes.push({ id, note: rawNote });
      }
      if (notes.length === 0) throw new Error('Aucune ligne exploitable (ID + Note).');

      const res = await fetch(`${API_URL}/players/notes/import`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ notes })
      });
      const resData = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(resData.error || `Erreur serveur (${res.status})`);

      let msg = `Import termine : ${resData.updated} note(s) mise(s) a jour.`;
      if (resData.unknown?.length) msg += `\n${resData.unknown.length} ID inconnu(s) ignore(s) : ${resData.unknown.join(', ')}`;
      if (resData.invalid?.length) msg += `\n${resData.invalid.length} ligne(s) rejetee(s) (note hors 0-20).`;
      alert(msg);
    } catch (err: any) {
      alert("Erreur lors de l'import des notes : " + (err.message || err));
    } finally {
      e.target.value = '';
    }
  };

  // Helper: extraire les identifiants des joueurs dont la présence a été modifiée par un log
  const getLogTargetPlayerIds = (log: any): string[] => {
    if (!log) return [];
    const pids = new Set<string>();
    try {
      const oldVal = log.old_value ? (typeof log.old_value === 'string' ? JSON.parse(log.old_value) : log.old_value) : null;
      const newVal = log.new_value ? (typeof log.new_value === 'string' ? JSON.parse(log.new_value) : log.new_value) : null;

      if (log.action === 'UPDATE_RSVP') {
        if (newVal?.playerId) pids.add(String(newVal.playerId));
        if (oldVal?.playerId) pids.add(String(oldVal.playerId));
      } else if (log.action === 'ROLLBACK') {
        if (newVal?.playerId) pids.add(String(newVal.playerId));
        if (oldVal?.playerId) pids.add(String(oldVal.playerId));
        if (oldVal?.rolled_back_log) {
          const rb = oldVal.rolled_back_log;
          if (rb.action === 'UPDATE_RSVP') {
            const rbOld = rb.old_value ? (typeof rb.old_value === 'string' ? JSON.parse(rb.old_value) : rb.old_value) : null;
            const rbNew = rb.new_value ? (typeof rb.new_value === 'string' ? JSON.parse(rb.new_value) : rb.new_value) : null;
            if (rbNew?.playerId) pids.add(String(rbNew.playerId));
            if (rbOld?.playerId) pids.add(String(rbOld.playerId));
          }
        }
      } else if (log.entity_type === 'event' && log.action === 'UPDATE' && (oldVal || newVal)) {
        const oldPres = new Set<string>(Array.isArray(oldVal?.joueursPresents) ? oldVal.joueursPresents.map(String) : []);
        const newPres = new Set<string>(Array.isArray(newVal?.joueursPresents) ? newVal.joueursPresents.map(String) : []);
        const oldAbs = new Set<string>(Array.isArray(oldVal?.joueursAbsents) ? oldVal.joueursAbsents.map(String) : []);
        const newAbs = new Set<string>(Array.isArray(newVal?.joueursAbsents) ? newVal.joueursAbsents.map(String) : []);
        const oldNJ = new Set<string>(Array.isArray(oldVal?.joueursNonJoueurs) ? oldVal.joueursNonJoueurs.map(String) : []);
        const newNJ = new Set<string>(Array.isArray(newVal?.joueursNonJoueurs) ? newVal.joueursNonJoueurs.map(String) : []);

        for (const id of oldPres) if (!newPres.has(id)) pids.add(id);
        for (const id of newPres) if (!oldPres.has(id)) pids.add(id);
        for (const id of oldAbs) if (!newAbs.has(id)) pids.add(id);
        for (const id of newAbs) if (!oldAbs.has(id)) pids.add(id);
        for (const id of oldNJ) if (!newNJ.has(id)) pids.add(id);
        for (const id of newNJ) if (!oldNJ.has(id)) pids.add(id);

        const allRetardKeys = new Set([...Object.keys(oldVal?.retard || {}), ...Object.keys(newVal?.retard || {})]);
        for (const id of allRetardKeys) {
          if ((oldVal?.retard?.[id] || 0) !== (newVal?.retard?.[id] || 0)) pids.add(String(id));
        }
        const allDepartKeys = new Set([...Object.keys(oldVal?.departAnticipe || {}), ...Object.keys(newVal?.departAnticipe || {})]);
        for (const id of allDepartKeys) {
          if ((oldVal?.departAnticipe?.[id] || '') !== (newVal?.departAnticipe?.[id] || '')) pids.add(String(id));
        }
      }
    } catch (e) {}
    return Array.from(pids);
  };

  // Helper: vérifier si une modification de présence a été faite par un tiers (A a modifié B)
  const isLogThirdPartyModification = (log: any): boolean => {
    const pids = getLogTargetPlayerIds(log);
    if (pids.length === 0) return false;
    const authorUser = usersList.find((u: any) => u.username === log.username || u.id === log.user_id);
    const authorPlayerId = authorUser?.player_id;
    return pids.some(pid => !authorPlayerId || String(authorPlayerId) !== pid);
  };

  const fetchLogs = async (
    userToFilter?: string,
    playerToFilter?: string,
    thirdParty?: boolean,
    sort?: 'desc' | 'asc'
  ) => {
    if (!token) return;
    setLogsLoading(true);
    try {
      const targetUser = userToFilter !== undefined ? userToFilter : logUserFilter;
      const targetPlayer = playerToFilter !== undefined ? playerToFilter : logTargetPlayerFilter;
      const isThirdParty = thirdParty !== undefined ? thirdParty : logOnlyThirdParty;
      const currentSort = sort !== undefined ? sort : logSortOrder;

      const params = new URLSearchParams();
      if (targetUser) params.set('username', targetUser);
      if (targetPlayer) params.set('targetPlayerId', targetPlayer);
      if (isThirdParty) params.set('onlyThirdParty', 'true');
      if (currentSort) params.set('sort', currentSort);

      const queryString = params.toString();
      const url = queryString 
        ? `${API_URL}/admin/logs?${queryString}` 
        : `${API_URL}/admin/logs`;
      const res = await fetch(url, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const list = await res.json();
        setLogsList(list.logs || list || []);
      }
    } catch (e) {
      console.error("Failed to fetch logs", e);
    } finally {
      setLogsLoading(false);
    }
  };

  const handleUserFilterChange = (selectedUser: string) => {
    setLogUserFilter(selectedUser);
    fetchLogs(selectedUser, logTargetPlayerFilter, logOnlyThirdParty, logSortOrder);
  };

  const handleTargetPlayerFilterChange = (selectedPlayer: string) => {
    setLogTargetPlayerFilter(selectedPlayer);
    fetchLogs(logUserFilter, selectedPlayer, logOnlyThirdParty, logSortOrder);
  };

  const handleOnlyThirdPartyChange = (thirdParty: boolean) => {
    setLogOnlyThirdParty(thirdParty);
    fetchLogs(logUserFilter, logTargetPlayerFilter, thirdParty, logSortOrder);
  };

  const handleSortOrderChange = (sort: 'desc' | 'asc') => {
    setLogSortOrder(sort);
    fetchLogs(logUserFilter, logTargetPlayerFilter, logOnlyThirdParty, sort);
  };

  const handleResetFilters = () => {
    setLogUserFilter('');
    setLogTargetPlayerFilter('');
    setLogOnlyThirdParty(false);
    setLogSortOrder('desc');
    fetchLogs('', '', false, 'desc');
  };

  // Liste des utilisateurs disponibles pour le filtre des logs (auteurs)
  const availableLogUsers = useMemo(() => {
    const userMap = new Map<string, { username: string; count: number; displayName: string }>();
    
    // D'abord compter les logs déjà présents
    logsList.forEach(log => {
      const name = log.username || 'Inconnu';
      const existing = userMap.get(name);
      if (existing) {
        existing.count++;
      } else {
        userMap.set(name, { username: name, count: 1, displayName: name });
      }
    });

    // Compléter avec usersList pour afficher prénom/nom si le compte est lié à un joueur
    usersList.forEach((u: any) => {
      if (u.username) {
        let displayName = u.username;
        if (u.player_id) {
          const p = data.players.find(player => player.id === u.player_id);
          if (p) {
            displayName = `${u.username} (${p.firstName} ${p.lastName || ''})`.trim();
          }
        }
        const existing = userMap.get(u.username);
        if (existing) {
          existing.displayName = displayName;
        } else {
          userMap.set(u.username, { username: u.username, count: 0, displayName });
        }
      }
    });

    return Array.from(userMap.values()).sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      return a.username.localeCompare(b.username);
    });
  }, [logsList, usersList, data.players]);

  // Liste des joueurs disponibles pour le filtre des présences ciblées
  const availableTargetPlayers = useMemo(() => {
    const countMap = new Map<string, number>();
    let totalRsvp = 0;
    let totalThirdParty = 0;

    logsList.forEach(log => {
      const pids = getLogTargetPlayerIds(log);
      if (pids.length > 0) {
        totalRsvp++;
        if (isLogThirdPartyModification(log)) {
          totalThirdParty++;
        }
        pids.forEach(pid => {
          countMap.set(pid, (countMap.get(pid) || 0) + 1);
        });
      }
    });

    const withCount: { playerId: string; displayName: string; count: number }[] = [];
    const withoutCount: { playerId: string; displayName: string; count: number }[] = [];

    data.players.forEach(p => {
      const pid = String(p.id);
      const count = countMap.get(pid) || 0;
      const displayName = shortNamesMap[pid] || `${p.firstName} ${p.lastName || ''}`.trim();
      const item = { playerId: pid, displayName, count };
      if (count > 0) withCount.push(item);
      else withoutCount.push(item);
    });

    countMap.forEach((count, pid) => {
      if (!data.players.some(p => String(p.id) === pid)) {
        withCount.push({
          playerId: pid,
          displayName: shortNamesMap[pid] || `Joueur #${pid}`,
          count
        });
      }
    });

    withCount.sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      return a.displayName.localeCompare(b.displayName);
    });

    withoutCount.sort((a, b) => a.displayName.localeCompare(b.displayName));

    return {
      withCount,
      withoutCount,
      totalRsvp,
      totalThirdParty
    };
  }, [logsList, data.players, usersList, shortNamesMap]);

  // Logs filtrés et triés selon les critères actifs
  const filteredLogsList = useMemo(() => {
    let list = logsList;

    if (logUserFilter) {
      list = list.filter(log => log.username === logUserFilter || log.user_id === logUserFilter);
    }

    if (logTargetPlayerFilter) {
      if (logTargetPlayerFilter === 'all_rsvp') {
        list = list.filter(log => getLogTargetPlayerIds(log).length > 0);
      } else {
        list = list.filter(log => getLogTargetPlayerIds(log).includes(logTargetPlayerFilter));
      }
    }

    if (logOnlyThirdParty) {
      list = list.filter(log => isLogThirdPartyModification(log));
    }

    return [...list].sort((a, b) => {
      const tA = new Date(a.timestamp.replace(' ', 'T') + 'Z').getTime();
      const tB = new Date(b.timestamp.replace(' ', 'T') + 'Z').getTime();
      return logSortOrder === 'asc' ? tA - tB : tB - tA;
    });
  }, [logsList, logUserFilter, logTargetPlayerFilter, logOnlyThirdParty, logSortOrder, usersList]);

  useEffect(() => {
    if (user?.role === 'admin' && token) {
      fetchUsers();
      fetchLogs();
    }
  }, [user, token]);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUsername.trim() || !newPassword) {
      setUserMsg({ text: "Nom d'utilisateur et mot de passe requis", type: 'error' });
      return;
    }
    const strength = checkPasswordStrength(newPassword);
    if (!strength.isValid) {
      setUserMsg({ text: strength.errorMessage || 'Le mot de passe ne respecte pas les critères de sécurité.', type: 'error' });
      return;
    }
    try {
      const myPidLocal = user?.playerId || '';
      const adminClubsSet = new Set(
        (data.clubMemberships || [])
          .filter(m => m.playerId === myPidLocal && m.role === 'admin')
          .map(m => m.clubId)
      );
      if (user?.role === 'admin' && adminClubsSet.size === 0) adminClubsSet.add('club_lagny');
      const manageableUserClubs = (data.clubs || []).filter(
        c => user?.isSuperAdmin || adminClubsSet.has(c.id)
      );
      const resolvedPrimaryClubId =
        (newUserClubId && manageableUserClubs.some(c => c.id === newUserClubId))
          ? newUserClubId
          : (manageableUserClubs[0]?.id || 'club_lagny');

      const res = await fetch(`${API_URL}/auth/users`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          username: newUsername.trim(),
          password: newPassword,
          role: newRole,
          playerId: newPlayerId || null,
          firstName: newFirstName.trim() || newUsername.trim(),
          lastName: newLastName.trim(),
          primaryClubId: resolvedPrimaryClubId
        })
      });
      const resData = await res.json();
      if (!res.ok) {
        throw new Error(resData.error || "Erreur lors de la création");
      }
      setUserMsg({ text: `Utilisateur ${newUsername} créé avec succès !`, type: 'success' });
      setNewUsername('');
      setNewPassword('');
      setNewRole('player');
      setNewPlayerId('');
      setNewFirstName('');
      setNewLastName('');
      setFirstNameTouched(false);
      fetchUsers();
    } catch (err: any) {
      setUserMsg({ text: err.message, type: 'error' });
    }
  };

  const handleDeleteUser = async (userId: string, username: string) => {
    if (userId === user?.id) {
      alert("Vous ne pouvez pas supprimer votre propre compte !");
      return;
    }
    if (!window.confirm(`Supprimer définitivement le compte de ${username} ?`)) {
      return;
    }
    try {
      const res = await fetch(`${API_URL}/auth/users/${userId}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (!res.ok) {
        const resData = await res.json().catch(() => ({}));
        throw new Error(resData.error || "Erreur de suppression");
      }
      fetchUsers();
      alert("Compte utilisateur supprimé.");
    } catch (err: any) {
      alert("Erreur : " + err.message);
    }
  };

  const handleUpdatePassword = async (userId: string) => {
    if (!editPassword.trim()) {
      alert("Le mot de passe ne peut pas être vide.");
      return;
    }
    const strength = checkPasswordStrength(editPassword);
    if (!strength.isValid) {
      alert(strength.errorMessage || 'Le mot de passe ne respecte pas les critères de sécurité.');
      return;
    }
    try {
      const res = await fetch(`${API_URL}/auth/users/${userId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ password: editPassword })
      });
      if (!res.ok) {
        const resData = await res.json().catch(() => ({}));
        throw new Error(resData.error || "Erreur de mise à jour");
      }
      alert("Mot de passe mis à jour avec succès ! L'utilisateur devra en choisir un nouveau à sa prochaine connexion.");
      setEditingUserId(null);
      setEditPassword('');
      fetchUsers();
    } catch (err: any) {
      alert("Erreur : " + err.message);
    }
  };

  const handleToggleUserRole = async (userId: string, username: string, currentRole: 'admin' | 'player') => {
    const nextRole = currentRole === 'admin' ? 'player' : 'admin';
    const actionLabel = nextRole === 'admin' ? `promouvoir ${username} au rôle d'Administrateur` : `rétrograder ${username} au rôle de Joueur`;
    
    if (!window.confirm(`Voulez-vous ${actionLabel} ?`)) {
      return;
    }
    try {
      const res = await fetch(`${API_URL}/auth/users/${userId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ role: nextRole })
      });
      if (!res.ok) {
        const resData = await res.json().catch(() => ({}));
        throw new Error(resData.error || "Erreur lors du changement de rôle");
      }
      alert(`Rôle de ${username} mis à jour avec succès (${nextRole === 'admin' ? 'Administrateur' : 'Joueur'}).`);
      fetchUsers();
    } catch (err: any) {
      alert("Erreur : " + err.message);
    }
  };

  const handleUnlockUser = async (userId: string, username: string) => {
    if (!window.confirm(`Débloquer le compte de ${username} ? Cela réinitialisera son compteur d'erreurs de connexion et lui permettra de se reconnecter.`)) {
      return;
    }
    try {
      const res = await fetch(`${API_URL}/users/${userId}/unlock`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erreur lors du déblocage');
      alert(data.message || 'Compte débloqué avec succès !');
      fetchUsers();
    } catch (err: any) {
      alert('Erreur : ' + err.message);
    }
  };

  // Reinitialisation (finding securite #3) : remplace l'ancien affichage du mot de
  // passe en clair. Genere un mdp temporaire cote serveur, affiche UNE SEULE FOIS
  // ici, puis plus jamais recuperable -- l'utilisateur doit le changer lui-meme.
  const handleResetPassword = async (userId: string, username: string) => {
    if (!window.confirm(`Réinitialiser le mot de passe de ${username} ? Un nouveau mot de passe temporaire sera généré et affiché une seule fois.`)) {
      return;
    }
    try {
      const res = await fetch(`${API_URL}/auth/users/${userId}/reset-password`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const resData = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(resData.error || "Erreur lors de la réinitialisation");
      }
      alert(`Mot de passe temporaire pour ${username} :\n\n${resData.tempPassword}\n\nNotez-le maintenant : il ne sera plus jamais affiché. L'utilisateur devra le changer dès sa prochaine connexion.`);
      fetchUsers();
    } catch (err: any) {
      alert("Erreur : " + err.message);
    }
  };

  const handleClearMustChangePassword = async (userId: string, username: string) => {
    if (!window.confirm(`Considérer le mot de passe actuel de ${username} comme définitif (retirer l'obligation de le changer) ?`)) {
      return;
    }
    try {
      const res = await fetch(`${API_URL}/auth/users/${userId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ mustChangePassword: false })
      });
      const resData = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(resData.error || "Erreur lors de la mise à jour");
      }
      fetchUsers();
    } catch (err: any) {
      alert("Erreur : " + err.message);
    }
  };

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

  const handleSendLoginTokenForUser = async (u: any) => {
    try {
      const res = await fetch(`${API_URL}/users/${u.id}/generate-login-token`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const resData = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(resData.error || "Erreur lors de la génération du lien");
      }

      const loginUrl = `${window.location.origin}/?token=${resData.token}`;
      const playerObj = data.players.find(p => p.id === u.player_id);
      const recipientName = playerObj ? playerObj.firstName : u.username;
      const phone = playerObj?.phone || '';
      const cleanPhone = formatPhoneForWhatsApp(phone);

      const message = `Bonjour ${recipientName}, voici ton lien d'accès sécurisé pour te connecter à ton compte Présence Hockey :\n${loginUrl}\nCe lien te permettra de te connecter directement et de définir ton mot de passe. (Lien sécurisé à usage unique)`;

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
        alert(`Lien sécurisé généré avec succès pour ${recipientName} !\nWhatsApp va s'ouvrir pour l'envoi au ${phone}.\n\n(Le message complet a également été copié dans votre presse-papier).`);
      } else {
        alert(`Lien sécurisé généré avec succès pour ${recipientName} :\n\n${loginUrl}\n\n(Aucun numéro de téléphone renseigné : WhatsApp va s'ouvrir pour choisir un destinataire, et le message a été copié dans votre presse-papier).`);
      }
      fetchUsers();
    } catch (err: any) {
      alert("Erreur : " + err.message);
    }
  };

  const handleSyncAllPlayers = async () => {
    if (!window.confirm("Créer automatiquement un compte utilisateur pour tous les joueurs de la base qui n'en ont pas encore ?\n\n- Identifiant = prénom (ex: alex, antoine, etc.)\n- Mot de passe temporaire généré automatiquement\n- Vous pourrez leur envoyer leur lien WhatsApp à tout moment.")) {
      return;
    }
    setSyncingPlayers(true);
    try {
      const res = await fetch(`${API_URL}/users/sync-all-players`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const resData = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(resData.error || "Erreur lors de la synchronisation");
      alert(resData.count > 0 
        ? `Succès ! ${resData.count} nouveaux comptes utilisateurs ont été créés automatiquement.` 
        : "Tous les joueurs de la base disposent déjà d'un compte utilisateur !");
      fetchUsers();
    } catch (err: any) {
      alert("Erreur : " + err.message);
    } finally {
      setSyncingPlayers(false);
    }
  };

  const renderDiff = (log: any, renderAsRows = false) => {
    let oldVal: any = null;
    let newVal: any = null;
    try {
      if (log.old_value) oldVal = JSON.parse(log.old_value);
      if (log.new_value) newVal = JSON.parse(log.new_value);
    } catch (e) {
      return <span>Données illisibles</span>;
    }

    if (log.action === 'CREATE' && newVal) {
      if (log.entity_type === 'event') {
        return (
          <div>
            <div 
              onClick={() => setSelectedLogEvent(newVal)} 
              style={{ cursor: 'pointer', maxWidth: '300px', display: 'inline-block', border: '1px solid #10b981', borderRadius: '12px', padding: '2px' }}
            >
              <EventCard event={newVal} viewMode="compact" onClick={() => setSelectedLogEvent(newVal)} />
            </div>
          </div>
        );
      }
      return <span style={{ color: '#10b981' }}>Création de : <b>{extractEntityNameFromLog(log, log.entity_type)}</b></span>;
    }

    if (log.action === 'DELETE' && oldVal) {
      if (log.entity_type === 'event') {
        return (
          <div>
            <div style={{ opacity: 0.6, maxWidth: '300px', display: 'inline-block', border: '1px solid #ef4444', borderRadius: '12px', padding: '2px', filter: 'grayscale(0.5)' }}>
              <EventCard event={oldVal} viewMode="compact" onClick={() => {}} />
            </div>
          </div>
        );
      }
      return <span style={{ color: '#ef4444' }}>Suppression de : <b>{extractEntityNameFromLog(log, log.entity_type)}</b></span>;
    }

    if (log.action === 'RESTORE' && newVal) {
      const name = newVal.firstName || newVal.name || newVal.type || newVal.opponent || '';
      return <span style={{ color: '#10b981' }}>Restauration de : <b>{name}</b></span>;
    }

    if (log.action === 'IMPORT') {
      const details = newVal || {};
      return <span style={{ color: '#3b82f6' }}>Importation : mode {details.mode === 'replace' ? 'Remplacer' : 'Fusionner'}</span>;
    }

    if (log.action === 'ROLLBACK' && (!oldVal || (newVal && newVal.rolled_back_log_id))) {
      return <span style={{ color: '#60a5fa' }}>Restauration (Rollback) du log ID: #{newVal.rolled_back_log_id}</span>;
    }

    const isRsvpUpdateLog = log.action === 'UPDATE_RSVP' || (log.action === 'ROLLBACK' && oldVal && oldVal.rolled_back_log && oldVal.rolled_back_log.action === 'UPDATE_RSVP');
    if (isRsvpUpdateLog && newVal) {
      const targetPid = newVal?.playerId || oldVal?.playerId;
      const playerName = shortNamesMap[targetPid] || targetPid || 'Joueur';
      const formatStatus = (st: string) => {
        if (st === 'present') return <span style={{ color: '#10b981', fontWeight: 500 }}>Présent 🟢</span>;
        if (st === 'absent') return <span style={{ color: '#ef4444', fontWeight: 500 }}>Absent 🔴</span>;
        if (st === 'not_playing') return <span style={{ color: '#a855f7', fontWeight: 500 }}>Ne joue pas 🟣</span>;
        if (st === 'unknown') return <span style={{ color: '#6b7280' }}>jsp ❓</span>;
        return st || '-';
      };

      const oldStatusNode = oldVal && oldVal.status ? formatStatus(oldVal.status) : <span style={{ color: '#6b7280' }}>Non renseigné</span>;
      const newStatusNode = formatStatus(newVal.status);

      const playerLabelNode = (
        <span>
          Présence (
          <span 
            onClick={(e) => {
              e.stopPropagation();
              if (targetPid) handleTargetPlayerFilterChange(targetPid);
            }}
            style={{ 
              cursor: targetPid ? 'pointer' : 'default', 
              color: 'var(--primary-color)', 
              textDecoration: targetPid ? 'underline' : 'none',
              textUnderlineOffset: '2px'
            }}
            title={targetPid ? `Filtrer sur les présences de ${playerName}` : undefined}
          >
            {playerName}
          </span>
          )
        </span>
      );

      const rsvpChanges: { label: React.ReactNode; oldNodes: React.ReactNode; newNodes: React.ReactNode }[] = [
        { label: playerLabelNode, oldNodes: oldStatusNode, newNodes: newStatusNode }
      ];

      if (newVal.retard > 0 || (oldVal && oldVal.retard > 0)) {
        rsvpChanges.push({
          label: `Retard (${playerName})`,
          oldNodes: oldVal && oldVal.retard ? `${oldVal.retard} min` : '-',
          newNodes: newVal.retard ? `${newVal.retard} min` : '-'
        });
      }

      if (newVal.departAnticipe || (oldVal && oldVal.departAnticipe)) {
        rsvpChanges.push({
          label: `Départ anticipé (${playerName})`,
          oldNodes: oldVal && oldVal.departAnticipe ? oldVal.departAnticipe : '-',
          newNodes: newVal.departAnticipe ? newVal.departAnticipe : '-'
        });
      }

      if (renderAsRows) {
        return rsvpChanges.map((c, i) => (
          <tr key={`${log.id}-${i}`}>
            <td style={{ padding: '6px', border: '1px solid var(--surface-border)', fontWeight: 'bold' }}>{c.label}</td>
            <td style={{ padding: '6px', border: '1px solid var(--surface-border)' }}>{c.oldNodes}</td>
            <td style={{ padding: '6px', border: '1px solid var(--surface-border)' }}>{c.newNodes}</td>
            {i === 0 && (
              <td rowSpan={rsvpChanges.length} style={{ padding: '6px', border: '1px solid var(--surface-border)', textAlign: 'center', verticalAlign: 'middle' }}>
                <button
                  onClick={async () => {
                    if (window.confirm("Voulez-vous vraiment annuler cette modification et rétablir l'état précédent ?")) {
                      try {
                        await rollbackLog(log.id);
                        alert("État précédent rétabli avec succès !");
                        fetchLogs();
                      } catch (e: any) {
                        alert("Erreur lors du rétablissement : " + e.message);
                      }
                    }
                  }}
                  style={{ background: 'rgba(245, 158, 11, 0.15)', color: '#f59e0b', border: '1px solid rgba(245, 158, 11, 0.3)', padding: '4px 8px', borderRadius: '6px', fontSize: '0.75rem', cursor: 'pointer', whiteSpace: 'nowrap' }}
                >
                  Rétablir
                </button>
              </td>
            )}
          </tr>
        ));
      }

      return (
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem', marginTop: '8px' }}>
          <thead>
            <tr style={{ background: 'var(--hover-bg)' }}>
              <th style={{ padding: '6px', border: '1px solid var(--surface-border)', textAlign: 'left', color: 'var(--text-secondary)' }}>Propriété</th>
              <th style={{ padding: '6px', border: '1px solid var(--surface-border)', textAlign: 'left', color: 'var(--text-secondary)' }}>Avant</th>
              <th style={{ padding: '6px', border: '1px solid var(--surface-border)', textAlign: 'left', color: 'var(--text-secondary)' }}>Après</th>
            </tr>
          </thead>
          <tbody>
            {rsvpChanges.map((c, i) => (
              <tr key={i}>
                <td style={{ padding: '6px', border: '1px solid var(--surface-border)', fontWeight: 'bold' }}>{c.label}</td>
                <td style={{ padding: '6px', border: '1px solid var(--surface-border)' }}>{c.oldNodes}</td>
                <td style={{ padding: '6px', border: '1px solid var(--surface-border)' }}>{c.newNodes}</td>
              </tr>
            ))}
          </tbody>
        </table>
      );
    }

    if ((log.action === 'UPDATE' || log.action === 'ROLLBACK' || log.action === 'UPDATE_OWN_PROFILE') && (oldVal || newVal)) {
      const actualOld = oldVal || {};
      const actualNew = newVal || {};

      // Backward compatibility for old logs
      if (actualOld.attendees && Array.isArray(actualOld.attendees)) {
        if (!actualOld.joueursPresents) actualOld.joueursPresents = [];
        if (!actualOld.joueursAbsents) actualOld.joueursAbsents = [];
        if (!actualOld.joueursNonJoueurs) actualOld.joueursNonJoueurs = [];
        if (!actualOld.retard) actualOld.retard = {};
        if (!actualOld.departAnticipe) actualOld.departAnticipe = {};

        actualOld.attendees.forEach((att: any) => {
          if (att.attendance === 'absent') actualOld.joueursAbsents.push(att.player_id);
          else if (att.attendance === 'not_playing') actualOld.joueursNonJoueurs.push(att.player_id);
          else actualOld.joueursPresents.push(att.player_id);

          if (att.minutes_retard > 0) actualOld.retard[att.player_id] = att.minutes_retard;
          if (att.departure_time) actualOld.departAnticipe[att.player_id] = att.departure_time;
        });
      }

      const changes: { label: string, oldNodes: React.ReactNode, newNodes: React.ReactNode }[] = [];

      const keys = new Set([...Object.keys(actualOld), ...Object.keys(actualNew)]);
      keys.forEach(k => {
        const interestingKeys = [
          'username', 'firstName', 'lastName', 'dob', 'name', 'date', 'startTime', 'endTime', 'lieu', 'lieuLink',
          'commentaire', 'is_canceled', 'joueursPresents', 'joueursAbsents', 
          'joueursNonJoueurs', 'joueursUnknown', 'retard', 'departAnticipe', 
          'bonnet', 'arbitre', 'phone', 'email', 'teams', 'players', 'coaches', 'score', 
          'opponent', 'type', 'videoLink', 'trainingTeams', 'guestPlayers',
          'visibilityType', 'scope', 'videoCategory', 'effortDuration', 'seriesId', 'allowTeamGeneration',
          'id_equipe_convie', 'id_equipe_convié', 'equipes', 'recurrence', 'nb_matchs', 'matchsDurationSum',
          'postes_souhaites', 'postes_competition', 'postes_competition_par_equipe'
        ];
        if (!interestingKeys.includes(k)) return;

        let oldV = actualOld[k];
        let newV = actualNew[k];

        // Filter out non-playing players from the "Présents" list so they appear as moved
        if (k === 'joueursPresents') {
          if (Array.isArray(oldV) && Array.isArray(actualOld.joueursNonJoueurs)) {
            oldV = oldV.filter((id: string) => !actualOld.joueursNonJoueurs.includes(id));
          }
          if (Array.isArray(newV) && Array.isArray(actualNew.joueursNonJoueurs)) {
            newV = newV.filter((id: string) => !actualNew.joueursNonJoueurs.includes(id));
          }
        }
        
        // Semantic equality checks to prevent false-positive diff logs
        if (k === 'email') {
          const normEmail = (e: any) => (Array.isArray(e) ? e : String(e || '').split(/[, \n]+/)).map((s: string) => s.trim().toLowerCase()).filter(Boolean).sort().join(', ');
          if (normEmail(oldV) === normEmail(newV)) return;
        }

        if (['teams', 'players', 'coaches', 'id_equipe_convie', 'id_equipe_convié', 'equipes'].includes(k)) {
          const normList = (l: any) => (Array.isArray(l) ? l : String(l || '').split(',')).map((s: any) => String(s).trim()).filter(Boolean).sort().join(', ');
          if (normList(oldV) === normList(newV)) return;
        }

        if (k === 'postes_souhaites') {
          const normWish = (w: any) => {
            let list = w;
            if (typeof w === 'string') {
              try { list = JSON.parse(w); } catch(e) { list = [w]; }
            }
            return (Array.isArray(list) ? list : []).map((p: string) => {
              if (['Ag', 'Ad'].includes(p)) return 'A';
              if (['Pg', 'Pd'].includes(p)) return 'P';
              return p;
            }).join(',');
          };
          if (normWish(oldV) === normWish(newV)) return;
        }

        if (k === 'postes_competition') {
          const normComp = (c: any) => {
            let list = c;
            if (typeof c === 'string') {
              try { list = JSON.parse(c); } catch(e) { list = [c]; }
            }
            return (Array.isArray(list) ? list : []).map((p: string) => {
              if (['Ag', 'Ad'].includes(p)) return 'A';
              if (['Pg', 'Pd'].includes(p)) return 'P';
              return p;
            }).sort().join(',');
          };
          if (normComp(oldV) === normComp(newV)) return;
        }
        
        if (JSON.stringify(oldV) === JSON.stringify(newV)) return;

        // Helper to format player IDs
        const mapPlayerIds = (val: any) => {
          if (Array.isArray(val)) {
            return val.map(id => shortNamesMap[id] || id).sort((a, b) => String(a).localeCompare(String(b))).join(', ');
          }
          if (val && typeof val === 'object') {
            return Object.entries(val).map(([id, v]) => `${shortNamesMap[id] || id}: ${v}`).sort((a, b) => String(a).localeCompare(String(b))).join(', ');
          }
          return val;
        };

        // Helper to format team IDs to names
        const mapTeamIds = (val: any) => {
          if (!val) return '-';
          let list: any[] = [];
          if (Array.isArray(val)) {
            list = val;
          } else if (typeof val === 'string') {
            if (val.trim().startsWith('[')) {
              try { list = JSON.parse(val); } catch(e) { list = val.split(',').map(s => s.trim()); }
            } else {
              list = val.split(',').map(s => s.trim());
            }
          } else if (typeof val === 'object') {
            list = Object.values(val);
          }
          if (list.length > 0) {
            return list
              .filter(Boolean)
              .map(item => {
                const str = String(item).trim();
                return teamNamesMap[str] || str;
              })
              .sort((a, b) => String(a).localeCompare(String(b)))
              .join(', ');
          }
          const singleStr = String(val).trim();
          return teamNamesMap[singleStr] || singleStr;
        };

        let oldStr = String(oldV ?? '');
        let newStr = String(newV ?? '');

        if (k === 'seriesId') {
          oldStr = oldV ? 'Série récurrente liée' : '-';
          newStr = newV ? 'Série récurrente liée' : '-';
        } else if (k === 'visibilityType') {
          const visMap: Record<string, string> = { club: 'Club entier', team: 'Équipe', private: 'Privé' };
          oldStr = visMap[String(oldV)] || String(oldV || '-');
          newStr = visMap[String(newV)] || String(newV || '-');
        } else if (k === 'trainingTeams') {
          // Helper pour cartographier joueur -> { teamLetter, pos }
          const getPlayerTeamMap = (teams: any) => {
            const map: Record<string, { teamLetter: string; pos?: string }> = {};
            if (Array.isArray(teams)) {
              teams.forEach((team: any[], tIdx: number) => {
                const teamLetter = `Éq ${String.fromCharCode(65 + tIdx)}`;
                if (Array.isArray(team)) {
                  team.forEach((item: any) => {
                    if (item) {
                      const pid = typeof item === 'object' ? (item.id || item.name) : item;
                      const pos = typeof item === 'object' ? item.position : undefined;
                      if (pid) map[pid] = { teamLetter, pos };
                    }
                  });
                }
              });
            }
            return map;
          };

          const oldMap = getPlayerTeamMap(oldV);
          const newMap = getPlayerTeamMap(newV);

          // Identifier précisément les joueurs déplacés ou dont le poste a changé
          const allPids = Array.from(new Set([...Object.keys(oldMap), ...Object.keys(newMap)]));
          const diffs: string[] = [];

          allPids.forEach(pid => {
            const oldInfo = oldMap[pid];
            const newInfo = newMap[pid];
            const pName = shortNamesMap[pid] || pid;

            if (!oldInfo && newInfo) {
              const newDesc = newInfo.pos ? `${newInfo.pos} ${newInfo.teamLetter}` : newInfo.teamLetter;
              diffs.push(`+ ${pName} (${newDesc})`);
            } else if (oldInfo && !newInfo) {
              const oldDesc = oldInfo.pos ? `${oldInfo.pos} ${oldInfo.teamLetter}` : oldInfo.teamLetter;
              diffs.push(`- ${pName} (${oldDesc})`);
            } else if (oldInfo && newInfo) {
              const oldDesc = oldInfo.pos ? `${oldInfo.pos} ${oldInfo.teamLetter}` : oldInfo.teamLetter;
              const newDesc = newInfo.pos ? `${newInfo.pos} ${newInfo.teamLetter}` : newInfo.teamLetter;
              if (oldDesc !== newDesc) {
                diffs.push(`${pName} : ${oldDesc} ➔ ${newDesc}`);
              }
            }
          });

          // Cas 1: Effacement / Réinitialisation des équipes
          if (Object.keys(newMap).length === 0 && Object.keys(oldMap).length > 0) {
            oldStr = `Équipes (${Object.keys(oldMap).length} joueurs)`;
            newStr = 'Équipes effacées';
          } 
          // Cas 2: Déplacement / Échange manuel de postes entre 1 ou 2 joueurs
          else if (diffs.length > 0 && diffs.length <= 2) {
            oldStr = '-';
            newStr = diffs.join(' • ');
          } 
          // Cas 3: Génération ou régénération complète des équipes
          else {
            oldStr = '-';
            newStr = 'Équipes générées';
          }
        } else if (k === 'guestPlayers') {
          const formatGuests = (guests: any) => {
            if (!Array.isArray(guests) || guests.length === 0) return '';
            return guests.map((g: any) => `${g.name || 'Invité'}${g.level ? ` (Niv. ${g.level})` : ''}`).join(', ');
          };
          oldStr = formatGuests(oldV);
          newStr = formatGuests(newV);
        } else if (k === 'postes_souhaites') {
          const formatWishlist = (val: any) => {
            let list = val;
            if (typeof val === 'string') {
              try { list = JSON.parse(val); } catch(e) { list = [val]; }
            }
            if (!Array.isArray(list) || list.length === 0) return '-';
            const labels = ['⭐ 1er (Phare)', '🥈 2e', '🥉 3e', '4️⃣ 4e'];
            return list.map((p: string, i: number) => `${labels[i] || i + 1}: ${p}`).join(', ');
          };
          oldStr = formatWishlist(oldV);
          newStr = formatWishlist(newV);
        } else if (k === 'postes_competition') {
          const formatComp = (val: any) => {
            let list = val;
            if (typeof val === 'string') {
              try { list = JSON.parse(val); } catch(e) { list = [val]; }
            }
            if (!Array.isArray(list) || list.length === 0) return '-';
            return list.join(', ');
          };
          oldStr = formatComp(oldV);
          newStr = formatComp(newV);
        } else if (k === 'id_equipe_convie' || k === 'id_equipe_convié' || k === 'equipes' || k === 'teams') {
          oldStr = String(mapTeamIds(oldV) ?? '');
          newStr = String(mapTeamIds(newV) ?? '');
        } else if (k.startsWith('joueurs') || k === 'players' || k === 'coaches' || k === 'retard' || k === 'departAnticipe') {
          oldStr = String(mapPlayerIds(oldV) ?? '');
          newStr = String(mapPlayerIds(newV) ?? '');
        } else if (typeof oldV === 'object' || typeof newV === 'object') {
          oldStr = oldV ? JSON.stringify(oldV) : '';
          newStr = newV ? JSON.stringify(newV) : '';
        }

        if (oldStr === newStr) return;

        let label = k;
        if (k === 'username') label = 'Identifiant';
        else if (k === 'firstName') label = 'Prénom';
        else if (k === 'lastName') label = 'Nom';
        else if (k === 'dob') label = 'Date de naissance';
        else if (k === 'date') label = 'Date';
        else if (k === 'startTime') label = 'Heure début';
        else if (k === 'endTime') label = 'Heure fin';
        else if (k === 'lieu') label = 'Lieu';
        else if (k === 'lieuLink') label = 'Lien localisation';
        else if (k === 'commentaire') label = 'Commentaire';
        else if (k === 'is_canceled') label = 'Statut';
        else if (k === 'joueursPresents') label = 'Présents';
        else if (k === 'joueursAbsents') label = 'Absents';
        else if (k === 'joueursNonJoueurs') label = 'Ne jouent pas';
        else if (k === 'joueursUnknown') label = 'Jsp encore';
        else if (k === 'retard') label = 'Retards';
        else if (k === 'departAnticipe') label = 'Départs anticipés';
        else if (k === 'bonnet') label = 'Bonnet';
        else if (k === 'arbitre') label = "Grade d'arbitre";
        else if (k === 'phone') label = 'Téléphone';
        else if (k === 'email') label = 'Email';
        else if (k === 'teams') label = 'Équipes';
        else if (k === 'players') label = 'Joueurs';
        else if (k === 'coaches') label = 'Coachs';
        else if (k === 'score') label = 'Score';
        else if (k === 'opponent') label = 'Adversaire';
        else if (k === 'videoLink') label = 'Lien vidéo';
        else if (k === 'trainingTeams') label = 'Équipes générées';
        else if (k === 'guestPlayers') label = 'Joueurs invités';
        else if (k === 'visibilityType') label = 'Visibilité';
        else if (k === 'scope') label = 'Échelle';
        else if (k === 'videoCategory') label = 'Catégorie vidéo';
        else if (k === 'effortDuration') label = "Durée d'effort";
        else if (k === 'allowTeamGeneration') label = "Génération d'équipes";
        else if (k === 'seriesId') label = 'Série';
        else if (k === 'id_equipe_convie' || k === 'id_equipe_convié') label = 'Équipe conviée';
        else if (k === 'equipes') label = 'Équipes';
        else if (k === 'recurrence') label = 'Récurrence';
        else if (k === 'nb_matchs') label = 'Nombre de matchs';
        else if (k === 'matchsDurationSum') label = 'Durée totale des matchs';
        else if (k === 'postes_souhaites') label = 'Postes souhaités';
        else if (k === 'postes_competition') label = 'Postes de compétition';
        else if (k === 'postes_competition_par_equipe') label = 'Postes par équipe';

        if (k === 'is_canceled') {
          oldStr = oldV === 1 ? 'Annulé' : (oldV === 0 ? 'Maintenu' : oldStr);
          newStr = newV === 1 ? 'Annulé' : (newV === 0 ? 'Maintenu' : newStr);
        }

        const renderGranularDiff = (oldS: string, newS: string, isAvant: boolean, customOrangeItems: string[] = []) => {
          if (isAvant && !oldS) return '-';
          if (!isAvant && !newS) return '-';

          if ((oldS.startsWith('{') || oldS.startsWith('[')) && (newS.startsWith('{') || newS.startsWith('['))) {
             const color = isAvant ? '#ef4444' : '#10b981';
             return <span style={{ color }}>{isAvant ? oldS : newS}</span>;
          }

          // Split and sort alphabetically so lists are in the exact same order
          const oldList = oldS.split(', ').filter(Boolean).sort((a, b) => a.localeCompare(b));
          const newList = newS.split(', ').filter(Boolean).sort((a, b) => a.localeCompare(b));
          const targetList = isAvant ? oldList : newList;
          const otherList = isAvant ? newList : oldList;

          return targetList.map((item, index) => {
            const isUnchanged = otherList.includes(item);
            let color = isUnchanged ? 'var(--text-primary)' : (isAvant ? '#ef4444' : '#10b981');
            
            // If the item was removed from here but moved to a specific status, paint it orange
            if (isAvant && !isUnchanged && customOrangeItems.includes(item)) {
              color = '#f59e0b'; // orange
            }

            return (
              <span key={index}>
                <span style={{ color }}>{item}</span>
                {index < targetList.length - 1 ? <span style={{ color: 'var(--text-primary)' }}>, </span> : ''}
              </span>
            );
          });
        };

        // Determine which items moved to "Ne jouent pas"
        let orangeNames: string[] = [];
        if (k === 'joueursPresents') {
           const njIds = Array.isArray(newVal.joueursNonJoueurs) ? newVal.joueursNonJoueurs : [];
           orangeNames = njIds.map((id: string) => shortNamesMap[id] || id);
        }

        changes.push({ 
          label, 
          oldNodes: renderGranularDiff(oldStr, newStr, true, orangeNames), 
          newNodes: renderGranularDiff(oldStr, newStr, false, orangeNames) 
        });
      });

      if (changes.length === 0) {
        return null;
      }
      
      if (renderAsRows) {
        return changes.map((c, i) => (
          <tr key={`${log.id}-${i}`}>
            <td style={{ padding: '6px', border: '1px solid var(--surface-border)', fontWeight: 'bold' }}>{c.label}</td>
            <td style={{ padding: '6px', border: '1px solid var(--surface-border)' }}>{c.oldNodes}</td>
            <td style={{ padding: '6px', border: '1px solid var(--surface-border)' }}>{c.newNodes}</td>
            {i === 0 && (
              <td rowSpan={changes.length} style={{ padding: '6px', border: '1px solid var(--surface-border)', textAlign: 'center', verticalAlign: 'middle' }}>
                <button
                  onClick={async () => {
                    if (window.confirm("Voulez-vous vraiment annuler cette modification et rétablir l'état précédent ?")) {
                      try {
                        await rollbackLog(log.id);
                        alert("État précédent rétabli avec succès !");
                        fetchLogs();
                      } catch (e: any) {
                        alert("Erreur lors du rétablissement : " + e.message);
                      }
                    }
                  }}
                  style={{ background: 'rgba(245, 158, 11, 0.15)', color: '#f59e0b', border: '1px solid rgba(245, 158, 11, 0.3)', padding: '4px 8px', borderRadius: '6px', fontSize: '0.75rem', cursor: 'pointer', whiteSpace: 'nowrap' }}
                >
                  Rétablir
                </button>
              </td>
            )}
          </tr>
        ));
      }

      return (
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem', marginTop: '8px' }}>
          <thead>
            <tr style={{ background: 'var(--hover-bg)' }}>
              <th style={{ padding: '6px', border: '1px solid var(--surface-border)', textAlign: 'left', color: 'var(--text-secondary)' }}>Propriété</th>
              <th style={{ padding: '6px', border: '1px solid var(--surface-border)', textAlign: 'left', color: 'var(--text-secondary)' }}>Avant</th>
              <th style={{ padding: '6px', border: '1px solid var(--surface-border)', textAlign: 'left', color: 'var(--text-secondary)' }}>Après</th>
            </tr>
          </thead>
          <tbody>
            {changes.map((c, i) => (
              <tr key={i}>
                <td style={{ padding: '6px', border: '1px solid var(--surface-border)', fontWeight: 'bold' }}>{c.label}</td>
                <td style={{ padding: '6px', border: '1px solid var(--surface-border)' }}>{c.oldNodes}</td>
                <td style={{ padding: '6px', border: '1px solid var(--surface-border)' }}>{c.newNodes}</td>
              </tr>
            ))}
          </tbody>
        </table>
      );
    }

    return <span style={{ color: 'var(--text-secondary)' }}>Action : {log.action} sur {log.entity_type}</span>;
  };

  const hasTrashItems = trash.events.length > 0 || trash.players.length > 0 || trash.teams.length > 0 || (trash.matchs && trash.matchs.length > 0);

  // Parsing pour l'alarme hebdomadaire (multiple)
  let parsedAlarms: { days: number[], time: string }[] = [];
  if (notifReminderTime) {
    if (notifReminderTime.startsWith('[')) {
      try { parsedAlarms = JSON.parse(notifReminderTime); } catch(e) {}
    } else if (notifReminderTime.startsWith('{')) {
      try { parsedAlarms = [JSON.parse(notifReminderTime)]; } catch(e) {}
    } else {
      parsedAlarms = [{ days: [], time: notifReminderTime }];
    }
  }

  const handleAlarmsChange = (newAlarms: { days: number[], time: string }[]) => {
    if (newAlarms.length === 0) {
      updateNotificationSettings(notifBrowser, notifReminderHours, notifCancel, notifReminder, '', notifCancelIfResponded, notifVideo);
    } else {
      updateNotificationSettings(notifBrowser, notifReminderHours, notifCancel, notifReminder, JSON.stringify(newAlarms), notifCancelIfResponded, notifVideo);
    }
  };

const toggleAlarmDay = (alarmIndex: number, day: number) => {
    const newAlarms = [...parsedAlarms];
    const alarm = newAlarms[alarmIndex];
    alarm.days = alarm.days.includes(day)
      ? alarm.days.filter(d => d !== day)
      : [...alarm.days, day].sort((a, b) => a - b);
    handleAlarmsChange(newAlarms);
  };

  const addAlarm = () => {
    handleAlarmsChange([...parsedAlarms, { days: [], time: '18:00' }]);
  };

  const removeAlarm = (alarmIndex: number) => {
    handleAlarmsChange(parsedAlarms.filter((_, i) => i !== alarmIndex));
  };

  const [searchParams, setSearchParams] = useSearchParams();

  // Gestion de la navigation par sous-vues coulissantes (Style iOS)
  const [activeSection, setActiveSection] = useState<string | null>(() => {
    return searchParams.get('section') || sessionStorage.getItem('lastSettingsSection') || null;
  });

  // Mémorisation et restauration de la position de scroll propre à chaque sous-section
  const settingsRootRef = useRef<HTMLDivElement>(null);
  const scrollPositionsRef = useRef<Record<string, number>>({});
  const previousSectionRef = useRef<string | null>(activeSection);

  const getSettingsScrollContainer = (): HTMLElement | null => {
    if (settingsRootRef.current) {
      return settingsRootRef.current.closest('.swipe-page') as HTMLElement || null;
    }
    return document.querySelectorAll('.swipe-page')[4] as HTMLElement || null;
  };

  useLayoutEffect(() => {
    const container = getSettingsScrollContainer();
    const prevSec = previousSectionRef.current || '__main__';
    const currentSec = activeSection || '__main__';

    if (prevSec !== currentSec) {
      if (container) {
        scrollPositionsRef.current[prevSec] = container.scrollTop;
      }
      previousSectionRef.current = activeSection;

      const targetScroll = scrollPositionsRef.current[currentSec] || 0;
      if (container) {
        container.scrollTop = targetScroll;
      }
    }
  }, [activeSection]);

  // Synchronisation avec les query params (ex: ?section=profile) pour supporter le bouton Retour Android
  useEffect(() => {
    const section = searchParams.get('section');
    if (section) {
      setActiveSection(section);
      sessionStorage.setItem('lastSettingsSection', section);
    } else {
      setActiveSection(null);
      sessionStorage.removeItem('lastSettingsSection');
    }
  }, [searchParams]);

  // Écouter l'événement pour réinitialiser la vue au clic sur l'onglet du bas ou ouvrir une section spécifique
  useEffect(() => {
    const handleReset = () => {
      setSearchParams({});
      setActiveSection(null);
      sessionStorage.removeItem('lastSettingsSection');
    };
    const handleOpenSection = (e: any) => {
      if (e.detail && e.detail.section) {
        setSearchParams({ section: e.detail.section });
        setActiveSection(e.detail.section);
        if (e.detail.focus === 'password' || e.detail.section === 'profile') {
          setTimeout(() => {
            const pwdSection = document.getElementById('own-new-password') || document.getElementById('password-policy-banner');
            if (pwdSection) {
              pwdSection.scrollIntoView({ behavior: 'smooth', block: 'center' });
              if (document.getElementById('own-new-password')) {
                document.getElementById('own-new-password')?.focus();
              }
            }
          }, 300);
        }
      }
    };
    window.addEventListener('reset-settings-view', handleReset);
    window.addEventListener('open-settings-section', handleOpenSection);
    return () => {
      window.removeEventListener('reset-settings-view', handleReset);
      window.removeEventListener('open-settings-section', handleOpenSection);
    };
  }, [setSearchParams]);

  // Verrouiller le swipe global entre onglets lorsque l'utilisateur est dans une sous-vue
  useEffect(() => {
    window.dispatchEvent(new CustomEvent('lock-swipe-navigation', { detail: { locked: activeSection !== null } }));
    return () => {
      window.dispatchEvent(new CustomEvent('lock-swipe-navigation', { detail: { locked: false } }));
    };
  }, [activeSection]);

  // Détection du geste de glissement (swipe gauche -> droite) pour revenir au menu
  const [isExiting, setIsExiting] = useState(false);
  const [dragX, setDragX] = useState(0);
  const isDraggingRef = useRef(false);
  const touchStartX = useRef<number | null>(null);
  const touchStartY = useRef<number | null>(null);

  const handleGoBack = () => {
    const container = getSettingsScrollContainer();
    if (container && activeSection) {
      scrollPositionsRef.current[activeSection] = container.scrollTop;
    }
    setIsExiting(true);
    setTimeout(() => {
      setSearchParams({});
      setActiveSection(null);
      sessionStorage.removeItem('lastSettingsSection');
      setIsExiting(false);
      setDragX(0);
    }, 190);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0].clientX;
    touchStartY.current = e.touches[0].clientY;
    isDraggingRef.current = false;
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (touchStartX.current !== null && touchStartY.current !== null) {
      const deltaX = e.touches[0].clientX - touchStartX.current;
      const deltaY = Math.abs(e.touches[0].clientY - touchStartY.current);
      // Mouvement horizontal vers la droite
      if (deltaX > 8 && deltaX > deltaY) {
        e.stopPropagation();
        isDraggingRef.current = true;
        setDragX(Math.max(0, deltaX));
      }
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null || touchStartY.current === null) return;
    const deltaX = e.changedTouches[0].clientX - touchStartX.current;
    const deltaY = Math.abs(e.changedTouches[0].clientY - touchStartY.current);

    if (isDraggingRef.current && (deltaX > 50 || dragX > 50) && deltaY < 120) {
      handleGoBack();
    } else {
      setDragX(0);
    }
    isDraggingRef.current = false;
    touchStartX.current = null;
    touchStartY.current = null;
  };

  // Détection du geste de glissement (swipe droite -> gauche) sur chaque carte pour ouvrir la sous-vue
  const itemTouchStart = useRef<{ id: string; x: number; y: number } | null>(null);

  const handleItemTouchStart = (id: string, e: React.TouchEvent) => {
    itemTouchStart.current = {
      id,
      x: e.touches[0].clientX,
      y: e.touches[0].clientY
    };
  };

  const handleItemTouchEnd = (id: string, e: React.TouchEvent) => {
    if (!itemTouchStart.current || itemTouchStart.current.id !== id) return;
    const deltaX = e.changedTouches[0].clientX - itemTouchStart.current.x;
    const deltaY = Math.abs(e.changedTouches[0].clientY - itemTouchStart.current.y);
    // Slide de droite à gauche sur la section
    if (deltaX < -30 && deltaY < 60) {
      setDragX(0);
      setIsExiting(false);
      setSearchParams({ section: id });
      setActiveSection(id);
    }
    itemTouchStart.current = null;
  };

  const menuItems = [
    {
      id: 'profile',
      title: user ? 'Modifier mon profil' : 'Connexion / Profil',
      subtitle: user ? `${user.username} (${user.role === 'admin' ? 'Administrateur' : 'Joueur'})` : 'Se connecter pour gérer le club',
      icon: user ? KeyRound : LogIn,
      color: '#3b82f6',
      bgColor: 'rgba(59, 130, 246, 0.15)',
      visible: true
    },
    {
      id: 'timeline_display',
      title: 'Réglage affichage Timeline',
      subtitle: 'Choisir les clubs, équipes et séances affichés dans vos timelines',
      icon: SlidersHorizontal,
      color: '#f59e0b',
      bgColor: 'rgba(245, 158, 11, 0.15)',
      visible: !!user
    },
    {
      id: 'useful_links',
      title: 'Liens utiles & Organisation',
      subtitle: user
        ? 'Google Sheet Orga mercredi soir, Calendrier CRHS IDF et Stages France'
        : 'Calendrier CRHS IDF et Calendrier des Stages France',
      icon: ExternalLink,
      color: '#10b981',
      bgColor: 'rgba(16, 185, 129, 0.15)',
      visible: true
    },
    {
      id: 'user_guide',
      title: 'Tutoriel & Découverte des fonctionnalités',
      subtitle: 'Navigation swipe, hors-club, présences, notifications et raccourci mobile',
      icon: Sparkles,
      color: '#38bdf8',
      bgColor: 'rgba(56, 189, 248, 0.15)',
      visible: !!user
    },
    {
      id: 'appearance',
      title: t('settings.section.appearance.title'),
      subtitle: t('settings.section.appearance.subtitle', {
        theme:
          theme === 'system'
            ? t('settings.theme.system')
            : theme === 'light'
              ? t('settings.theme.light')
              : theme === 'oled'
                ? t('settings.theme.oled')
                : t('settings.theme.dark')
      }),
      icon: Palette,
      color: '#a855f7',
      bgColor: 'rgba(168, 85, 247, 0.15)',
      visible: true
    },
    {
      id: 'algo_guide',
      title: "Guide des algorithmes de génération d'équipe",
      subtitle: 'Options de tirage A, B, C, D et répartition tactique des postes',
      icon: Brain,
      color: '#ec4899',
      bgColor: 'rgba(236, 72, 153, 0.15)',
      visible: true
    },
    {
      id: 'notifications',
      title: 'Notifications',
      subtitle: 'Rappels 24h, annulations, alertes vidéo et sons',
      icon: Bell,
      color: '#f59e0b',
      bgColor: 'rgba(245, 158, 11, 0.15)',
      visible: !!user
    },
    {
      id: 'data_management',
      title: 'Gestion des données',
      subtitle: user?.role === 'admin' ? 'Sauvegardes, imports/exports, gestion des comptes' : 'Exports des données et résultats',
      icon: Database,
      color: '#06b6d4',
      bgColor: 'rgba(6, 182, 212, 0.15)',
      visible: !!user
    },
    {
      id: 'audit_logs',
      title: 'Historique des modifications',
      subtitle: "Journal d'audit des actions et modifications",
      icon: History,
      color: '#6366f1',
      bgColor: 'rgba(99, 102, 241, 0.15)',
      visible: user?.role === 'admin'
    },
    {
      id: 'server_traffic',
      title: t('settings.section.traffic.title'),
      subtitle: t('settings.section.traffic.subtitle'),
      icon: Activity,
      color: '#06b6d4',
      bgColor: 'rgba(6, 182, 212, 0.15)',
      visible: user?.role === 'admin'
    },
    {
      id: 'language',
      title: t('settings.section.language.title'),
      subtitle: t('settings.section.language.subtitle', {
        language: `${currentLanguageOption.flag} ${currentLanguageOption.nativeName}`
      }),
      icon: Globe,
      color: '#14b8a6',
      bgColor: 'rgba(20, 184, 166, 0.15)',
      visible: true
    },
    {
      id: 'bug_report',
      title: t('settings.section.bug.title'),
      subtitle: t('settings.section.bug.subtitle'),
      icon: Bug,
      color: '#ef4444',
      bgColor: 'rgba(239, 68, 68, 0.15)',
      visible: !!user
    },
    {
      id: 'trash',
      title: 'Corbeille',
      subtitle: `${(trash.events?.length || 0) + (trash.teams?.length || 0) + (trash.players?.length || 0) + (trash.matchs?.length || 0)} élément(s) supprimé(s)`,
      icon: Trash2,
      color: '#64748b',
      bgColor: 'rgba(100, 116, 139, 0.15)',
      visible: user?.role === 'admin'
    },
    {
      id: 'legal',
      title: 'Mentions Légales',
      subtitle: 'Éditeur, hébergement et protection des données',
      icon: Shield,
      color: '#10b981',
      bgColor: 'rgba(16, 185, 129, 0.15)',
      visible: !!user
    }
  ];

  const currentMenuItem = menuItems.find(m => m.id === activeSection);

  return (
    <div ref={settingsRootRef} className="tab active">
      {/* Menu Principal des Titres */}
      {activeSection === null ? (
        <div>
          <div style={{ display: 'flex', alignItems: 'center', marginBottom: '20px' }}>
            <h2 style={{ margin: 0 }}>{t('settings.title')}</h2>
            <OnlineBadge />
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '28px' }}>
            {menuItems.filter(item => item.visible).map((item) => {
              const IconComp = item.icon;
              return (
                <div
                  key={item.id}
                  onClick={() => {
                    const container = getSettingsScrollContainer();
                    if (container) {
                      scrollPositionsRef.current['__main__'] = container.scrollTop;
                    }
                    setSearchParams({ section: item.id });
                    setActiveSection(item.id);
                    window.dispatchEvent(new CustomEvent('tour-settings-section-opened', { detail: { sectionId: item.id } }));
                  }}
                  onTouchStart={(e) => handleItemTouchStart(item.id, e)}
                  onTouchEnd={(e) => handleItemTouchEnd(item.id, e)}
                  data-menu-id={item.id}
                  className="settings-menu-card"
                >
                  <div style={{
                    width: '42px',
                    height: '42px',
                    borderRadius: '10px',
                    background: item.bgColor,
                    color: item.color,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0
                  }}>
                    <IconComp size={22} />
                  </div>

                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: '0.98rem', color: 'var(--text-primary)', marginBottom: '2px' }}>
                      {item.title}
                    </div>
                    <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {item.subtitle}
                    </div>
                  </div>

                  <ChevronRight size={20} style={{ color: 'var(--text-secondary)', flexShrink: 0, opacity: 0.6 }} />
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        /* Sous-vue coulissante correspondante */
        <div 
          className={`settings-subview-slide ${isExiting ? 'settings-subview-slide-out' : ''}`}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          style={{ 
            touchAction: 'pan-y',
            minHeight: 'calc(100vh - 120px)',
            width: '100%',
            display: 'flex',
            flexDirection: 'column',
            transform: dragX > 0 && !isExiting ? `translateX(${dragX}px)` : undefined,
            transition: dragX === 0 && !isExiting ? 'transform 0.2s cubic-bezier(0.16, 1, 0.3, 1)' : undefined
          }}
        >
          {/* Barre d'en-tête avec bouton retour */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '18px' }}>
            <button 
              onClick={handleGoBack}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                padding: '8px 12px',
                borderRadius: '8px',
                background: 'var(--card-bg, rgba(255, 255, 255, 0.08))',
                border: '1px solid var(--surface-border)',
                color: 'var(--primary-color, #3b82f6)',
                fontSize: '0.9rem',
                fontWeight: 600,
                cursor: 'pointer'
              }}
            >
              <ChevronLeft size={18} />
              <span>Paramètres</span>
            </button>
            <h3 style={{ margin: 0, fontSize: '1.15rem', color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {currentMenuItem?.title}
            </h3>
          </div>

          {/* 1. SECTION MODIFIER MON PROFIL */}
          {activeSection === 'profile' && (
            <div>
              {!user ? (
                <div className="event-card" style={{ maxWidth: '450px', margin: '0 auto 20px auto' }}>
                  <Login />
                </div>
              ) : (
                <>
                  <div className="event-card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'linear-gradient(135deg, rgba(59, 130, 246, 0.1), rgba(139, 92, 246, 0.05))', borderColor: 'rgba(59, 130, 246, 0.2)', marginBottom: '16px' }}>
                    <div>
                      <div style={{ fontSize: '1.1rem', fontWeight: 'bold', color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <Shield size={18} style={{ color: 'var(--primary-color)' }} />
                        Profil : {user.username}
                      </div>
                      <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginTop: '4px' }}>
                        Rôle : <b>{user.role === 'admin' ? 'Administrateur' : 'Joueur'}</b>
                        {user.playerId && ` • Joueur lié : ID [${user.playerId}]`}
                      </div>
                    </div>
                    <button 
                      onClick={logout} 
                      style={{ 
                        display: 'flex', 
                        alignItems: 'center', 
                        gap: '6px', 
                        background: 'rgba(239, 68, 68, 0.15)', 
                        color: '#ef4444', 
                        border: '1px solid rgba(239, 68, 68, 0.3)',
                        padding: '8px 16px',
                        borderRadius: '8px',
                        cursor: 'pointer'
                      }}
                    >
                      <LogOut size={16} /> Se déconnecter
                    </button>
                  </div>

                  <div className="event-card">
                    <h3 style={{ fontSize: '1.1rem', margin: '0 0 16px 0', borderBottom: '1px solid var(--surface-border)', paddingBottom: '8px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <Users size={18} style={{ color: 'var(--primary-color)' }} />
                      Modifier mon profil
                    </h3>
                    
                    <form onSubmit={handleUpdateProfile} style={{ maxWidth: '500px' }}>
                      {/* Bannière de sensibilisation / confirmation */}
                      <div id="password-policy-banner" style={{
                        padding: '12px 14px',
                        borderRadius: '10px',
                        marginBottom: '16px',
                        background: user.passwordCompliant && !user.mustChangePassword ? 'rgba(16, 185, 129, 0.08)' : 'rgba(59, 130, 246, 0.08)',
                        border: user.passwordCompliant && !user.mustChangePassword ? '1px solid rgba(16, 185, 129, 0.25)' : '1px solid rgba(59, 130, 246, 0.25)',
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: '10px'
                      }}>
                        <Shield size={20} style={{ color: user.passwordCompliant && !user.mustChangePassword ? '#10b981' : '#3b82f6', flexShrink: 0, marginTop: '2px' }} />
                        <div style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', lineHeight: '1.45' }}>
                          <b style={{ color: user.passwordCompliant && !user.mustChangePassword ? '#10b981' : 'var(--text-primary)' }}>
                            {user.passwordCompliant && !user.mustChangePassword ? 'Mot de passe conforme et sécurisé :' : 'Politique de sécurité des mots de passe :'}
                          </b>
                          <div>
                            {user.passwordCompliant && !user.mustChangePassword
                              ? 'Votre mot de passe respecte la politique de sécurité actuelle (au moins 8 caractères, chiffres et lettres). Vous pouvez le renouveler à tout moment ci-dessous si vous le désirez.'
                              : 'Les mots de passe doivent comporter au moins 8 caractères avec chiffres et lettres (12+ caractères et majuscules/minuscules recommandés). Si vous avez créé votre mot de passe auparavant, nous vous conseillons de le renforcer ci-dessous pour mieux sécuriser votre compte.'}
                          </div>
                        </div>
                      </div>

                      {user.mustChangePassword && (
                        <div style={{ 
                          padding: '10px 12px', 
                          borderRadius: '8px', 
                          marginBottom: '16px', 
                          fontSize: '0.85rem',
                          background: 'rgba(245, 158, 11, 0.15)',
                          color: '#f59e0b',
                          border: '1px solid rgba(245, 158, 11, 0.3)',
                          fontWeight: 600
                        }}>
                          ⚠️ Votre mot de passe a été réinitialisé par un administrateur. Merci d'en choisir un nouveau ci-dessous.
                        </div>
                      )}
                      {ownProfileMsg.text && (
                        <div style={{ 
                          padding: '8px 12px', 
                          borderRadius: '6px', 
                          marginBottom: '12px', 
                          fontSize: '0.85rem',
                          background: ownProfileMsg.type === 'success' ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.15)',
                          color: ownProfileMsg.type === 'success' ? '#10b981' : '#ef4444',
                          border: ownProfileMsg.type === 'success' ? '1px solid rgba(16, 185, 129, 0.3)' : '1px solid rgba(239, 68, 68, 0.3)'
                        }}>
                          {ownProfileMsg.text}
                        </div>
                      )}
                      
                      <div style={{ marginBottom: '14px' }}>
                        <label htmlFor="own-username" style={{ fontSize: '0.85rem', marginBottom: '6px', display: 'block' }}>Identifiant de connexion :</label>
                        <input 
                          type="text" 
                          id="own-username"
                          value={ownUsername}
                          onChange={(e) => setOwnUsername(e.target.value)}
                          placeholder="Identifiant"
                          required
                          style={{ width: '100%', marginBottom: 0 }}
                        />
                      </div>

                      {user.playerId && (
                        <>
                          <div style={{ marginBottom: '14px' }}>
                            <label htmlFor="own-firstname" style={{ fontSize: '0.85rem', marginBottom: '6px', display: 'block' }}>Prénom* :</label>
                            <input 
                              type="text" 
                              id="own-firstname"
                              value={ownFirstName}
                              onChange={(e) => setOwnFirstName(e.target.value)}
                              required
                              style={{ width: '100%', marginBottom: 0 }}
                            />
                          </div>

                          <div style={{ marginBottom: '14px' }}>
                            <label htmlFor="own-lastname" style={{ fontSize: '0.85rem', marginBottom: '6px', display: 'block' }}>Nom :</label>
                            <input 
                              type="text" 
                              id="own-lastname"
                              value={ownLastName}
                              onChange={(e) => setOwnLastName(e.target.value)}
                              style={{ width: '100%', marginBottom: 0 }}
                            />
                          </div>

                          {/* Section des postes souhaités */}
                          <div style={{ marginBottom: '20px' }}>
                            <PositionBufferManager 
                              postesCompetition={ownPostesCompetition}
                              postesSouhaites={ownPostesSouhaites}
                              onChange={async (comp, souh) => {
                                setOwnPostesCompetition(comp);
                                setOwnPostesSouhaites(souh);
                                try {
                                  await fetch(`/api/users/me/profile`, {
                                    method: 'PUT',
                                    headers: {
                                      'Content-Type': 'application/json',
                                      'Authorization': `Bearer ${token}`
                                    },
                                    body: JSON.stringify({ 
                                      username: ownUsername,
                                      firstName: ownFirstName,
                                      lastName: ownLastName,
                                      dob: ownDob,
                                      email: ownEmail,
                                      phone: ownPhone,
                                      bonnet: ownBonnet,
                                      arbitreLevel: ownArbitreLevel,
                                      postesCompetition: comp,
                                      postesSouhaites: souh
                                    })
                                  });
                                } catch (err) {
                                  console.error('Erreur auto-save', err);
                                }
                              }}
                            />
                          </div>

                          <div style={{ marginBottom: '14px' }}>
                            <label htmlFor="own-dob" style={{ fontSize: '0.85rem', marginBottom: '6px', display: 'block' }}>Date de naissance :</label>
                            <input 
                              type="date" 
                              id="own-dob"
                              value={ownDob}
                              onChange={(e) => setOwnDob(e.target.value)}
                              style={{ width: '100%', marginBottom: 0 }}
                            />
                          </div>

                          <div style={{ marginBottom: '14px' }}>
                            <label htmlFor="own-email" style={{ fontSize: '0.85rem', marginBottom: '6px', display: 'block' }}>Email :</label>
                            <input 
                              type="email" 
                              id="own-email"
                              value={ownEmail}
                              onChange={(e) => setOwnEmail(e.target.value)}
                              style={{ width: '100%', marginBottom: 0 }}
                            />
                          </div>

                          <div style={{ marginBottom: '14px' }}>
                            <label htmlFor="own-phone" style={{ fontSize: '0.85rem', marginBottom: '6px', display: 'block' }}>Numéro de tel :</label>
                            <input 
                              type="tel" 
                              id="own-phone"
                              value={ownPhone}
                              onChange={(e) => setOwnPhone(e.target.value)}
                              placeholder="06..."
                              style={{ width: '100%', marginBottom: 0 }}
                            />
                          </div>

                          <div style={{ marginBottom: '14px' }}>
                            <label htmlFor="own-bonnet" style={{ fontSize: '0.85rem', marginBottom: '6px', display: 'block' }}>Numéro de bonnet :</label>
                            <input 
                              type="text" 
                              id="own-bonnet"
                              value={ownBonnet}
                              onChange={(e) => setOwnBonnet(e.target.value)}
                              style={{ width: '100%', marginBottom: 0 }}
                            />
                          </div>

                          <div style={{ marginBottom: '14px' }}>
                            <label htmlFor="own-arbitre" style={{ fontSize: '0.85rem', marginBottom: '6px', display: 'block' }}>Niveau Arbitre :</label>
                            <select
                              id="own-arbitre"
                              value={ownArbitreLevel}
                              onChange={(e) => setOwnArbitreLevel(e.target.value)}
                              style={{ width: '100%', marginBottom: 0 }}
                            >
                              <option value="0">Aucun</option>
                              <option value="1">Niveau 1</option>
                              <option value="2">Niveau 2</option>
                              <option value="3">Niveau 3</option>
                              <option value="4">Niveau 4</option>
                            </select>
                          </div>
                        </>
                      )}
                      
                      <div style={{ borderTop: '1px solid var(--surface-border)', paddingTop: '16px', marginTop: '12px', marginBottom: '14px' }}>
                        <label style={{ fontSize: '0.88rem', fontWeight: 600, marginBottom: '10px', display: 'block', color: 'var(--text-primary)' }}>
                          Changer le mot de passe (laissez vide pour conserver l'actuel)
                        </label>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '8px' }}>
                          <div>
                            <label htmlFor="own-new-password" style={{ fontSize: '0.82rem', marginBottom: '4px', display: 'block', color: 'var(--text-secondary)' }}>
                              Nouveau mot de passe :
                            </label>
                            <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                              <input 
                                type={showOwnPassword ? 'text' : 'password'} 
                                id="own-new-password"
                                value={ownNewPassword}
                                onChange={(e) => setOwnNewPassword(e.target.value)}
                                placeholder="Nouveau mot de passe"
                                style={{ width: '100%', marginBottom: 0, paddingRight: '42px' }}
                              />
                              <button
                                type="button"
                                onClick={() => setShowOwnPassword(prev => !prev)}
                                tabIndex={-1}
                                title={showOwnPassword ? "Masquer le mot de passe" : "Afficher le mot de passe"}
                                style={{
                                  position: 'absolute',
                                  right: '8px',
                                  background: 'transparent',
                                  border: 'none',
                                  padding: '6px',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  color: 'var(--text-secondary)',
                                  cursor: 'pointer',
                                  boxShadow: 'none'
                                }}
                              >
                                {showOwnPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                              </button>
                            </div>
                          </div>
                          <div>
                            <label htmlFor="own-confirm-password" style={{ fontSize: '0.82rem', marginBottom: '4px', display: 'block', color: 'var(--text-secondary)' }}>
                              Confirmer le nouveau mot de passe :
                            </label>
                            <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                              <input 
                                type={showOwnPassword ? 'text' : 'password'} 
                                id="own-confirm-password"
                                value={ownConfirmPassword}
                                onChange={(e) => setOwnConfirmPassword(e.target.value)}
                                placeholder="Confirmer"
                                style={{ width: '100%', marginBottom: 0, paddingRight: '42px' }}
                              />
                              <button
                                type="button"
                                onClick={() => setShowOwnPassword(prev => !prev)}
                                tabIndex={-1}
                                title={showOwnPassword ? "Masquer le mot de passe" : "Afficher le mot de passe"}
                                style={{
                                  position: 'absolute',
                                  right: '8px',
                                  background: 'transparent',
                                  border: 'none',
                                  padding: '6px',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  color: 'var(--text-secondary)',
                                  cursor: 'pointer',
                                  boxShadow: 'none'
                                }}
                              >
                                {showOwnPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                              </button>
                            </div>
                          </div>
                        </div>
                        <PasswordRequirementsIndicator password={ownNewPassword} />
                      </div>
                      
                      <button type="submit" className="btn-primary" style={{ marginTop: '16px' }}>
                        Enregistrer les modifications
                      </button>
                    </form>

                    {/* Zone de suppression du compte et des données personnelles */}
                    <div style={{
                      marginTop: '32px',
                      padding: '18px 20px',
                      background: 'rgba(239, 68, 68, 0.06)',
                      border: '1px solid rgba(239, 68, 68, 0.25)',
                      borderRadius: '12px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '12px'
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <Trash2 size={18} style={{ color: '#ef4444' }} />
                        <h4 style={{ margin: 0, color: '#ef4444', fontSize: '1rem' }}>
                          Supprimer mon compte et mes données
                        </h4>
                      </div>
                      <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-secondary)', lineHeight: '1.5' }}>
                        Vous pouvez supprimer définitivement votre compte utilisateur, vos abonnements aux notifications ainsi que vos coordonnées personnelles associées, sans devoir recourir à un administrateur.
                      </p>
                      <div>
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteConfirmText('');
                            setShowDeleteAccountModal(true);
                          }}
                          style={{
                            background: 'rgba(239, 68, 68, 0.15)',
                            color: '#f87171',
                            border: '1px solid rgba(239, 68, 68, 0.35)',
                            borderRadius: '8px',
                            padding: '8px 14px',
                            fontSize: '0.86rem',
                            fontWeight: 600,
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '6px'
                          }}
                        >
                          <Trash2 size={15} /> Supprimer définitivement mon compte
                        </button>
                      </div>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {/* 1.1 SECTION RÉGLAGE AFFICHAGE TIMELINE */}
          {activeSection === 'timeline_display' && user && (
            <div className="event-card" style={{ marginBottom: '16px' }}>
              <TimelineDisplaySettings />
            </div>
          )}

          {/* 1.2 SECTION LIENS UTILES & ORGANISATION */}
          {activeSection === 'useful_links' && (
            <div className="event-card">
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '16px', borderBottom: '1px solid var(--surface-border)', paddingBottom: '12px' }}>
                <div style={{ padding: '8px', borderRadius: '10px', background: 'rgba(16, 185, 129, 0.15)', color: '#10b981', display: 'flex' }}>
                  <ExternalLink size={24} />
                </div>
                <div>
                  <h3 style={{ fontSize: '1.2rem', margin: 0, color: 'var(--text-primary)' }}>
                    Liens utiles & Organisation
                  </h3>
                  <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                    Accès rapide aux documents Google Sheets d'organisation et calendriers
                  </span>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                {user && (
                <a
                  href="https://docs.google.com/spreadsheets/d/1J0ED1NqyYIZqrP321tkUhQh57tn280uzz8GwT2LBA2k/edit?usp=sharing"
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '14px 16px',
                    borderRadius: '12px',
                    background: 'rgba(16, 185, 129, 0.08)',
                    border: '1px solid rgba(16, 185, 129, 0.3)',
                    color: 'var(--text-primary)',
                    textDecoration: 'none',
                    transition: 'all 0.2s'
                  }}
                  onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(16, 185, 129, 0.16)'}
                  onMouseLeave={(e) => e.currentTarget.style.background = 'rgba(16, 185, 129, 0.08)'}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <span style={{ fontSize: '1.4rem' }}>📊</span>
                    <div>
                      <div style={{ fontWeight: 600, fontSize: '0.95rem', color: '#34d399' }}>Google Sheet Orga Mercredi Soir</div>
                      <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Tableau d'organisation des séances du mercredi</div>
                    </div>
                  </div>
                  <ExternalLink size={18} style={{ color: '#34d399', flexShrink: 0 }} />
                </a>
                )}

                <a
                  href="https://docs.google.com/spreadsheets/d/1MwJ9Axhv0UUBJkvq2cy-GN_QTYat32KMEbs19pTIzk0"
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '14px 16px',
                    borderRadius: '12px',
                    background: 'rgba(59, 130, 246, 0.08)',
                    border: '1px solid rgba(59, 130, 246, 0.3)',
                    color: 'var(--text-primary)',
                    textDecoration: 'none',
                    transition: 'all 0.2s'
                  }}
                  onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(59, 130, 246, 0.16)'}
                  onMouseLeave={(e) => e.currentTarget.style.background = 'rgba(59, 130, 246, 0.08)'}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <span style={{ fontSize: '1.4rem' }}>👉</span>
                    <div>
                      <div style={{ fontWeight: 600, fontSize: '0.95rem', color: '#60a5fa' }}>Calendrier CRHS IDF</div>
                      <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Planning des compétitions et événements régionaux Île-de-France</div>
                    </div>
                  </div>
                  <ExternalLink size={18} style={{ color: '#60a5fa', flexShrink: 0 }} />
                </a>

                <a
                  href="https://docs.google.com/spreadsheets/d/1En7F220_XoXzYyXpWXHvl3M9lPOZ7uNX_SyyYyv_YyM"
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '14px 16px',
                    borderRadius: '12px',
                    background: 'rgba(245, 158, 11, 0.08)',
                    border: '1px solid rgba(245, 158, 11, 0.3)',
                    color: 'var(--text-primary)',
                    textDecoration: 'none',
                    transition: 'all 0.2s'
                  }}
                  onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(245, 158, 11, 0.16)'}
                  onMouseLeave={(e) => e.currentTarget.style.background = 'rgba(245, 158, 11, 0.08)'}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <span style={{ fontSize: '1.4rem' }}>👉</span>
                    <div>
                      <div style={{ fontWeight: 600, fontSize: '0.95rem', color: '#fbbf24' }}>Calendrier des Stages France</div>
                      <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Planning et inscriptions aux stages nationaux</div>
                    </div>
                  </div>
                  <ExternalLink size={18} style={{ color: '#fbbf24', flexShrink: 0 }} />
                </a>

                {user && (
                <a
                  href="https://docs.google.com/spreadsheets/d/1q6QHAk4PGAzPSFyyylIqE6DnE96yk9au4xv2hiT-dQQ/edit?usp=drive_link"
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '14px 16px',
                    borderRadius: '12px',
                    background: 'rgba(168, 85, 247, 0.08)',
                    border: '1px solid rgba(168, 85, 247, 0.3)',
                    color: 'var(--text-primary)',
                    textDecoration: 'none',
                    transition: 'all 0.2s'
                  }}
                  onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(168, 85, 247, 0.16)'}
                  onMouseLeave={(e) => e.currentTarget.style.background = 'rgba(168, 85, 247, 0.08)'}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <span style={{ fontSize: '1.4rem' }}>🏋️</span>
                    <div>
                      <div style={{ fontWeight: 600, fontSize: '0.95rem', color: '#c084fc' }}>Tests Physiques</div>
                      <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Tableau de suivi des tests et performances physiques</div>
                    </div>
                  </div>
                  <ExternalLink size={18} style={{ color: '#c084fc', flexShrink: 0 }} />
                </a>
                )}
              </div>
            </div>
          )}

          {/* 1.5 SECTION TUTORIEL & GUIDE DES FONCTIONNALITÉS */}
          {activeSection === 'user_guide' && (
            <div className="event-card">
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '16px', borderBottom: '1px solid var(--surface-border)', paddingBottom: '12px' }}>
                <div style={{ padding: '8px', borderRadius: '10px', background: 'rgba(56, 189, 248, 0.15)', color: '#38bdf8', display: 'flex' }}>
                  <Sparkles size={24} />
                </div>
                <div>
                  <h3 style={{ fontSize: '1.2rem', margin: 0, color: 'var(--text-primary)' }}>
                    Guide & Découverte de l'application
                  </h3>
                  <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                    Toutes les astuces pour profiter au maximum de l'application
                  </span>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>

                {/* BANNIÈRE LANCER LE TUTORIEL INTERACTIF */}
                <div style={{
                  padding: '16px',
                  borderRadius: '14px',
                  background: 'linear-gradient(135deg, rgba(56, 189, 248, 0.2), rgba(59, 130, 246, 0.2))',
                  border: '1px solid rgba(56, 189, 248, 0.4)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '12px',
                  marginBottom: '2px'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <span style={{ fontSize: '1.8rem' }}>🎮</span>
                    <div>
                      <div style={{ fontWeight: 'bold', fontSize: '1.05rem', color: '#38bdf8' }}>
                        Visite guidée interactive (14 étapes)
                      </div>
                      <div style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                        Laissez-vous guider pas-à-pas avec des bulles interactives sur toutes les pages du site !
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => window.dispatchEvent(new CustomEvent('start-interactive-tour'))}
                    className="btn-primary"
                    style={{
                      width: '100%',
                      padding: '12px',
                      fontSize: '0.95rem',
                      fontWeight: 'bold',
                      borderRadius: '10px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '8px',
                      background: 'linear-gradient(135deg, #0284c7, #2563eb)',
                      border: 'none',
                      boxShadow: '0 4px 14px rgba(37, 99, 235, 0.35)',
                      cursor: 'pointer'
                    }}
                  >
                    <Sparkles size={18} />
                    Lancer le tutoriel interactif
                  </button>
                </div>

                {/* 1. NAVIGATION GESTUELLE & ONGLETS (SWIPE LATÉRAL) */}
                <div style={{ 
                  padding: '16px', 
                  borderRadius: '12px', 
                  background: 'var(--surface-color)', 
                  border: '1px solid rgba(56, 189, 248, 0.3)',
                  boxShadow: '0 2px 8px rgba(0,0,0,0.1)'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
                    <div style={{ padding: '6px', borderRadius: '8px', background: 'rgba(56, 189, 248, 0.15)', color: '#38bdf8' }}>
                      <MoveHorizontal size={20} />
                    </div>
                    <h4 style={{ margin: 0, fontSize: '1rem', color: '#38bdf8' }}>
                      1. Navigation gestuelle (Swipe latéral)
                    </h4>
                  </div>
                  <p style={{ fontSize: '0.88rem', color: 'var(--text-secondary)', margin: '0 0 12px 0', lineHeight: '1.45' }}>
                    Pas besoin de toujours cliquer sur la barre en bas ! <b>Glissez simplement votre doigt de gauche à droite</b> (ou de droite à gauche) sur l'écran pour passer instantanément d'un onglet à un autre :
                  </p>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '0.85rem' }}>
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', padding: '8px 10px', borderRadius: '8px', background: 'rgba(56, 189, 248, 0.08)', border: '1px solid rgba(56, 189, 248, 0.2)' }}>
                      <span style={{ fontSize: '1.1rem' }}>🏊</span>
                      <div>
                        <b style={{ color: '#38bdf8' }}>Hors-Club (tout à gauche) :</b> Pour les créneaux libres, séances informelles, tournois amicaux et événements non officiels.
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', padding: '8px 10px', borderRadius: '8px', background: 'var(--list-bg)', border: '1px solid var(--surface-border)' }}>
                      <span style={{ fontSize: '1.1rem' }}>📅</span>
                      <div>
                        <b style={{ color: 'var(--text-primary)' }}>Timeline Club (au centre) :</b> Le calendrier officiel des entraînements et des matchs du club.
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', padding: '8px 10px', borderRadius: '8px', background: 'var(--list-bg)', border: '1px solid var(--surface-border)' }}>
                      <span style={{ fontSize: '1.1rem' }}>🛡️</span>
                      <div>
                        <b style={{ color: 'var(--text-primary)' }}>Équipes & Joueurs :</b> Effectifs, coordonnées des coéquipiers, coachs, statistiques et fiches joueurs.
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', padding: '8px 10px', borderRadius: '8px', background: 'var(--list-bg)', border: '1px solid var(--surface-border)' }}>
                      <span style={{ fontSize: '1.1rem' }}>⚙️</span>
                      <div>
                        <b style={{ color: 'var(--text-primary)' }}>Paramètres :</b> Profil, notifications, raccourci mobile, thèmes et outils.
                      </div>
                    </div>
                  </div>
                </div>

                {/* 2. RACCOURCI ÉCRAN D'ACCUEIL (PWA) */}
                <div style={{ 
                  padding: '16px', 
                  borderRadius: '12px', 
                  background: 'var(--surface-color)', 
                  border: '1px solid rgba(16, 185, 129, 0.3)',
                  boxShadow: '0 2px 8px rgba(0,0,0,0.1)'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
                    <div style={{ padding: '6px', borderRadius: '8px', background: 'rgba(16, 185, 129, 0.15)', color: '#10b981' }}>
                      <Smartphone size={20} />
                    </div>
                    <h4 style={{ margin: 0, fontSize: '1rem', color: '#10b981' }}>
                      2. Installer sur votre écran d'accueil (PWA)
                    </h4>
                  </div>
                  <p style={{ fontSize: '0.88rem', color: 'var(--text-secondary)', margin: '0 0 12px 0', lineHeight: '1.45' }}>
                    Installez le raccourci sur votre smartphone : <b>affichage plein écran</b> sans barre de navigation et <b>réception des alertes push</b>.<br />
                    💡 <i>Ultra léger : ce n'est pas une application lourde mais un raccourci direct vers le site web. Il ne prend quasiment aucun espace de stockage sur votre téléphone car il tourne en ligne !</i>
                  </p>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '12px' }}>
                    <a 
                      href="https://youtube.com/shorts/03H4-8znji4?feature=share" 
                      target="_blank" 
                      rel="noopener noreferrer" 
                      style={{ 
                        display: 'flex', 
                        alignItems: 'center', 
                        justifyContent: 'space-between',
                        padding: '10px 12px', 
                        borderRadius: '8px', 
                        background: 'rgba(59, 130, 246, 0.1)', 
                        border: '1px solid rgba(59, 130, 246, 0.25)', 
                        color: '#60a5fa', 
                        textDecoration: 'none',
                        fontSize: '0.88rem',
                        fontWeight: '500'
                      }}
                    >
                      <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        🍎 Tutoriel vidéo court pour iPhone / iPad (iOS)
                      </span>
                      <ExternalLink size={16} />
                    </a>

                    <a 
                      href="https://youtube.com/shorts/SIHjTQCb-io?feature=share" 
                      target="_blank" 
                      rel="noopener noreferrer" 
                      style={{ 
                        display: 'flex', 
                        alignItems: 'center', 
                        justifyContent: 'space-between',
                        padding: '10px 12px', 
                        borderRadius: '8px', 
                        background: 'rgba(16, 185, 129, 0.1)', 
                        border: '1px solid rgba(16, 185, 129, 0.25)', 
                        color: '#34d399', 
                        textDecoration: 'none',
                        fontSize: '0.88rem',
                        fontWeight: '500'
                      }}
                    >
                      <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        🤖 Tutoriel vidéo court pour Android (Samsung, Xiaomi, Pixel...)
                      </span>
                      <ExternalLink size={16} />
                    </a>
                  </div>

                  <button
                    type="button"
                    onClick={() => setActiveSection('pwa')}
                    className="btn-secondary"
                    style={{ 
                      width: '100%', 
                      display: 'flex', 
                      alignItems: 'center', 
                      justifyContent: 'center', 
                      gap: '8px',
                      fontSize: '0.85rem',
                      padding: '8px 12px'
                    }}
                  >
                    Voir la section "Ajouter le raccourci" <ArrowRight size={16} />
                  </button>
                </div>

                {/* 3. PROGRAMMER SES NOTIFICATIONS */}
                <div style={{ 
                  padding: '16px', 
                  borderRadius: '12px', 
                  background: 'var(--surface-color)', 
                  border: '1px solid rgba(245, 158, 11, 0.3)',
                  boxShadow: '0 2px 8px rgba(0,0,0,0.1)'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
                    <div style={{ padding: '6px', borderRadius: '8px', background: 'rgba(245, 158, 11, 0.15)', color: '#f59e0b' }}>
                      <Bell size={20} />
                    </div>
                    <h4 style={{ margin: 0, fontSize: '1rem', color: '#f59e0b' }}>
                      3. Programmer ses alertes & notifications
                    </h4>
                  </div>
                  <p style={{ fontSize: '0.88rem', color: 'var(--text-secondary)', margin: '0 0 12px 0', lineHeight: '1.45' }}>
                    Pour ne plus jamais oublier de voter avant un entraînement, activez les <b>notifications de rappel automatique</b> :
                  </p>

                  <ul style={{ margin: '0 0 14px 0', paddingLeft: '20px', fontSize: '0.85rem', color: 'var(--text-secondary)', lineHeight: '1.6' }}>
                    <li><b>Rappel 24h avant la séance :</b> Reçu uniquement si vous n'avez pas encore indiqué votre présence.</li>
                    <li><b>Alertes annulation :</b> Notification immédiate si un entraînement ou match est annulé.</li>
                    <li><b>Alertes vidéos :</b> Prévenu dès qu'une vidéo de match est mise en ligne.</li>
                  </ul>

                  <button
                    type="button"
                    onClick={() => setActiveSection('notifications')}
                    className="btn-primary"
                    style={{ 
                      width: '100%', 
                      display: 'flex', 
                      alignItems: 'center', 
                      justifyContent: 'center', 
                      gap: '8px',
                      fontSize: '0.85rem',
                      padding: '8px 12px',
                      background: '#f59e0b',
                      borderColor: '#d97706'
                    }}
                  >
                    Configurer mes notifications <ArrowRight size={16} />
                  </button>
                </div>

                {/* 4. POINTER SA PRÉSENCE (P / ? / A) */}
                <div style={{ 
                  padding: '16px', 
                  borderRadius: '12px', 
                  background: 'var(--surface-color)', 
                  border: '1px solid rgba(168, 85, 247, 0.3)',
                  boxShadow: '0 2px 8px rgba(0,0,0,0.1)'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
                    <div style={{ padding: '6px', borderRadius: '8px', background: 'rgba(168, 85, 247, 0.15)', color: '#c084fc' }}>
                      <CheckCircle2 size={20} />
                    </div>
                    <h4 style={{ margin: 0, fontSize: '1rem', color: '#c084fc' }}>
                      4. Voter sa présence en 1 clic
                    </h4>
                  </div>
                  <p style={{ fontSize: '0.88rem', color: 'var(--text-secondary)', margin: '0 0 10px 0', lineHeight: '1.45' }}>
                    Sur chaque événement, cliquez simplement sur le bouton correspondant en face de votre prénom :
                  </p>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '8px', fontSize: '0.82rem', marginBottom: '10px' }}>
                    <div style={{ padding: '8px', borderRadius: '6px', background: 'rgba(34, 197, 94, 0.1)', border: '1px solid rgba(34, 197, 94, 0.25)', color: '#4ade80' }}>
                      <b>P (Présent) :</b> Vous serez présent à la séance.
                    </div>
                    <div style={{ padding: '8px', borderRadius: '6px', background: 'rgba(59, 130, 246, 0.1)', border: '1px solid rgba(59, 130, 246, 0.25)', color: '#60a5fa' }}>
                      <b>? (Incertain) :</b> Présence pas encore confirmée.
                    </div>
                    <div style={{ padding: '8px', borderRadius: '6px', background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.25)', color: '#f87171' }}>
                      <b>A (Absent) :</b> Vous ne pourrez pas venir.
                    </div>
                  </div>

                  <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', margin: 0 }}>
                    💡 <i>Vous pouvez aussi renseigner un <b>Retard</b> en minutes, une heure de <b>Départ anticipé</b> ou cocher <b>NJP</b> (Ne joue pas) si vous venez en tant qu'accompagnateur ou blessé.</i>
                  </p>
                </div>

              </div>
            </div>
          )}

          {/* 3. SECTION APPARENCE */}
          {activeSection === 'appearance' && (
            <div className="event-card">
              <h3 style={{ fontSize: '1.1rem', margin: '0 0 16px 0', borderBottom: '1px solid var(--surface-border)', paddingBottom: '8px' }}>
                {t('settings.section.appearance.title')}
              </h3>

              <div style={{ maxWidth: '300px' }}>
                <label htmlFor="theme-select" style={{ display: 'block', marginBottom: '6px' }}>{t('settings.theme.label')}</label>
                <select id="theme-select" value={theme} onChange={(e) => setTheme(e.target.value)} style={{ marginBottom: 0 }}>
                  <option value="system">{t('settings.theme.system')}</option>
                  <option value="light">{t('settings.theme.light')}</option>
                  <option value="dark">{t('settings.theme.dark')}</option>
                  <option value="oled">{t('settings.theme.oled')}</option>
                </select>
              </div>
            </div>
          )}

          {/* 4. SECTION GUIDE DES ALGORITHMES DE GÉNÉRATION D'ÉQUIPE */}
          {activeSection === 'algo_guide' && (
            <div className="event-card" style={{ border: '1px solid rgba(139, 92, 246, 0.3)', background: 'linear-gradient(180deg, rgba(139, 92, 246, 0.05) 0%, rgba(99, 102, 241, 0.02) 100%)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '16px' }}>
                <Brain size={22} style={{ color: '#a78bfa' }} />
                <h3 style={{ margin: 0, fontSize: '1.1rem', color: 'var(--text-primary)' }}>
                  🧠 Guide des Algorithmes de Génération d'Équipes
                </h3>
              </div>

              <div style={{ fontSize: '0.88rem', color: 'var(--text-secondary)', lineHeight: '1.5' }}>
                <p style={{ marginTop: 0 }}>
                  Pour composer des équipes équilibrées et dynamiques à l'entraînement, l'application propose <b>5 modes de tirage complémentaires</b> :
                </p>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '12px', marginTop: '14px', marginBottom: '20px' }}>
                  <div style={{ padding: '12px', borderRadius: '8px', background: 'var(--surface-color)', border: '1px solid var(--surface-border)' }}>
                    <div style={{ fontWeight: 'bold', color: '#60a5fa', marginBottom: '4px' }}>🎲 Option A — Niveaux Club (Distribution Modulo)</div>
                    <div style={{ fontSize: '0.82rem' }}>
                      Ordonne les joueurs par hiérarchie des équipes club (<b>1M, 1F, 2M, Junior, 3M, 4M, Cadet...</b>) avec un mélange interne à chaque niveau, puis distribue un à un dans les équipes A, B, C, D...
                    </div>
                  </div>

                  <div style={{ padding: '12px', borderRadius: '8px', background: 'var(--surface-color)', border: '1px solid var(--surface-border)' }}>
                    <div style={{ fontWeight: 'bold', color: '#34d399', marginBottom: '4px' }}>🎯 Option B — Par note de niveau (/20)</div>
                    <div style={{ fontSize: '0.82rem' }}>
                      Équilibre mathématiquement les <b>moyennes de niveau</b> des équipes à partir des notes individuelles (/20).
                    </div>
                  </div>

                  <div style={{ padding: '12px', borderRadius: '8px', background: 'var(--surface-color)', border: '1px solid var(--surface-border)' }}>
                    <div style={{ fontWeight: 'bold', color: '#f59e0b', marginBottom: '4px' }}>📊 Option C — Pur tirage aléatoire</div>
                    <div style={{ fontSize: '0.82rem' }}>
                      Tirage au sort <b>100% aléatoire</b> sans distinction de niveau, pour varier les confrontations sans contrainte.
                    </div>
                  </div>

                  <div style={{ padding: '12px', borderRadius: '8px', background: 'var(--surface-color)', border: '1px solid rgba(168, 85, 247, 0.4)' }}>
                    <div style={{ fontWeight: 'bold', color: '#c084fc', marginBottom: '4px' }}>🏆 Option D — Postes & Niveaux (Tactique & Satisfaction)</div>
                    <div style={{ fontSize: '0.82rem' }}>
                      Algorithme le plus sophistiqué : respecte les <b>quotas par poste</b> (selon la matrice ci-dessous), équilibre les niveaux et <b>maximise le bonheur des joueurs</b> selon leurs postes souhaités et l'historique récent.
                    </div>
                  </div>

                  <div style={{ padding: '12px', borderRadius: '8px', background: 'var(--surface-color)', border: '1px solid rgba(59, 130, 246, 0.4)' }}>
                    <div style={{ fontWeight: 'bold', color: '#38bdf8', marginBottom: '4px' }}>🛡️ Option Équipes Club</div>
                    <div style={{ fontSize: '0.82rem' }}>
                      Regroupe directement les joueurs présents selon leur <b>équipe d'appartenance officielle au club</b> (ex : collectif 1M, collectif 2M, collectif Féminines...). Idéal pour travailler les automatismes d'équipe.
                    </div>
                  </div>
                </div>

                {/* MATRICE DES QUOTAS TACTIQUES (Format Cartes Tactiques Mobile & Desktop) */}
                <div style={{ marginTop: '20px', padding: '16px', borderRadius: '10px', background: 'var(--list-bg)', border: '1px solid var(--surface-border)' }}>
                  <div style={{ fontWeight: 600, color: 'var(--text-primary)', marginBottom: '8px', fontSize: '0.95rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span>📐</span> Matrice des Quotas tactiques par effectif d'équipe
                  </div>
                  <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', margin: '0 0 14px 0' }}>
                    Cette matrice régit la répartition des postes (Option D) selon le nombre de joueurs par équipe d'entraînement :
                  </p>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {[
                      { nb: '2 ou 3 joueurs', av: 'Libre', a: '-', avc: '-', ar: 'Libre', p: '-', arc: '-', q: 'Postes libres' },
                      { nb: '4 joueurs', av: '2', a: '1', avc: '1', ar: '2', p: '1', arc: '1', q: '1 Ar • 1 Avc • 1 P • 1 A' },
                      { nb: '5 joueurs (variante A)', av: '2', a: '1', avc: '1', ar: '3', p: '2 (Pg, Pd)', arc: '1', q: '1 Ar • 1 Avc • 2 P • 1 A' },
                      { nb: '5 joueurs (variante B)', av: '3', a: '2 (Ag, Ad)', avc: '1', ar: '2', p: '1', arc: '1', q: '1 Ar • 1 Avc • 1 P • 2 A' },
                      { nb: '6 joueurs', av: '3', a: '2 (1G, 1D)', avc: '1', ar: '3', p: '2 (1G, 1D)', arc: '1', q: '1 Ar • 1 Avc • 2 P • 2 A' },
                      { nb: '7 joueurs', av: '4', a: '3', avc: '1', ar: '3', p: '2', arc: '1', q: '1 Ar • 1 Avc • 2 P • 3 A' },
                      { nb: '8 joueurs (variante A)', av: '4', a: '3', avc: '1', ar: '4', p: '3', arc: '1', q: '1 Ar • 1 Avc • 3 P • 3 A' },
                      { nb: '8 joueurs (variante B)', av: '5', a: '4 (2G, 2D)', avc: '1', ar: '3', p: '2', arc: '1', q: '1 Ar • 1 Avc • 2 P • 4 A' },
                      { nb: '9 joueurs', av: '5', a: '4 (2G, 2D)', avc: '1', ar: '4', p: '3', arc: '1', q: '1 Ar • 1 Avc • 3 P • 4 A' },
                      { nb: '10 joueurs (Compétition)', av: '6', a: '4 (2G, 2D)', avc: '2', ar: '4', p: '3', arc: '1', q: '1 Ar • 2 Avc • 3 P • 4 A' },
                      { nb: '11 joueurs', av: '6', a: '4 (2G, 2D)', avc: '2', ar: '5', p: '4 (2G, 2D)', arc: '1', q: '1 Ar • 2 Avc • 4 P • 4 A' },
                      { nb: '12 joueurs', av: '6', a: '4 (2G, 2D)', avc: '2', ar: '6', p: '4 (2G, 2D)', arc: '2', q: '2 Ar • 2 Avc • 4 P • 4 A' },
                    ].map((item, idx) => (
                      <div 
                        key={idx}
                        style={{
                          background: 'var(--surface-color, rgba(30, 41, 59, 0.6))',
                          border: '1px solid var(--surface-border)',
                          borderRadius: '8px',
                          padding: '10px 12px',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '6px'
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '4px' }}>
                          <span style={{ fontWeight: 'bold', fontSize: '0.88rem', color: 'var(--text-primary)' }}>
                            👥 {item.nb}
                          </span>
                          <span className="badge" style={{ background: 'rgba(59, 130, 246, 0.15)', color: '#60a5fa', borderColor: 'rgba(59, 130, 246, 0.3)', fontWeight: 'bold', fontSize: '0.78rem' }}>
                            {item.q}
                          </span>
                        </div>

                        {item.av !== 'Libre' && (
                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px', fontSize: '0.78rem', marginTop: '2px' }}>
                            <div style={{ background: 'rgba(96, 165, 250, 0.08)', padding: '6px 8px', borderRadius: '6px', border: '1px solid rgba(96, 165, 250, 0.2)' }}>
                              <div style={{ color: '#60a5fa', fontWeight: '600', marginBottom: '2px' }}>
                                🏊 Ligne Avant ({item.av})
                              </div>
                              <div style={{ color: 'var(--text-secondary)' }}>
                                Avc: <b style={{ color: '#a78bfa' }}>{item.avc}</b> • Ail: <b style={{ color: '#38bdf8' }}>{item.a}</b>
                              </div>
                            </div>
                            <div style={{ background: 'rgba(245, 158, 11, 0.08)', padding: '6px 8px', borderRadius: '6px', border: '1px solid rgba(245, 158, 11, 0.2)' }}>
                              <div style={{ color: '#fbbf24', fontWeight: '600', marginBottom: '2px' }}>
                                🛡️ Ligne Arrière ({item.ar})
                              </div>
                              <div style={{ color: 'var(--text-secondary)' }}>
                                Ar: <b style={{ color: '#34d399' }}>{item.arc}</b> • Piv: <b style={{ color: '#fbbf24' }}>{item.p}</b>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 5. SECTION NOTIFICATIONS */}
          {activeSection === 'notifications' && user && (
            <div className="event-card">
              <h3 style={{ fontSize: '1.1rem', margin: '0 0 8px 0', borderBottom: '1px solid var(--surface-border)', paddingBottom: '8px' }}>
                Notifications
              </h3>
              <p style={{ fontStyle: 'italic', fontSize: '0.85rem', color: 'var(--text-secondary)', margin: '0 0 16px 0' }}>
                Vous pouvez toujours vous mettre un rappel via votre propre calendrier.
              </p>
              {!user ? (
                <p className="text-secondary" style={{ fontSize: '0.9rem' }}>
                  Veuillez vous connecter pour gérer vos préférences de notifications personnalisées.
                </p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                  <div className="checkbox-row" style={{ paddingLeft: 0, background: 'transparent' }}>
                    <input 
                      type="checkbox" 
                      id="notif-browser-cb" 
                      checked={notifBrowser}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        if (checked && 'Notification' in window && Notification.permission === 'default') {
                          Notification.requestPermission().then(() => {
                            updateNotificationSettings(checked, notifReminderHours, notifCancel, notifReminder, notifReminderTime, notifCancelIfResponded, notifVideo);
                          });
                        } else {
                          updateNotificationSettings(checked, notifReminderHours, notifCancel, notifReminder, notifReminderTime, notifCancelIfResponded, notifVideo);
                        }
                      }}
                    />
                    <label htmlFor="notif-browser-cb" style={{ color: 'var(--text-primary)', cursor: 'pointer' }}>
                      Activer les notifications du navigateur (global)
                    </label>
                  </div>

                  <div id="push-notif-section" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <div className="checkbox-row" style={{ paddingLeft: 0, background: 'transparent' }}>
                      <input 
                        type="checkbox" 
                        id="notif-push-cb" 
                        disabled={!pushSupported || pushLoading}
                        checked={isPushSubscribed}
                        onChange={(e) => handlePushToggle(e.target.checked)}
                      />
                      <label htmlFor="notif-push-cb" style={{ color: 'var(--text-primary)', cursor: 'pointer', opacity: pushSupported ? 1 : 0.6 }}>
                        {pushLoading 
                          ? "Chargement..." 
                          : pushSupported 
                            ? "Activer les notifications push sur cet appareil 📱" 
                            : "Notifications push non supportées (Pour iOS, installez l'app sur l'écran d'accueil)"}
                      </label>
                    </div>
                    
                    {isPushSubscribed && (
                      <div style={{ paddingLeft: '32px', marginBottom: '8px' }}>
                        <button 
                          id="btn-test-notification"
                          onClick={handleTestNotification}
                          className="btn"
                          style={{
                            background: 'var(--primary-color)',
                            color: 'white',
                            border: 'none',
                            padding: '6px 12px',
                            borderRadius: '6px',
                            cursor: 'pointer',
                            fontSize: '0.85rem'
                          }}
                        >
                          Tester la notification 🚀
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="checkbox-row" style={{ paddingLeft: 0, background: 'transparent' }}>
                    <input 
                      type="checkbox" 
                      id="notif-cancel-cb" 
                      checked={notifCancel}
                      onChange={(e) => updateNotificationSettings(notifBrowser, notifReminderHours, e.target.checked, notifReminder, notifReminderTime, notifCancelIfResponded, notifVideo)}
                    />
                    <label htmlFor="notif-cancel-cb" style={{ color: 'var(--text-primary)', cursor: 'pointer' }}>
                      Notification en cas de séance annulée ❌
                    </label>
                  </div>

                  <div className="checkbox-row" style={{ paddingLeft: 0, background: 'transparent' }}>
                    <input 
                      type="checkbox" 
                      id="notif-video-cb" 
                      checked={notifVideo}
                      onChange={(e) => updateNotificationSettings(notifBrowser, notifReminderHours, notifCancel, notifReminder, notifReminderTime, notifCancelIfResponded, e.target.checked)}
                    />
                    <label htmlFor="notif-video-cb" style={{ color: 'var(--text-primary)', cursor: 'pointer' }}>
                      Notification quand un lien vidéo est ajouté 🎥
                    </label>
                  </div>

                  <div className="checkbox-row" style={{ paddingLeft: 0, background: 'transparent' }}>
                    <input 
                      type="checkbox" 
                      id="notif-reminder-cb" 
                      checked={notifReminder}
                      onChange={(e) => updateNotificationSettings(notifBrowser, notifReminderHours, notifCancel, e.target.checked, notifReminderTime, notifCancelIfResponded, notifVideo)}
                    />
                    <label htmlFor="notif-reminder-cb" style={{ color: 'var(--text-primary)', cursor: 'pointer' }}>
                      Rappel avant la séance (si non répondu) ⏰
                    </label>
                  </div>

                  {notifReminder && (() => {
                    const validateReminderHours = (val: string) => {
                      const trimmed = (val || '').trim();
                      if (!trimmed) {
                        return { valid: false, message: '❌ Veuillez saisir un délai (ex : 24 ou 6, 12, 24).' };
                      }
                      if (/[^\d,\s]/.test(trimmed)) {
                        return { 
                          valid: false, 
                          message: '❌ Syntaxe non reconnue : séparez les heures par des virgules uniquement (ex : 6, 12, 24).' 
                        };
                      }
                      const parts = trimmed.split(',').map(s => s.trim()).filter(Boolean);
                      if (parts.length === 0) {
                        return { valid: false, message: '❌ Veuillez saisir au moins un nombre d\'heures.' };
                      }
                      const nums = parts.map(p => Number(p));
                      if (nums.some(n => isNaN(n) || n <= 0 || n > 720)) {
                        return { valid: false, message: '❌ Chaque délai doit être un nombre d\'heures positif (entre 1h et 720h).' };
                      }
                      const formatted = nums.sort((a, b) => a - b).join('h, ') + 'h';
                      return { 
                        valid: true, 
                        message: `✅ Rappels programmés : ${formatted} avant chaque événement.` 
                      };
                    };

                    const validation = validateReminderHours(notifReminderHours);

                    return (
                      <div style={{ paddingLeft: '32px', display: 'flex', flexDirection: 'column', gap: '14px', marginTop: '-4px' }}>
                        <div>
                          <label htmlFor="notif-hours-input" style={{ display: 'block', fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '6px' }}>
                            Délai du rappel automatique (en heures avant l'événement) :
                          </label>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <input 
                              type="text" 
                              id="notif-hours-input"
                              value={notifReminderHours}
                              onChange={(e) => updateNotificationSettings(notifBrowser, e.target.value, notifCancel, notifReminder, notifReminderTime, notifCancelIfResponded, notifVideo)}
                              style={{ 
                                width: '130px', 
                                marginBottom: 0,
                                color: 'var(--text-primary)',
                                borderColor: !validation.valid ? '#ef4444' : undefined,
                                background: !validation.valid ? 'rgba(239, 68, 68, 0.12)' : 'var(--input-bg)'
                              }}
                              placeholder="ex: 6, 12, 24"
                            />
                            <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>heures avant</span>
                          </div>

                          {/* Message d'aide et de validation en direct */}
                          <div style={{ 
                            fontSize: '0.8rem', 
                            marginTop: '6px', 
                            color: validation.valid ? '#10b981' : '#ef4444',
                            fontWeight: 500
                          }}>
                            {validation.message}
                          </div>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '3px' }}>
                            💡 Astuce : Vous pouvez indiquer plusieurs heures séparées par des virgules (ex : <code style={{ color: 'var(--text-primary)', background: 'var(--hover-bg)', padding: '2px 6px', borderRadius: '4px', border: '1px solid var(--surface-border)' }}>6, 12, 24</code> pour 3 rappels).
                          </div>
                        </div>

                        <div className="checkbox-row" style={{ paddingLeft: 0, background: 'transparent' }}>
                          <input 
                            type="checkbox" 
                            id="notif-cancel-if-responded-cb" 
                            checked={notifCancelIfResponded}
                            onChange={(e) => updateNotificationSettings(notifBrowser, notifReminderHours, notifCancel, notifReminder, notifReminderTime, e.target.checked, notifVideo)}
                          />
                          <label htmlFor="notif-cancel-if-responded-cb" style={{ color: 'var(--text-primary)', cursor: 'pointer', fontSize: '0.85rem' }}>
                            Annuler le rappel si j'ai déjà répondu (Présent / Absent)
                          </label>
                        </div>
                      </div>
                    );
                  })()}

                      {/* Alarmes programmées pour les jours spécifiques */}
                      <div style={{ borderTop: '1px solid var(--surface-border)', paddingTop: '12px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                          <label style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                            Rappels récurrents par jour de la semaine :
                          </label>
                          <button 
                            type="button" 
                            onClick={addAlarm} 
                            style={{ fontSize: '0.75rem', padding: '3px 8px', background: 'rgba(59, 130, 246, 0.15)', color: '#60a5fa', border: '1px solid rgba(59, 130, 246, 0.3)', borderRadius: '4px', cursor: 'pointer' }}
                          >
                            + Ajouter un horaire
                          </button>
                        </div>

                        {parsedAlarms.map((alarm, aIdx) => (
                          <div key={aIdx} style={{ display: 'flex', flexDirection: 'column', gap: '6px', background: 'var(--list-bg)', padding: '8px 10px', borderRadius: '6px', marginBottom: '8px', border: '1px solid var(--surface-border)' }}>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Heure :</span>
                                <input 
                                  type="time" 
                                  value={alarm.time} 
                                  onChange={(e) => {
                                    const newAlarms = [...parsedAlarms];
                                    newAlarms[aIdx].time = e.target.value;
                                    handleAlarmsChange(newAlarms);
                                  }}
                                  style={{ padding: '2px 6px', fontSize: '0.8rem', borderRadius: '4px', border: '1px solid var(--surface-border)', background: 'var(--hover-bg)', color: 'var(--text-primary)', marginBottom: 0 }}
                                />
                              </div>
                              <button 
                                type="button" 
                                onClick={() => removeAlarm(aIdx)} 
                                style={{ fontSize: '0.75rem', padding: '2px 6px', background: 'transparent', color: '#ef4444', border: 'none', cursor: 'pointer' }}
                              >
                                ✕
                              </button>
                            </div>
                            <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                              {[
                                { d: 1, l: 'Lun' },
                                { d: 2, l: 'Mar' },
                                { d: 3, l: 'Mer' },
                                { d: 4, l: 'Jeu' },
                                { d: 5, l: 'Ven' },
                                { d: 6, l: 'Sam' },
                                { d: 0, l: 'Dim' }
                              ].map(({ d, l }) => (
                                <button
                                  key={d}
                                  type="button"
                                  onClick={() => toggleAlarmDay(aIdx, d)}
                                  style={{
                                    fontSize: '0.75rem',
                                    padding: '2px 6px',
                                    borderRadius: '4px',
                                    border: '1px solid var(--surface-border)',
                                    background: alarm.days.includes(d) ? 'var(--primary-color)' : 'transparent',
                                    color: alarm.days.includes(d) ? '#fff' : 'var(--text-secondary)',
                                    cursor: 'pointer'
                                  }}
                                >
                                  {l}
                                </button>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <p style={{ fontStyle: 'italic', fontSize: '0.85rem', color: 'var(--text-secondary)', marginTop: '20px', marginBottom: 0, borderTop: '1px solid var(--surface-border)', paddingTop: '12px' }}>
                    Vous pouvez toujours vous mettre un rappel via votre propre calendrier.
                  </p>
                </div>
              )}

          {/* 6. SECTION GESTION DES DONNÉES */}
          {activeSection === 'data_management' && (() => {
            const myPid = user?.playerId || '';
            const isAnyClubAdmin = Boolean(
              user?.isSuperAdmin ||
              user?.role === 'admin' ||
              (data.clubMemberships || []).some(m => m.playerId === myPid && m.role === 'admin')
            );
            const myAdminClubIds = new Set(
              (data.clubMemberships || [])
                .filter(m => m.playerId === myPid && m.role === 'admin')
                .map(m => m.clubId)
            );
            if (user?.role === 'admin' && myAdminClubIds.size === 0) myAdminClubIds.add('club_lagny');
            const visibleTeamsInDataTab = (data.teams || []).filter(
              t => user?.isSuperAdmin || myAdminClubIds.has(t.clubId || 'club_lagny')
            );
            return (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
              {isAnyClubAdmin && (
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={() => setDataManagementTab('players')}
                    style={{
                      padding: '8px 14px',
                      borderRadius: '10px',
                      fontWeight: 700,
                      fontSize: '0.86rem',
                      cursor: 'pointer',
                      background: dataManagementTab === 'players' ? 'var(--primary-color)' : 'var(--surface-color)',
                      color: dataManagementTab === 'players' ? '#fff' : 'var(--text-primary)',
                      border: '1px solid var(--surface-border)',
                      margin: 0
                    }}
                  >
                    👤 Joueurs & Comptes
                  </button>
                  <button
                    type="button"
                    onClick={() => setDataManagementTab('teams')}
                    style={{
                      padding: '8px 14px',
                      borderRadius: '10px',
                      fontWeight: 700,
                      fontSize: '0.86rem',
                      cursor: 'pointer',
                      background: dataManagementTab === 'teams' ? 'var(--primary-color)' : 'var(--surface-color)',
                      color: dataManagementTab === 'teams' ? '#fff' : 'var(--text-primary)',
                      border: '1px solid var(--surface-border)',
                      margin: 0
                    }}
                  >
                    👥 Équipes ({visibleTeamsInDataTab.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setDataManagementTab('clubs')}
                    style={{
                      padding: '8px 14px',
                      borderRadius: '10px',
                      fontWeight: 700,
                      fontSize: '0.86rem',
                      cursor: 'pointer',
                      background: dataManagementTab === 'clubs' ? 'var(--primary-color)' : 'var(--surface-color)',
                      color: dataManagementTab === 'clubs' ? '#fff' : 'var(--text-primary)',
                      border: '1px solid var(--surface-border)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      margin: 0
                    }}
                  >
                    <Building2 size={15} /> Clubs ({(data.clubs || []).length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setDataManagementTab('groups')}
                    style={{
                      padding: '8px 14px',
                      borderRadius: '10px',
                      fontWeight: 700,
                      fontSize: '0.86rem',
                      cursor: 'pointer',
                      background: dataManagementTab === 'groups' ? '#f59e0b' : 'var(--surface-color)',
                      color: dataManagementTab === 'groups' ? '#0f172a' : 'var(--text-primary)',
                      border: '1px solid var(--surface-border)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      margin: 0
                    }}
                  >
                    <Globe size={15} /> Équipes transverses ({(data.transversalGroups || []).length})
                  </button>
                </div>
              )}

              {isAnyClubAdmin && dataManagementTab === 'clubs' && (
                <div className="event-card">
                  <MultiClubGroupsManager mode="clubs" />
                </div>
              )}

              {isAnyClubAdmin && dataManagementTab === 'groups' && (
                <div className="event-card">
                  <MultiClubGroupsManager mode="groups" />
                </div>
              )}

              {isAnyClubAdmin && dataManagementTab === 'teams' && (() => {
                const manageableClubs = (data.clubs || []).filter(
                  c => user?.isSuperAdmin || myAdminClubIds.has(c.id)
                );
                const resolvedClubId =
                  (newSettingsTeamClubId && manageableClubs.some(c => c.id === newSettingsTeamClubId))
                    ? newSettingsTeamClubId
                    : (manageableClubs[0]?.id || 'club_lagny');
                const normalizedSearch = newSettingsTeamSearch
                  .trim()
                  .toLowerCase()
                  .normalize('NFD')
                  .replace(/[\u0300-\u036f]/g, '');
                const clubMembersSet = new Set(
                  (data.clubMemberships || [])
                    .filter(m => m.clubId === resolvedClubId)
                    .map(m => m.playerId)
                );
                const pickerPlayers = sortedPlayers
                  .filter(p => {
                    if (!normalizedSearch) return true;
                    const label = (shortNamesMap[p.id] || `${p.firstName} ${p.lastName || ''}`)
                      .toLowerCase()
                      .normalize('NFD')
                      .replace(/[\u0300-\u036f]/g, '');
                    return label.includes(normalizedSearch);
                  })
                  .sort((a, b) => {
                    const aIn = clubMembersSet.has(a.id) || (a.primaryClubId || 'club_lagny') === resolvedClubId ? 0 : 1;
                    const bIn = clubMembersSet.has(b.id) || (b.primaryClubId || 'club_lagny') === resolvedClubId ? 0 : 1;
                    if (aIn !== bIn) return aIn - bIn;
                    return (shortNamesMap[a.id] || a.firstName).localeCompare(shortNamesMap[b.id] || b.firstName, 'fr');
                  });

                const handleCreateTeamFromSettings = (e: React.FormEvent) => {
                  e.preventDefault();
                  const trimmed = newSettingsTeamName.trim();
                  if (!trimmed) return;
                  const duplicate = (data.teams || []).some(
                    t => (t.clubId || 'club_lagny') === resolvedClubId && t.name.trim().toLowerCase() === trimmed.toLowerCase()
                  );
                  if (duplicate) {
                    setNewSettingsTeamMsg({ type: 'error', text: `Une équipe « ${trimmed} » existe déjà dans ce club.` });
                    return;
                  }
                  const id_equipe = 'tm_' + Date.now() + '_' + Math.floor(Math.random() * 100000);
                  addTeam({
                    id_equipe,
                    name: trimmed,
                    clubId: resolvedClubId,
                    players: newSettingsTeamPlayerIds,
                    coaches: newSettingsTeamCoachIds
                  });
                  setNewSettingsTeamName('');
                  setNewSettingsTeamPlayerIds([]);
                  setNewSettingsTeamCoachIds([]);
                  setNewSettingsTeamSearch('');
                  const clubLabel = (data.clubs || []).find(c => c.id === resolvedClubId)?.name || 'Lagny';
                  setNewSettingsTeamMsg({ type: 'success', text: `Équipe « ${trimmed} » créée dans ${clubLabel}.` });
                  window.setTimeout(() => setNewSettingsTeamMsg(null), 4000);
                };

                return (
                <div className="event-card" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                  <div>
                    <h3 style={{ fontSize: '1.1rem', margin: '0 0 8px 0', borderBottom: '1px solid var(--surface-border)', paddingBottom: '8px' }}>
                      Équipes par club ({visibleTeamsInDataTab.length})
                    </h3>
                    <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', margin: 0 }}>
                      {user?.isSuperAdmin
                        ? 'Vue Super-Admin : vous pouvez consulter et créer des équipes dans tous les clubs.'
                        : 'Vue Admin de club : vous pouvez consulter et créer des équipes dans votre/vos club(s).'}
                    </p>
                  </div>

                  {/* Formulaire de création d'équipe */}
                  <form
                    onSubmit={handleCreateTeamFromSettings}
                    style={{
                      padding: '14px',
                      borderRadius: '12px',
                      background: 'var(--list-bg)',
                      border: '1px solid var(--surface-border)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '10px'
                    }}
                  >
                    <div style={{ fontWeight: 700, fontSize: '0.92rem' }}>➕ Créer une nouvelle équipe</div>

                    {newSettingsTeamMsg && (
                      <div style={{
                        padding: '8px 10px',
                        borderRadius: '8px',
                        fontSize: '0.82rem',
                        fontWeight: 600,
                        background: newSettingsTeamMsg.type === 'success' ? 'rgba(16, 185, 129, 0.14)' : 'rgba(239, 68, 68, 0.14)',
                        color: newSettingsTeamMsg.type === 'success' ? '#10b981' : '#ef4444',
                        border: `1px solid ${newSettingsTeamMsg.type === 'success' ? 'rgba(16, 185, 129, 0.35)' : 'rgba(239, 68, 68, 0.35)'}`
                      }}>
                        {newSettingsTeamMsg.text}
                      </div>
                    )}

                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                      <input
                        type="text"
                        placeholder="Nom de l'équipe (ex: 1M, U18, Loisir…)"
                        value={newSettingsTeamName}
                        onChange={e => setNewSettingsTeamName(e.target.value)}
                        required
                        style={{
                          flex: '1 1 180px',
                          padding: '9px 12px',
                          borderRadius: '8px',
                          border: '1px solid var(--surface-border)',
                          background: 'var(--surface-color)',
                          color: 'var(--text-primary)',
                          fontSize: '0.88rem',
                          margin: 0
                        }}
                      />
                      <select
                        value={resolvedClubId}
                        onChange={e => setNewSettingsTeamClubId(e.target.value)}
                        disabled={manageableClubs.length <= 1}
                        style={{
                          flex: '0 1 200px',
                          padding: '9px 10px',
                          borderRadius: '8px',
                          border: '1px solid var(--surface-border)',
                          background: 'var(--surface-color)',
                          color: 'var(--text-primary)',
                          fontSize: '0.88rem',
                          margin: 0
                        }}
                      >
                        {manageableClubs.length > 0 ? (
                          manageableClubs.map(c => (
                            <option key={c.id} value={c.id}>{c.name}</option>
                          ))
                        ) : (
                          <option value="club_lagny">Lagny</option>
                        )}
                      </select>
                    </div>

                    {/* Sélection optionnelle des joueurs et coachs */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
                          Membres initiaux (optionnel) : {newSettingsTeamPlayerIds.length} joueur(s), {newSettingsTeamCoachIds.length} coach(s)
                        </span>
                        <input
                          type="text"
                          placeholder="Rechercher un joueur…"
                          value={newSettingsTeamSearch}
                          onChange={e => setNewSettingsTeamSearch(e.target.value)}
                          style={{
                            width: '170px',
                            padding: '5px 8px',
                            borderRadius: '6px',
                            border: '1px solid var(--surface-border)',
                            background: 'var(--surface-color)',
                            color: 'var(--text-primary)',
                            fontSize: '0.78rem',
                            margin: 0
                          }}
                        />
                      </div>
                      <div style={{
                        maxHeight: '150px',
                        overflowY: 'auto',
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: '6px',
                        padding: '8px',
                        borderRadius: '8px',
                        background: 'var(--surface-color)',
                        border: '1px solid var(--surface-border)'
                      }}>
                        {pickerPlayers.map(p => {
                          const isPlayer = newSettingsTeamPlayerIds.includes(p.id);
                          const isCoach = newSettingsTeamCoachIds.includes(p.id);
                          const label = shortNamesMap[p.id] || p.firstName;
                          const inClub = clubMembersSet.has(p.id) || (p.primaryClubId || 'club_lagny') === resolvedClubId;
                          return (
                            <div
                              key={p.id}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                padding: '3px 7px',
                                borderRadius: '999px',
                                fontSize: '0.76rem',
                                background: isPlayer || isCoach ? 'rgba(59, 130, 246, 0.14)' : 'var(--list-bg)',
                                border: `1px solid ${isPlayer || isCoach ? 'var(--primary-color)' : 'var(--surface-border)'}`,
                                opacity: inClub ? 1 : 0.72
                              }}
                            >
                              <span style={{ fontWeight: isPlayer || isCoach ? 700 : 500 }}>{label}</span>
                              <button
                                type="button"
                                onClick={() =>
                                  setNewSettingsTeamPlayerIds(prev =>
                                    prev.includes(p.id) ? prev.filter(id => id !== p.id) : [...prev, p.id]
                                  )
                                }
                                title="Ajouter / retirer en tant que joueur"
                                style={{
                                  padding: '1px 5px',
                                  borderRadius: '6px',
                                  fontSize: '0.68rem',
                                  fontWeight: 700,
                                  border: 'none',
                                  cursor: 'pointer',
                                  margin: 0,
                                  background: isPlayer ? 'var(--primary-color)' : 'rgba(148,163,184,0.2)',
                                  color: isPlayer ? '#fff' : 'var(--text-secondary)'
                                }}
                              >
                                J
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setNewSettingsTeamCoachIds(prev =>
                                    prev.includes(p.id) ? prev.filter(id => id !== p.id) : [...prev, p.id]
                                  )
                                }
                                title="Ajouter / retirer en tant que coach"
                                style={{
                                  padding: '1px 5px',
                                  borderRadius: '6px',
                                  fontSize: '0.68rem',
                                  fontWeight: 700,
                                  border: 'none',
                                  cursor: 'pointer',
                                  margin: 0,
                                  background: isCoach ? '#f59e0b' : 'rgba(148,163,184,0.2)',
                                  color: isCoach ? '#0f172a' : 'var(--text-secondary)'
                                }}
                              >
                                C
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <button
                      type="submit"
                      style={{
                        alignSelf: 'flex-start',
                        padding: '8px 16px',
                        borderRadius: '8px',
                        background: 'var(--primary-color)',
                        color: '#fff',
                        border: 'none',
                        fontWeight: 700,
                        fontSize: '0.86rem',
                        cursor: 'pointer',
                        margin: 0
                      }}
                    >
                      ➕ Créer l'équipe
                    </button>
                  </form>

                  {/* Liste des équipes existantes */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: '10px' }}>
                    {visibleTeamsInDataTab.map(t => {
                      const clubName = (data.clubs || []).find(c => c.id === (t.clubId || 'club_lagny'))?.name || 'Lagny';
                      return (
                        <div key={t.id_equipe} style={{ padding: '12px', borderRadius: '10px', background: 'var(--list-bg)', border: '1px solid var(--surface-border)' }}>
                          <div style={{ fontWeight: 700, fontSize: '0.95rem' }}>{t.name}</div>
                          <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '3px' }}>
                            Club : <b>{clubName}</b> • {t.players.length} joueur{t.players.length > 1 ? 's' : ''} • {t.coaches.length} coach{t.coaches.length > 1 ? 's' : ''}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
                );
              })()}

              {(!isAnyClubAdmin || dataManagementTab === 'players') && (
              <>
              {/* Sauvegardes & Exports en haut */}
              <div className="event-card">
                <h3 style={{ fontSize: '1.1rem', margin: '0 0 16px 0', borderBottom: '1px solid var(--surface-border)', paddingBottom: '8px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Database size={18} style={{ color: 'var(--primary-color)' }} />
                  Sauvegardes et Exports de fichiers
                </h3>

                {/* Section Sauvegarde JSON */}
                <div style={{ marginBottom: '24px' }}>
                  <h4 style={{ fontSize: '0.95rem', margin: '0 0 8px 0', color: 'var(--primary-color)' }}>Sauvegarde JSON</h4>
                  {user?.role === 'admin' ? (
                    <>
                      <p className="text-secondary" style={{ fontSize: '0.85rem', marginBottom: '12px' }}>
                        Exportez ou importez des fichiers JSON pour sauvegarder ou restaurer vos données.
                      </p>

                      <div style={{ display: 'flex', gap: '8px', marginBottom: '12px' }}>
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', color: 'var(--text-primary)', margin: 0 }}>
                          <input 
                            type="radio" 
                            name="import-mode" 
                            value="replace" 
                            checked={importMode === 'replace'} 
                            onChange={() => setImportMode('replace')}
                            style={{ width: '16px', height: '16px', margin: 0 }}
                          />
                          Remplacer
                        </label>
                        
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', color: 'var(--text-primary)', margin: '0 0 0 16px' }}>
                          <input 
                            type="radio" 
                            name="import-mode" 
                            value="merge" 
                            checked={importMode === 'merge'} 
                            onChange={() => setImportMode('merge')}
                            style={{ width: '16px', height: '16px', margin: 0 }}
                          />
                          Fusionner
                        </label>
                      </div>

                      <input 
                        type="file" 
                        accept="application/json" 
                        ref={fileInputRef}
                        style={{ display: 'none' }}
                        onChange={handleImport}
                      />

                      <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
                        <button className="btn-primary" onClick={handleExport}>
                          Exporter
                        </button>
                        
                        <button onClick={() => fileInputRef.current?.click()} style={{ background: 'var(--list-bg)', color: 'var(--text-primary)', border: '1px solid var(--surface-border)' }}>
                          Importer
                        </button>

                        <button onClick={handleDeleteAllData} style={{ background: 'var(--danger-color)', color: '#fff', marginLeft: 'auto' }}>
                          Tout supprimer
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <p className="text-secondary" style={{ fontSize: '0.85rem', marginBottom: '12px' }}>
                        Téléchargez une sauvegarde de toutes les données de l'application (joueurs, équipes, entraînements, matchs) au format JSON.
                      </p>
                      <button className="btn-primary" onClick={handleExport}>
                        Exporter en JSON
                      </button>
                    </>
                  )}
                </div>

                {/* Section Base de données SQL (réservée aux administrateurs) */}
                {user?.role === 'admin' && (
                  <div style={{ borderTop: '1px solid var(--surface-border)', paddingTop: '16px', marginBottom: '20px' }}>
                    <h4 style={{ fontSize: '0.95rem', margin: '0 0 8px 0', color: 'var(--primary-color)' }}>Base de données SQL</h4>
                    <p className="text-secondary" style={{ fontSize: '0.85rem', marginBottom: '12px' }}>
                      Téléchargez une copie directe de la base de données SQLite (`database.db`). Les comptes et accès sont intégralement préservés pour permettre une sauvegarde ou migration complète.
                    </p>
                    <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
                      <button className="btn-primary" onClick={handleExportSql}>
                        Télécharger SQL (.db)
                      </button>
                      
                      <input 
                        type="file" 
                        accept=".db,application/octet-stream" 
                        ref={sqlFileInputRef}
                        style={{ display: 'none' }}
                        onChange={handleImportSql}
                      />
                      <button 
                        onClick={() => sqlFileInputRef.current?.click()} 
                        style={{ background: 'var(--list-bg)', color: 'var(--text-primary)', border: '1px solid var(--surface-border)' }}
                      >
                        Remplacer par une base SQL
                      </button>
                    </div>
                  </div>
                )}

                {/* Section Notes de niveau — reservee au gestionnaire des notes (joueur 022) */}
                {user?.playerId === '022' && (
                  <div style={{ borderTop: '1px solid var(--surface-border)', paddingTop: '16px', marginBottom: '20px' }}>
                    <h4 style={{ fontSize: '0.95rem', margin: '0 0 8px 0', color: 'var(--primary-color)' }}>Notes de niveau (/20)</h4>
                    <p className="text-secondary" style={{ fontSize: '0.85rem', marginBottom: '12px' }}>
                      Importez le fichier Excel maitre (<code>notes_joueurs_hscl.xlsx</code>) : colonnes <b>ID</b> et <b>Note</b>, la cle d'import etant l'ID joueur. Les notes alimentent la generation d'equipes « 📊 Par note ». Le fichier n'est pas stocke : seules les notes sont ecrites en base.
                    </p>
                    <input
                      type="file"
                      accept=".xlsx,.xls"
                      ref={notesFileInputRef}
                      style={{ display: 'none' }}
                      onChange={handleNotesImport}
                    />
                    <button
                      onClick={() => notesFileInputRef.current?.click()}
                      className="btn-primary"
                    >
                      Importer les notes (.xlsx)
                    </button>
                  </div>
                )}

                {/* Section Resultats des matchs entre equipes d'entrainement */}
                {user && (
                  <div style={{ borderTop: '1px solid var(--surface-border)', paddingTop: '16px' }}>
                    <h4 style={{ fontSize: '0.95rem', margin: '0 0 8px 0', color: 'var(--primary-color)' }}>Résultats des matchs (entraînements)</h4>
                    <p className="text-secondary" style={{ fontSize: '0.85rem', marginBottom: '12px' }}>
                      Exportez en CSV tous les résultats de matchs joués entre équipes d'entraînement (compositions + scores), enregistrés depuis la fiche de chaque séance.
                    </p>
                    <button
                      onClick={handleExportTrainingMatches}
                      className="btn-primary"
                    >
                      Exporter les résultats (.csv)
                    </button>
                  </div>
                )}
              </div>

              {/* Gestion des comptes utilisateurs en dessous (prenant toute la fenêtre) */}
              {user?.role === 'admin' && (
                <div className="event-card" style={{ marginBottom: '16px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', borderBottom: '1px solid var(--surface-border)', paddingBottom: '8px' }}>
                    <h3 style={{ fontSize: '1.1rem', margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <Users size={18} style={{ color: 'var(--primary-color)' }} />
                      Comptes enregistrés ({usersList.length})
                    </h3>
                    {unlinkedPlayersCount > 0 && (
                      <button
                        onClick={handleSyncAllPlayers}
                        disabled={syncingPlayers}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '6px',
                          padding: '6px 12px',
                          fontSize: '0.8rem',
                          borderRadius: '6px',
                          background: 'rgba(59, 130, 246, 0.15)',
                          color: '#60a5fa',
                          border: '1px solid rgba(59, 130, 246, 0.3)',
                          cursor: 'pointer',
                          fontWeight: 600
                        }}
                      >
                        {syncingPlayers ? 'Synchronisation...' : `⚡ Créer les comptes manquants (${unlinkedPlayersCount})`}
                      </button>
                    )}
                  </div>

                  {/* Formulaire de création de compte */}
                  <form onSubmit={handleCreateUser} style={{ marginBottom: '24px', background: 'var(--list-bg)', padding: '16px', borderRadius: '10px', border: '1px solid var(--surface-border)' }}>
                    <h4 style={{ margin: '0 0 12px 0', fontSize: '0.95rem', color: 'var(--text-primary)' }}>Créer un nouveau compte</h4>
                    
                    {userMsg.text && (
                      <div style={{ 
                        padding: '8px 12px', 
                        borderRadius: '6px', 
                        marginBottom: '12px', 
                        fontSize: '0.85rem',
                        background: userMsg.type === 'success' ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.15)',
                        color: userMsg.type === 'success' ? '#10b981' : '#ef4444',
                        border: userMsg.type === 'success' ? '1px solid rgba(16, 185, 129, 0.3)' : '1px solid rgba(239, 68, 68, 0.3)'
                      }}>
                        {userMsg.text}
                      </div>
                    )}

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '12px' }}>
                      <div>
                        <label htmlFor="new-username" style={{ fontSize: '0.85rem', marginBottom: '4px' }}>Identifiant* :</label>
                        <input 
                          type="text" 
                          id="new-username"
                          value={newUsername}
                          onChange={handleUsernameChange}
                          placeholder="ex: Hockeyeure/se"
                          style={{ marginBottom: 0 }}
                          required
                        />
                      </div>
                      <div>
                        <label htmlFor="new-password" style={{ fontSize: '0.85rem', marginBottom: '4px' }}>Mot de passe* :</label>
                        <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                          <input 
                            type={showNewUserPassword ? 'text' : 'password'} 
                            id="new-password"
                            value={newPassword}
                            onChange={(e) => setNewPassword(e.target.value)}
                            placeholder="••••••••"
                            style={{ width: '100%', marginBottom: 0, paddingRight: '42px' }}
                            required
                          />
                          <button
                            type="button"
                            onClick={() => setShowNewUserPassword(prev => !prev)}
                            tabIndex={-1}
                            title={showNewUserPassword ? "Masquer le mot de passe" : "Afficher le mot de passe"}
                            style={{
                              position: 'absolute',
                              right: '8px',
                              background: 'transparent',
                              border: 'none',
                              padding: '6px',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              color: 'var(--text-secondary)',
                              cursor: 'pointer',
                              boxShadow: 'none'
                            }}
                          >
                            {showNewUserPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                          </button>
                        </div>
                        <PasswordRequirementsIndicator password={newPassword} />
                      </div>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '16px' }}>
                      <div>
                        <label htmlFor="new-firstname" style={{ fontSize: '0.85rem', marginBottom: '4px' }}>Prénom :</label>
                        <input 
                          type="text" 
                          id="new-firstname"
                          value={newFirstName}
                          onChange={(e) => {
                            setNewFirstName(e.target.value);
                            setFirstNameTouched(true);
                          }}
                          placeholder="Auto-rempli par l'identifiant"
                          style={{ marginBottom: 0 }}
                        />
                      </div>
                      <div>
                        <label htmlFor="new-lastname" style={{ fontSize: '0.85rem', marginBottom: '4px' }}>Nom de famille :</label>
                        <input 
                          type="text" 
                          id="new-lastname"
                          value={newLastName}
                          onChange={(e) => setNewLastName(e.target.value)}
                          placeholder="Optionnel"
                          style={{ marginBottom: 0 }}
                        />
                      </div>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '12px' }}>
                      <div>
                        <label htmlFor="new-role" style={{ fontSize: '0.85rem', marginBottom: '4px' }}>Rôle* :</label>
                        <select 
                          id="new-role"
                          value={newRole}
                          onChange={(e) => setNewRole(e.target.value as 'player' | 'admin')}
                          style={{ marginBottom: 0 }}
                        >
                          <option value="player">Joueur</option>
                          <option value="admin">Administrateur</option>
                        </select>
                      </div>
                      <div>
                        <label htmlFor="new-user-club" style={{ fontSize: '0.85rem', marginBottom: '4px' }}>Club principal* :</label>
                        {(() => {
                          const manageableUserClubs = (data.clubs || []).filter(
                            c => user?.isSuperAdmin || myAdminClubIds.has(c.id)
                          );
                          const currentVal =
                            (newUserClubId && manageableUserClubs.some(c => c.id === newUserClubId))
                              ? newUserClubId
                              : (manageableUserClubs[0]?.id || 'club_lagny');
                          return (
                            <select
                              id="new-user-club"
                              value={currentVal}
                              onChange={(e) => setNewUserClubId(e.target.value)}
                              style={{ marginBottom: 0 }}
                            >
                              {manageableUserClubs.length > 0 ? (
                                manageableUserClubs.map(c => (
                                  <option key={c.id} value={c.id}>{c.name}</option>
                                ))
                              ) : (
                                <option value="club_lagny">Lagny</option>
                              )}
                            </select>
                          );
                        })()}
                      </div>
                    </div>

                    <div style={{ marginBottom: '16px' }}>
                      <label htmlFor="new-player-id" style={{ fontSize: '0.85rem', marginBottom: '4px' }}>Associer à un joueur existant (optionnel) :</label>
                      <select 
                        id="new-player-id"
                        value={newPlayerId}
                        onChange={(e) => setNewPlayerId(e.target.value)}
                        style={{ marginBottom: 0 }}
                      >
                        <option value="">-- Créer un nouveau joueur --</option>
                        {sortedPlayers.map(p => (
                          <option key={p.id} value={p.id}>
                            {shortNamesMap[p.id] || `${p.firstName} ${p.lastName || ''}`} (ID: {p.id})
                          </option>
                        ))}
                      </select>
                    </div>

                    <button type="submit" className="btn-primary" style={{ padding: '8px 16px' }}>
                      Créer l'utilisateur
                    </button>
                  </form>

                  {/* Barre de recherche dans les comptes enregistrés */}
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
                      value={userSearchQuery}
                      onChange={e => setUserSearchQuery(e.target.value)}
                      placeholder="Rechercher un compte (identifiant, joueur, rôle)..."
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
                    {userSearchQuery && (
                      <button
                        type="button"
                        onClick={() => setUserSearchQuery('')}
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

                  {userSearchQuery.trim() && (
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '8px' }}>
                      {filteredUsersList.length} compte{filteredUsersList.length > 1 ? 's' : ''} trouvé{filteredUsersList.length > 1 ? 's' : ''} sur {sortedUsersList.length}
                    </div>
                  )}

                  {/* Liste de tous les utilisateurs (pleine hauteur, sans restriction) */}
                  <div className="checkbox-list" style={{ overflowY: 'visible', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    {sortedUsersList.length === 0 ? (
                      <p className="text-secondary" style={{ fontSize: '0.85rem', padding: '8px' }}>Chargement des utilisateurs...</p>
                    ) : filteredUsersList.length === 0 ? (
                      <p className="text-secondary" style={{ fontSize: '0.85rem', padding: '12px', textAlign: 'center' }}>
                        Aucun compte ne correspond à « {userSearchQuery} ».
                      </p>
                    ) : (
                      filteredUsersList.map((u: any) => (
                        <div key={u.id} className="checkbox-row justify-between items-center" style={{ padding: '10px 14px' }}>
                          <div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                              <span style={{ fontWeight: 'bold', color: 'var(--text-primary)' }}>{u.username}</span>
                              <span className="badge" style={{ background: u.role === 'admin' ? 'rgba(139,92,246,0.15)' : 'rgba(59,130,246,0.15)', color: u.role === 'admin' ? '#a78bfa' : '#60a5fa' }}>
                                {u.role === 'admin' ? 'Admin' : 'Joueur'}
                              </span>
                              {u.player_id && (
                                <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                                  ➔ Lié à {shortNamesMap[u.player_id] || `${u.first_name} ${u.last_name || ''}`}
                                </span>
                              )}
                            </div>
                            <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '4px', display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                              {u.is_locked ? (
                                <span style={{ color: '#ef4444', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                                  🔒 Compte bloqué (200 erreurs journalières)
                                </span>
                              ) : u.must_change_password ? (
                                <span style={{ color: '#f59e0b', fontStyle: 'italic', display: 'inline-flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                                  ⚠️ Mot de passe temporaire — doit être changé par l'utilisateur
                                  {user?.role === 'admin' && (
                                    <button
                                      onClick={() => handleClearMustChangePassword(u.id, u.username)}
                                      title="Considérer le mot de passe actuel comme définitif (retirer l'obligation de le changer)"
                                      style={{
                                        fontSize: '0.72rem',
                                        padding: '2px 6px',
                                        background: 'rgba(245, 158, 11, 0.15)',
                                        color: '#f59e0b',
                                        border: '1px solid rgba(245, 158, 11, 0.4)',
                                        borderRadius: '4px',
                                        cursor: 'pointer',
                                        fontStyle: 'normal',
                                        margin: 0
                                      }}
                                    >
                                      ✓ Valider mdp actuel
                                    </button>
                                  )}
                                </span>
                              ) : (
                                <span>Mot de passe défini (non consultable, cf. politique de sécurité)</span>
                              )}
                            </div>
                          </div>
                          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '6px' }}>
                             {editingUserId === u.id ? (
                              <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                                <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                                  <input 
                                    type={showEditPassword ? 'text' : 'password'} 
                                    placeholder="Nouveau MDP"
                                    value={editPassword}
                                    onChange={(e) => setEditPassword(e.target.value)}
                                    style={{ 
                                      padding: '4px 30px 4px 8px', 
                                      fontSize: '0.8rem', 
                                      borderRadius: '4px', 
                                      border: '1px solid var(--surface-border)', 
                                      background: 'var(--hover-bg)', 
                                      color: 'var(--text-primary)', 
                                      marginBottom: 0, 
                                      width: '140px' 
                                    }}
                                  />
                                  <button
                                    type="button"
                                    onClick={() => setShowEditPassword(prev => !prev)}
                                    tabIndex={-1}
                                    title={showEditPassword ? "Masquer" : "Afficher"}
                                    style={{
                                      position: 'absolute',
                                      right: '4px',
                                      background: 'transparent',
                                      border: 'none',
                                      padding: '4px',
                                      display: 'flex',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      color: 'var(--text-secondary)',
                                      cursor: 'pointer',
                                      boxShadow: 'none'
                                    }}
                                  >
                                    {showEditPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                                  </button>
                                </div>
                                <button 
                                  onClick={() => handleUpdatePassword(u.id)}
                                  style={{ fontSize: '0.8rem', padding: '4px 8px', background: 'rgba(16, 185, 129, 0.15)', color: '#10b981', border: '1px solid rgba(16, 185, 129, 0.3)' }}
                                >
                                  Sauver
                                </button>
                                <button 
                                  onClick={() => { setEditingUserId(null); setEditPassword(''); }}
                                  style={{ fontSize: '0.8rem', padding: '4px 8px', background: 'var(--list-bg)', color: 'var(--text-primary)', border: '1px solid var(--surface-border)' }}
                                >
                                  Annuler
                                </button>
                              </div>
                            ) : (
                              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                                {Boolean(u.is_locked) && (user?.username?.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "") === 'kaelig' || user?.playerId === '003' || user?.isSuperAdmin || user?.username?.toLowerCase() === 'lucas' || user?.playerId === '022') && (
                                  <button 
                                    onClick={() => handleUnlockUser(u.id, u.username)}
                                    title="Débloquer immédiatement ce compte (réservé à Kaëlig et Lucas D)"
                                    style={{ fontSize: '0.8rem', padding: '4px 10px', background: 'rgba(239, 68, 68, 0.15)', color: '#ef4444', border: '1px solid rgba(239, 68, 68, 0.4)', fontWeight: 600 }}
                                  >
                                    🔓 Débloquer
                                  </button>
                                )}
                                {u.role === 'player' ? (
                                  <button
                                    onClick={() => handleToggleUserRole(u.id, u.username, 'player')}
                                    title="Promouvoir cet utilisateur au rôle Administrateur"
                                    style={{ fontSize: '0.8rem', padding: '4px 8px', background: 'rgba(167, 139, 250, 0.15)', color: '#a78bfa', border: '1px solid rgba(167, 139, 250, 0.3)', cursor: 'pointer' }}
                                  >
                                    ⭐ Rendre Admin
                                  </button>
                                ) : (
                                  (user?.isSuperAdmin || ['kaelig', 'kaëlig', 'lucas'].includes((user?.username || '').toLowerCase()) || ['003', '022'].includes(user?.playerId || '')) ? (
                                    <button
                                      onClick={() => handleToggleUserRole(u.id, u.username, 'admin')}
                                      title="Rétrograder cet administrateur au rôle de Joueur (Réservé à Kaëlig et Lucas)"
                                      style={{ fontSize: '0.8rem', padding: '4px 8px', background: 'rgba(59, 130, 246, 0.15)', color: '#60a5fa', border: '1px solid rgba(59, 130, 246, 0.3)', cursor: 'pointer' }}
                                    >
                                      👤 Passer Joueur
                                    </button>
                                  ) : (
                                    <button
                                      disabled
                                      title="Seul Kaëlig et Lucas peuvent rétrograder un administrateur en joueur."
                                      style={{ fontSize: '0.8rem', padding: '4px 8px', background: 'rgba(255, 255, 255, 0.05)', color: 'var(--text-secondary)', border: '1px solid var(--surface-border)', opacity: 0.5, cursor: 'not-allowed' }}
                                    >
                                      🔒 Pass. Joueur
                                    </button>
                                  )
                                )}
                                <button 
                                  onClick={() => handleSendLoginTokenForUser(u)}
                                  title="Génère un lien de connexion sécurisé à usage unique (WhatsApp/invitation)"
                                  style={{ fontSize: '0.8rem', padding: '4px 8px', background: 'rgba(37, 211, 102, 0.15)', color: '#25D366', border: '1px solid rgba(37, 211, 102, 0.3)' }}
                                >
                                  💬 Lien WhatsApp
                                </button>
                                <button 
                                  onClick={() => handleResetPassword(u.id, u.username)}
                                  title="Génère un mot de passe temporaire, affiché une seule fois"
                                  style={{ fontSize: '0.8rem', padding: '4px 8px', background: 'rgba(59, 130, 246, 0.15)', color: '#60a5fa', border: '1px solid rgba(59, 130, 246, 0.3)' }}
                                >
                                  Réinitialiser
                                </button>
                                <button 
                                  onClick={() => { setEditingUserId(u.id); setEditPassword(''); }}
                                  style={{ fontSize: '0.8rem', padding: '4px 8px', background: 'rgba(245, 158, 11, 0.15)', color: '#f59e0b', border: '1px solid rgba(245, 158, 11, 0.3)' }}
                                >
                                  Modifier MDP
                                </button>
                                {u.id !== user?.id && (
                                  <button 
                                    onClick={() => handleDeleteUser(u.id, u.username)}
                                    style={{ fontSize: '0.8rem', padding: '4px 8px', background: 'rgba(239, 68, 68, 0.15)', color: '#ef4444', border: '1px solid rgba(239, 68, 68, 0.3)' }}
                                  >
                                    Supprimer
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
              </>
              )}
            </div>
            );
          })()}

          {/* 7. SECTION HISTORIQUE DES MODIFICATIONS (AUDIT LOGS) */}
          {activeSection === 'audit_logs' && user?.role === 'admin' && (
            <div className="event-card">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px', borderBottom: '1px solid var(--surface-border)', paddingBottom: '12px', marginBottom: '16px' }}>
                <h3 style={{ fontSize: '1.1rem', margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <History size={18} style={{ color: 'var(--primary-color)' }} />
                  Historique des Modifications (Audit Logs)
                </h3>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <button 
                    onClick={() => fetchLogs()} 
                    style={{ fontSize: '0.8rem', padding: '5px 12px', background: 'rgba(59, 130, 246, 0.15)', color: '#60a5fa', border: '1px solid rgba(59, 130, 246, 0.3)', borderRadius: '6px', cursor: 'pointer' }}
                  >
                    Actualiser
                  </button>
                </div>
              </div>

              {/* Barre de filtres et de tri avancés */}
              <div style={{
                display: 'flex',
                flexDirection: 'column',
                gap: '10px',
                background: 'var(--hover-bg)',
                padding: '12px 14px',
                borderRadius: '8px',
                border: '1px solid var(--surface-border)',
                marginBottom: '16px'
              }}>
                {/* Ligne 1 : Sélecteurs Auteur, Présence ciblée et Tri */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
                  {/* Filtre Auteur */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <User size={15} style={{ color: 'var(--text-secondary)' }} />
                    <span style={{ fontSize: '0.84rem', fontWeight: 600, color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>Auteur :</span>
                    <select
                      value={logUserFilter}
                      onChange={(e) => handleUserFilterChange(e.target.value)}
                      style={{
                        padding: '6px 10px',
                        fontSize: '0.85rem',
                        borderRadius: '6px',
                        border: '1px solid var(--surface-border)',
                        background: 'var(--input-bg)',
                        color: 'var(--text-primary)',
                        minWidth: '170px',
                        maxWidth: '240px'
                      }}
                    >
                      <option value="">Tous les auteurs ({logsList.length})</option>
                      {availableLogUsers.map(u => (
                        <option key={u.username} value={u.username}>
                          {u.displayName} ({u.count})
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Filtre Présence de qui (Target Player) */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <UserCheck size={15} style={{ color: 'var(--primary-color)' }} />
                    <span style={{ fontSize: '0.84rem', fontWeight: 600, color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>Présence de :</span>
                    <select
                      value={logTargetPlayerFilter}
                      onChange={(e) => handleTargetPlayerFilterChange(e.target.value)}
                      style={{
                        padding: '6px 10px',
                        fontSize: '0.85rem',
                        borderRadius: '6px',
                        border: logTargetPlayerFilter ? '1px solid var(--primary-color)' : '1px solid var(--surface-border)',
                        background: 'var(--input-bg)',
                        color: 'var(--text-primary)',
                        minWidth: '200px',
                        maxWidth: '270px'
                      }}
                    >
                      <option value="">Tous les logs (événements, présences...)</option>
                      <option value="all_rsvp">📋 Toutes les présences ({availableTargetPlayers.totalRsvp})</option>
                      {availableTargetPlayers.withCount.length > 0 && (
                        <optgroup label="Présences modifiées">
                          {availableTargetPlayers.withCount.map(p => (
                            <option key={p.playerId} value={p.playerId}>
                              🎯 {p.displayName} ({p.count})
                            </option>
                          ))}
                        </optgroup>
                      )}
                      {availableTargetPlayers.withoutCount.length > 0 && (
                        <optgroup label="Autres joueurs (0 modif)">
                          {availableTargetPlayers.withoutCount.map(p => (
                            <option key={p.playerId} value={p.playerId}>
                              {p.displayName} (0)
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </select>
                  </div>

                  {/* Option de Tri */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <ArrowUpDown size={15} style={{ color: 'var(--text-secondary)' }} />
                    <span style={{ fontSize: '0.84rem', fontWeight: 600, color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>Tri :</span>
                    <select
                      value={logSortOrder}
                      onChange={(e) => handleSortOrderChange(e.target.value as 'desc' | 'asc')}
                      style={{
                        padding: '6px 10px',
                        fontSize: '0.85rem',
                        borderRadius: '6px',
                        border: '1px solid var(--surface-border)',
                        background: 'var(--input-bg)',
                        color: 'var(--text-primary)',
                        minWidth: '150px'
                      }}
                    >
                      <option value="desc">Plus récents d'abord</option>
                      <option value="asc">Plus anciens d'abord</option>
                    </select>
                  </div>
                </div>

                {/* Ligne 2 : Filtre Tiers (A ≠ B), Réinitialisation et Compteur */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', paddingTop: '6px', borderTop: '1px solid var(--surface-border)' }}>
                  {/* Bouton bascule Tiers */}
                  <button
                    type="button"
                    onClick={() => handleOnlyThirdPartyChange(!logOnlyThirdParty)}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      padding: '5px 10px',
                      borderRadius: '6px',
                      fontSize: '0.8rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                      background: logOnlyThirdParty ? 'rgba(239, 68, 68, 0.2)' : 'var(--input-bg)',
                      color: logOnlyThirdParty ? '#ef4444' : 'var(--text-secondary)',
                      border: logOnlyThirdParty ? '1px solid #ef4444' : '1px solid var(--surface-border)',
                      transition: 'all 0.15s ease'
                    }}
                    title="Afficher uniquement les présences où l'auteur est différent du joueur concerné (ex: A a modifié la présence de B)"
                  >
                    <AlertTriangle size={14} />
                    <span>Modifié par un tiers uniquement (A ≠ B)</span>
                    <span style={{
                      background: logOnlyThirdParty ? '#ef4444' : 'var(--surface-border)',
                      color: logOnlyThirdParty ? '#fff' : 'var(--text-secondary)',
                      padding: '1px 6px',
                      borderRadius: '10px',
                      fontSize: '0.72rem'
                    }}>
                      {availableTargetPlayers.totalThirdParty}
                    </span>
                  </button>

                  {/* Bouton Réinitialiser */}
                  {(logUserFilter || logTargetPlayerFilter || logOnlyThirdParty || logSortOrder !== 'desc') && (
                    <button
                      type="button"
                      onClick={handleResetFilters}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                        background: 'rgba(239, 68, 68, 0.12)',
                        color: '#ef4444',
                        border: '1px solid rgba(239, 68, 68, 0.25)',
                        borderRadius: '6px',
                        padding: '5px 9px',
                        fontSize: '0.8rem',
                        cursor: 'pointer'
                      }}
                      title="Réinitialiser tous les filtres"
                    >
                      <X size={14} />
                      Effacer les filtres
                    </button>
                  )}

                  {/* Compteur d'éléments */}
                  <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginLeft: 'auto' }}>
                    <b>{filteredLogsList.length}</b> modification{filteredLogsList.length > 1 ? 's' : ''} affichée{filteredLogsList.length > 1 ? 's' : ''}
                    {logTargetPlayerFilter && logTargetPlayerFilter !== 'all_rsvp' && ` pour "${shortNamesMap[logTargetPlayerFilter] || logTargetPlayerFilter}"`}
                    {logUserFilter && ` par "${logUserFilter}"`}
                    {logOnlyThirdParty && ' (par un tiers)'}
                    {` (sur ${logsList.length} au total)`}
                  </div>
                </div>
              </div>
              
              {logsLoading ? (
                <p className="text-secondary">Chargement de l'historique...</p>
              ) : filteredLogsList.length === 0 ? (
                <p className="text-secondary" style={{ fontSize: '0.9rem', margin: 0 }}>
                  {logTargetPlayerFilter && logTargetPlayerFilter !== 'all_rsvp'
                    ? `Aucune modification de présence enregistrée pour "${shortNamesMap[logTargetPlayerFilter] || logTargetPlayerFilter}" avec les filtres sélectionnés.`
                    : logOnlyThirdParty
                    ? "Aucune modification par un tiers trouvée avec les filtres actuels."
                    : logUserFilter 
                    ? `Aucune modification enregistrée pour l'utilisateur "${logUserFilter}".` 
                    : "Aucun log enregistré."}
                </p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {(() => {
                const groupedLogs = [];
                let currentGroup = null;
                for (const log of filteredLogsList) {
                  if (!currentGroup) {
                    currentGroup = { ...log, grouped_logs: [log] };
                    groupedLogs.push(currentGroup);
                    continue;
                  }
                  const t1 = new Date(currentGroup.timestamp).getTime();
                  const t2 = new Date(log.timestamp).getTime();
                  if (
                    currentGroup.user_id === log.user_id &&
                    currentGroup.action === log.action &&
                    currentGroup.entity_type === log.entity_type &&
                    currentGroup.entity_id === log.entity_id &&
                    Math.abs(t1 - t2) < 1 * 60 * 1000 // 1 minute
                  ) {
                    currentGroup.grouped_logs.push(log);
                  } else {
                    currentGroup = { ...log, grouped_logs: [log] };
                    groupedLogs.push(currentGroup);
                  }
                }
                return groupedLogs.map(log => {
                const dateObj = new Date(log.timestamp.replace(' ', 'T') + 'Z');
                const localDateStr = isNaN(dateObj.getTime()) 
                  ? log.timestamp 
                  : dateObj.toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'medium' });

                let isPresenceUpdate = false;
                if (log.entity_type === 'event' && (log.action === 'UPDATE' || log.action === 'UPDATE_RSVP' || log.action === 'ROLLBACK') && log.old_value && log.new_value) {
                  try {
                    const oldV = JSON.parse(log.old_value);
                    const newV = JSON.parse(log.new_value);
                    const presenceKeys = ['joueursPresents', 'joueursAbsents', 'joueursNonJoueurs', 'joueursUnknown', 'retard', 'departAnticipe'];
                    const interestingEventKeys = ['date', 'startTime', 'endTime', 'lieu', 'lieuLink', 'commentaire', 'is_canceled', 'type'];
                    
                    let hasPresenceChange = false;
                    let hasEventChange = false;
                    
                    const allKeys = new Set([...Object.keys(oldV), ...Object.keys(newV)]);
                    allKeys.forEach(k => {
                      if (JSON.stringify(oldV[k]) !== JSON.stringify(newV[k])) {
                        if (presenceKeys.includes(k)) hasPresenceChange = true;
                        if (interestingEventKeys.includes(k)) hasEventChange = true;
                      }
                    });
                    
                    if (hasPresenceChange && !hasEventChange) {
                      isPresenceUpdate = true;
                    }
                  } catch (e) {}
                }

                let entityLabel = log.entity_type;
                let entityName = '';
                if (log.entity_type === 'player') {
                  entityLabel = 'Joueur';
                  const p = data.players.find(x => String(x.id) === String(log.entity_id));
                  if (p) entityName = `${p.firstName} ${p.lastName || ''}`.trim();
                } else if (log.entity_type === 'team') {
                  entityLabel = 'Équipe';
                  const t = data.teams.find(x => String(x.id_equipe) === String(log.entity_id));
                  if (t) entityName = t.name;
                } else if (log.entity_type === 'event') {
                  entityLabel = isPresenceUpdate ? 'MAJ présence' : 'Événement';
                  const e = data.events.find(x => String(x.id) === String(log.entity_id));
                  if (e) entityName = `${e.type || 'Événement'} ${e.date || ''}`.trim();
                } else if (log.entity_type === 'match') {
                  entityLabel = 'Match';
                  const m = data.matchs?.find(x => String(x.id) === String(log.entity_id));
                  if (m) entityName = `Match vs ${m.opponent}`;
                } else if (log.entity_type === 'all') {
                  entityLabel = 'Base de données';
                }

                if (!entityName) {
                  entityName = extractEntityNameFromLog(log, log.entity_type);
                }

                if (!entityName && log.entity_id && log.entity_type !== 'all') {
                  entityName = `ID: ${log.entity_id}`;
                }

                const validSubLogs = log.grouped_logs.map((subLog: any) => ({ subLog, node: renderDiff(subLog) })).filter((x: any) => x.node);
                if (validSubLogs.length === 0) return null;

                const targetPids = getLogTargetPlayerIds(log);
                const isThirdParty = isLogThirdPartyModification(log);

                return (
                  <div key={log.id} style={{ padding: '10px 14px', background: 'var(--list-bg)', border: '1px solid var(--surface-border)', borderRadius: '8px', fontSize: '0.9rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                      <div style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                        {(() => {
                          if (log.action === 'ROLLBACK') {
                            try {
                              const ov = log.old_value ? JSON.parse(log.old_value) : {};
                              if (ov.rolled_back_log) {
                                const orig = ov.rolled_back_log;
                                const origDateStr = new Date(orig.timestamp.replace(' ', 'T') + 'Z').toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'medium' });
                                const origLabel = orig.action === 'UPDATE_RSVP' ? 'MAJ présence' : 'Événement';
                                return (
                                  <>Rollback : {'{'}👤 <b 
                                    onClick={() => handleUserFilterChange(orig.username)}
                                    style={{ cursor: 'pointer', textDecoration: 'underline', textUnderlineOffset: '2px' }}
                                    title={`Filtrer uniquement les logs de ${orig.username}`}
                                  >{orig.username}</b> - {origLabel} {entityName ? `- ${entityName} ` : ''}- {origDateStr}{'}'} par 👤 <b 
                                    onClick={() => handleUserFilterChange(log.username)}
                                    style={{ cursor: 'pointer', textDecoration: 'underline', textUnderlineOffset: '2px' }}
                                    title={`Filtrer uniquement les logs de ${log.username}`}
                                  >{log.username}</b> - {entityLabel} {entityName ? `- ${entityName} ` : ''}- {localDateStr}</>
                                );
                              }
                            } catch (e) {}
                          }
                          if (targetPids.length > 0) {
                            return (
                              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                                <span>👤 <b 
                                  onClick={() => handleUserFilterChange(log.username)}
                                  style={{ cursor: 'pointer', textDecoration: 'underline', textUnderlineOffset: '2px' }}
                                  title={`Filtrer uniquement les logs de ${log.username}`}
                                >{log.username}</b></span>
                                <span style={{ color: 'var(--text-secondary)' }}>a modifié la présence de</span>
                                {targetPids.map(pid => {
                                  const pName = shortNamesMap[pid] || pid;
                                  return (
                                    <span 
                                      key={pid}
                                      onClick={() => handleTargetPlayerFilterChange(pid)}
                                      style={{ 
                                        cursor: 'pointer', 
                                        color: 'var(--primary-color)',
                                        background: 'rgba(59, 130, 246, 0.12)',
                                        border: '1px solid rgba(59, 130, 246, 0.25)',
                                        padding: '1px 6px',
                                        borderRadius: '4px',
                                        fontWeight: 600,
                                        fontSize: '0.8rem'
                                      }}
                                      title={`Filtrer toutes les modifications concernant ${pName}`}
                                    >
                                      🎯 {pName}
                                    </span>
                                  );
                                })}
                                <span style={{ color: 'var(--text-secondary)' }}>- {entityName ? `${entityName} - ` : ''}{localDateStr}</span>
                                {isThirdParty ? (
                                  <span style={{ 
                                    background: 'rgba(239, 68, 68, 0.15)', 
                                    color: '#ef4444', 
                                    border: '1px solid rgba(239, 68, 68, 0.3)', 
                                    padding: '1px 6px', 
                                    borderRadius: '4px', 
                                    fontSize: '0.72rem', 
                                    fontWeight: 600 
                                  }} title="Cette modification a été effectuée par une tierce personne">
                                    ⚠️ Modifié par un tiers
                                  </span>
                                ) : (
                                  <span style={{ 
                                    background: 'rgba(16, 185, 129, 0.15)', 
                                    color: '#10b981', 
                                    border: '1px solid rgba(16, 185, 129, 0.3)', 
                                    padding: '1px 6px', 
                                    borderRadius: '4px', 
                                    fontSize: '0.72rem' 
                                  }}>
                                    Auto-renseigné
                                  </span>
                                )}
                              </div>
                            );
                          }
                          return (
                            <>
                              👤 <b 
                                onClick={() => handleUserFilterChange(log.username)}
                                style={{ cursor: 'pointer', textDecoration: 'underline', textUnderlineOffset: '2px' }}
                                title={`Filtrer uniquement les logs de ${log.username}`}
                              >{log.username}</b> - {entityLabel} {entityName ? `- ${entityName} ` : ''}- {localDateStr}
                            </>
                          );
                        })()}
                      </div>
                    </div>
                    
                    {(log.action !== 'UPDATE' && log.action !== 'ROLLBACK' && log.action !== 'UPDATE_RSVP') && (
                      <div style={{ marginBottom: '8px' }}>
                        <span className="badge" style={{ 
                          background: log.action === 'CREATE' ? 'rgba(16, 185, 129, 0.15)' : log.action === 'DELETE' ? 'rgba(239, 68, 68, 0.15)' : log.action === 'ROLLBACK' ? 'rgba(59, 130, 246, 0.15)' : 'rgba(245, 158, 11, 0.15)',
                          color: log.action === 'CREATE' ? '#10b981' : log.action === 'DELETE' ? '#ef4444' : log.action === 'ROLLBACK' ? '#60a5fa' : '#f59e0b',
                          borderColor: 'transparent'
                        }}>{log.action}</span>
                      </div>
                    )}
                    
                    <div style={{ paddingLeft: '8px', borderLeft: '2px solid var(--surface-border)' }}>
                      {(log.action === 'UPDATE' || log.action === 'UPDATE_RSVP' || (log.action === 'ROLLBACK' && log.old_value && log.old_value.includes('rolled_back_log'))) ? (
                        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem', marginTop: '8px' }}>
                          <thead>
                            <tr style={{ background: 'var(--hover-bg)' }}>
                              <th style={{ padding: '6px', border: '1px solid var(--surface-border)', textAlign: 'left', color: 'var(--text-secondary)' }}>Propriété</th>
                              <th style={{ padding: '6px', border: '1px solid var(--surface-border)', textAlign: 'left', color: 'var(--text-secondary)' }}>Avant</th>
                              <th style={{ padding: '6px', border: '1px solid var(--surface-border)', textAlign: 'left', color: 'var(--text-secondary)' }}>Après</th>
                              <th style={{ padding: '6px', border: '1px solid var(--surface-border)', textAlign: 'center', color: 'var(--text-secondary)' }}>
                                {validSubLogs.length > 1 ? (
                                  <button
                                    onClick={async () => {
                                      if (window.confirm(`Voulez-vous vraiment annuler ces ${validSubLogs.length} modifications d'un coup ?`)) {
                                        try {
                                          for (const { subLog } of validSubLogs) {
                                            if (subLog.old_value) await rollbackLog(subLog.id);
                                          }
                                          alert("Toutes les modifications du groupe ont été rétablies avec succès !");
                                          fetchLogs();
                                        } catch (e: any) {
                                          alert("Erreur lors du rétablissement : " + e.message);
                                          fetchLogs();
                                        }
                                      }
                                    }}
                                    style={{
                                      background: 'rgba(59, 130, 246, 0.15)',
                                      color: '#3b82f6',
                                      border: '1px solid rgba(59, 130, 246, 0.3)',
                                      padding: '2px 8px',
                                      borderRadius: '4px',
                                      fontSize: '0.75rem',
                                      cursor: 'pointer',
                                      whiteSpace: 'nowrap'
                                    }}
                                  >
                                    Tout rétablir
                                  </button>
                                ) : 'Action'}
                              </th>
                            </tr>
                          </thead>
                          <tbody>
                            {validSubLogs.map(({ subLog }: any) => renderDiff(subLog, true))}
                          </tbody>
                        </table>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                          {validSubLogs.map(({ subLog, node }: any) => (
                            <div key={subLog.id} style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '12px' }}>
                              <div style={{ flex: 1, overflowX: 'auto' }}>
                                {node}
                              </div>
                              {((subLog.action === 'UPDATE' || subLog.action === 'ROLLBACK' || subLog.action === 'UPDATE_RSVP') && subLog.old_value) && (
                                <button
                                  onClick={async () => {
                                    if (window.confirm("Voulez-vous vraiment annuler cette modification et rétablir l'état précédent ?")) {
                                      try {
                                        await rollbackLog(subLog.id);
                                        alert("État précédent rétabli avec succès !");
                                        fetchLogs();
                                      } catch (e: any) {
                                        alert("Erreur lors du rétablissement : " + e.message);
                                      }
                                    }
                                  }}
                                  style={{
                                    background: 'rgba(245, 158, 11, 0.15)',
                                    color: '#f59e0b',
                                    border: '1px solid rgba(245, 158, 11, 0.3)',
                                    padding: '4px 8px',
                                    borderRadius: '6px',
                                    fontSize: '0.75rem',
                                    cursor: 'pointer',
                                    whiteSpace: 'nowrap',
                                    flexShrink: 0,
                                    marginTop: '8px'
                                  }}
                                >
                                  Rétablir
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                );
              });
              })()}
                </div>
              )}
            </div>
          )}

          {/* 7.1 SECTION AFFLUENCE & CHARGE SERVEUR */}
          {activeSection === 'server_traffic' && user?.role === 'admin' && (
            <div className="event-card" style={{ marginBottom: '16px' }}>
              <ServerTrafficSection token={token} />
            </div>
          )}

          {/* 7.2 SECTION LANGUE */}
          {activeSection === 'language' && (
            <div className="event-card" style={{ marginBottom: '16px' }}>
              <h3 style={{ fontSize: '1.1rem', margin: '0 0 8px 0', borderBottom: '1px solid var(--surface-border)', paddingBottom: '8px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Globe size={20} style={{ color: '#14b8a6' }} />
                <span>{t('settings.language.heading')}</span>
              </h3>
              <p style={{ fontSize: '0.88rem', color: 'var(--text-secondary)', margin: '0 0 16px 0' }}>
                {t('settings.language.description')}
              </p>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: '10px', marginBottom: '16px' }}>
                {LANGUAGE_OPTIONS.map(opt => {
                  const isSelected = language === opt.code;
                  return (
                    <button
                      key={opt.code}
                      type="button"
                      onClick={() => setLanguage(opt.code as AppLanguage)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '10px',
                        padding: '12px 14px',
                        borderRadius: '12px',
                        background: isSelected ? 'rgba(20, 184, 166, 0.16)' : 'var(--list-bg)',
                        border: isSelected ? '1.5px solid #14b8a6' : '1px solid var(--surface-border)',
                        color: 'var(--text-primary)',
                        cursor: 'pointer',
                        textAlign: 'left',
                        margin: 0
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <span style={{ fontSize: '1.35rem', lineHeight: 1 }}>{opt.flag}</span>
                        <div>
                          <div style={{ fontWeight: 700, fontSize: '0.92rem' }}>{opt.nativeName}</div>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>{opt.label}</div>
                        </div>
                      </div>
                      {isSelected && <CheckCircle2 size={18} style={{ color: '#14b8a6', flexShrink: 0 }} />}
                    </button>
                  );
                })}
              </div>

              <div style={{ fontSize: '0.82rem', color: '#14b8a6', fontWeight: 600 }}>
                {t('settings.language.saved', { language: `${currentLanguageOption.flag} ${currentLanguageOption.nativeName}` })}
              </div>
            </div>
          )}

          {/* 8. SECTION SIGNALER UN BUG */}
          {activeSection === 'bug_report' && user && (
            <div className="event-card" style={{ marginBottom: '16px' }}>
              <h3 style={{ fontSize: '1.1rem', margin: '0 0 16px 0', borderBottom: '1px solid var(--surface-border)', paddingBottom: '8px' }}>
                {t('settings.bug.heading')}
              </h3>
              <form onSubmit={handleBugReportSubmit}>
                <label style={{ display: 'block', marginBottom: '8px', color: 'var(--text-secondary)' }}>{t('settings.bug.descLabel')}</label>
                <textarea 
                  value={bugReportText}
                  onChange={(e) => setBugReportText(e.target.value)}
                  placeholder={t('settings.bug.descPlaceholder')}
                  rows={4}
                  style={{ width: '100%', padding: '12px', borderRadius: '8px', border: '1px solid var(--surface-border)', background: 'var(--input-bg)', color: 'var(--input-color)', marginBottom: '12px' }}
                />
                <label style={{ display: 'block', marginBottom: '8px', color: 'var(--text-secondary)' }}>{t('settings.bug.fileLabel')}</label>
                <input 
                  type="file" 
                  onChange={(e) => setBugReportFile(e.target.files ? e.target.files[0] : null)}
                  style={{ display: 'block', marginBottom: '16px', color: 'var(--text-primary)' }}
                />
                <button type="submit" className="btn-primary" style={{ padding: '8px 16px' }}>
                  {t('settings.bug.submit')}
                </button>
              </form>

              {canViewBugReports && (
                <div style={{ marginTop: '24px', paddingTop: '16px', borderTop: '1px dashed var(--surface-border)' }}>
                  <h4 style={{ fontSize: '1rem', color: 'var(--primary-color)', margin: '0 0 12px 0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span>Rapports reçus (Admin)</span>
                    <button 
                      type="button" 
                      onClick={fetchBugReports} 
                      style={{ fontSize: '0.8rem', padding: '4px 10px', background: 'rgba(59, 130, 246, 0.15)', color: '#60a5fa', border: '1px solid rgba(59, 130, 246, 0.3)', borderRadius: '6px', cursor: 'pointer' }}
                    >
                      Actualiser
                    </button>
                  </h4>
                  {bugReportsLoading ? (
                    <p className="text-secondary" style={{ fontSize: '0.9rem' }}>Chargement...</p>
                  ) : bugReportsList.length === 0 ? (
                    <p className="text-secondary" style={{ fontSize: '0.9rem' }}>Aucun rapport reçu pour le moment.</p>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                      {bugReportsList.map((rep: any, idx: number) => {
                        const repObj = typeof rep === 'string' ? { name: rep, time: Date.now(), content: '' } : rep;
                        const dateStr = repObj.time ? new Date(repObj.time).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '';
                        return (
                          <div key={idx} style={{ padding: '12px', background: 'var(--list-bg)', border: '1px solid var(--surface-border)', borderRadius: '8px' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', fontSize: '0.85rem' }}>
                              <span style={{ fontWeight: 600, color: 'var(--primary-color)' }}>📄 {repObj.name}</span>
                              <span style={{ color: 'var(--text-secondary)' }}>{dateStr}</span>
                            </div>
                            {repObj.content && (
                              <pre style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit', fontSize: '0.85rem', color: 'var(--text-primary)', background: 'rgba(0,0,0,0.15)', padding: '10px', borderRadius: '6px', margin: '6px 0 10px 0' }}>
                                {repObj.content}
                              </pre>
                            )}
                            <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
                              <a 
                                href={`${API_URL}/admin/bug-reports/${repObj.name}?token=${token}`} 
                                target="_blank" 
                                rel="noopener noreferrer" 
                                style={{ fontSize: '0.8rem', color: 'var(--primary-color)', textDecoration: 'underline' }}
                              >
                                Télécharger le rapport texte
                              </a>
                              {repObj.attachment && (
                                <a 
                                  href={`${API_URL}/admin/bug-reports/${repObj.attachment}?token=${token}`} 
                                  target="_blank" 
                                  rel="noopener noreferrer" 
                                  style={{ fontSize: '0.8rem', padding: '4px 10px', background: 'rgba(16, 185, 129, 0.15)', color: '#10b981', border: '1px solid rgba(16, 185, 129, 0.3)', borderRadius: '6px', textDecoration: 'none', fontWeight: 600 }}
                                >
                                  📎 Voir la pièce jointe
                                </a>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* 9. SECTION CORBEILLE */}
          {activeSection === 'trash' && user?.role === 'admin' && (
            <div className="event-card" style={{ marginBottom: '32px' }}>
              <h3 style={{ fontSize: '1.1rem', margin: '0 0 16px 0', borderBottom: '1px solid var(--surface-border)', paddingBottom: '8px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                Corbeille
                {hasTrashItems && (
                  <button 
                    onClick={handleRestoreAll} 
                    style={{ fontSize: '0.8rem', padding: '4px 10px', background: 'rgba(59, 130, 246, 0.2)', color: '#60a5fa', border: '1px solid rgba(59, 130, 246, 0.3)' }}
                  >
                    Tout restaurer
                  </button>
                )}
              </h3>

              {!hasTrashItems ? (
                <p className="text-secondary" style={{ fontSize: '0.9rem', margin: 0 }}>Corbeille vide.</p>
              ) : (
                <div>
                  {/* Événements supprimés */}
                  {trash.events.length > 0 && (
                    <div style={{ marginBottom: '16px' }}>
                      <h4 style={{ color: 'var(--text-primary)', fontSize: '0.95rem', margin: '0 0 8px 0' }}>Événements</h4>
                      <div className="checkbox-list">
                        {trash.events.map(ev => (
                          <div key={ev.id} className="checkbox-row justify-between items-center">
                            <div style={{ fontSize: '0.9rem' }}>
                              <strong style={{ color: 'var(--primary-color)' }}>{ev.date}</strong> - {ev.type}
                            </div>
                            <button 
                              onClick={() => restoreEvent(ev.id)}
                              style={{ fontSize: '0.8rem', padding: '4px 8px', background: 'rgba(59, 130, 246, 0.15)', color: '#60a5fa' }}
                            >
                              Restaurer
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Équipes supprimées */}
                  {trash.teams.length > 0 && (
                    <div style={{ marginBottom: '16px' }}>
                      <h4 style={{ color: 'var(--text-primary)', fontSize: '0.95rem', margin: '0 0 8px 0' }}>Équipes</h4>
                      <div className="checkbox-list">
                        {trash.teams.map(team => (
                          <div key={team.id_equipe} className="checkbox-row justify-between items-center">
                            <div style={{ fontSize: '0.9rem' }}>
                              <strong>{team.name}</strong> ({team.players?.length || 0} joueurs)
                            </div>
                            <button 
                              onClick={() => restoreTeam(team.id_equipe)}
                              style={{ fontSize: '0.8rem', padding: '4px 8px', background: 'rgba(59, 130, 246, 0.15)', color: '#60a5fa' }}
                            >
                              Restaurer
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Joueurs supprimés */}
                  {trash.players.length > 0 && (
                    <div style={{ marginBottom: '16px' }}>
                      <h4 style={{ color: 'var(--text-primary)', fontSize: '0.95rem', margin: '0 0 8px 0' }}>Joueurs</h4>
                      <div className="checkbox-list">
                        {trash.players.map(p => (
                          <div key={p.id} className="checkbox-row justify-between items-center">
                            <div style={{ fontSize: '0.9rem' }}>
                              <strong>{shortNamesMap[p.id] || `${p.firstName} ${p.lastName || ''}`}</strong> {p.teams && p.teams.length > 0 && `(${p.teams.join(', ')})`}
                            </div>
                            <button 
                              onClick={() => restorePlayer(p.id)}
                              style={{ fontSize: '0.8rem', padding: '4px 8px', background: 'rgba(59, 130, 246, 0.15)', color: '#60a5fa' }}
                            >
                              Restaurer
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Matchs supprimés */}
                  {trash.matchs && trash.matchs.length > 0 && (
                    <div style={{ marginBottom: '16px' }}>
                      <h4 style={{ color: 'var(--text-primary)', fontSize: '0.95rem', margin: '0 0 8px 0' }}>Matchs</h4>
                      <div className="checkbox-list">
                        {trash.matchs.map(m => (
                          <div key={m.id} className="checkbox-row justify-between items-center">
                            <div style={{ fontSize: '0.9rem' }}>
                              <strong>{m.opponent}</strong> (Score: {m.score?.us ?? 0} - {m.score?.opponent ?? 0})
                            </div>
                            <button 
                              onClick={() => restoreMatch(m.id)}
                              style={{ fontSize: '0.8rem', padding: '4px 8px', background: 'rgba(59, 130, 246, 0.15)', color: '#60a5fa' }}
                            >
                              Restaurer
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <button 
                    onClick={handleClearTrash} 
                    style={{ background: 'var(--danger-color)', color: '#fff', width: '100%', marginTop: '8px' }}
                  >
                    Vider la corbeille
                  </button>
                </div>
              )}
            </div>
          )}

          {/* 10. SECTION MENTIONS LÉGALES */}
          {activeSection === 'legal' && (
            <div className="event-card" style={{ marginBottom: '32px' }}>
              <h3 style={{ fontSize: '1.1rem', margin: '0 0 16px 0', borderBottom: '1px solid var(--surface-border)', paddingBottom: '8px' }}>
                Mentions Légales & Confidentialité
              </h3>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', fontSize: '0.9rem', color: 'var(--text-secondary)', lineHeight: '1.6' }}>
                {/* Éditeur */}
                <div style={{ background: 'var(--surface-color)', padding: '16px', borderRadius: '8px', border: '1px solid var(--surface-border)' }}>
                  <h4 style={{ color: 'var(--text-primary)', fontSize: '0.95rem', margin: '0 0 8px 0', display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Shield size={16} style={{ color: '#10b981' }} />
                    Éditeur & Responsable de la publication
                  </h4>
                  <p style={{ margin: '0 0 4px 0' }}>
                    <strong style={{ color: 'var(--text-primary)' }}>Responsable :</strong> Kaëlig Baranton
                  </p>
                  <p style={{ margin: 0 }}>
                    <strong style={{ color: 'var(--text-primary)' }}>Contact :</strong> <a href="mailto:kaelig.bar8@gmail.com" style={{ color: 'var(--primary-color)' }}>kaelig.bar8@gmail.com</a>
                  </p>
                </div>

                {/* Hébergement */}
                <div style={{ background: 'var(--surface-color)', padding: '16px', borderRadius: '8px', border: '1px solid var(--surface-border)' }}>
                  <h4 style={{ color: 'var(--text-primary)', fontSize: '0.95rem', margin: '0 0 8px 0', display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Database size={16} style={{ color: '#3b82f6' }} />
                    Hébergement & Infrastructure
                  </h4>
                  <p style={{ margin: '0 0 4px 0' }}>
                    <strong style={{ color: 'var(--text-primary)' }}>Hébergement :</strong> Auto-hébergement (Serveur privé dédié administré par Kaëlig Baranton)
                  </p>
                  <p style={{ margin: '0 0 4px 0' }}>
                    <strong style={{ color: 'var(--text-primary)' }}>Gestionnaire de nom de domaine / DNS :</strong> OVH SAS (2 rue Kellermann, 59100 Roubaix, France - <a href="https://www.ovhcloud.com" target="_blank" rel="noreferrer" style={{ color: 'var(--primary-color)' }}>www.ovhcloud.com</a>)
                  </p>
                </div>

                {/* Données & RGPD */}
                <div style={{ background: 'var(--surface-color)', padding: '16px', borderRadius: '8px', border: '1px solid var(--surface-border)' }}>
                  <h4 style={{ color: 'var(--text-primary)', fontSize: '0.95rem', margin: '0 0 8px 0', display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <CheckCircle2 size={16} style={{ color: '#10b981' }} />
                    Protection des Données Personnelles (RGPD)
                  </h4>
                  <p style={{ margin: '0 0 8px 0' }}>
                    Cette application est dédiée à la gestion interne de la présence aux entraînements, des statistiques sportives et de l'organisation d'événements.
                  </p>
                  <ul style={{ margin: 0, paddingLeft: '20px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <li><strong style={{ color: 'var(--text-primary)' }}>Confidentialité :</strong> Vos données sont strictement réservées à l'usage interne et ne font l'objet d'aucune cession commerciale ni revente à des tiers.</li>
                    <li><strong style={{ color: 'var(--text-primary)' }}>Sécurité :</strong> Les mots de passe sont chiffrés de manière irréversible et les communications sont protégées par protocole sécurisé HTTPS.</li>
                    <li><strong style={{ color: 'var(--text-primary)' }}>Vos droits :</strong> Conformément au RGPD et à la loi Informatique et Libertés, vous disposez d'un droit d'accès, de rectification et de suppression de vos données personnelles sur simple demande à l'adresse de contact ci-dessus.</li>
                  </ul>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {selectedLogEvent && (
        <EventDetailModal
          event={selectedLogEvent}
          onClose={() => setSelectedLogEvent(null)}
          onEdit={() => {}}
        />
      )}

      {/* MODALE DE CONFIRMATION DE SUPPRESSION DU COMPTE */}
      {showDeleteAccountModal && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(0, 0, 0, 0.75)',
            backdropFilter: 'blur(6px)',
            zIndex: 99999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px'
          }}
          onClick={() => setShowDeleteAccountModal(false)}
        >
          <div
            style={{
              background: 'var(--modal-bg, #1e293b)',
              border: '1px solid rgba(239, 68, 68, 0.35)',
              borderRadius: '16px',
              padding: '24px',
              maxWidth: '440px',
              width: '100%',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.5)',
              display: 'flex',
              flexDirection: 'column',
              gap: '16px'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span style={{ fontSize: '1.5rem' }}>⚠️</span>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.1rem', color: '#ef4444' }}>
                  Supprimer mon compte et mes données
                </h3>
                <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                  Action définitive et immédiate
                </span>
              </div>
            </div>

            <div style={{ fontSize: '0.88rem', color: 'var(--text-primary)', lineHeight: '1.5' }}>
              <p style={{ margin: 0, marginBottom: '8px' }}>
                Êtes-vous certain de vouloir supprimer votre compte <strong>{user?.username}</strong> ?
              </p>
              <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.82rem' }}>
                Votre identifiant de connexion, vos abonnements aux notifications ainsi que vos informations personnelles (email, téléphone) seront définitivement supprimés.
              </p>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.82rem', marginBottom: '6px', color: 'var(--text-secondary)' }}>
                Pour confirmer, veuillez taper <strong>SUPPRIMER</strong> ci-dessous :
              </label>
              <input
                type="text"
                value={deleteConfirmText}
                onChange={(e) => setDeleteConfirmText(e.target.value)}
                placeholder="SUPPRIMER"
                style={{ width: '100%', borderColor: deleteConfirmText.trim().toUpperCase() === 'SUPPRIMER' ? '#ef4444' : undefined }}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '4px' }}>
              <button
                type="button"
                onClick={() => {
                  setShowDeleteAccountModal(false);
                  setDeleteConfirmText('');
                }}
                style={{
                  background: 'transparent',
                  border: '1px solid var(--surface-border)',
                  color: 'var(--text-secondary)',
                  borderRadius: '8px',
                  padding: '8px 14px',
                  fontSize: '0.86rem',
                  cursor: 'pointer'
                }}
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={handleDeleteOwnAccount}
                disabled={deleteConfirmText.trim().toUpperCase() !== 'SUPPRIMER' || isDeletingAccount}
                style={{
                  background: deleteConfirmText.trim().toUpperCase() === 'SUPPRIMER' ? '#ef4444' : 'rgba(239, 68, 68, 0.3)',
                  border: 'none',
                  color: '#fff',
                  borderRadius: '8px',
                  padding: '8px 16px',
                  fontSize: '0.86rem',
                  fontWeight: 600,
                  cursor: deleteConfirmText.trim().toUpperCase() === 'SUPPRIMER' && !isDeletingAccount ? 'pointer' : 'not-allowed',
                  boxShadow: deleteConfirmText.trim().toUpperCase() === 'SUPPRIMER' ? '0 2px 8px rgba(239, 68, 68, 0.4)' : 'none'
                }}
              >
                {isDeletingAccount ? 'Suppression...' : 'Confirmer la suppression'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
