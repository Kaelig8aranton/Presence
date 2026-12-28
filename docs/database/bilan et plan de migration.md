# Présence : bilan de la base de données et dossier détaillé des tables

*Document de référence pour la migration de la base de l'application Présence (club HSCL de hockey subaquatique). Il fait deux choses : dresser le bilan de ce qui existe aujourd'hui (partie 1) et servir de porte d'entrée vers une documentation détaillée table par table (partie 4), avec pour chaque table ce qu'elle devient et pourquoi le choix est pérenne.*

*Les données citées proviennent du profilage d'une base anonymisée (décembre 2026) : les valeurs illustrent des structures, jamais des identités.*

---

## 1. Bilan : état actuel

### 1.1 Vue d'ensemble

16 tables, environ 38 000 lignes, dont la moitié dans une unique table technique (`connection_metrics`). Quatre domaines : adhésion/équipes, agenda, présence, suivi d'entraînement. Aucune violation de clé étrangère détectée : les liens déclarés sont sains. La dette est ailleurs : colonnes mortes, JSON relationnel, identifiants hétérogènes, deux tables complètement vides.

| Table | Lignes | Rôle | Devenir |
|---|---:|---|---|
| `players` | 83 | Membres et attributs sportifs | Refactorée |
| `teams` | 8 | Équipes | Refactorée |
| `player_teams` | 86 | Affectation joueur/équipe | Conservée, FK retypées |
| `team_coaches` | 12 | Coachs des équipes | Conservée, FK retypées |
| `users` | 86 | Comptes et notifications | Refactorée (notifications extraites) |
| `login_tokens` | 114 | Jetons de connexion magique | Sécurisée (hash) |
| `push_subscriptions` | 25 | Abonnements web push | Conservée |
| `events` | 607 | Agenda | Refactorée en profondeur |
| `event_attendees` | 4 687 | Présences et retards | Conservée (→ `attendance`) |
| `matches` | **0** | Matchs officiels | **Supprimée** |
| `match_penalties` | **0** | Punitions | **Supprimée** |
| `training_matches` | 1 | Matchs d'entraînement | Fusionnée (→ `training_sides`) |
| `training_positions_history` | 294 | Historique de positions | Conservée, FK déclarées |
| `training_notebook_entries` | 191 | Carnet d'entraînement | Conservée (→ `training_log`) |
| `team_face_orders` | 1 | Ordre d'affichage des visages | **Supprimée** (côté client) |
| `audit_logs` | 3 582 | Journal d'audit | **Sortie de base** (logs applicatifs) |
| `connection_metrics` | 26 291 | Métriques de connexion | **Supprimée** (logs applicatifs) |
| `settings` | 1 | Clé VAPID | Conservée (KV) |

### 1.2 L'anomalie structurante : les identifiants

Trois familles d'identifiants coexistent et se mélangent dans les mêmes colonnes :

- `players.id` : séquences `"001"` à `"089"` (avec des trous).
- `teams.id_equipe` : soit des libellés métier (`1M`, `Junior`, `Cadet`), soit des IDs techniques `tm_<timestamp>_<rand>`.
- `events.id` : `ev_<ts>_<rand>` et une variante longue `ev_<ts>_<n>_<k>_u_admin_...`.
- `users.id` : `u_<ts>` et `u_<ts>_<suffixe>`.
- Les invités (`guest_<ts>`) n'existent dans aucune table.

Effets visibles dans les données : `events.id_equipe_convie` et `events.team_id` valent tantôt `Junior` tantôt `tm_...` ; `audit_logs.entity_id` mélange les trois formats. La moitié des jointures ne peut pas être garantie par une clé étrangère.

### 1.3 Constats clés par table

Le détail complet est dans le dossier (partie 4). Synthèse :

