# Dossier table : `training_sides` et `training_side_players`

*Dossier n°3 de la documentation détaillée. C'est la table pivot des évolutions sportives : les équipes d'entraînement ad hoc, leurs compositions, leurs scores, et à terme la donnée qui alimentera l'IA d'équilibrage. Elle remplace deux mécanismes actuels qui se doublonnent.*

---

## 1. Aujourd'hui

Deux mécanismes incompatibles coexistent :

**`events.training_teams` (JSON, 22 lignes non-NULL)** — les équipes d'entraînement stockées dans la table `events`, avec **deux formats mélangés** :

```json
// Format A : tableau d'IDs simples
[["021","025","026","023","002","024","047","008"],["003","001","023"]]
// Format B : tableau d'objets avec position
[[{"id":"003","position":"Unknown"},{"id":"040","position":"Ar"}], ...]
```

Aucune clé étrangère possible, aucun regroupement par poste, aucun score. Le générateur d'équipes actuel écrit dans ce champ, sans garantie de format.

**`training_matches` (table, 1 ligne en deux ans)** — les matchs d'entraînement avec scores, mais joueurs en JSON (`team_a_players`, `team_b_players`) : à peine plus exploitable, et jamais adopté.

Bilan : la donnée la plus intéressante du système (qui a joué où, avec quel résultat) est celle qui est stockée de la moins exploitable des manières. Les 294 lignes de `training_positions_history` en gardent une trace partielle, mais seulement sur 14 événements.

## 2. Cible

### 2.1 DDL

```sql
CREATE TABLE training_sides (
  id         INTEGER PRIMARY KEY,
  event_id   INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  label      TEXT NOT NULL DEFAULT 'A',   -- 'A', 'B', 'C', ou 'Bleus'/'Rouges'
  score      INTEGER,                     -- NULL = pas de match joué (simple tri)
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX idx_sides_event ON training_sides(event_id);

CREATE TABLE training_side_players (
  side_id   INTEGER NOT NULL REFERENCES training_sides(id) ON DELETE CASCADE,
  player_id INTEGER REFERENCES players(id),      -- NULL si invité
  guest_id  INTEGER REFERENCES guest_appearances(id), -- NULL si membre
  position  TEXT NOT NULL DEFAULT 'Unknown'
              CHECK (position IN ('Ar','Pg','Pd','Ag','Ad','Avc','Unknown')),
  PRIMARY KEY (side_id, player_id, guest_id)
);
```

### 2.2 Décisions de conception

| Décision | Pourquoi |
|---|---|
| Une équipe = une ligne, pas un tableau JSON | Chaque composition devient requêtable : « qui a joué en Ar au cours des 10 derniers entraînements » est une requête, pas un parse. |
| `score` sur le side, pas sur un match | Un entraînement peut avoir 2, 3 équipes ou plus (mini-tournoi) : le score est une propriété de l'équipe sur cet événement, pas d'une paire. Deux sides d'un même `event_id` = un match. |
| `player_id` OU `guest_id`, jamais les deux | Un invité qui joue n'est pas un `players` fantôme ; la CHECK applicative interdit les deux NULL et les deux NOT NULL. |
| `position` avec valeur `'Unknown'` | Le format B actuel contient déjà des `position: "Unknown"` : mieux vaut une valeur explicite dans la contrainte qu'un NULL qui fausse les statistiques par poste. |
| Label libre, pas une FK vers `teams` | Les sides ne sont pas des équipes officielles. C'est la correction de l'erreur des `tm_...`. |

## 3. Interface

| Relation | Table liée | Contrainte |
|---|---|---|
| appartient à | `events` | FK NOT NULL, CASCADE |
| aligne | `players` | FK NULL (XOR `guest_id`) |
| aligne | `guest_appearances` | FK NULL (XOR `player_id`) |
| complétée par | `training_positions_history` | Historique temporel des positions (voir §6) |

Requêtes d'usage qui deviennent triviales (impossibles aujourd'hui en JSON) :

