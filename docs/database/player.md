# Dossier tables : `players`, `player_positions`, `training_log`

*Dossier n°5 de la documentation détaillée. Il est rédigé pour être lisible par quelqu'un qui ne connaît pas les bases de données, comme par une IA qui reprendrait le projet : chaque constat et chaque choix est expliqué, avec sa raison d'être, ses conséquences en matière de fiabilité, de conformité RGPD et d'évolutivité.*

---

## 1. À quoi sert ce domaine

Le domaine « personne » répond à deux besoins distincts qu'il ne faut pas confondre dès la lecture :

- **Qui est membre du club** : `players` est la fiche de la personne. Son nom, son année de naissance, ses contacts, son numéro de bonnet, son niveau d'arbitrage. C'est la table la plus référencée de tout le schéma : presque tout le reste (comptes, équipes, présences, carnet) pointe vers elle.
- **Comment le membre s'entraîne en dehors du club** : `training_log` (aujourd'hui `training_notebook_entries`) est le carnet auto-déclaré. Le membre note lui-même sa course du dimanche, sa séance de musculation, l'EPS du lycée. Le coach peut ainsi suivre l'effort global de ses joueurs.

Entre les deux, une table de charnière : `player_positions`, qui enregistre les **postes** de chacun — ceux qu'il souhaite occuper et ceux qu'on lui a effectivement confiés. C'est une donnée petite mais stratégique : c'est l'une des deux entrées principales du futur générateur d'équipes équilibrées (l'autre étant l'historique réel des compositions, qui vit dans `training_side_players`, dossier n°3).

Cette partie du schéma concentre aussi l'essentiel des **enjeux RGPD** : c'est ici que vivent les données les plus personnelles (identité, contacts, naissance). Le principe directeur du dossier est la **minimisation** : ne stocker que ce qui a un usage précis, au niveau de précision nécessaire — pas plus.

## 2. L'état actuel, expliqué

### 2.1 `players` : 83 membres, une fiche qui a accumulé les compromis

La table est petite (83 lignes) mais chacune de ses anomalies est révélatrice d'un choix passé à reprendre.

**La date de naissance contient une erreur visible.** Une ligne porte une date de naissance en **2026** : le membre aurait 0 an, et serait donc inscrit au club avant de naître. C'est soit une donnée de test oubliée, soit une faute de saisie jamais bloquée — parce que rien ne vérifie qu'une date de naissance est passée. Le second constat est plus intéressant : la date complète (jour et mois) n'a **aucun usage** dans l'application. Les catégories d'âge (Cadet, Junior...) ne dépendent que de l'année. On stocke donc une donnée sensible au niveau de précision le plus élevé pour un besoin qui n'en exige pas — c'est l'inverse du principe de minimisation RGPD.

**`arbitre` mélange deux concepts dans une colonne.** La colonne contient à la fois des codes numériques (`0`, `1`, `2`) et des niveaux officiels (`AN1`, `AN2`, `AN3`). En relisant les données, on ne peut même pas savoir si `2` veut dire « arbitre de niveau 2 » ou « oui, arbitre ». C'est le cas d'école de la colonne à double sémantique : le code applicatif interprète, la base stocke, et personne d'autre ne peut deviner. Deux concepts = deux colonnes : un booléen (`is_referee`) et un niveau (`referee_level`).

**`bonnet` stocke un nombre en texte.** Les valeurs vont de `'1'` à `'67'`, dont un `'07'` avec zéro initial. Un numéro de bonnet est un entier entre 1 et 99 ; le stocker en texte permet les erreurs (`'07'` ≠ `'7'`) et interdit toute comparaison numérique. La cible le borne même par contrainte : au-delà de 99, c'est une faute de saisie.

**`level` est vide à 97 %.** La colonne ne vaut que `2M` quand elle est remplie. La catégorie réelle d'un jeune est déduite de son équipe (il joue en « Junior », donc il est Junior) : la colonne ne sert que pour les seniors et les invités. On la conserve en optionnelle plutôt qu'en obligatoire, parce que la réalité du club n'est pas uniforme.