- **`events`** est la table-fourre-tout : 36 colonnes accumulées par `ALTER TABLE`, 7 colonnes à 100 % NULL (`description`, `categorie`, `nb_matchs`, `matchs_duration_sum`, `visibility_user_ids`, `video_user_ids`, `deleted_at`), des images base64 dans `commentaire` (longueur moyenne 15 700 caractères : ~11 Mo sur les 12 Mo de la base), et les équipes d'entraînement en JSON à deux formats incompatibles.
- **`players`** : `last_name` vide à 58 % (mineurs), `level` vide à 97 %, `arbitre` mélange booléen et niveau officiel, `dob` contient une date erronée en 2026, postes stockés en JSON.
- **`users`** : 5 `password_hash` vides, 8 colonnes de notification dont une à 100 % NULL, `role` + `is_super_admin` redondants.
- **RGPD** : `audit_logs.old_value`/`new_value` contiennent noms, dates de naissance et téléphones en clair, sans durée de conservation.
- **Usage réel** (ce qui guide la cible) : présence (4 687 réponses) et agenda récurrent massivement utilisés ; carnet d'entraînement vivant pour 17 joueurs ; matchs officiels, stats d'équipe et visibilité fine jamais utilisés.

### 1.4 Schéma relationnel actuel

```mermaid
erDiagram
    players ||--o{ player_teams : "appartient a"
    teams ||--o{ player_teams : "contient"
    teams ||--o{ team_coaches : "coachee par"
    players ||--o{ team_coaches : "coache"
    players ||--o{ users : "possede un compte"
    users ||--o{ login_tokens : "se connecte via"
    users ||--o{ push_subscriptions : "notifie via"
    users ||--o{ audit_logs : "agit"
    events ||--o{ event_attendees : "concerne"
    players ||--o{ event_attendees : "repond"
    events ||--o{ matches : "contient"
    teams ||--o{ matches : "affronte"
    matches ||--o{ match_penalties : "compte"
    players ||--o{ match_penalties : "encourt"
    events ||--o{ training_matches : "organise"
    events ||--o{ training_positions_history : "place"
    players ||--o{ training_notebook_entries : "remplit"
    teams ||--o{ team_face_orders : "ordonne"
    teams ||--o{ events : "conviee via id_equipe_convie ou team_id, non declare"
    players ||--o{ events : "cree via creator_id, non declare"
```

Les liaisons non déclarées (`events.team_id`, `events.creator_id`, `training_notebook_entries.*`) et toutes les relations cachées dans les JSON (`training_teams`, `guest_players`, `postes_*`, `team_a_players`) n'apparaissent pas sur ce diagramme : elles sont réelles dans les données mais invisibles pour la base.

---

## 2. Vision : jusqu'où emmener l'application

Le profilage montre ce que les membres utilisent vraiment. La cible se limite à ce que les données justifient :

