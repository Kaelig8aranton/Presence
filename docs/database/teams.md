# Dossier table : `teams`

*Dossier n°1 de la documentation détaillée. C'est le premier de l'ordre de migration : le retrofit des identifiants d'équipes conditionne tout le reste (events, positions, invitations). Trame : aujourd'hui / cible / interface / pérennité, complétée du DDL complet, des index, de la migration et des règles de validation.*

---

## 1. Aujourd'hui

8 équipes, pas une de plus depuis deux ans. Le problème n'est pas le volume, c'est l'identité :

| `id_equipe` | Nature |
|---|---|
| `1M`, `1F`, `Cadet`, `Junior`, `Minime` | Libellé métier utilisé comme clé primaire, référencé dans 7 tables |
| `tm_1752052452105_99351`, `tm_1752052459619_5275`, `tm_1752052474429_17334`, `tm_1752056329186_39769` | ID technique généré à la création |

Tout se mélange : `player_teams.team_id` contient les deux formes, `events.id_equipe_convie` aussi, `team_face_orders.team_id` vaut `Junior`, et `training_notebook_entries.team_id` référence des libellés sans aucune clé étrangère. Le libellé « 1M » est à la fois un nom, une catégorie d'âge et une clé primaire : impossible de renommer une équipe sans casser les jointures.

Autres constats : `stats_2d` est NULL sur 100 % des lignes (fonctionnalité jamais livrée), `is_deleted`/`deleted_at` sont le doublet redondant standard, et `name` n'a pas de contrainte d'unicité sur les catégories.

## 2. Cible

### 2.1 DDL

```sql
CREATE TABLE clubs (
  id         INTEGER PRIMARY KEY,
  name       TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE teams (
  id         INTEGER PRIMARY KEY,
  club_id    INTEGER NOT NULL REFERENCES clubs(id),
  name       TEXT NOT NULL UNIQUE,
  category   TEXT,              -- libellé lisible : '1M', 'Junior', 'Cadet'...
  season     TEXT,              -- '2026-2027' ; NULL = pérenne
  deleted_at TEXT,
  CHECK (category IS NULL OR length(category) <= 20)
);

CREATE INDEX idx_teams_club ON teams(club_id);
```

### 2.2 Décisions

- **Clé = entier autoincrément.** L'identité lisible (`1M`) devient `category`, jamais une clé. On peut renommer, fusionner, créer une saison suivante sans toucher aux références.
- **`season`** : anticipe le renouvellement annuel des équipes sans dupliquer « Junior 2026 » / « Junior 2027 » en lignes désordonnées. NULL pour une équipe pérenne du club.
- **`stats_2d` supprimée** : jamais remplie en deux ans ; si les stats d'équipe reviennent, elles se calculent par agrégation (`attendance`, `training_sides`), elles ne se stockent pas.
- **Soft-delete unique** : `deleted_at`, plus de `is_deleted`.

## 3. Interface

| Relation | Table liée | Contrainte |
|---|---|---|
| appartient à | `clubs` | FK NOT NULL |
| regroupe | `player_teams` | FK NOT NULL, `player_id` + `team_id` PK composite |
| est coachée par | `team_coaches` | FK NOT NULL, `team_id` + `coach_id` PK composite |
| est visée par | `player_positions` | FK NULL (poste non lié à une équipe possible) |
| est conviée par | `event_invitations` | FK NULL (invité individuel possible) |

Invariants à imposer dès le DDL :

```sql
-- Un joueur actif au plus une fois par équipe (géré par la PK composite de player_teams)
-- Un coach d'une équipe dont il peut ne pas être membre : pas de contrainte additionnelle
```

## 4. Migration : le retrofit des identifiants

C'est l'opération critique du projet. 8 lignes, mais des références dans 7 tables.

### 4.1 Table de correspondance