**Les postes vivent dans trois colonnes JSON qui se recouvrent.** `postes_souhaites` (ce que le joueur veut jouer), `postes_competition` et `postes_competition_par_equipe` (ce qu'on lui a confié). La pire est la dernière : un JSON dont **les clés sont des identifiants d'équipes** — `{"1M":"Ar", "tm_1752056329186_39769":"Avc"}` — c'est-à-dire une relation stockée dans une chaîne de caractères. Toute question du type « qui peut jouer arrière cette semaine ? » demande de parser du JSON en mémoire au lieu d'une requête. C'est exactement la donnée dont l'IA d'équilibrage aura besoin : elle doit donc devenir une table.

**Les contacts sont vides à \~50 %.** 48 fiches sans nom de famille, 55 sans email, 21 sans téléphone. Probablement des mineurs (le contact passe par un parent) ou des inscrits sans compte. C'est une politique de saisie à clarifier avec le mainteneur, pas un bug : la cible conserve ces colonnes comme facultatives.

**Une note existe déjà.** `note` (REAL, 8 valeurs distinctes, 20 NULL) : c'est le germe de la notation type FIFA évoquée pour la suite. La cible la renomme `rating` sans changer sa nature : une donnée saisie, jamais calculée en base.

**Le doublet de suppression et l'identifiant séquentiel.** `is_deleted` + `deleted_at` disent la même chose deux fois ; l'ID séquentiel `'001'`-`'089'` (avec des trous : des suppressions physiques ont eu lieu) est référencé partout, y compris dans les JSON des autres tables. Le retrofit des identifiants, documenté dans le dossier `teams`, est la première étape de toute la migration — celle-ci en dépend.

### 2.2 `training_notebook_entries` : un carnet vivant, un stockage à part

191 entrées, 17 joueurs assidus sur 83 : c'est une fonctionnalité de niche mais réellement utilisée, donc à préserver. Trois anomalies de stockage : les timestamps `created_at`/`updated_at` sont en **INTEGER millisecondes** (seule table du schéma à ce format, alors que tout le reste est en texte ISO — deux conventions de dates dans une même base, c'est une erreur de jointure et de tri garantie à terme) ; **aucune clé étrangère** vers `players` ni `teams` (une entrée peut donc désigner un joueur supprimé sans que rien ne le signale) ; et la **relation est codée dans la clé primaire** (`meta_003_ev_1794508662587_96595_003`) : l'identifiant d'une ligne encode à la fois le joueur et l'événement, ce qui rend la clé illisible et son unicité fragile.

## 3. La cible, et pourquoi chaque choix

### 3.1 Schéma relationnel visé

```mermaid
erDiagram
    clubs ||--o{ players : "regroupe"
    players ||--o| users : "a au plus un compte"
    players ||--o{ player_teams : "appartient a"
    teams ||--o{ player_teams : "groupe"
    players ||--o{ player_positions : "occupe des postes"
    teams ||--o{ player_positions : "situe les postes"
    players ||--o{ attendance : "repond present ou absent"
    players ||--o{ training_side_players : "joue en entrainement"
    players ||--o{ training_log : "declare son effort"
    users ||--o{ training_log : "est le compte du joueur"
```

La lecture du diagramme : `players` est un nœud central d'où partent toutes les relations de la vie du membre — son compte, ses équipes, ses postes, ses présences, ses entraînements, son carnet. Aucune de ces relations n'est codée dans une colonne JSON : chacune est une table ou une clé étrangère, donc vérifiable par la base elle-même.

### 3.2 DDL complet