1. **Rester un outil de présence et de constitution d'équipes**, pas un logiciel de gestion de club complet.
2. **Fiabiliser le socle** : identifiants unifiés, FK déclarées, types corrects. Prérequis de tout le reste.
3. **RGPD par construction** : minimisation, données perso hors logs, durées de conservation, export et suppression d'un membre.
4. **Préparer (loin) la génération d'équipes d'entraînement équilibrées par IA** : garder scores et positions des matchs d'entraînement, collectés proprement dès maintenant via les tables relationnelles (`training_sides`, `training_side_players`). C'est l'argument clé de l'éclatement du JSON : le futur jeu de données se constituera tout seul, sans effort.
5. **Rester extensible sans refonte** : multi-club, multi-langue et nouvelles features (mini-tournois d'entraînement, notation type FIFA) doivent se couler dans le schéma existant, pas l'inverse. C'est l'objet de la partie 5.
6. **Abandonner** : matchs de compétition et punitions (décision du mainteneur), stats 2D, métriques de connexion en base, visibilité par utilisateur tant qu'elle n'est pas demandée.

---

## 3. Principes d'architecture cible

- **Un ID unique par entité**, `INTEGER PRIMARY KEY` autoincrément, partout ; les identifiants lisibles (`1M`, `ev_...`) deviennent des attributs (`category`, `slug`), jamais des clés.
- **Toute relation est une table ou une FK déclarée** ; le JSON ne reste autorisé que pour du contenu libre (pièces jointes).
- **Dates en `TEXT` ISO 8601 UTC**, convention unique.
- **Énumérations en codes stables + CHECK** (`kind IN ('training','match',...)`) ; jamais de libellé traduit stocké en base.
- **Sortie de base** : métriques (logs applicatifs), images (fichiers, la base garde des références), audit (fichier externe).
- **Soft-delete unifié** : `deleted_at` (NULL = vivant), suppression du doublet `is_deleted`.
- **Rétrocompatibilité applicative** : chaque suppression de colonne/table passe d'abord par une vérification du code qui la lit.

### Schéma cible

```mermaid
erDiagram
    clubs ||--o{ teams : "possede"
    clubs ||--o{ players : "regroupe"
    players ||--o{ player_teams : "affecte"
    teams ||--o{ player_teams : "groupe"
    players ||--o{ team_coaches : "coache"
    teams ||--o{ team_coaches : "coachee"
    players ||--o{ users : "identifie"
    users ||--o{ notification_prefs : "parametre"
    users ||--o{ push_subscriptions : "abonne"
    event_series ||--o{ events : "instancie"
    events ||--o{ event_invitations : "convie"
    teams ||--o{ event_invitations : "ciblee"
    events ||--o{ event_comments : "commente"
    events ||--o{ attendance : "recense"
    players ||--o{ attendance : "repond"
    events ||--o{ training_sides : "divise"
    training_sides ||--o{ training_side_players : "aligne"
    players ||--o{ training_side_players : "joue"
    players ||--o{ training_positions_history : "place"
    players ||--o{ guest_appearances : "invite comme"
    events ||--o{ guest_appearances : "accueille"
    players ||--o{ training_log : "remplit"
    players ||--o{ player_positions : "occupe"
    teams ||--o{ player_positions : "situe"
```

---

## 4. Dossier des tables

*Pour chaque table : où elle en est aujourd'hui, ce qu'elle devient, avec qui elle s'interface, et pourquoi le choix tient face aux évolutions prévues. Les mentions « aujourd'hui / cible / interface / pérennité » sont systématiques.*

### 4.1 Domaine club et personnes

#### `clubs` — nouvelle

- **Aujourd'hui** : n'existe pas. Le club est implicite, la base ne parle que du HSCL.
- **Cible** : `id PK`, `name UNIQUE NOT NULL`, `created_at`. Une seule ligne au départ.
- **Interface** : parent de `players` et `teams`. Tout le reste descend de là.
- **Pérennité** : c'est le point d'entrée du multi-club. Ajouter un club = ajouter une ligne ; aucune table existante ne change. Coût nul tant qu'on est mono-club, coût très élevé si on l'ajoute après coup (retrofit de `club_id` sur 20 tables).

#### `players` — refactorée

- **Aujourd'hui** : 83 membres. Colonnes incohérentes : `arbitre` mélange booléen (`0/1/2`) et niveau (`AN1/AN2/AN3`), `bonnet` en texte, `dob` avec une date erronée, `level` vide à 97 %, `postes_*` en JSON, `is_deleted` + `deleted_at` redondants.
- **Cible** : `id PK`, `club_id FK`, `first_name NOT NULL`, `last_name` (optionnel : mineurs), `birth_year INTEGER` (remplace `dob` : suffit aux catégories, supprime une donnée sensible), `email`, `phone`, `level` (CHECK sur codes de catégorie), `referee_level CHECK IN ('AN1','AN2','AN3',NULL)` (séparé du booléen, qui disparaît), `cap_number INTEGER` (ex-`bonnet`), `rating REAL`, `deleted_at`.
- **Interface** : enfant de `clubs` ; parent de `users`, `player_teams`, `team_coaches`, `attendance`, `training_side_players`, `training_log`, `player_positions`, `guest_appearances` (par convention d'invité récurrent, voir plus bas).
- **Pérennité** : la notation type FIFA (évolution prévue) rentre sans migration : `rating` existe déjà comme colonne, et si l'on veut un historique, une table `rating_history (player_id, value, rated_by, rated_at)` s'ajoute à côté sans toucher à `players`. `birth_year` plutôt que `dob` : les catégories d'âge ne dépendent que de l'année, et la minimisation RGPD évite une donnée inutilement précise.

#### `player_positions` — nouvelle (éclatement des JSON `postes_*`)

- **Aujourd'hui** : trois colonnes JSON (`postes_souhaites`, `postes_competition`, `postes_competition_par_equipe`) qui se recouvrent, la dernière indexant les postes par équipe (clé = id d'équipe).
- **Cible** : `player_id FK`, `team_id FK NULL`, `scope CHECK IN ('wished','assigned')`, `position CHECK IN ('Ar','Pg','Pd','Ag','Ad','Avc','A','P')`, PK composite.
- **Interface** : relie `players` et `teams` ; `team_id NULL` = poste indépendant d'une équipe.
- **Pérennité** : le générateur d'équipes équilibrées (IA, objectif lointain) a besoin exactement de ces données par joueur et par poste. En JSON, elles ne sont ni requêtables ni fiables ; en table, elles s'accumulent propres dès maintenant.

#### `teams` — refactorée

- **Aujourd'hui** : 8 équipes, IDs doubles (libellé `1M` ou technique `tm_...`), `stats_2d` 100 % NULL (fonctionnalité jamais livrée).
- **Cible** : `id PK`, `club_id FK`, `name UNIQUE NOT NULL`, `category` (le libellé lisible devient attribut), `deleted_at`. `stats_2d` supprimée.
- **Interface** : enfant de `clubs` ; parent de `player_teams`, `team_coaches`, `player_positions`, `event_invitations`.
- **Pérennité** : les équipes d'entraînement ad hoc (les « side A/B ») ne sont **pas** des lignes de `teams` : elles vivent dans `training_sides`, rattachées à un événement. Ça évite de polluer la table d'équipes officielles avec des équipes jetables créées à chaque entraînement, problème que le schéma actuel a déjà connu (les `tm_...`).

#### `player_teams`, `team_coaches` — conservées

- **Aujourd'hui** : saines (86 et 12 lignes), FK retypées vers les nouveaux IDs.
- **Cible** : inchangées sur le principe ; `player_teams` gagne `since TEXT`.
- **Interface** : `players` × `teams`.
- **Pérennité** : N-N pures, rien à anticiper. Un même joueur peut appartenir à plusieurs équipes (déjà le cas) et un joueur coacher une autre équipe (déjà le cas : 10 coachs).

### 4.2 Domaine comptes et notifications

#### `users` — refactorée

- **Aujourd'hui** : 86 comptes pour 83 joueurs (3 sans joueur, dont l'admin système). 5 `password_hash` vides, `role` (2 valeurs) + `is_super_admin` redondants, 8 colonnes `notif_*` dont `notif_reminder_time` à 100 % NULL, mécanique de verrouillage à plat (`failed_attempts_day`, `last_failed_day`, `is_locked`, `token_version`).
- **Cible** : `id PK`, `player_id FK NULL UNIQUE`, `username UNIQUE`, `password_hash CHECK (length > 0)` (interdit le vide), `role CHECK IN ('super_admin','admin','coach','player')` (absorbe `is_super_admin` et prépare le rôle coach, aujourd'hui implicite via `team_coaches`), verrouillage regroupé (`failed_attempts_day`, `last_failed_day`, `locked_at`).
- **Interface** : `players` (0-1) ; parent de `notification_prefs`, `push_subscriptions`, `events.creator_id`, `event_comments.author_id`.
- **Pérennité** : le compte reste découplé du joueur (un coach non-joueurs, un parent, un bénévole s'ajoutent sans toucher à `players`). Le rôle coach dans l'enum remplace une future colonne booléenne.

#### `notification_prefs` — nouvelle (extraction des `notif_*`)

- **Cible** : `user_id FK`, `kind CHECK IN ('reminder','cancel','video','browser')`, `enabled`, `lead_hours NULL`, `remind_at NULL`, PK composite.
- **Interface** : `users` uniquement.
- **Pérennité** : un nouveau type de notification = une nouvelle valeur d'enum et de nouvelles lignes, pas un `ALTER TABLE` par canal (c'est exactement la dynamique qui a produit les 8 colonnes actuelles).

#### `login_tokens` — sécurisée

- **Aujourd'hui** : 114 jetons en clair, jamais purgés.
- **Cible** : `token_hash PK` (jamais le jeton brut), `user_id FK`, `created_at`, `expires_at`, `used_at` ; purge automatique des expirés.
- **Interface** : `users`.
- **Pérennité** : la connexion « magic link » reste le mécanisme le plus adapté à une association (pas de mot de passe à gérer) ; on ne change que le stockage.

#### `push_subscriptions` — conservée

- **Aujourd'hui** : 25 abonnements FCM, saine.
- **Cible** : inchangée, purge des endpoints morts (réponse 410 du service push).
- **Interface** : `users`.
- **Pérennité** : indépendante du schéma métier ; donnée personnelle (device) => purge liée au compte.

#### `settings` — conservée (KV)

- **Aujourd'hui** : 1 clé (VAPID).
- **Pérennité** : le KV reste le bon endroit pour les paramètres de déploiement (clés, URLs), distincts du schéma métier.

### 4.3 Domaine agenda et présence

#### `event_series` — nouvelle

- **Aujourd'hui** : récurrence éclatée sur `events` (`recurrence`, `recurrence_count` en TEXT, `recurrence_end_date`, `series_id` partiellement remplie).
- **Cible** : `id PK`, `club_id FK`, `title`, `rrule TEXT` (fréquence + fin), `created_by FK users`.
- **Interface** : parent de `events`.
- **Pérennité** : le format RRULE (RFC 5545) est le standard du domaine ; il couvre les cas actuels (hebdomadaire sur 44 semaines) comme les futurs (bi-mensuel, vacances excluses) sans nouvelle colonne.

#### `events` — refactorée en profondeur

- **Aujourd'hui** : 607 lignes, 36 colonnes, 7 mortes, vidéo/visibilité/convocation entremêlées, commentaires avec images base64, équipes d'entraînement en JSON.
- **Cible** : réduite au cœur : `id PK`, `series_id FK NULL`, `date NOT NULL`, `end_date NULL`, `start_time`, `end_time`, `kind CHECK IN ('training','match','tournament','stage','video','other')`, `title TEXT` (l'ancien `type` libre à 72 valeurs devient titre + enum), `place`, `place_url` (ex-`lieu_link`), `canceled_at NULL` (remplace `is_canceled`), `creator_id FK users`, `created_at`. Colonnes supprimées : les 6 de visibilité (remplacées par `event_invitations`), les 5 vidéo (fusionnées dans `kind='video'` + `video_url` + invitations), `nb_matchs`/`matchs_duration_sum` (jamais remplies), `effort_duration` (à trancher, voir hypothèses), `training_teams`/`guest_players`/`commentaire` (extraites).
- **Interface** : enfant de `event_series` ; parent de `event_invitations`, `attendance`, `event_comments`, `guest_appearances`, `training_sides`, `training_positions_history`.
- **Pérennité** : le principe directeur est « un événement, un type, des relations ». Un mini-tournoi à l'entraînement (évolution prévue) rentre comme `kind='tournament'` avec ses équipes dans `training_sides` et ses phases si besoin dans une future table `tournament_rounds` qui se greffe sur `training_sides`, sans toucher à `events`. La vidéo n'est qu'un `kind` : pas de colonnes vidéo spécifiques à dupliquer.

#### `event_invitations` — nouvelle (remplace `id_equipe_convie`, `team_id`, `visibility_*`, `video_*`)

- **Aujourd'hui** : 4 colonnes redondantes dont deux mélangent libellés et IDs techniques.
- **Cible** : `event_id FK`, `team_id FK NULL`, `user_id FK NULL`, PK composite.
- **Interface** : `events` × `teams`/`users`.
- **Pérennité** : « qui est convié » devient une question de lignes, pas de colonnes. Convier deux équipes, un invité individuel, ou la vidéo à une équipe différente de la convocation : autant de lignes, aucune migration.

#### `attendance` — conservée (ex-`event_attendees`)

- **Aujourd'hui** : 4 687 lignes, cœur fonctionnel, saine dans son principe ; `departure_time` NULL à 93 %.
- **Cible** : `event_id FK`, `player_id FK`, `status CHECK IN ('present','absent','unknown')`, `late_minutes`, `departure_time NULL`, PK composite, index inversé.
- **Interface** : `events` × `players`.
- **Pérennité** : les statistiques de présence, base de toute évolution (assiduité, relances) se calculent directement dessus. Le statut « unknown » (pas de réponse) est conservé comme donnée, pas comme absence de donnée : c'est ce qui permet de mesurer le taux de réponse.

#### `event_comments` — nouvelle (ex-`commentaire`)

- **Aujourd'hui** : une seule colonne TEXT qui mêle texte libre et images base64, plusieurs commentaires écrasés.
- **Cible** : `id PK`, `event_id FK`, `author_id FK users NULL`, `text`, `media JSON NULL` (références de fichiers, jamais de base64 inline), `created_at`.
- **Interface** : `events`, `users`.
- **Pérennité** : historique de commentaires au lieu d'un champ écrasé ; les fichiers sortent de la base (c'est ce qui fait tomber les 12 Mo à ~1 Mo).

#### `guest_appearances` — nouvelle (ex-`guest_players` JSON)

- **Aujourd'hui** : JSON dans `events`, 20 valeurs, invités `guest_<ts>` sans table (avec des vrais noms dans les données anonymisées).
- **Cible** : `id PK`, `event_id FK`, `name`, `level`, `created_by FK`.
- **Interface** : `events` ; optionnellement référencée par `training_side_players.guest_id` quand l'invité joue un match d'entraînement.
- **Pérennité** : l'invité reste une donnée d'événement, pas un `players` fantôme. Si un invité devient membre, on crée un `players` et l'historique d'invité reste rattachable.

### 4.4 Domaine entraînement

#### `training_sides` + `training_side_players` — nouvelles (remplacent `events.training_teams` et `training_matches`)

- **Aujourd'hui** : deux mécanismes qui se doublonnent : un JSON `training_teams` à deux formats incompatibles (tableau d'IDs simples vs objets `{id, position}`) et une table `training_matches` quasi vide (1 ligne) qui stocke aussi les joueurs en JSON.
- **Cible** : `training_sides (id PK, event_id FK, label, score NULL)` — une équipe d'entraînement ad hoc avec son score ; `training_side_players (side_id FK, player_id FK NULL, guest_id FK NULL, position CHECK, PK composite)`. Tout match d'entraînement = deux `training_sides` sur un même `event_id`.
- **Interface** : `events`, `players`, `guest_appearances`.
- **Pérennité** : c'est la table pivot des évolutions sportives. Génération d'équipes équilibrées par IA (objectif du mainteneur) : les données d'entraînement (composition, poste, score) se collectent en propre dès maintenant et constituent le jeu d'entraînement du futur modèle sans re-nettoyage. Mini-tournoi d'entraînement : plusieurs `sides` par événement, un `tournament_rounds` éventuel se greffe dessus. Le JSON ne pourra jamais fournir ni l'un ni l'autre.

