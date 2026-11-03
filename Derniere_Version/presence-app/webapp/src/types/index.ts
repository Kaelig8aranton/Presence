export interface MatchData {
  id: string;
  event_id: string;
  team_id: string;
  opponent: string;
  score: {
    us: number;
    opponent: number;
  };
  halfTimeDuration: number;
  pauseDuration: number;
  penalties: Array<{
    playerId: string;
    penalty: '1' | '2' | '5' | 'def';
  }>;
  is_deleted?: number;
}

export interface PlayerData {
  id: string; // Numéro unique à 3 chiffres (ex: "001")
  firstName: string;
  lastName?: string;
  dob?: string;
  phone?: string;
  email?: string | string[];
  teams: string[]; // Noms/Identifiants des équipes du joueur
  arbitre: '0' | 'AN1' | 'AN2' | 'AN3';
  bonnet?: string; // Numéro de bonnet (ex: "7")
  level?: string; // Niveau indicatif (1M, 2M, 3, 4, 1F, Junior, Cadet) pour les joueurs sans équipe / invités
  note?: number; // Note de niveau sur 20, alimentée par l'import Excel (Paramètres > Importer les notes)
  postes_competition?: string[];
  postes_competition_par_equipe?: Record<string, string>;
  postes_souhaites?: string[];
}

export interface TeamData {
  id_equipe: string;
  name: string;
  players: string[]; // Liste des IDs (3 chiffres) des joueurs membres
  coaches: string[]; // Liste des IDs (3 chiffres) des coachs
  stats2d?: number[][]; // [[sport_semaine, sport_mois, sport_saison], [perso_semaine, perso_mois, perso_saison]]
}

export interface EventData {
  id: string;
  date: string;
  dateEnd?: string;
  startTime: string;
  endTime: string;
  type: string; // sous l'eau, séance vidéo, Course, renfo, stage Fr, Tournois, championnat
  description?: string; // optionnel, pour rétrocompatibilité
  categorie?: string; // optionnel, pour rétrocompatibilité / niveau de championnat
  lieu?: string;
  lieuLink?: string; // Lien de localisation (ex: Google Maps)
  id_equipe_convié?: string; // ID de l'équipe conviée
  equipes?: string[]; // optionnel, pour rétrocompatibilité
  recurrence: string;
  recurrenceCount?: string;
  recurrenceEndDate?: string;
  joueursPresents?: string[]; // Liste des noms de joueurs présents
  equipesPresents?: string[]; // Liste des noms d'équipes présentes
  commentaire?: string;
  videoLink?: string;
  videoCategory?: 'competition' | 'training';
  videoVisibilityType?: 'club' | 'team' | 'manual';
  videoTeamId?: string;
  videoUserIds?: string[];
  retard?: Record<string, number>; // Matrice/Dictionnaire : ID joueur -> minutes de retard
  departAnticipe?: Record<string, string>; // Matrice/Dictionnaire : ID joueur -> heure de départ (HH:MM)
  allowTeamGeneration?: boolean;
  scope?: string; // club ou team
  team_id?: string; // ID de l'équipe si scope === 'team'
  is_canceled?: number; // 0 ou 1
  joueursAbsents?: string[]; // Liste des noms/IDs de joueurs absents
  joueursNonJoueurs?: string[]; // Liste des IDs de joueurs présents mais qui ne jouent pas
  guestPlayers?: { id: string; name: string; level: string; note?: number; postes_souhaites?: string[] }[]; // Joueurs invités pour cet événement (note = éphémère, propre à l'événement)
  
  // Champs additionnels pour championnat ou tournois :
  nb_matchs?: number;
  matchs?: string[]; // Liste des IDs de matchs
  matchsDurationSum?: number; // Somme des durées de match en minutes
  trainingTeams?: (string | { id: string; position: string })[][]; // Équipes d'entraînement générées : tableau de groupes, chaque groupe étant un tableau d'IDs joueurs ou objets {id, position}
  creatorId?: string;
  visibilityType?: 'club' | 'team' | 'coaches' | 'me' | 'manual';
  visibilityUserIds?: string[];
  seriesId?: string;
  effortDuration?: number; // Temps de sport en minutes (null = duration totale)
  teams_locked?: number; // 1 = verrouillé, 0 = modifiable
  // Snapshot de l'équipe de chaque joueur au moment où il a été marqué présent.
  // Permet de conserver l'historique (ex: un Cadet devenu Junior reste affiché en
  // Cadet dans les anciens événements).
  playerTeamSnapshot?: Record<string, string>; // player ID → team ID
}

export interface AppData {
  events: EventData[];
  players: PlayerData[];
  teams: TeamData[];
  matchs: MatchData[];
}

export interface User {
  id: string;
  username: string;
  role: 'admin' | 'player';
  playerId?: string;
  first_name?: string;
  last_name?: string;
  // Super-admin (Kaëlig) : seul rôle à voir/modifier les mots de passe des AUTRES
  // comptes admin. Les admins ordinaires voient/modifient seulement ceux des joueurs.
  isSuperAdmin?: boolean;
  // Vrai si un mot de passe temporaire vient d'être généré par un admin (réinitialisation)
  // et n'a pas encore été changé par l'utilisateur (finding sécurité #3).
  mustChangePassword?: boolean;
  // Vrai si l'utilisateur a défini un mot de passe respectant la nouvelle politique de sécurité
  passwordCompliant?: boolean;
}

export interface AuditLog {
  id: number;
  timestamp: string;
  user_id?: string;
  username: string;
  action: 'CREATE' | 'UPDATE' | 'DELETE' | 'RESTORE' | 'IMPORT' | 'RESTORE_ALL_TRASH' | 'CLEAR_TRASH' | 'DELETE_ALL_DATA' | 'ROLLBACK';
  entity_type: string;
  entity_id: string;
  old_value?: string;
  new_value?: string;
}

export interface InAppNotification {
  id: string;
  timestamp: number;
  title: string;
  message: string;
  read: boolean;
  type: 'cancel' | 'reminder';
  eventId?: string;
}