```sql
CREATE TABLE players (
  id            INTEGER PRIMARY KEY,
  club_id       INTEGER NOT NULL REFERENCES clubs(id),
  first_name    TEXT NOT NULL,
  last_name     TEXT,                       -- optionnel (mineurs)
  birth_year    INTEGER,                    -- remplace dob ; suffit aux catégories
  email         TEXT,
  phone         TEXT,
  level         TEXT,                       -- '1F','1M','2M','3M'... : déduit ou saisi
  referee_level TEXT CHECK (referee_level IN ('AN1','AN2','AN3') OR referee_level IS NULL),
  is_referee    INTEGER NOT NULL DEFAULT 0, -- booléen séparé du niveau
  cap_number    INTEGER CHECK (cap_number IS NULL OR cap_number BETWEEN 1 AND 99),
  rating        REAL,                       -- note type FIFA (existante : 'note')
  deleted_at    TEXT
);

CREATE INDEX idx_players_club  ON players(club_id);
CREATE INDEX idx_players_level ON players(level);

CREATE TABLE player_positions (
  player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  team_id   INTEGER REFERENCES teams(id),   -- NULL = poste indépendant d'une équipe
  scope     TEXT NOT NULL CHECK (scope IN ('wished','assigned')),
  position  TEXT NOT NULL CHECK (position IN ('Ar','Pg','Pd','Ag','Ad','Avc','A','P')),
  PRIMARY KEY (player_id, team_id, scope, position)
);

CREATE INDEX idx_positions_team ON player_positions(team_id);

CREATE TABLE training_log (
  id           INTEGER PRIMARY KEY,
  player_id    INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  team_id      INTEGER REFERENCES teams(id),
  date         TEXT NOT NULL,               -- 'YYYY-MM-DD'
  activity     TEXT NOT NULL,
  duration_min INTEGER NOT NULL CHECK (duration_min > 0),
  intensity    INTEGER NOT NULL DEFAULT 5 CHECK (intensity BETWEEN 0 AND 10),
  comment      TEXT,
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX idx_training_log_player ON training_log(player_id, date);
```

### 3.3 Les décisions, une par une

**`birth_year` remplace `dob`.** Le raisonnement tient en une phrase : *le jour et le mois de naissance ne servent à rien dans l'application, mais ils sont une donnée personnelle* — donc on les supprime. L'année suffit à placer le membre dans sa catégorie d'âge (Cadet, Junior...), ce qui est l'unique usage. C'est le cas le plus pur du principe de minimisation RGPD : on ne stocke pas une donnée précise sans usage, même quand c'est facile.

**Deux colonnes pour l'arbitrage.** `is_referee` répond à « est-ce un arbitre ? » et `referee_level` à « à quel niveau ? », avec une contrainte CHECK qui interdit tout code inventé. La règle de cohérence (« un niveau implique le booléen ») est une validation applicative simple : un niveau AN sans `is_referee=1` serait une incohérence de saisie, pas un cas métier.

**`cap_number` : un entier borné.** La contrainte `BETWEEN 1 AND 99` fait de la base elle-même le premier garde-fou : le `'07'` en texte et les fautes de frappe disparaissent. C'est le même mécanisme que partout ailleurs dans cette migration : **la contrainte en base protège de tous les futurs bugs applicatifs, là où une vérification dans le code ne protège que des bugs que l'on a pensé à écrire.**

**`level` conservé, optionnel.** La catégorie est déductible de l'équipe pour les jeunes ; la colonne sert aux seniors, aux invités récurrents, et aux cas limites. On ne l'impose pas : la réalité du club n'est pas uniforme, et une colonne obligatoire jamais remplie est pire qu'une colonne facultative remplie quand c'est utile. À arbitrer avec le mainteneur.

**`rating` conserve la note existante.** La « note » actuelle (colonne `note`) devient `rating` : même nature (une donnée saisie), nouveau nom plus explicite. Le point de principe important pour la suite : **la note n'est jamais calculée en base**. Si la notation type FIFA arrive, elle se calcule dans l'application (à partir des compositions, postes tenus et scores qui vivent dans `training_side_players`), puis s'enregistre ici comme valeur ; un historique s'ajoute via une table `rating_history` si besoin. Une note calculée par un trigger en base serait un calcul caché, impossible à tester et à faire évoluer.

