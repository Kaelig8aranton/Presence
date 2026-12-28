# Dossier table : `events` et ses satellites

*Dossier n°2 de la documentation détaillée. Il est rédigé pour être lisible par quelqu'un qui ne connaît pas les bases de données, comme par une IA qui reprendrait le projet : chaque constat et chaque choix est expliqué, avec sa raison d'être, ses conséquences en matière de performance, de fiabilité et d'évolutivité.*

---

## 1. À quoi sert ce domaine

Le domaine « événements » est le cœur battant de l'application. Tout part d'une question simple : *quand le club se retrouve-t-il, où, et pour quoi faire ?* Le reste découle de cette question : qui est convié, qui a répondu, ce qui s'est dit, ce qui s'est joué.

C'est aussi le domaine qui porte la notion de **récurrence**. Le club ne crée pas 44 entraînements à la main chaque saison : il crée une règle (« tous les mercredis soirs, de septembre à juin ») et l'application instancie les événements. Le schéma actuel noie cette règle dans des colonnes éparpillées ; la cible lui donne une table dédiée (`event_series`).

Enfin, ce domaine porte la **présence** (`attendance`), qui est la fonctionnalité la plus utilisée de toute l'application : 4 687 réponses pour 465 événements, soit en moyenne 10 membres qui répondent à chaque événement. Toute la refactoration doit préserver ce flux sans interruption.

## 2. L'état actuel, expliqué

607 lignes couvrant deux ans et demi (de mai 2024 à juillet 2027 : les séries récurrentes sont pré-créées loin dans le futur). Le fond est sain, la forme est saturée. Voici pourquoi, un problème à la fois.

### 2.1 Une table de 36 colonnes, dont 7 complètement mortes

Chaque évolution passée de l'application a ajouté une colonne à `events` (`ALTER TABLE`), sans jamais en retirer. Résultat : `description`, `categorie`, `nb_matchs`, `matchs_duration_sum`, `visibility_user_ids`, `video_user_ids` et `deleted_at` valent NULL sur **100 % des 607 lignes** — sept fonctions prévues, jamais livrées ou jamais utilisées, dont on paie le poids à chaque lecture de la table. Trois autres colonnes vidéo ne sont remplies que pour une vingtaine de lignes.

Pourquoi c'est grave au-delà de l'esthétique : une table large coûte à chaque requête (`SELECT *` transporte 36 colonnes dont 10 vides), et surtout induit le lecteur en erreur. Une IA ou un nouveau développeur qui voit une colonne `visibility_user_ids` suppose qu'elle sert ; il faut lire les données pour découvrir qu'elle ne sert à rien.

### 2.2 Quatre concepts entremêlés dans une seule table