#### `training_positions_history` — conservée

- **Aujourd'hui** : 294 lignes, 7 postes, FK absentes, doublonne partiellement avec le JSON des équipes.
- **Cible** : FK déclarées vers `events` et `players`, timestamps ISO. À conserver seulement si l'on veut analyser l'évolution des compositions dans le temps ; sinon fusionnable dans `training_side_players` (à trancher à l'étape 6 de la migration).
- **Interface** : `events`, `players`.

#### `training_log` — conservée (ex-`training_notebook_entries`)

- **Aujourd'hui** : 191 entrées, 17 joueurs assidus ; `created_at`/`updated_at` en INTEGER ms (seule table du genre), pas de FK, relation codée dans la clé primaire.
- **Cible** : `id PK`, `player_id FK NOT NULL`, `team_id FK NULL`, `date`, `activity`, `duration_min`, `intensity CHECK 0-10`, `comment`, `created_at`, `updated_at` (ISO partout).
- **Interface** : `players`, `teams`.
- **Pérennité** : donnée auto-déclarée, découplée des événements (l'EPS du mercredi n'est pas un `event`) ; son index `(player_id, date)` sert déjà à la vue « dernière semaine ».

### 4.5 Tables supprimées

- **`matches`, `match_penalties`** : 0 ligne en deux ans, fonctionnalité de match de compétition abandonnée par décision du mainteneur. Si elle revenait un jour, elle se reconstruirait proprement sur `events (kind='match')` plutôt qu'à partir de ce code mort.
- **`connection_metrics`** : 26 291 lignes tronquées (0-2), aucune valeur fonctionnelle. Si les métriques redeviennent utiles : logs applicatifs agrégés, pas la base métier.
- **`team_face_orders`** : 1 ligne, cosmétique ; déplacé côté client.
- **`audit_logs`** : le journal contient des données personnelles en clair dans `old_value`/`new_value`, sans durée de conservation : c'est la plus grosse fiche RGPD de la base. Remplacé par un journal applicatif externe (action + ID d'entité, jamais le contenu), purge 12 mois.
- **`sqlite_sequence`** : interne à SQLite, disparaît avec l'abandon des `AUTOINCREMENT`.