**Les postes deviennent une table à deux dimensions.** `player_positions` remplace les trois colonnes JSON par un principe unique : une ligne = un poste, avec un **scope** qui dit si c'est un souhait (`wished`) ou une affectation (`assigned`), et un `team_id` qui devient NULL pour les postes indépendants d'une équipe. Les questions qui exigeaient un parsing JSON deviennent des requêtes directes — et c'est précisément ce que le futur générateur d'équipes consommera :

```sql
-- Qui peut jouer arrière (poste souhaité), toutes équipes confondues
SELECT p.first_name, p.cap_number
FROM players p
JOIN player_positions pp ON pp.player_id = p.id
WHERE pp.scope = 'wished' AND pp.position = 'Ar' AND p.deleted_at IS NULL;

-- La fiche postes d'un joueur, souhaits et affectations mêlés
SELECT pp.scope, t.category, pp.position
FROM player_positions pp
LEFT JOIN teams t ON t.id = pp.team_id
WHERE pp.player_id = 3;
```

**`training_log` reste hors événement.** Décision d'interface importante : le carnet auto-déclaré n'est **pas** relié aux événements du club. La course du dimanche, l'EPS du mercredi ou la séance de musculation n'ont pas de ligne dans l'agenda du club, et il ne faut pas les inventer. La FK `team_id` optionnelle ne sert qu'aux entraînements rattachables à une équipe (une séance « Lundi Soir » notée par un Junior). Cette découpe évite de faire du carnet une copie de l'agenda : les deux répondent à des questions différentes (« qu'est-ce que le club organise ? » vs « qu'est-ce que le joueur fait ? »).

