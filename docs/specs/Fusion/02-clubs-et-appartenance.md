# Spec : Clubs et appartenance des joueurs

Statut : règles retenues, tables à valider avec le plan de la base
Origine : [fiche 2 de Lucas](../Lucas/02-clubs-et-appartenance.md)

Ticket : à créer
Dépend de : [vue d'ensemble](01-multi-clubs.md)

## Problème
Dans le hockey subaquatique, un joueur a une licence dans un seul club, mais il peut s'entraîner dans plusieurs. Le plan actuel de la base prévoit un seul club par joueur (`players.club_id`). Il ne peut pas représenter ce cas.

Le champ `level` mélange aussi deux choses : l'âge (« Junior », « Cadet ») et le niveau de compétition.

## Critères d'acceptation
- Étant donné un joueur licencié au club A, quand le club B l'accepte à l'entraînement, alors il est membre des deux clubs avec une seule fiche et un seul compte.
- Étant donné un joueur licencié dans un club qui n'utilise pas l'application, quand on crée sa fiche, alors on peut écrire le nom de ce club.
- Étant donné deux clubs, quand chacun crée une équipe « 1M », alors les deux équipes existent sans conflit.
- Étant donné un joueur dont l'année de naissance est connue, quand une nouvelle saison commence, alors sa catégorie change toute seule.
- Étant donné un joueur surclassé, quand un coach corrige sa catégorie, alors la correction vaut pour la saison en cours seulement.
- Étant donné un joueur qui quitte le club B, quand on retire son adhésion, alors sa fiche et son historique au club A ne changent pas.

## Hors périmètre
- La vérification de la licence auprès de la fédération.
- Les transferts officiels entre clubs.

## Droits
- Un admin de club ajoute et retire les membres de son club.
- Un club ne peut déclarer la licence d'un joueur que pour lui-même.
- Un coach ou un admin corrige la catégorie.

## Données (mineurs ?)
Oui. L'année de naissance suffit pour calculer la catégorie : le jour et le mois ne sont pas nécessaires. C'est aussi ce que prévoit `docs/database/player.md`.

## Solution proposée
**Catégories.** La catégorie est calculée avec l'année de naissance, puis un coach ou un admin peut la corriger, par exemple pour un surclassement. L'âge sportif est l'année de fin de la saison moins l'année de naissance. Exemple pour 2025/2026 : né en 2007, 2026 - 2007 = 19, donc adulte. Valeurs retenues :

| Catégorie | Âge |
|---|---|
| Poussin | moins de 10 ans |
| Benjamin | 10 à 12 ans |
| Minime | 13 à 14 ans |
| Cadet | 15 à 16 ans |
| Junior | 17 à 18 ans |
| Adulte (« élite » pour la fédération) | 19 ans et plus |

Source : [règlement FFESSM, 4 octobre 2025](https://hockeysub.ffessm.fr/actualites/mise-a-jour-de-la-reglementation-du-hockey-subaquatique). Les limites sont enregistrées dans une table, par saison : si la fédération les change, on modifie la base et pas le code.

**Tables proposées**, avec les identifiants entiers du plan de `docs/database` :

```sql
CREATE TABLE clubs (
  id              INTEGER PRIMARY KEY,
  name            TEXT NOT NULL UNIQUE,
  color           TEXT NOT NULL DEFAULT '#3b82f6',
  description     TEXT,
  public_calendar INTEGER NOT NULL DEFAULT 0 CHECK (public_calendar IN (0, 1)),
  created_at      TEXT NOT NULL
);

-- Un joueur peut avoir plusieurs lignes : une par club où il s'entraîne
CREATE TABLE club_members (
  club_id    INTEGER NOT NULL REFERENCES clubs(id),
  player_id  INTEGER NOT NULL REFERENCES players(id),
  role       TEXT NOT NULL DEFAULT 'player'
             CHECK (role IN ('admin', 'coach', 'player', 'guest')),
  is_manager INTEGER NOT NULL DEFAULT 0 CHECK (is_manager IN (0, 1)),
  joined_at  TEXT NOT NULL,
  left_at    TEXT,                    -- NULL = toujours membre
  added_by   INTEGER REFERENCES users(id),
  PRIMARY KEY (club_id, player_id),
  CHECK (is_manager = 0 OR role = 'admin')
);

CREATE TABLE seasons (
  id         INTEGER PRIMARY KEY,
  label      TEXT NOT NULL UNIQUE,    -- '2026-2027'
  starts_on  TEXT NOT NULL,
  ends_on    TEXT NOT NULL
);

-- Limites d'âge, modifiables sans toucher au code
CREATE TABLE season_categories (
  season_id INTEGER NOT NULL REFERENCES seasons(id),
  category  TEXT NOT NULL CHECK (category IN
            ('poussin','benjamin','minime','cadet','junior','adulte')),
  min_age   INTEGER NOT NULL,
  max_age   INTEGER,                  -- NULL = sans limite
  PRIMARY KEY (season_id, category)
);

-- Corrections à la main (surclassement), gardées saison par saison
CREATE TABLE player_category_overrides (
  player_id  INTEGER NOT NULL REFERENCES players(id),
  season_id  INTEGER NOT NULL REFERENCES seasons(id),
  category   TEXT NOT NULL,
  reason     TEXT,
  changed_by INTEGER REFERENCES users(id),
  changed_at TEXT NOT NULL,
  PRIMARY KEY (player_id, season_id),
  FOREIGN KEY (season_id, category)
    REFERENCES season_categories(season_id, category)
);
```

Colonnes à changer dans `players` :
- `club_id` est remplacé par `license_club_id`, vide si le club de licence n'est pas dans l'application ;
- `license_club_name` garde alors le nom écrit à la main ;
- `level` garde seulement le niveau de compétition.

Dans `teams` : `UNIQUE (club_id, name)` au lieu d'un nom unique dans toute la base.

## Découpage en tickets
1. Tables `clubs` et `club_members`, tous les joueurs actuels rattachés à Lagny.
2. `teams.club_id` et nom d'équipe unique par club.
3. Saisons, catégories et corrections.
4. Nettoyage de `level`.

## Questions ouvertes
- `level` sert aussi à placer un joueur sans équipe dans les équipes d'entraînement. Il faut garder ce comportement pendant le nettoyage.
- L'adhésion est liée à la fiche joueur. Que fait-on d'un compte admin sans fiche joueur ?

## Issues liées
- [#13](https://github.com/Kaelig8aranton/Presence/issues/13) : une équipe ne peut pas reprendre le nom d'une équipe supprimée. Même cause : le nom est unique dans toute la base.
