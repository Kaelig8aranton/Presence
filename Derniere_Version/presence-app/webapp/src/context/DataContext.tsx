import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import type {
  AppData,
  EventData,
  PlayerData,
  TeamData,
  MatchData,
  InAppNotification,
  ActiveSpace,
  TimelineDisplayPrefs
} from '../types';
import { useAuth } from './AuthContext';
import { parseLocalDateTime } from '../utils/dateUtils';

interface TrashData {
  events: EventData[];
  players: PlayerData[];
  teams: TeamData[];
  matchs: MatchData[];
}

interface DataContextType {
  data: AppData;
  trash: TrashData;
  addEvent: (event: EventData) => void;
  updateEvent: (event: EventData, updateSeries?: boolean) => void;
  updateRsvp: (eventId: string, playerId: string, status: 'present' | 'absent' | 'not_playing' | 'unknown', retard?: number, departAnticipe?: string) => void;
  updateRsvpBatch: (eventIds: string[], playerId: string, status: 'present' | 'absent' | 'not_playing' | 'unknown') => void;
  deleteEvent: (id: string) => void;
  addPlayer: (player: Omit<PlayerData, 'id'>) => string; // retourne l'ID généré
  updatePlayer: (player: PlayerData) => void;
  deletePlayer: (id: string) => void;
  addTeam: (team: TeamData) => void;
  updateTeam: (team: TeamData) => void;
  deleteTeam: (id: string) => void;
  
  // Match CRUD
  addMatch: (match: MatchData) => void;
  updateMatch: (match: MatchData) => void;
  deleteMatch: (id: string) => void;

  importData: (importedData: any, mode: 'merge' | 'replace') => Promise<void>;
  restoreEvent: (id: string) => void;
  restorePlayer: (id: string) => void;
  restoreTeam: (id: string) => void;
  restoreMatch: (id: string) => void;
  restoreAll: () => void;
  clearTrash: () => void;
  deleteAllData: () => void;

  // Notification properties
  notifications: InAppNotification[];
  markNotificationAsRead: (id: string) => void;
  clearNotifications: () => void;
  rollbackLog: (logId: number) => Promise<void>;
  notifBrowser: boolean;
  notifReminderHours: string;
  notifCancel: boolean;
  notifReminder: boolean;
  notifReminderTime: string; // HH:MM ou ''
  notifCancelIfResponded: boolean;
  notifVideo: boolean;
  updateNotificationSettings: (browser: boolean, hours: string, cancel: boolean, reminder: boolean, reminderTime: string, cancelIfResponded: boolean, video: boolean) => Promise<void>;
  onlineCount: number;
  onlineUsers: Array<{ id: string; username: string; role: string; playerId?: string }>;
  anonymousOnlineCount: number;

  // Multi-clubs, accès extérieurs & groupes transverses (Équipe de France)
  activeSpace: ActiveSpace;
  setActiveSpace: (space: ActiveSpace) => void;
  timelineDisplayPrefs: TimelineDisplayPrefs;
  setTimelineDisplayPrefs: (next: TimelineDisplayPrefs | ((prev: TimelineDisplayPrefs) => TimelineDisplayPrefs)) => void;
  resetTimelineDisplayPrefs: () => void;
  reloadData: () => Promise<void>;
  createClub: (payload: { name: string; description?: string; color?: string; adminPlayerId?: string }) => Promise<any>;
  addClubMember: (clubId: string, payload: { playerId: string; role: 'admin' | 'coach' | 'player' | 'guest'; setAsPrimary?: boolean }) => Promise<void>;
  removeClubMember: (clubId: string, playerId: string) => Promise<void>;
  createAccessRequest: (payload: { clubId: string; eventId?: string; message?: string }) => Promise<void>;
  reviewAccessRequest: (requestId: string, status: 'approved' | 'rejected') => Promise<void>;
  createGroup: (payload: { name: string; type?: 'national_team' | 'selection' | 'custom'; description?: string; color?: string; coachIds?: string[]; playerIds?: string[] }) => Promise<any>;
  updateGroup: (groupId: string, payload: { name?: string; description?: string; color?: string; coachIds?: string[]; playerIds?: string[] }) => Promise<void>;
  deleteGroup: (groupId: string) => Promise<void>;
  updateGroupSharing: (groupId: string, payload: { shareWithCoaches?: boolean; shareWithPlayers?: boolean; shareComments?: boolean }) => Promise<void>;
}

const defaultData: AppData = {
  events: [],
  players: [],
  teams: [],
  matchs: [],
  clubs: [],
  clubMemberships: [],
  transversalGroups: [],
  accessRequests: []
};

const defaultTrash: TrashData = {
  events: [],
  players: [],
  teams: [],
  matchs: []
};

const DataContext = createContext<DataContextType | undefined>(undefined);

// Générer un identifiant joueur unique sur 3 chiffres
const generatePlayerId = (playersList: PlayerData[]): string => {
  const ids = playersList.map(p => parseInt(p.id, 10)).filter(id => !isNaN(id));
  const max = ids.length > 0 ? Math.max(...ids) : 0;
  const next = max + 1;
  return String(next).padStart(3, '0');
};

// Fonction de nettoyage et de synchronisation bidirectionnelle
const sanitizePlayersAndTeams = (
  players: PlayerData[],
  teams: TeamData[]
): { players: PlayerData[]; teams: TeamData[] } => {
  const idMap: Record<string, string> = {};

  // 1. Nettoyer et assigner des IDs uniques à 3 chiffres
  const cleanedPlayers = players.map((p, idx) => {
    let cleanId = String(p.id || '').trim();
    const oldId = cleanId;
    if (!cleanId || isNaN(parseInt(cleanId, 10)) || cleanId.length !== 3) {
      cleanId = String(idx + 1).padStart(3, '0');
    }
    idMap[oldId] = cleanId;
    return {
      ...p,
      id: cleanId,
      teams: Array.from(new Set(Array.isArray(p.teams) ? p.teams.map(t => String(t).trim()) : []))
    };
  });

  // 2. Nettoyer les équipes (mapping d'ID, déduplication, et filtrage des existants)
  const cleanedTeams = teams.map(t => {
    const originalPlayerIds = Array.isArray(t.players) ? t.players : [];
    const mappedPlayerIds = originalPlayerIds
      .map((pid: any) => {
        const oid = String(pid).trim();
        return idMap[oid] || oid;
      })
      .filter((pid: string) => cleanedPlayers.some(p => p.id === pid));
    const uniquePlayerIds = Array.from(new Set(mappedPlayerIds));

    const originalCoachIds = Array.isArray(t.coaches) ? t.coaches : [];
    const mappedCoachIds = originalCoachIds
      .map((cid: any) => {
        const oid = String(cid).trim();
        return idMap[oid] || oid;
      })
      .filter((cid: string) => cleanedPlayers.some(p => p.id === cid));
    const uniqueCoachIds = Array.from(new Set(mappedCoachIds));

    return {
      ...t,
      players: uniquePlayerIds,
      coaches: uniqueCoachIds
    };
  });

  // 3. Synchronisation bidirectionnelle : Joueurs -> Équipes
  cleanedPlayers.forEach(p => {
    (p.teams || []).forEach(teamName => {
      const team = cleanedTeams.find(t => t.name === teamName);
      if (team) {
        if (!team.players.includes(p.id)) {
          team.players.push(p.id);
        }
      }
    });
  });

  // 4. Synchronisation bidirectionnelle : Équipes -> Joueurs
  cleanedTeams.forEach(team => {
    (team.players || []).forEach(pid => {
      const p = cleanedPlayers.find(pl => pl.id === pid);
      if (p) {
        if (!p.teams.includes(team.name)) {
          p.teams.push(team.name);
        }
      }
    });
  });

  // 5. Nettoyage final pour s'assurer qu'aucune duplication ou référence morte ne persiste
  cleanedPlayers.forEach(p => {
    p.teams = Array.from(new Set(p.teams));
  });
  cleanedTeams.forEach(t => {
    t.players = Array.from(new Set(t.players));
    t.coaches = Array.from(new Set(t.coaches));
  });

  return { players: cleanedPlayers, teams: cleanedTeams };
};