La colonne `commentaire` illustre le problème le mieux : elle contient à la fois du texte libre, des commentaires multiples **écrasés** à chaque édition, et des images encodées en **base64** (l'image est transformée en une très longue chaîne de caractères stockée dans la cellule). Longueur moyenne : 15 700 caractères, soit environ **11 Mo des 12 Mo de la base**. Une image est un fichier binaire ; la base de données n'est pas faite pour les stocker — chaque lecture d'un simple commentaire transporte les images, et chaque sauvegarde les copie.

À côté, deux JSON (`guest_players` pour les invités, `training_teams` pour les équipes d'entraînement — ce dernier à **deux formats incompatibles**) et deux colonnes de convocation (`id_equipe_convie` et `team_id`) qui mélangent libellés (`Junior`) et identifiants techniques (`tm_...`), si bien qu'aucune clé étrangère ne peut les garantir.

### 2.3 `type` : 72 valeurs qui ne sont pas des catégories

La colonne `type` contient « Entraînement », « Vélo Jabline », « Tournois Pays Bas », « séance vidéo »... 72 valeurs distinctes saisies librement. C'est un **titre**, pas une catégorie : on ne peut ni filtrer de façon fiable, ni compter. La cible sépare les deux : une catégorie fermée (`kind`, 7 valeurs contrôlées) et un titre libre (`title`).

### 2.4 Une récurrence éclatée en quatre colonnes

La règle de répétition est répartie sur `recurrence` ('none'/'weekly'), `recurrence_count` (stocké en TEXTE : « 8 », « 44 »), `recurrence_end_date` et `series_id` — cette dernière remplie pour 191 lignes seulement. Une série n'a donc pas d'existence propre : impossible de modifier « l'entraînement du mercredi » en un seul endroit, impossible de savoir de quelles règles viennent les événements orphelins de `series_id`.

## 3. La cible, et pourquoi chaque choix

### 3.1 Schéma relationnel visé

```mermaid
erDiagram
    event_series ||--o{ events : "instancie"
    clubs ||--o{ events : "possede"
    users ||--o{ events : "cree"
    events ||--o{ event_invitations : "convie"
    teams ||--o{ event_invitations : "ciblee"
    users ||--o{ event_invitations : "cible individuellement"
    events ||--o{ attendance : "recense"
    players ||--o{ attendance : "repond"
    events ||--o{ event_comments : "commente"
    users ||--o{ event_comments : "redige"
    events ||--o{ guest_appearances : "accueille"
    events ||--o{ training_sides : "divise en equipes"
```

La lecture du diagramme : `events` devient une table **centrale et étroite** — elle ne décrit que l'événement lui-même (quand, où, quoi, qui l'a créé). Tout ce qui « entoure » un événement devient une table satellite reliée par une clé étrangère : les convocations, les présences, les commentaires, les invités, les équipes d'entraînement. C'est le principe général de la refactoration : une table = un concept, une relation = une ligne.

### 3.2 DDL complet

```sql
CREATE TABLE event_series (
  id         INTEGER PRIMARY KEY,
  club_id    INTEGER NOT NULL REFERENCES clubs(id),
  title      TEXT NOT NULL,
  rrule      TEXT,               -- RFC 5545 : 'FREQ=WEEKLY;COUNT=44', 'FREQ=WEEKLY;UNTIL=20270701'
  created_by INTEGER REFERENCES users(id),
  deleted_at TEXT
);

CREATE TABLE events (
  id          INTEGER PRIMARY KEY,
  series_id   INTEGER REFERENCES event_series(id),
  club_id     INTEGER NOT NULL REFERENCES clubs(id),
  date        TEXT NOT NULL,      -- 'YYYY-MM-DD'
  end_date    TEXT,               -- multi-jours (stages, tournois)
  start_time  TEXT,               -- 'HH:MM', NULL = journée sans horaire
  end_time    TEXT,
  kind        TEXT NOT NULL CHECK (kind IN
                ('training','match','tournament','stage','video','meeting','other')),
  title       TEXT NOT NULL,      -- ex-type libre
  place       TEXT,
  place_url   TEXT,
  video_url   TEXT,               -- renseigné si kind='video'
  canceled_at TEXT,               -- NULL = actif (remplace is_canceled)
  creator_id  INTEGER REFERENCES users(id),
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX idx_events_date      ON events(date);
CREATE INDEX idx_events_series    ON events(series_id);
CREATE INDEX idx_events_club_date ON events(club_id, date);

CREATE TABLE event_invitations (
  event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  team_id  INTEGER REFERENCES teams(id),
  user_id  INTEGER REFERENCES users(id),
  PRIMARY KEY (event_id, team_id, user_id),
  CHECK (team_id IS NOT NULL OR user_id IS NOT NULL)  -- une ligne = une cible réelle
);

CREATE TABLE attendance (
  event_id       INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  player_id      INTEGER NOT NULL REFERENCES players(id),
  status         TEXT NOT NULL DEFAULT 'unknown'
                   CHECK (status IN ('present','absent','unknown')),
  late_minutes   INTEGER NOT NULL DEFAULT 0,
  departure_time TEXT,
  PRIMARY KEY (event_id, player_id)
);

CREATE INDEX idx_attendance_player ON attendance(player_id, event_id);

CREATE TABLE event_comments (
  id         INTEGER PRIMARY KEY,
  event_id   INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  author_id  INTEGER REFERENCES users(id),
  text       TEXT NOT NULL DEFAULT '',
  media      TEXT,               -- JSON de références de fichiers, jamais de base64
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE guest_appearances (
  id         INTEGER PRIMARY KEY,
  event_id   INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  level      TEXT,                -- catégorie de la saison, ex '1M'
  created_by INTEGER REFERENCES users(id)
);
```

### 3.3 Les décisions, une par une

**La récurrence devient une table (`event_series`) avec une règle RRULE.** RRULE est le standard du domaine calendaire (RFC 5545, celui utilisé par iCalendar) : une chaîne comme `FREQ=WEEKLY;COUNT=44` exprime « hebdomadaire, 44 fois ». Pourquoi choisir un standard plutôt que des colonnes maison ? Parce qu'il couvre dès aujourd'hui les cas futurs — bi-mensuel, exclusions de vacances, fin variable — sans qu'aucune colonne ne soit ajoutée, et parce que toutes les bibliothèques de toutes les langages le savent lire. Les quatre colonnes éclatées actuelles fusionnent en une seule chaîne interprétable.

**`kind` fermé + `title` libre.** La colonne `type` actuelle mélange ce qu'on filtre et ce qu'on lit. La cible sépare : `kind` est une catégorie contrôlée par une contrainte CHECK (le moteur refuse toute valeur hors liste — c'est une garantie que le code applicatif seul ne donne jamais), `title` est le libellé humain libre. Ajouter un type de contenu demain = une valeur dans l'enum, jamais une migration.

**La visibilité disparaît au profit des invitations.** Les colonnes de visibilité individuelle n'ont jamais été remplies (0 ligne) : ce fut une fonctionnalité spéculative. Le besoin réel, lui, existe et s'appelle la **convocation** : « cet entraînement concerne l'équipe 1M ». La table `event_invitations` l'exprime en lignes : convier deux équipes et un invité individuel = trois lignes, alors que le schéma actuel n'a pas de place pour le troisième cas. Si une vraie visibilité restrictive revient un jour, elle s'ajoute comme attribut des invitations, pas comme colonnes de `events`.

**La vidéo devient un type d'événement.** Cinq colonnes actuelles (`video_link`, `video_category`, `video_visibility_type`, `video_team_id`, `video_user_ids`) décrivent \~20 lignes : « une vidéo partagée au club » est un événement de type `video`, avec son URL et ses convocations comme tout autre événement. Cinq colonnes remplacées par zéro, parce que le concept était mal classé.

**`attendance` est conservée presque telle quelle.** C'est la décision la plus importante du dossier, et la plus facile à rater : quand on refactore, la tentation est de tout retoucher, y compris ce qui marche. 4 687 lignes, un schéma correct, une clé composite (un joueur, une réponse par événement). On ne change que le nom et les types. Notons la valeur `unknown` : c'est une **donnée** (le membre n'a pas répondu), pas une absence de donnée — c'est ce qui permet de calculer un taux de réponse, métrique précieuse pour un club.

**`is_canceled` devient `canceled_at`.** Un booléen dit « c'est annulé » ; une date dit « c'est annulé, et voilà depuis quand ». Au même coût de stockage, on gagne l'information de support (« pourquoi je n'ai pas reçu de rappel ? — l'événement a été annulé mardi ») et la possibilité de purger plus tard les annulations anciennes.

**Les commentaires deviennent des lignes, les images deviennent des fichiers.** Deux corrections d'un même défaut : le contenu libre était stocké dans une colonne qui s'écrasait. Un commentaire = une ligne, avec auteur et date ; une image = un fichier sur le disque ou un stockage objet, référencé par son chemin dans `media`. C'est la décision qui fait tomber la base de 12 Mo à environ 1 Mo, et c'est aussi la seule qui exige une décision de déploiement (où stocker les fichiers ?) : à poser au mainteneur.

**Les invités deviennent une table (`guest_appearances`).** Aujourd'hui un invité est un bout de JSON avec un identifiant `guest_<ts>` qui n'existe dans aucune table : on ne peut ni compter les invités, ni les retrouver dans un match d'entraînement. La cible en fait des lignes propres, que `training_side_players` peut référencer quand l'invité joue. Un invité qui rejoint le club devient un `players`, et son historique d'invité reste consultable par son nom.

## 4. Comment le domaine fonctionne, bout en bout

Le cycle de vie d'un événement, de la règle récurrente à la clôture des présences :

```mermaid
flowchart TD
  s["event_series : règle récurrente (RRULE)"] -->|"instancie"| e["events : une date concrète"]
  u["Événement ponctuel créé à la main"] --> e
  e --> inv["event_invitations : qui est convié"]
  inv -->|"notification push"| a["attendance : présent / absent / sans réponse"]
  e --> c["event_comments : la discussion"]
  e --> g["guest_appearances : les invités"]
  e --> ts["training_sides : équipes ad hoc et scores"]
  e -->|"annulé"| x["canceled_at renseigné, pas de suppression"]
```

Le flux typique d'un mercredi soir : la série hebdomadaire a déjà instancié l'événement ; l'application notifie les membres des équipes conviées ; chacun répond (présent, absent, ou ne répond pas — le `unknown`) ; le coach commente le résultat ; à l'entraînement, les équipes ad hoc et les scores s'enregistrent dans `training_sides`. Aucune de ces étapes ne modifie la ligne `events` elle-même : c'est ce découplage qui rend le schéma stable.

Deux requêtes qui deviennent triviales et qui illustrent l'intérêt du découplage :

```sql
-- Taux de réponse par événement (imprécis aujourd'hui : 'unknown' est noyé dans les données)
SELECT e.date,
       SUM(CASE WHEN a.status != 'unknown' THEN 1 ELSE 0 END) AS repondu,
       SUM(CASE WHEN a.status = 'unknown' THEN 1 ELSE 0 END)  AS silencieux
FROM events e JOIN attendance a ON a.event_id = e.id
WHERE e.kind = 'training' AND e.canceled_at IS NULL
GROUP BY e.id ORDER BY e.date DESC LIMIT 10;

-- Le calendrier des 30 prochains jours avec leurs convocations (une requête, pas un parse JSON)
SELECT e.date, e.start_time, e.title, t.category
FROM events e
LEFT JOIN event_invitations i ON i.event_id = e.id
LEFT JOIN teams t ON t.id = i.team_id
WHERE e.date BETWEEN '2027-01-04' AND '2027-02-03'
ORDER BY e.date, e.start_time;
```

## 5. Interface avec le reste du schéma


| Satellite           | Liée à                     | Rôle                                                                  | Cascade           |
| ------------------- | -------------------------- | --------------------------------------------------------------------- | ----------------- |
| `event_series`      | parent de `events`         | La règle de récurrence, une série → N événements                      | Non (soft-delete) |
| `event_invitations` | `events` × `teams`/`users` | Qui est convié (équipes et/ou individus)                              | Oui               |
| `attendance`        | `events` × `players`       | Présence, retards, départ anticipé                                    | Oui               |
| `event_comments`    | `events` × `users`         | Discussion de l'événement                                             | Oui               |
| `guest_appearances` | `events`                   | Invités non-membres ; référencés par `training_side_players.guest_id` | Oui               |
| `training_sides`    | `events`                   | Équipes ad hoc et scores (dossier suivant)                            | Oui               |


Règle d'interface centrale, à poser explicitement au mainteneur : **une réponse de présence n'existe que pour un membre (`players`)**. Un invité ne « répond » pas : soit on ne trace que sa présence prévue (`guest_appearances`), soit il devient membre. Cette limite est simple, cohérente avec le périmètre de l'application (suivre les membres du club), et évite d'inventer un statut hybride.

Deuxième règle d'or documentée : **on ne supprime jamais un événement avec des présences**. L'annulation (`canceled_at`) est la voie normale ; la suppression physique est réservée aux données d'essai. C'est ce qui protège l'historique statistique du club.

## 6. Migration, étape par étape

1. **Créer** les tables cibles ; construire `id_map_events` (`old_id` → `new_id`) sur le modèle de `id_map_teams`.
2. **Extraire les invités** : parser `guest_players` (JSON) → lignes `guest_appearances`, en gardant la correspondance `guest_<ts>` → nouvel id (les équipes d'entraînement citent ces invités).
3. **Éclater `training_teams`** : gérer les deux formats (tableau d'IDs simples vs objets `{id, position}`) → `training_sides` + `training_side_players` (dossier dédié).
4. **Extraire les commentaires** : chaque segment de `commentaire` devient une ligne `event_comments` ; les images base64 sont écrites dans des fichiers et remplacées par leurs références dans `media`.
5. **Réécrire les convocations** : `id_equipe_convie` et `team_id` → lignes `event_invitations` via `id_map_teams` ; toute valeur hors map est journalisée (liste des orphelins à corriger avant bascule).
6. **Mapper les 72 types** vers les 7 `kind` par règles (contient « vidéo » → `video`, « stage » → `stage`, « tournoi »/« championnat » → `match`/`tournament`, défaut `training` ou `other`), puis validation ligne à ligne avec le mainteneur.
7. **Convertir `is_canceled`** → `canceled_at` (date inconnue : poser la date de l'événement ou de `created_at`, choix à documenter pour les repreneurs).
8. **Basculer** en transaction : `PRAGMA foreign_key_check`, comptes de lignes (607 événements, 4 687 présences, 20+ invités), `VACUUM`.

Les requêtes de validation les plus parlantes :

```sql
-- Aucun événement perdu, aucune présence perdue
SELECT (SELECT COUNT(*) FROM events) = 607;        -- attendu : 1
SELECT (SELECT COUNT(*) FROM attendance) = 4687;   -- attendu : 1

-- Aucune convocation vide (la CHECK du DDL devrait suffire, on vérifie)
SELECT COUNT(*) FROM event_invitations
WHERE team_id IS NULL AND user_id IS NULL;         -- attendu : 0

-- Les événements sans convocation sont-ils légitimes ? (événements club ouverts à tous)
SELECT COUNT(*) FROM events e
LEFT JOIN event_invitations i ON i.event_id = e.id
WHERE i.event_id IS NULL;
```

## 7. Pérennité : comment ce schéma absorbe les évolutions

- **Mini-tournoi d'entraînement** : `kind='tournament'` ; les équipes ad hoc sont des `training_sides` multiples sur l'événement ; si des phases ou des poules deviennent nécessaires, une table `tournament_rounds` se greffe sur `training_sides` sans toucher à `events`. Le schéma actuel ne pouvait même pas représenter trois équipes sur un événement.
- **Multi-club** : `club_id` sur `events` et `event_series` dès le DDL. Un second club = de nouvelles lignes, aucune migration.
- **Multi-langue** : `kind` stocke des codes stables (`training`, `video`) ; les libellés traduits vivent dans l'application. `title` et `place` sont des données saisies par les utilisateurs, jamais traduites.
- **Récurrence évoluée** (bi-mensuel, exclusion des vacances scolaires) : c'est une chaîne RRULE plus riche, pas de nouvelles colonnes.
- **Statistiques de présence et relances** : `attendance` + `event_invitations` suffisent — le taux de réponse, le taux de présence par équipe, les rappels aux silencieux sont des requêtes, pas des colonnes.
- **Performance** : à l'échelle du club (600 événements, 5 000 présences/an), tout accès passe par les index posés (`date`, `series_id`, `club_id+date`, `player_id+event_id`). La table étroite de 15 colonnes remplace une table de 36 : chaque lecture de calendrier transporte uniquement ce qui est utile, et la base pèse \~1 Mo au lieu de 12.

## 8. Points de vigilance

1. **La CHECK des invitations** (`team_id IS NOT NULL OR user_id IS NOT NULL`) doit aussi être respectée par le code applicatif : SQLite l'applique à l'écriture, mais un code qui insère des lignes vides échouera bruyamment — mieux vaut que le code ne produise jamais ces lignes.
2. **Cascade vs soft-delete** : les satellites ont `ON DELETE CASCADE`, mais la règle applicative doit être « on annule, on ne supprime pas ». Si un jour le code supprime physiquement un événement, la cascade détruirait ses présences historiques. La suppression physique doit rester un outil de migration, jamais une fonctionnalité.
3. **Le mapping des 72 types** : environ 20 lignes resteront douteuses ; les mettre en `other` est acceptable, mais la table de correspondance doit être conservée comme documentation de la migration.
4. **`end_time` avant `start_time`** : à vérifier en migration (événements passant minuit, données d'essai). La cible n'impose pas de contrainte dessus car SQLite ne permet pas de CHECK entre deux colonnes de manière fiable sur les TEXT horaires ; la validation se fait au chargement.
5. **Fuseaux horaires** : tout est stocké en UTC en base ; la conversion en heure locale (été/hiver, tournois à l'étranger) est un problème d'affichage applicatif. Documenter cette convention quelque part de visible : c'est le genre de règle implicite qui disparaît avec le premier développeur qui l'ignore.
6. **Les événements futurs des séries** : des événements sont pré-créés jusqu'en juillet 2027. Après migration, vérifier que les règles `event_series` recréent bien les événements postérieurs à la bascule et qu'aucune instance n'est perdue ni dupliquée.