```sql
CREATE TABLE id_map_teams (
  old_id TEXT PRIMARY KEY,   -- '1M' ou 'tm_1752052452105_99351'
  new_id INTEGER NOT NULL
);

INSERT INTO id_map_teams (old_id, new_id)
SELECT id_equipe, id FROM teams_new;
```

### 4.2 Réécriture des références

Ordre : d'abord les tables à FK simples, puis `events` (traitée dans son propre dossier, mais elle consomme la même `id_map_teams`).

```sql
UPDATE player_teams_new    SET team_id = (SELECT new_id FROM id_map_teams WHERE old_id = player_teams.team_id);
UPDATE team_coaches_new    SET team_id = (SELECT new_id FROM id_map_teams WHERE old_id = team_coaches.team_id);
UPDATE player_positions    SET team_id = (SELECT new_id FROM id_map_teams WHERE old_id = team_id)
                           WHERE team_id IS NOT NULL;
UPDATE event_invitations   SET team_id = (SELECT new_id FROM id_map_teams WHERE old_id = team_id)
                           WHERE team_id IS NOT NULL;
```

Cas particulier à traiter manuellement : `events.id_equipe_convie` et `events.team_id` contiennent des valeurs qui doivent matcher `id_map_teams` ; toute valeur hors map est un bug de données à journaliser (liste des événements orphelins à corriger avant bascule).

### 4.3 Validation avant bascule

```sql
-- 1. Aucune équipe perdue
SELECT COUNT(*) FROM id_map_teams;                 -- attendu : 8

-- 2. Aucune référence orpheline
SELECT COUNT(*) FROM player_teams_new pt
LEFT JOIN teams_new t ON t.id = pt.team_id WHERE t.id IS NULL;   -- attendu : 0
SELECT COUNT(*) FROM team_coaches_new tc
LEFT JOIN teams_new t ON t.id = tc.team_id WHERE t.id IS NULL;   -- attendu : 0

-- 3. Équipes vivantes sans membre (à expliquer, pas forcément un bug)
SELECT t.name FROM teams_new t
LEFT JOIN player_teams_new pt ON pt.team_id = t.id
WHERE pt.player_id IS NULL AND t.deleted_at IS NULL;

-- 4. Le libellé reste accessible
SELECT t.category, COUNT(pt.player_id) AS effectif
FROM teams_new t LEFT JOIN player_teams_new pt ON pt.team_id = t.id
GROUP BY t.category;
```

## 5. Pérennité

- **Multi-club** : `club_id` existe dès aujourd'hui ; un second club = une ligne `clubs` + ses `teams`. Aucune migration.
- **Multi-langue** : `category` est un code stable (`1M`, `Junior`) ; son affichage traduit est un problème d'application, pas de base.
- **Mini-tournoi d'entraînement** : n'utilise **pas** cette table. Les équipes ad hoc vivent dans `training_sides` (dossier dédié). C'est la décision structurante : `teams` reste la liste des équipes officielles du club, petite et stable.
- **Fusion/suppression d'équipe** : `deleted_at` + réaffectation des `player_teams` ; les historiques de présence restent rattachés aux événements, jamais aux équipes, donc une équipe supprimée ne perd aucune donnée.
- **IA d'équilibrage** : `category` fournit le niveau (1M/2M/3M) utilisé comme variable d'entrée ; le reste vient de `training_side_players`.

## 6. Points de vigilance

1. **`name` unique à l'échelle du club**, pas globale : en multi-club, deux clubs peuvent avoir un « Junior ». La contrainte `UNIQUE` simple ne suffira plus ; prévoir `UNIQUE (club_id, name)` dès maintenant plutôt que `UNIQUE (name)`.
2. **Le code applicatif** référence encore les anciens IDs : la bascule doit être atomique avec le déploiement, ou passer par une couche d'accès qui résout `old_id → new_id` le temps d'une transition.
3. **Les 8 lignes actuelles** : à vérifier avec le mainteneur que les 4 équipes `tm_...` et les 4 à libellé ne se recouvrent pas fonctionnellement (deux « équipes » pour le même groupe ?).