```sql
-- Sélections par poste sur les 10 derniers entraînements (base de l'IA)
SELECT p.id, sp.position, COUNT(*) AS selections
FROM training_side_players sp
JOIN training_sides s ON s.id = sp.side_id
JOIN events e ON e.id = s.event_id
JOIN players p ON p.id = sp.player_id
WHERE e.kind = 'training' AND e.deleted_at IS NULL
GROUP BY p.id, sp.position
ORDER BY p.id, selections DESC
LIMIT 100;

-- Bilan W/L d'un joueur en matchs d'entraînement
SELECT sp.player_id,
       SUM(CASE WHEN my.score > opp.score THEN 1 ELSE 0 END) AS wins,
       SUM(CASE WHEN my.score < opp.score THEN 1 ELSE 0 END) AS losses
FROM training_side_players me
JOIN training_sides my  ON my.id = me.side_id
JOIN events e           ON e.id = my.event_id
JOIN training_sides opp ON opp.event_id = e.id AND opp.id != my.id
JOIN training_side_players sp ON sp.side_id = my.id
WHERE my.score IS NOT NULL
GROUP BY sp.player_id;
```

## 4. Migration

1. **Créer** les deux tables.
2. **Éclater `events.training_teams`** : une passe hors SQLite qui gère les deux formats (format A : position par défaut `'Unknown'` ; format B : position lue). Chaque sous-tableau = une ligne `training_sides` (labels A, B, C... dans l'ordre). Les `guest_<ts>` du JSON pointent vers `guest_appearances` via la map d'ids events.
3. **Absorber `training_matches`** (1 ligne) : son `event_id` + les deux équipes + les deux scores → 2 lignes `training_sides` avec score, joueurs en `training_side_players`.
4. **`training_positions_history`** : voir §6 — fusion ou conservation.
5. **Validation** : nombre d'alignements total (somme des longueurs de tous les sous-tableaux JSON + 1 ligne training_matches), zéro ligne avec `player_id` et `guest_id` simultanément NULL ou NOT NULL, zéro `player_id` inexistant.

```sql
-- Contrôles post-migration
SELECT COUNT(*) FROM training_side_players
WHERE (player_id IS NULL) = (guest_id IS NULL);        -- attendu : 0

SELECT COUNT(*) FROM training_side_players sp
LEFT JOIN players p ON p.id = sp.player_id
WHERE sp.player_id IS NOT NULL AND p.id IS NULL;       -- attendu : 0
```

## 5. Pérennité

- **IA d'équilibrage des équipes** : c'est le jeu de données du modèle, collecté en continu et sans effort. Entrées naturelles : `player_positions` (poste souhaité/assigné), historique des `training_side_players` (postes réellement tenus), `training_sides.score` (résultat). Aucune migration le jour où l'on branche un modèle.
- **Mini-tournoi d'entraînement** : n sides par événement au lieu de 2 ; si des phases/poules deviennent nécessaires, `tournament_rounds (id, event_id, round_no, side_a_id, side_b_id)` se greffe sur `training_sides` sans toucher aux tables existantes.
- **Notation type FIFA** : le score d'un side + les performances par poste fournissent la matière d'une note contextuelle ; `players.rating` (ou sa future `rating_history`) reste la note persistée, jamais calculée à la volée dans cette table.
- **Multi-club** : hérite du périmètre via `events.club_id` ; pas de colonne propre nécessaire.
- **Volume** : ~2 entraînements par semaine × 2 sides × 15 joueurs ≈ 3 000 lignes/an : négligeable, indexables sans réflexion.

## 6. Point ouvert : `training_positions_history`

Deux options, à trancher à l'étape 6 de la migration :

1. **Fusionner** dans `training_side_players` : l'historique actuel (294 lignes, 14 événements) ne couvre que les compositions passées, que cette table reconstruit déjà. Avantage : une seule source de vérité.
2. **Conserver** : utile seulement si l'on veut tracer l'évolution de position d'un joueur dans le temps y compris hors de son side final, ou des positions essayées puis abandonnées.

Recommandation : fusionner, et si le besoin d'historique d'essais réapparaît, le tracer alors comme des `training_side_players` de brouillon (statut), pas comme une table parallèle.

## 7. Points de vigilance

1. **Le générateur actuel** écrit le JSON `training_teams` : la bascule doit remplacer ce code en même temps que la migration, sinon les deux sources divergent.
2. **XOR player/guest** : à imposer aussi côté application (contrainte CHECK impossible en SQLite sur deux colonnes de tables différentes ; une table `guest_appearances` par événement la rend toutefois exprimable par une vue).
3. **Scores négatifs ou aberrants** : ajouter un `CHECK (score IS NULL OR score >= 0)`.