const API_URL = '/api';

export const DataProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [data, setData] = useState<AppData>(defaultData);
  const [trash, setTrash] = useState<TrashData>(defaultTrash);
  const [onlineCount, setOnlineCount] = useState<number>(1);
  const [onlineUsers, setOnlineUsers] = useState<Array<{ id: string; username: string; role: string; playerId?: string }>>([]);
  const [anonymousOnlineCount, setAnonymousOnlineCount] = useState<number>(0);

  const [activeSpace, setActiveSpaceState] = useState<ActiveSpace>(() => {
    try {
      const saved = localStorage.getItem('presence_active_space');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && parsed.type && parsed.id) return parsed;
      }
    } catch {}
    return { type: 'club', id: 'club_lagny' };
  });

  const setActiveSpace = (space: ActiveSpace) => {
    setActiveSpaceState(space);
    try {
      localStorage.setItem('presence_active_space', JSON.stringify(space));
    } catch {}
  };

  const { token, user } = useAuth();
  const timelinePrefsKey = `presence_timeline_prefs_${user?.id || 'anon'}`;
  const [timelineDisplayPrefs, setTimelineDisplayPrefsState] = useState<TimelineDisplayPrefs>(() => {
    try {
      const saved = localStorage.getItem(`presence_timeline_prefs_${user?.id || 'anon'}`);
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  useEffect(() => {
    try {
      const saved = localStorage.getItem(timelinePrefsKey);
      setTimelineDisplayPrefsState(saved ? JSON.parse(saved) : {});
    } catch {
      setTimelineDisplayPrefsState({});
    }
  }, [timelinePrefsKey]);

  const setTimelineDisplayPrefs = (next: TimelineDisplayPrefs | ((prev: TimelineDisplayPrefs) => TimelineDisplayPrefs)) => {
    setTimelineDisplayPrefsState(prev => {
      const resolved = typeof next === 'function' ? next(prev) : next;
      try {
        localStorage.setItem(timelinePrefsKey, JSON.stringify(resolved));
      } catch {}
      return resolved;
    });
  };

  const resetTimelineDisplayPrefs = () => {
    setTimelineDisplayPrefsState({});
    try {
      localStorage.removeItem(timelinePrefsKey);
    } catch {}
  };

  const updateTimeouts = useRef<{ [key: string]: ReturnType<typeof setTimeout> }>({});
  const pendingUpdates = useRef<{ [key: string]: { event: EventData, updateSeries?: boolean } }>({});
  
  const teamUpdateTimeouts = useRef<{ [key: string]: ReturnType<typeof setTimeout> }>({});
  const pendingTeamUpdates = useRef<{ [key: string]: TeamData }>({});

  useEffect(() => {
    // Cleanup function to flush pending updates if component unmounts
    return () => {
      Object.keys(pendingUpdates.current).forEach(id => {
        if (updateTimeouts.current[id]) {
          clearTimeout(updateTimeouts.current[id]);
        }
        const payload = pendingUpdates.current[id];
        if (payload) {
          const url = `${API_URL}/events/${payload.event.id}${payload.updateSeries ? '?updateSeries=true' : ''}`;
          fetchWithAuth(url, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload.event),
            keepalive: true
          }).catch(e => console.error("Error flushing event on unmount", e));
        }
      });
      Object.keys(pendingTeamUpdates.current).forEach(id => {
        if (teamUpdateTimeouts.current[id]) {
          clearTimeout(teamUpdateTimeouts.current[id]);
        }
        const payload = pendingTeamUpdates.current[id];
        if (payload) {
          const url = `${API_URL}/teams/${payload.id_equipe}`;
          fetchWithAuth(url, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
            keepalive: true
          }).catch(e => console.error("Error flushing team on unmount", e));
        }
      });
    };
  }, []);

  const [notifBrowser, setNotifBrowser] = useState(true);
  const [notifReminderHours, setNotifReminderHours] = useState('24');
  const [notifCancel, setNotifCancel] = useState(true);
  const [notifReminder, setNotifReminder] = useState(true);
  const [notifReminderTime, setNotifReminderTime] = useState('');
  const [notifCancelIfResponded, setNotifCancelIfResponded] = useState(true);
  const [notifVideo, setNotifVideo] = useState(true);
  const [notifications, setNotifications] = useState<InAppNotification[]>(() => {
    try {
      const saved = localStorage.getItem('presence_notifications');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    localStorage.setItem('presence_notifications', JSON.stringify(notifications));
  }, [notifications]);

  const triggerBrowserNotification = (title: string, body: string, dedupKey?: string) => {
    if (notifBrowser && 'Notification' in window && Notification.permission === 'granted') {
      if (dedupKey) {
        try {
          const sentMapStr = localStorage.getItem('presence_sent_browser_notifs');
          const sentMap: Record<string, number> = sentMapStr ? JSON.parse(sentMapStr) : {};
          const lastSent = sentMap[dedupKey];
          // Anti-spam / anti multi-onglets : Si envoyé il y a moins de 6 heures, on bloque le doublon
          if (lastSent && Date.now() - lastSent < 6 * 3600 * 1000) {
            return;
          }
          sentMap[dedupKey] = Date.now();
          // Nettoyage des clés de plus de 7 jours
          const sevenDaysAgo = Date.now() - 7 * 86400 * 1000;
          Object.keys(sentMap).forEach(k => {
            if (sentMap[k] < sevenDaysAgo) delete sentMap[k];
          });
          localStorage.setItem('presence_sent_browser_notifs', JSON.stringify(sentMap));
        } catch(e) {}
      }
      new Notification(title, { body });
    }
  };

  const markNotificationAsRead = (id: string) => {
    setNotifications(prev => prev.map(n => n.id === id ? { ...n, read: true } : n));
  };

  const clearNotifications = () => {
    setNotifications([]);
  };

  const fetchWithAuth = (url: string, options: RequestInit = {}) => {
    return fetch(url, {
      ...options,
      headers: {
        ...options.headers,
        ...(token ? { 'Authorization': `Bearer ${token}` } : {})
      }
    });
  };

  const fetchNotificationSettings = async () => {
    if (!token) return;
    try {
      const res = await fetchWithAuth(`${API_URL}/users/me/notifications`);
      if (res.ok) {
        const json = await res.json();
        setNotifBrowser(json.notif_browser === 1);
        setNotifReminderHours(String(json.notif_reminder_hours || '24'));
        setNotifCancel(json.notif_cancel === 1);
        setNotifReminder(json.notif_reminder === 1);
        setNotifReminderTime(json.notif_reminder_time || '');
        setNotifCancelIfResponded(json.notif_cancel_if_responded === 1);
        setNotifVideo(json.notif_video === 1);
      }
    } catch (e) {
      console.error("Error fetching notification settings", e);
    }
  };

  const updateNotificationSettings = async (browser: boolean, hours: string, cancel: boolean, reminder: boolean, reminderTime: string, cancelIfResponded: boolean, video: boolean) => {
    try {
      const res = await fetchWithAuth(`${API_URL}/users/me/notifications`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          notif_browser: browser ? 1 : 0,
          notif_reminder_hours: hours,
          notif_cancel: cancel ? 1 : 0,
          notif_reminder: reminder ? 1 : 0,
          notif_reminder_time: reminderTime || null,
          notif_cancel_if_responded: cancelIfResponded ? 1 : 0,
          notif_video: video ? 1 : 0
        })
      });
      if (res.ok) {
        setNotifBrowser(browser);
        setNotifReminderHours(hours);
        setNotifCancel(cancel);
        setNotifReminder(reminder);
        setNotifReminderTime(reminderTime);
        setNotifCancelIfResponded(cancelIfResponded);
        setNotifVideo(video);
      }
    } catch (e) {
      console.error("Error updating notification settings", e);
    }
  };

  useEffect(() => {
    if (token) {
      fetchNotificationSettings();
    }
  }, [token]);

  useEffect(() => {
    // Les permissions de notification sont désormais demandées uniquement lorsque 
    // l'utilisateur active explicitement l'option dans les paramètres.
  }, [notifBrowser]);

  const checkRsvpReminders = (eventsList: EventData[], currentPlayerId: string | undefined) => {
    if (!currentPlayerId) return;
    if (!notifReminder) return;
    const now = Date.now();
    const nowDate = new Date(now);

    const selectedDelays = notifReminderHours
      .split(',')
      .map(h => parseInt(h.trim(), 10))
      .filter(h => !isNaN(h))
      .sort((a, b) => b - a);

    if (selectedDelays.length === 0 && !notifReminderTime) return;

    const newReminders: InAppNotification[] = [];
    const currentPlayer = data.players.find(p => p.id === currentPlayerId);
    const playerTeams = new Set(currentPlayer?.teams || []);

    eventsList.forEach(ev => {
      // Vérifier si le joueur fait partie des équipes conviées à l'événement
      const invitedTeamsStr = ev.id_equipe_convié || '';
      const invitedTeamIds = invitedTeamsStr.split(',').map(s => s.trim()).filter(Boolean);
      const scope = ev.scope || 'club';

      let isInvited = false;
      if (user?.role === 'admin') {
        isInvited = true;
      } else if (scope === 'club') {
        if (invitedTeamIds.length > 0) {
          isInvited = invitedTeamIds.some(tid => playerTeams.has(tid));
        } else {
          isInvited = true;
        }
      } else if (scope === 'team') {
        const targetTeams = new Set(invitedTeamIds);
        if (ev.team_id) targetTeams.add(ev.team_id);
        isInvited = Array.from(targetTeams).some(tid => playerTeams.has(tid));
      } else {
        isInvited = true;
      }

      if (!isInvited) return;

      const eventTime = parseLocalDateTime(ev.date, ev.startTime).getTime();
      if (isNaN(eventTime) || eventTime <= now) return;

      const hoursRemaining = (eventTime - now) / (1000 * 60 * 60);

      // Vérifier si on doit envoyer ce rappel (délai relatif OU heure fixe)
      let shouldNotify = false;

      // Logique délai relatif
      if (selectedDelays.length > 0) {
        const activeDelays = selectedDelays.filter(h => hoursRemaining <= h);
        if (activeDelays.length > 0) shouldNotify = true;
      }

      // Logique heure fixe : si l'heure actuelle correspond à notifReminderTime (à ±30min)
      if (notifReminderTime) {
        const [rh, rm] = notifReminderTime.split(':').map(Number);
        const nowMinutes = nowDate.getHours() * 60 + nowDate.getMinutes();
        const targetMinutes = rh * 60 + rm;
        if (Math.abs(nowMinutes - targetMinutes) <= 30 && hoursRemaining > 0) {
          shouldNotify = true;
        }
      }

      if (!shouldNotify) return;

      const hasRsvp = (ev.joueursPresents || []).includes(currentPlayerId) || (ev.joueursAbsents || []).includes(currentPlayerId);
      // Si notifCancelIfResponded est actif et que le joueur a répondu, on n'envoie pas
      if (notifCancelIfResponded && hasRsvp) return;

      const activeDelay = selectedDelays.length > 0 ? Math.min(...selectedDelays.filter(h => hoursRemaining <= h).concat(0)) : 0;
      const notifIdPrefix = `reminder_${ev.id}_${activeDelay}_`;
      const hasNotif = notifications.some(n => n.id.startsWith(notifIdPrefix));
      if (!hasNotif) {
        newReminders.push({
          id: `${notifIdPrefix}${Date.now()}`,
          timestamp: Date.now(),
          title: `Rappel de présence 📅`,
          message: `N'oubliez pas de cocher votre présence ou absence pour l'entraînement du ${ev.date} à ${ev.startTime} (${ev.type}).`,
          read: false,
          type: 'reminder',
          eventId: ev.id
        });
        const dedupKey = `reminder_${ev.id}_${activeDelay}_${ev.date}`;
        triggerBrowserNotification(
          `Rappel de présence 📅`, 
          `N'oubliez pas de cocher votre présence ou absence pour la séance du ${ev.date} (${ev.type}).`,
          dedupKey
        );
      }
    });

    if (newReminders.length > 0) {
      setNotifications(prev => {
        // Éviter l'ajout si un rappel du même type/événement/délai existe déjà
        const filtered = newReminders.filter(rem => {
          const remParts = rem.id.split('_');
          const remDelay = remParts[2];
          return !prev.some(p => {
            const pParts = p.id.split('_');
            return p.type === rem.type && p.eventId === rem.eventId && pParts[2] === remDelay;
          });
        });
        return [ ...filtered, ...prev ];
      });
    }
  };

  const rollbackLog = async (logId: number) => {
    try {
      const res = await fetchWithAuth(`${API_URL}/admin/logs/${logId}/rollback`, {
        method: 'POST'
      });
      if (res.ok) {
        await loadData();
      } else {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || `Erreur serveur (Code ${res.status})`);
      }
    } catch (e: any) {
      console.error("Error performing rollback", e);
      throw e;
    }
  };

  const loadData = async () => {
    try {
      const res = await fetchWithAuth(`${API_URL}/data`);
      if (res.ok) {
        const json = await res.json();
        
        // Auto-update : Si le serveur a été redéployé pendant que le client était en arrière-plan
        if (json.serverVersion) {
          const cachedVer = localStorage.getItem('presence_server_build_version');
          if (!cachedVer) {
            localStorage.setItem('presence_server_build_version', json.serverVersion);
          } else if (cachedVer !== json.serverVersion) {
            localStorage.setItem('presence_server_build_version', json.serverVersion);
            // Rechargement immédiat pour vider le cache JS/CSS et charger la nouvelle version
            window.location.reload();
            return;
          }
        }
        
        setData(prev => {
          const oldEvents = prev.events;
          const newEvents = json.data.events;
          if (oldEvents && oldEvents.length > 0) {
            const newNotifications: InAppNotification[] = [];
            newEvents.forEach((ev: any) => {
              if (ev.is_canceled === 1) {
                const wasCanceled = oldEvents.some(x => x.id === ev.id && x.is_canceled === 1);
                if (!wasCanceled) {
                  if (notifCancel) {
                    newNotifications.push({
                      id: `cancel_${ev.id}_${Date.now()}`,
                      timestamp: Date.now(),
                      title: `Séance annulée ❌`,
                      message: `La séance du ${ev.date} de ${ev.startTime} à ${ev.endTime} (${ev.type}) a été annulée.`,
                      read: false,
                      type: 'cancel',
                      eventId: ev.id
                    });
                    triggerBrowserNotification(
                      `Séance annulée ❌`, 
                      `La séance du ${ev.date} (${ev.type}) a été annulée.`,
                      `cancel_${ev.id}_${ev.date}`
                    );
                  }
                }
              }
            });
            if (newNotifications.length > 0) {
              setNotifications(prevNotifs => {
                const filtered = newNotifications.filter(rem => !prevNotifs.some(p => p.type === rem.type && p.eventId === rem.eventId));
                return [ ...filtered, ...prevNotifs ];
              });
            }
          }
          return json.data;
        });

        setTrash(json.trash);

        if (user?.playerId) {
          checkRsvpReminders(json.data.events, user.playerId);
        }
      }
    } catch (e) {
      console.error("Error loading data from server", e);
    }
  };

  useEffect(() => {
    loadData();
    
    let eventSource: EventSource | null = null;

    const connectSSE = () => {
      if (eventSource) eventSource.close();
      const sseUrl = `${API_URL}/stream${token ? `?token=${encodeURIComponent(token)}` : ''}`;
      eventSource = new EventSource(sseUrl);
      
      eventSource.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data);
          if (payload.type === 'ONLINE_USERS') {
            if (typeof payload.count === 'number') setOnlineCount(Math.max(1, payload.count));
            if (Array.isArray(payload.users)) setOnlineUsers(payload.users);
            if (typeof payload.anonymousCount === 'number') setAnonymousOnlineCount(payload.anonymousCount);
          } else if (payload.type === 'DATA_UPDATED') {
            if (token) {
              loadData();
            }
          }
        } catch (e) {
          console.error("Error parsing SSE data", e);
        }
      };

      eventSource.onerror = (error) => {
        console.error("SSE error", error);
      };
    };

    connectSSE();

    // Gestion propre de l'état de visibilité pour libérer la connexion quand l'écran est éteint ou l'onglet en arrière-plan
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        connectSSE();
        loadData();
      } else {
        if (eventSource) {
          eventSource.close();
          eventSource = null;
        }
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (eventSource) {
        eventSource.close();
      }
    };
  }, [token, user]);

  const addEvent = (event: EventData) => {
    setData(prev => ({ ...prev, events: [...prev.events, event] }));
    fetchWithAuth(`${API_URL}/events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(event)
    }).catch(e => console.error("Error adding event", e));
  };

  const updateRsvp = (eventId: string, playerId: string, status: 'present' | 'absent' | 'not_playing' | 'unknown', retard?: number, departAnticipe?: string) => {
    setData(prev => {
      return {
        ...prev,
        events: prev.events.map(e => {
          if (e.id === eventId) {
            let newPresents = (e.joueursPresents || []).filter(id => id !== playerId);
            let newAbsents = (e.joueursAbsents || []).filter(id => id !== playerId);
            let newNonJoueurs = (e.joueursNonJoueurs || []).filter(id => id !== playerId);
            let newRetards = { ...(e.retard || {}) };
            let newDeparts = { ...(e.departAnticipe || {}) };

            if (status === 'present') newPresents.push(playerId);
            else if (status === 'absent') newAbsents.push(playerId);
            else if (status === 'not_playing') newNonJoueurs.push(playerId);

            if (status === 'unknown') {
              delete newRetards[playerId];
              delete newDeparts[playerId];
            } else {
              if (retard !== undefined) {
                if (retard > 0) newRetards[playerId] = retard;
                else delete newRetards[playerId];
              }
              if (departAnticipe !== undefined) {
                if (departAnticipe && departAnticipe.trim() !== '') newDeparts[playerId] = departAnticipe;
                else delete newDeparts[playerId];
              }
            }

            return {
              ...e,
              joueursPresents: newPresents,
              joueursAbsents: newAbsents,
              joueursNonJoueurs: newNonJoueurs,
              retard: newRetards,
              departAnticipe: newDeparts
            };
          }
          return e;
        })
      };
    });

    fetchWithAuth(`${API_URL}/events/${eventId}/rsvp`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playerId, status, retard, departAnticipe })
    }).catch(e => console.error("Error updating RSVP", e));
  };

  const updateRsvpBatch = (eventIds: string[], playerId: string, status: 'present' | 'absent' | 'not_playing' | 'unknown') => {
    if (!eventIds.length || !playerId) return;
    const eventIdSet = new Set(eventIds);
    setData(prev => ({
      ...prev,
      events: prev.events.map(e => {
        if (eventIdSet.has(e.id)) {
          let newPresents = (e.joueursPresents || []).filter(id => id !== playerId);
          let newAbsents = (e.joueursAbsents || []).filter(id => id !== playerId);
          let newNonJoueurs = (e.joueursNonJoueurs || []).filter(id => id !== playerId);
          let newRetards = { ...(e.retard || {}) };
          let newDeparts = { ...(e.departAnticipe || {}) };

          if (status === 'present') newPresents.push(playerId);
          else if (status === 'absent') newAbsents.push(playerId);
          else if (status === 'not_playing') newNonJoueurs.push(playerId);

          if (status === 'unknown') {
            delete newRetards[playerId];
            delete newDeparts[playerId];
          }

          return {
            ...e,
            joueursPresents: newPresents,
            joueursAbsents: newAbsents,
            joueursNonJoueurs: newNonJoueurs,
            retard: newRetards,
            departAnticipe: newDeparts
          };
        }
        return e;
      })
    }));

    Promise.all(
      eventIds.map(id =>
        fetchWithAuth(`${API_URL}/events/${id}/rsvp`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ playerId, status })
        }).catch(err => console.error(`Error updating batch RSVP for event ${id}:`, err))
      )
    );
  };

  const updateEvent = (updatedEvent: EventData, updateSeries?: boolean) => {
    setData(prev => {
      if (updateSeries && updatedEvent.seriesId) {
        return {
          ...prev,
          events: prev.events.map(e => e.seriesId === updatedEvent.seriesId ? {
            ...e,
            startTime: updatedEvent.startTime,
            endTime: updatedEvent.endTime,
            type: updatedEvent.type,
            description: updatedEvent.description,
            categorie: updatedEvent.categorie,
            lieu: updatedEvent.lieu,
            lieuLink: updatedEvent.lieuLink,
            id_equipe_convié: updatedEvent.id_equipe_convié,
            scope: updatedEvent.scope,
            team_id: updatedEvent.team_id,
            visibilityType: updatedEvent.visibilityType,
            visibilityUserIds: updatedEvent.visibilityUserIds,
            effortDuration: updatedEvent.effortDuration,
            allowTeamGeneration: updatedEvent.allowTeamGeneration
          } : e)
        };
      }
      return {
        ...prev,
        events: prev.events.map(e => e.id === updatedEvent.id ? updatedEvent : e)
      };
    });

    pendingUpdates.current[updatedEvent.id] = { event: updatedEvent, updateSeries };

    if (updateTimeouts.current[updatedEvent.id]) {
      clearTimeout(updateTimeouts.current[updatedEvent.id]);
    }

    updateTimeouts.current[updatedEvent.id] = setTimeout(() => {
      const payload = pendingUpdates.current[updatedEvent.id];
      if (!payload) return;

      const url = `${API_URL}/events/${updatedEvent.id}${payload.updateSeries ? '?updateSeries=true' : ''}`;
      fetchWithAuth(url, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload.event)
      }).catch(e => console.error("Error updating event", e));

      delete pendingUpdates.current[updatedEvent.id];
      delete updateTimeouts.current[updatedEvent.id];
    }, 1000);
  };

  const deleteEvent = (id: string) => {
    const eventToDelete = data.events.find(e => e.id === id);
    if (eventToDelete) {
      setTrash(prev => ({ ...prev, events: [...prev.events, eventToDelete] }));
      setData(prev => ({ ...prev, events: prev.events.filter(e => e.id !== id) }));
      fetchWithAuth(`${API_URL}/events/${id}`, {
        method: 'DELETE'
      }).catch(e => console.error("Error deleting event", e));
    }
  };

  const addPlayer = (player: Omit<PlayerData, 'id'>) => {
    const generatedId = generatePlayerId(data.players);
    const newPlayer: PlayerData = {
      ...player,
      id: generatedId,
      teams: Array.from(new Set((player.teams || []).map(t => String(t).trim())))
    };

    setData(prev => {
      const newPlayers = [...prev.players, newPlayer];
      const newTeams = prev.teams.map(team => {
        const hasTeam = newPlayer.teams.includes(team.name);
        const playerIds = Array.from(new Set((team.players || []).map(pid => String(pid).trim())));
        if (hasTeam) {
          if (!playerIds.includes(newPlayer.id)) playerIds.push(newPlayer.id);
        }
        return { ...team, players: playerIds };
      });
      return { ...prev, players: newPlayers, teams: newTeams };
    });

    fetchWithAuth(`${API_URL}/players`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newPlayer)
    }).catch(e => console.error("Error adding player", e));

    return generatedId;
  };

  const updatePlayer = (updatedPlayer: PlayerData) => {
    const cleanPlayer: PlayerData = {
      ...updatedPlayer,
      teams: Array.from(new Set((updatedPlayer.teams || []).map(t => String(t).trim())))
    };
    setData(prev => {
      const newPlayers = prev.players.map(p => p.id === cleanPlayer.id ? cleanPlayer : p);
      const newTeams = prev.teams.map(team => {
        const hasTeam = cleanPlayer.teams.includes(team.name);
        let playerIds = Array.from(new Set((team.players || []).map(pid => String(pid).trim())));
        if (hasTeam) {
          if (!playerIds.includes(cleanPlayer.id)) playerIds.push(cleanPlayer.id);
        } else {
          playerIds = playerIds.filter(pid => pid !== cleanPlayer.id);
        }
        return { ...team, players: playerIds };
      });
      return { ...prev, players: newPlayers, teams: newTeams };
    });

    fetchWithAuth(`${API_URL}/players/${cleanPlayer.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cleanPlayer)
    }).catch(e => console.error("Error updating player", e));
  };

  const deletePlayer = (id: string) => {
    const playerToDelete = data.players.find(p => p.id === id);
    if (playerToDelete) {
      setTrash(prev => ({ ...prev, players: [...prev.players, playerToDelete] }));
      setData(prev => {
        const newPlayers = prev.players.filter(p => p.id !== id);
        const newTeams = prev.teams.map(team => ({
          ...team,
          players: Array.from(new Set((team.players || []).filter(pid => pid !== id))),
          coaches: Array.from(new Set((team.coaches || []).filter(cid => cid !== id)))
        }));
        return { ...prev, players: newPlayers, teams: newTeams };
      });

      fetchWithAuth(`${API_URL}/players/${id}`, {
        method: 'DELETE'
      }).catch(e => console.error("Error deleting player", e));
    }
  };

  const addTeam = (team: TeamData) => {
    const cleanTeam: TeamData = {
      ...team,
      players: Array.from(new Set((team.players || []).map(pid => String(pid).trim()))),
      coaches: Array.from(new Set((team.coaches || []).map(cid => String(cid).trim())))
    };
    setData(prev => {
      const newTeams = [...prev.teams, cleanTeam];
      const newPlayers = prev.players.map(player => {
        const hasPlayer = cleanTeam.players.includes(player.id);
        const playerTeams = Array.from(new Set((player.teams || []).map(t => String(t).trim())));
        if (hasPlayer) {
          if (!playerTeams.includes(cleanTeam.name)) playerTeams.push(cleanTeam.name);
        }
        return { ...player, teams: playerTeams };
      });
      return { ...prev, teams: newTeams, players: newPlayers };
    });

    fetchWithAuth(`${API_URL}/teams`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cleanTeam)
    }).catch(e => console.error("Error adding team", e));
  };

  const updateTeam = (updatedTeam: TeamData) => {
    const cleanTeam: TeamData = {
      ...updatedTeam,
      players: Array.from(new Set((updatedTeam.players || []).map(pid => String(pid).trim()))),
      coaches: Array.from(new Set((updatedTeam.coaches || []).map(cid => String(cid).trim())))
    };
    setData(prev => {
      const originalTeam = prev.teams.find(t => t.id_equipe === cleanTeam.id_equipe);
      const originalName = originalTeam ? originalTeam.name : '';
      
      const newTeams = prev.teams.map(t => t.id_equipe === cleanTeam.id_equipe ? cleanTeam : t);
      const newPlayers = prev.players.map(player => {
        const hasPlayer = cleanTeam.players.includes(player.id);
        let playerTeams = Array.from(new Set((player.teams || []).map(t => String(t).trim())));
        playerTeams = playerTeams.filter(name => name !== originalName && name !== cleanTeam.name);
        if (hasPlayer) {
          playerTeams.push(cleanTeam.name);
        }
        return { ...player, teams: playerTeams };
      });
      return { ...prev, teams: newTeams, players: newPlayers };
    });

    pendingTeamUpdates.current[cleanTeam.id_equipe] = cleanTeam;

    if (teamUpdateTimeouts.current[cleanTeam.id_equipe]) {
      clearTimeout(teamUpdateTimeouts.current[cleanTeam.id_equipe]);
    }

    teamUpdateTimeouts.current[cleanTeam.id_equipe] = setTimeout(() => {
      const payload = pendingTeamUpdates.current[cleanTeam.id_equipe];
      if (!payload) return;

      fetchWithAuth(`${API_URL}/teams/${payload.id_equipe}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      }).catch(e => console.error("Error updating team", e));

      delete pendingTeamUpdates.current[payload.id_equipe];
      delete teamUpdateTimeouts.current[payload.id_equipe];
    }, 1000);
  };

  const deleteTeam = (id: string) => {
    const teamToDelete = data.teams.find(t => t.id_equipe === id);
    if (teamToDelete) {
      setTrash(prev => ({ ...prev, teams: [...prev.teams, teamToDelete] }));
      setData(prev => {
        const newTeams = prev.teams.filter(t => t.id_equipe !== id);
        const newPlayers = prev.players.map(player => ({
          ...player,
          teams: (player.teams || []).filter(name => name !== teamToDelete.name)
        }));
        return { ...prev, teams: newTeams, players: newPlayers };
      });

      fetchWithAuth(`${API_URL}/teams/${id}`, {
        method: 'DELETE'
      }).catch(e => console.error("Error deleting team", e));
    }
  };

  const addMatch = (match: MatchData) => {
    setData(prev => {
      const newMatchs = [...prev.matchs, match];
      const newEvents = prev.events.map(ev => {
        if (ev.id === match.event_id) {
          const originalMatchs = newMatchs.filter(m => m.event_id === ev.id);
          const durationSum = originalMatchs.reduce((sum, m) => sum + (m.halfTimeDuration * 2) + m.pauseDuration, 0);
          return {
            ...ev,
            matchs: Array.from(new Set([...(ev.matchs || []), match.id])),
            nb_matchs: originalMatchs.length,
            matchsDurationSum: durationSum
          };
        }
        return ev;
      });
      return { ...prev, matchs: newMatchs, events: newEvents };
    });

    fetchWithAuth(`${API_URL}/matchs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(match)
    }).catch(e => console.error("Error adding match", e));
  };

  const updateMatch = (updatedMatch: MatchData) => {
    setData(prev => {
      const newMatchs = prev.matchs.map(m => m.id === updatedMatch.id ? updatedMatch : m);
      const newEvents = prev.events.map(ev => {
        if (ev.id === updatedMatch.event_id) {
          const originalMatchs = newMatchs.filter(m => m.event_id === ev.id);
          const durationSum = originalMatchs.reduce((sum, m) => sum + (m.halfTimeDuration * 2) + m.pauseDuration, 0);
          return {
            ...ev,
            nb_matchs: originalMatchs.length,
            matchsDurationSum: durationSum
          };
        }
        return ev;
      });
      return { ...prev, matchs: newMatchs, events: newEvents };
    });

    fetchWithAuth(`${API_URL}/matchs/${updatedMatch.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updatedMatch)
    }).catch(e => console.error("Error updating match", e));
  };

  const deleteMatch = (id: string) => {
    const matchToDelete = data.matchs.find(m => m.id === id);
    if (matchToDelete) {
      setTrash(prev => ({ ...prev, matchs: [...(prev.matchs || []), matchToDelete] }));
      setData(prev => {
        const newMatchs = prev.matchs.filter(m => m.id !== id);
        const newEvents = prev.events.map(ev => {
          if (ev.id === matchToDelete.event_id) {
            const originalMatchs = newMatchs.filter(m => m.event_id === ev.id);
            const durationSum = originalMatchs.reduce((sum, m) => sum + (m.halfTimeDuration * 2) + m.pauseDuration, 0);
            return {
              ...ev,
              matchs: (ev.matchs || []).filter(mid => mid !== id),
              nb_matchs: originalMatchs.length,
              matchsDurationSum: durationSum
            };
          }
          return ev;
        });
        return { ...prev, matchs: newMatchs, events: newEvents };
      });

      fetchWithAuth(`${API_URL}/matchs/${id}`, {
        method: 'DELETE'
      }).catch(e => console.error("Error deleting match", e));
    }
  };

  const restoreEvent = (id: string) => {
    const eventToRestore = trash.events.find(e => e.id === id);
    if (eventToRestore) {
      setData(prev => ({ ...prev, events: [...prev.events, eventToRestore] }));
      setTrash(prev => ({ ...prev, events: prev.events.filter(e => e.id !== id) }));
      fetchWithAuth(`${API_URL}/events/${id}/restore`, {
        method: 'POST'
      }).catch(e => console.error("Error restoring event", e));
    }
  };

  const restorePlayer = (id: string) => {
    const playerToRestore = trash.players.find(p => p.id === id);
    if (playerToRestore) {
      setData(prev => ({ ...prev, players: [...prev.players, playerToRestore] }));
      setTrash(prev => ({ ...prev, players: prev.players.filter(p => p.id !== id) }));
      fetchWithAuth(`${API_URL}/players/${id}/restore`, {
        method: 'POST'
      }).catch(e => console.error("Error restoring player", e));
    }
  };

  const restoreTeam = (id: string) => {
    const teamToRestore = trash.teams.find(t => t.id_equipe === id);
    if (teamToRestore) {
      setData(prev => ({ ...prev, teams: [...prev.teams, teamToRestore] }));
      setTrash(prev => ({ ...prev, teams: prev.teams.filter(t => t.id_equipe !== id) }));
      fetchWithAuth(`${API_URL}/teams/${id}/restore`, {
        method: 'POST'
      }).catch(e => console.error("Error restoring team", e));
    }
  };

  const restoreMatch = (id: string) => {
    const matchToRestore = (trash.matchs || []).find(m => m.id === id);
    if (matchToRestore) {
      setData(prev => {
        const newMatchs = [...prev.matchs, matchToRestore];
        const newEvents = prev.events.map(ev => {
          if (ev.id === matchToRestore.event_id) {
            const originalMatchs = newMatchs.filter(m => m.event_id === ev.id);
            const durationSum = originalMatchs.reduce((sum, m) => sum + (m.halfTimeDuration * 2) + m.pauseDuration, 0);
            return {
              ...ev,
              matchs: [...(ev.matchs || []), id],
              nb_matchs: originalMatchs.length,
              matchsDurationSum: durationSum
            };
          }
          return ev;
        });
        return { ...prev, matchs: newMatchs, events: newEvents };
      });
      setTrash(prev => ({ ...prev, matchs: (prev.matchs || []).filter(m => m.id !== id) }));
      fetchWithAuth(`${API_URL}/matchs/${id}/restore`, {
        method: 'POST'
      }).catch(e => console.error("Error restoring match", e));
    }
  };

  const restoreAll = () => {
    setData(prev => ({
      ...prev,
      events: [...prev.events, ...trash.events],
      players: [...prev.players, ...trash.players],
      teams: [...prev.teams, ...trash.teams],
      matchs: [...prev.matchs, ...(trash.matchs || [])]
    }));
    setTrash(defaultTrash);

    fetchWithAuth(`${API_URL}/trash/restore-all`, {
      method: 'POST'
    }).catch(e => console.error("Error restoring all", e));
  };

  const clearTrash = () => {
    setTrash(defaultTrash);
    fetchWithAuth(`${API_URL}/trash/clear`, {
      method: 'POST'
    }).catch(e => console.error("Error clearing trash", e));
  };

  const deleteAllData = () => {
    setData(defaultData);
    setTrash(defaultTrash);
    fetchWithAuth(`${API_URL}/data/delete-all`, {
      method: 'POST'
    }).catch(e => console.error("Error deleting all data", e));
  };

  const importData = async (importedData: any, mode: 'merge' | 'replace') => {
    const cleanPlayers = (playersList: any[]): PlayerData[] => {
      if (!Array.isArray(playersList)) return [];
      return playersList.map((p) => {
        return {
          id: String(p.id || '').trim(),
          firstName: p.firstName || p.name || p.nom || '',
          lastName: p.lastName || '',
          dob: p.dob || p.birth || p.naissance || '',
          phone: p.phone || p.tel || '',
          email: p.email || '',
          teams: Array.isArray(p.teams) ? p.teams : (Array.isArray(p.equipes) ? p.equipes : []),
          arbitre: p.arbitre || '0',
          bonnet: p.bonnet || p.bonnetNumber || p.numeroBonnet || undefined
        };
      });
    };

    const cleanTeams = (teamsList: any[]): TeamData[] => {
      if (!Array.isArray(teamsList)) return [];
      return teamsList.map(t => {
        const id_equipe = t.id_equipe || t.id || t.name || '';
        return {
          id_equipe,
          name: t.name || '',
          players: Array.isArray(t.players) ? t.players : [],
          coaches: Array.isArray(t.coaches) ? t.coaches : [],
          stats2d: t.stats2d || undefined
        };
      });
    };

    const cleanEvents = (eventsList: any[]): EventData[] => {
      if (!Array.isArray(eventsList)) return [];
      return eventsList.map(e => ({
        id: e.id || 'ev_' + Date.now() + '_' + Math.floor(Math.random() * 100000),
        date: e.date || '',
        dateEnd: e.dateEnd || undefined,
        startTime: e.startTime || '',
        endTime: e.endTime || '',
        type: e.type || e.description || '',
        lieu: e.lieu || e.location || '',
        lieuLink: e.lieuLink || e.lieu_link || undefined,
        id_equipe_convié: e.id_equipe_convié || e.equipes?.[0] || undefined,
        recurrence: e.recurrence || 'none',
        recurrenceCount: e.recurrenceCount || undefined,
        recurrenceEndDate: e.recurrenceEndDate || undefined,
        joueursPresents: Array.isArray(e.joueursPresents) ? e.joueursPresents : [],
        equipesPresents: Array.isArray(e.equipesPresents) ? e.equipesPresents : [],
        commentaire: e.commentaire || e.comment || '',
        videoLink: e.videoLink || e.video_link || undefined,
        retard: e.retard && typeof e.retard === 'object' ? e.retard : undefined,
        nb_matchs: e.nb_matchs || e.nbMatchs || undefined,
        matchs: Array.isArray(e.matchs) ? e.matchs : [],
        matchsDurationSum: e.matchsDurationSum || undefined,
        allowTeamGeneration: e.allowTeamGeneration !== undefined ? Boolean(e.allowTeamGeneration) : (e.allow_team_generation !== undefined ? e.allow_team_generation !== 0 : true)
      }));
    };

    const cleanMatchs = (matchsList: any[]): MatchData[] => {
      if (!Array.isArray(matchsList)) return [];
      return matchsList.map(m => ({
        id: m.id || 'm_' + Math.random(),
        event_id: m.event_id || m.eventId || '',
        team_id: m.team_id || m.teamId || '',
        opponent: m.opponent || '',
        score: m.score && typeof m.score === 'object' ? {
          us: Number(m.score.us || 0),
          opponent: Number(m.score.opponent || 0)
        } : { us: 0, opponent: 0 },
        halfTimeDuration: Number(m.halfTimeDuration || 15),
        pauseDuration: Number(m.pauseDuration || 5),
        penalties: Array.isArray(m.penalties) ? m.penalties : []
      }));
    };

    let importedPlayers = cleanPlayers(importedData.players);
    let importedTeams = cleanTeams(importedData.teams);
    const importedEvents = cleanEvents(importedData.events);
    const importedMatchs = cleanMatchs(importedData.matchs);

    let trashPlayers: PlayerData[] = [];
    let trashTeams: TeamData[] = [];
    let trashEvents: EventData[] = [];
    let trashMatchs: MatchData[] = [];
    if (importedData.trash) {
      trashPlayers = cleanPlayers(importedData.trash.players);
      trashTeams = cleanTeams(importedData.trash.teams);
      trashEvents = cleanEvents(importedData.trash.events);
      trashMatchs = cleanMatchs(importedData.trash.matchs);
    }

    const sanitizedImported = sanitizePlayersAndTeams(importedPlayers, importedTeams);
    importedPlayers = sanitizedImported.players;
    importedTeams = sanitizedImported.teams;

    try {
      const res = await fetchWithAuth(`${API_URL}/import`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          data: {
            players: importedPlayers,
            teams: importedTeams,
            events: importedEvents,
            matchs: importedMatchs,
            users: importedData.users || []
          },
          trash: {
            players: trashPlayers,
            teams: trashTeams,
            events: trashEvents,
            matchs: trashMatchs
          },
          mode
        })
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || `Erreur serveur (Code ${res.status})`);
      }

      if (mode === 'replace') {
        setData({
          events: importedEvents,
          players: importedPlayers,
          teams: importedTeams,
          matchs: importedMatchs
        });
        setTrash({
          events: trashEvents,
          players: trashPlayers,
          teams: trashTeams,
          matchs: trashMatchs
        });
      } else {
        setData(prev => {
          const mergedPlayers = [...prev.players];
          importedPlayers.forEach(p => {
            if (!mergedPlayers.some(x => x.id === p.id)) mergedPlayers.push(p);
          });

          const mergedTeams = [...prev.teams];
          importedTeams.forEach(t => {
            if (!mergedTeams.some(x => x.id_equipe === t.id_equipe)) {
              mergedTeams.push(t);
            } else {
              const existingTeam = mergedTeams.find(x => x.id_equipe === t.id_equipe);
              if (existingTeam) {
                existingTeam.players = Array.from(new Set([...(existingTeam.players || []), ...(t.players || [])]));
                existingTeam.coaches = Array.from(new Set([...(existingTeam.coaches || []), ...(t.coaches || [])]));
              }
            }
          });

          const sanitizedMerged = sanitizePlayersAndTeams(mergedPlayers, mergedTeams);

          const newEvents = [...prev.events];
          importedEvents.forEach(e => {
            if (!newEvents.some(x => x.id === e.id)) newEvents.push(e);
          });

          const newMatchs = [...prev.matchs];
          importedMatchs.forEach(m => {
            if (!newMatchs.some(x => x.id === m.id)) newMatchs.push(m);
          });

          return {
            events: newEvents,
            players: sanitizedMerged.players,
            teams: sanitizedMerged.teams,
            matchs: newMatchs
          };
        });
      }
    } catch (e: any) {
      console.error("Error importing data via API", e);
      throw e;
    }
  };

  return (
    <DataContext.Provider value={{
      data,
      trash,
      addEvent,
      updateEvent,
      deleteEvent,
      addPlayer,
      updatePlayer,
      deletePlayer,
      addTeam,
      updateTeam,
      deleteTeam,
      addMatch,
      updateMatch,
      deleteMatch,
      updateRsvp,
      updateRsvpBatch,
      importData,
      restoreEvent,
      restorePlayer,
      restoreTeam,
      restoreMatch,
      restoreAll,
      clearTrash,
      deleteAllData,
      notifications,
      markNotificationAsRead,
      clearNotifications,
      rollbackLog,
      notifBrowser,
      notifReminderHours,
      notifCancel,
      notifReminder,
      notifReminderTime,
      notifCancelIfResponded,
      notifVideo,
      updateNotificationSettings,
      onlineCount,
      onlineUsers,
      anonymousOnlineCount,
      activeSpace,
      setActiveSpace,
      timelineDisplayPrefs,
      setTimelineDisplayPrefs,
      resetTimelineDisplayPrefs,
      reloadData: loadData,
      createClub: async (payload) => {
        const res = await fetchWithAuth(`${API_URL}/clubs`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || 'Erreur création club');
        await loadData();
        return json;
      },
      addClubMember: async (clubId, payload) => {
        const res = await fetchWithAuth(`${API_URL}/clubs/${clubId}/members`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || 'Erreur ajout membre');
        await loadData();
      },
      removeClubMember: async (clubId, playerId) => {
        const res = await fetchWithAuth(`${API_URL}/clubs/${clubId}/members/${playerId}`, {
          method: 'DELETE'
        });
        if (!res.ok) {
          const json = await res.json().catch(() => ({}));
          throw new Error(json.error || 'Erreur suppression membre');
        }
        await loadData();
      },
      createAccessRequest: async (payload) => {
        const res = await fetchWithAuth(`${API_URL}/access-requests`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || "Erreur demande d'accès");
        await loadData();
      },
      reviewAccessRequest: async (requestId, status) => {
        const res = await fetchWithAuth(`${API_URL}/access-requests/${requestId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status })
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || 'Erreur traitement demande');
        await loadData();
      },
      createGroup: async (payload) => {
        const res = await fetchWithAuth(`${API_URL}/groups`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || 'Erreur création groupe');
        await loadData();
        return json;
      },
      updateGroup: async (groupId, payload) => {
        const res = await fetchWithAuth(`${API_URL}/groups/${groupId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || 'Erreur mise à jour groupe');
        await loadData();
      },
      deleteGroup: async (groupId) => {
        const res = await fetchWithAuth(`${API_URL}/groups/${groupId}`, {
          method: 'DELETE'
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || 'Erreur suppression groupe');
        await loadData();
      },
      updateGroupSharing: async (groupId, payload) => {
        const res = await fetchWithAuth(`${API_URL}/groups/${groupId}/sharing`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || 'Erreur mise à jour partage');
        await loadData();
      }
    }}>
      {children}
    </DataContext.Provider>
  );
};

export const useData = () => {
  const context = useContext(DataContext);
  if (context === undefined) {
    throw new Error('useData must be used within a DataProvider');
  }
  return context;
};