---

## 5. Évolutions anticipées et points d'extension

Comment le schéma cible absorbe les évolutions envisagées, sans migration structurelle :

| Évolution | Point d'extension | Coût |
|---|---|---|
| Multi-club | `clubs` + `club_id` sur `players`, `teams`, `event_series` | Ajout de lignes ; déjà câblé |
| Multi-langue | Aucun changement en base : les enums stockent des codes stables (`training`, `Ar`, `AN1`) ; les libellés traduits vivent dans l'application | Zéro |
| Mini-tournoi d'entraînement | `events (kind='tournament')` + `training_sides` multiples ; si besoin de phases/poules, une table `tournament_rounds` greffée sur `training_sides` | Faible, additif |
| Notation type FIFA | `players.rating` existe ; historique via `rating_history (player_id, value, rated_by, rated_at)` | Faible, additif |
| IA d'équilibrage des équipes | `training_side_players` (compositions + postes) et `training_sides.score` constituent le jeu de données, collecté en continu | Zéro au schéma |
| Coachs dédiés / bénévoles | `users.role='coach'`, `users.player_id` reste NULL possible | Zéro |
| Nouveaux canaux de notification | Valeur de plus dans `notification_prefs.kind` | Zéro |

Le fil conducteur : **les évolutions de feature s'ajoutent en lignes ou en tables nouvelles ; les évolutions d'échelle ne demandent aucun changement de schéma**. Les deux seules décisions à ne pas rater aujourd'hui — `clubs` et les IDs entiers — sont justement celles qui coûtent cher à rattraper plus tard.