**Le carnet reprend les conventions générales.** Timestamps ISO (fin des millisecondes INTEGER), FK déclarées vers `players` et `teams`, clé primaire anonyme (l'ancienne clé composite qui codait joueur + événement dans une chaîne disparaît), index `(player_id, date)` qui sert déjà à la vue « ma semaine » de l'application.

## 4. Comment le domaine fonctionne, bout en bout

Le cycle de vie d'un membre, de son inscription à son départ, avec les trois tables du dossier :

```mermaid
flowchart TD
  i["Inscription au club"] --> p["players : fiche créée"]
  p --> pt["player_teams : affectation à une équipe"]
  p --> pp["player_positions : postes souhaités puis assignés"]
  p --> u["users : compte (0-1), connexion par lien magique"]
  pt --> a["attendance : présences aux événements"]
  a --> ts["training_side_players : compositions et scores"]
  p --> tl["training_log : le carnet auto-déclaré"]
  tl -->|"effort hebdo visible par le coach"| d["Décisions d'entraînement"]
  ts -->|"donnée d'entrée"| d
  pp -->|"préférences"| d
  p -->|"départ du club"| anon["Anonymisation : fiche vidée, historique conservé"]
```

La lecture à retenir : les **trois entrées du futur générateur d'équipes** (préférences de postes, compositions réelles, effort déclaré) se collectent toutes automatiquement par le simple usage quotidien de l'application. Rien ne se remplit « pour la base de données » ; la donnée utile est un sous-produit de ce que les membres font déjà.

## 5. Interface avec le reste du schéma

`players` est la table la plus référencée. Ses relations et leurs règles :


| Relation     | Tables                  | Contrainte                                | Pourquoi                                                                                   |
| ------------ | ----------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------ |
| appartient à | `clubs`                 | FK NOT NULL                               | Le multi-club passe par là ; un membre n'appartient qu'à un club à la fois                 |
| a un compte  | `players` × `users`     | 0-1, `UNIQUE(player_id)`                  | Un joueur au plus un compte ; un compte peut exister sans joueur (admin, coach non-joueur) |
| joue dans    | `player_teams`          | N-N, PK composite                         | Un joueur peut être dans plusieurs équipes (réalité du club actuel)                        |
| occupe       | `player_positions`      | N-N vers `teams`, `team_id` NULL possible | Le poste existe avant et après l'affectation d'équipe                                      |
| répond       | `attendance`            | N-N vers `events`                         | Le cœur fonctionnel (dossier events)                                                       |
| joue         | `training_side_players` | XOR `player_id`/`guest_id`                | Un alignement référence un membre OU un invité, jamais les deux                            |
| déclare      | `training_log`          | N-1 vers `players`                        | Le carnet est personnel ; `team_id` optionnel                                              |


Limite assumée et documentée : **un invité récurrent** (le même nom vu 20 fois dans les événements) n'est pas un `players`. S'il rejoint le club, on crée sa fiche, mais son historique d'invité reste rattachable seulement par le nom, pas par une clé. C'est un compromis volontaire : gérer des « membres en attente » ajouterait un état de plus au modèle pour un besoin qui n'existe pas encore. Si les statistiques d'invités deviennent un jour utiles, une table `guests` permanente s'ajoute sans toucher à ce domaine.

Invariant à valider avant bascule :

```sql
-- 10 joueurs actifs sans aucune équipe : normal (blessés, anciens, essais) ou anomalie ?
-- À faire trancher par le mainteneur AVANT d'ajouter une contrainte quelconque.
SELECT p.first_name
FROM players p
LEFT JOIN player_teams pt ON pt.player_id = p.id
WHERE p.deleted_at IS NULL AND pt.player_id IS NULL;   -- 10 lignes attendues
```

## 6. Migration, étape par étape

1. **Créer** les tables cibles ; construire `id_map_players` (`'001'` → entier), consommé par tous les autres dossiers.
2. **Nettoyer les données immédiates** : la `dob` erronée (2026) devient NULL (ou est corrigée si le mainteneur connaît la vraie date, dont on ne gardera d'ailleurs que l'année) ; `arbitre` est scindé en `is_referee` + `referee_level` ; `bonnet` est converti en `cap_number` (les `'07'` deviennent 7) ; `note` devient `rating`.
3. **Éclater les postes** : `postes_souhaites` → lignes `scope='wished'` ; `postes_competition` + `postes_competition_par_equipe` → lignes `scope='assigned'`, la clé JSON (`"1M"`, `"tm_..."`) étant résolue via `id_map_teams`. Dédupliquer (les trois colonnes se recouvrent).
4. **Migrer le carnet** : `training_notebook_entries` → `training_log` ; conversion ms → ISO, réécriture des références via les maps, nouveaux `id` (l'ancienne clé composite disparaît).
5. **Validation** avant bascule :

```sql
SELECT (SELECT COUNT(*) FROM players) = 83;                          -- aucun joueur perdu
SELECT COUNT(*) FROM players WHERE birth_year > 2026;                -- attendu : 0
SELECT COUNT(*) FROM players
WHERE cap_number IS NOT NULL AND (cap_number < 1 OR cap_number > 99); -- attendu : 0
SELECT COUNT(*) FROM training_log
WHERE length(created_at) != 20;                                      -- attendu : 0 (ISO partout)
```

## 7. RGPD : le principe de minimisation en pratique

Ce domaine est celui où la conformité ne se contente pas d'être technique : elle change le contenu des données. Le fil conducteur est un principe unique : **chaque colonne doit avoir un usage précis, et être stockée au niveau de précision minimal que cet usage requiert.**

- **`birth_year` au lieu de `dob`** : la catégorie d'âge ne dépend que de l'année. On arrête de stocker un jour et un mois qui ne servent à personne.
- **Tout est facultatif sauf le prénom** : 48 fiches sans nom de famille, 55 sans email et 21 sans téléphone fonctionnent déjà. La cible formalise cet état de fait au lieu d'imiter une complétude fictive.
- **Anonymisation au départ du club** : `first_name` devient `'Joueur'`, contacts et `birth_year` passent à NULL, `deleted_at` est posé. Les présences et alignements restent rattachés — c'est ce qui permet au club de garder des statistiques honnêtes (« 15 présents à l'entraînement », même des années plus tard) sans garder d'identité. La suppression physique d'une ligne `players` n'est permise que si elle n'a aucun historique.
- **Droit à l'export** (article 15) : la fiche + les présences + le carnet, sérialisés en JSON, en une requête — rendue possible précisément parce que rien n'est plus caché dans du JSON.
- **Mineurs** : si le club en accueille davantage, la politique (contacts du représentant légal plutôt que du mineur, pas de publication) est une décision d'association à écrire **avant** l'ouverture à d'autres clubs — ce n'est pas une contrainte technique, mais elle doit être documentée quelque part de visible.

## 8. Pérennité : comment ce schéma absorbe les évolutions

- **Notation type FIFA** : `players.rating` existe ; `rating_history (player_id, value, rated_by, rated_at)` s'ajoute si l'on veut tracer l'évolution. Le calcul vit dans l'application, alimenté par `training_side_players` (postes tenus, scores) : la matière première se collecte déjà, sans effort.
- **IA d'équilibrage** : les deux entrées du modèle existent dès la migration — `player_positions (wished)` pour les préférences, `training_side_players` pour le réel. Aucune migration le jour où l'on branche un modèle.
- **Multi-club** : `club_id` dès le DDL. Un joueur qui change de club reçoit une nouvelle ligne dans le nouveau club ; son historique de présence reste rattaché à l'ancienne ligne via `attendance`. C'est le choix le plus simple, à assumer explicitement (on ne « transfère » pas un historique entre clubs).
- **Multi-langue** : rien en base. Les postes (`Ar`, `Avc`...) sont des codes stables dont l'affichage traduit vit dans l'application.
- **Contacts d'urgence / familles** (évolution association plausible) : une table `player_contacts (player_id, name, phone, kind)` s'ajoute à côté, sans toucher à `players` — plutôt que d'ajouter des colonnes de plus à une table déjà large.
- **Performance** : 83 lignes aujourd'hui, quelques centaines à terme : la performance n'est jamais un critère dans ce domaine. Les index posés servent la cohérence (`club_id`) et les vues existantes (`level`, `player_id+date` du carnet), pas la vitesse.

## 9. Points de vigilance

1. **Les 10 joueurs sans équipe** : à faire trancher par le mainteneur avant d'ajouter une contrainte. S'ils sont légitimes (blessés, anciens, essais), aucun invariant ne doit les interdire.
2. **Le front lit `dob`** : la bascule vers `birth_year` touche l'affichage des catégories d'âge. Vérifier que l'âge exact (jour et mois) n'est utilisé nulle part — il ne l'est que pour les compétitions officielles, qui sont désormais hors périmètre.
3. **Les 3 colonnes `postes_*`** : vérifier dans le code laquelle est encore écrite avant de décider de la déduplication ; il y a probablement une seule source active, et les deux autres sont des restes.
4. **Le tri des noms accentués** (`Kaëlig`, `Loïc`, `Lounaé`) : SQLite ne trie pas l'accentuation nativement ; le tri « naturel » est un problème d'affichage applicatif, à traiter côté code (collation ou normalisation) et non en base.
5. **Les invités récurrents** : un invité vu 20 fois pourrait mériter une table `guests` permanente avec historique. Ne le faire que si le besoin de statistiques d'invités apparaît ; jusque-là, la limite assumée du §5 suffit.
6. **`updated_at` du carnet** : SQLite ne met pas à jour cette colonne automatiquement (contrairement à d'autres moteurs) ; le code applicatif doit le faire à chaque modification. À documenter, c'est une règle implicite facile à perdre.