---

## 6. Migration (rappel)

1. Créer le schéma cible en parallèle, peupler par scripts de transformation.
2. **Rétrofit des IDs** : `teams` d'abord (8 lignes, mapper libellés et `tm_...`), puis `events` (607) et `players` (83) ; réécrire toutes les références ; les `guest_<ts>` deviennent des lignes `guest_appearances`.
3. **Éclater les JSON** (`training_teams` et ses deux formats, `guest_players`, `postes_*`) en une passe hors SQLite.
4. **Convertir les dates** (INTEGER ms → ISO, TEXT → ISO uniforme).
5. **Extraire les images base64** de `commentaire` vers des fichiers, éclater les multi-commentaires.
6. Basculer en transaction, vérifier (`PRAGMA foreign_key_check`, comptes de lignes équivalents), `VACUUM` : ~12 Mo → < 1 Mo.

---

## 7. Hypothèses et questions restantes

- `attendance` contient 3 valeurs distinctes ; les données anonymisées n'en montrent qu'une. Confirmer la représentation de `absent`/`unknown` avant de figer l'enum.
- `last_name`, `phone`, `email` vides à ~50 % : probablement mineurs ou inscrits sans compte. À confirmer pour la politique de minimisation.
- `events.effort_duration` : 369 lignes remplies, valeurs plausibles. Garder ou supprimer selon que le concept « effort » est encore suivi.
- `training_positions_history` : conserver ou fusionner dans `training_side_players` ? À décider à l'étape 6.
- Le code front écrit-il encore `visibility_user_ids`/`video_user_ids` ? À vérifier avant suppression des colonnes.

---

## 8. Documentation détaillée : dossiers rédigés

Chaque dossier reprend la trame de la partie 4 (aujourd'hui / cible / interface / pérennité), complétée du DDL SQLite complet, des index, du plan de migration et des règles de validation :

1. **Dossier table : `teams`** — le retrofit des identifiants dont tout dépend, table de correspondance et réécriture des références.
2. **Dossier table : `events` et ses satellites** — la refactoration la plus large : `event_series`, `event_invitations`, `attendance`, `event_comments`, `guest_appearances`.
3. **Dossier table : `training_sides` et `training_side_players`** — le pivot des évolutions sportives (IA d'équilibrage, mini-tournois), avec les requêtes d'usage.
4. **Dossier tables : `users`, `notification_prefs`, `login_tokens`, `push_subscriptions`** — comptes, notifications, sécurité et RGPD du domaine comptes.
5. **Dossier tables : `players`, `player_positions`, `training_log`** — la personne et son suivi, minimisation RGPD, notation FIFA.

Ordre de migration recommandé : 1 → 2 → 3 → 5 → 4 (le domaine comptes peut migrer indépendamment, en dernier).