# Spec : Base de données, écarts avec le plan

Statut : à décider avant la migration
Origine : [fiche 9 de Lucas](../Lucas/09-ecarts-plan-base.md) et [plan de la base](../../database) de Reidrev

Ticket : à créer pour chaque point retenu
Lié à : [`docs/database`](../../database)

## Problème
Le plan de `docs/database` est une bonne base : identifiants uniques, table `clubs`, vraies relations. Quelques choix empêchent pourtant les idées de ces fiches, ou font perdre une fonction qui existe aujourd'hui. Il est plus simple de les régler **avant** la migration qu'après.

## Critères d'acceptation
- Étant donné chaque ligne du tableau ci-dessous, quand l'équipe l'a discutée, alors la décision est écrite dans `docs/database` ou dans un ADR.
- Étant donné la migration terminée, quand on compare avec aujourd'hui, alors aucune présence, aucun retard et aucun résultat de match d'entraînement n'est perdu.

## Hors périmètre
- Refaire le plan. Seuls les points ci-dessous sont en question.

## Droits
Le point 2 change la façon de lire les rôles. Voir la [fiche 3](03-roles-et-droits.md).

## Données (mineurs ?)
Oui, la migration touche toutes les fiches. Les essais se font sur une base inventée.

## Solution proposée

### Pour le multi-clubs
| | Le plan dit | Ce qu'il faudrait | Pourquoi |
|---|---|---|---|
| 1 | `players.club_id` : un seul club par joueur, nouvelle fiche en cas de changement | Une table `club_members`, et le club de licence à part | Un joueur s'entraîne dans plusieurs clubs. Deux fiches couperaient son historique en deux |
| 2 | `club_members` plus tard, rôle unique dans `users` | `club_members` dès le départ, avec le rôle et le gérant | On peut être coach ici et joueur là. L'ajouter après oblige à revoir tous les contrôles |
| 3 | `teams.name` unique dans toute la base | `UNIQUE (club_id, name)` | Deux clubs auront chacun leur « 1M ». Le document le signale déjà, mais le SQL ne le fait pas encore |

### Pour ne rien perdre
| | Le plan dit | À prévoir |
|---|---|---|
| 4 | `attendance.status` vaut présent, absent ou inconnu | Ajouter « ne joue pas » : le bouton existe aujourd'hui, pour quelqu'un qui vient sans jouer |
| 5 | Le score est sur l'équipe d'entraînement | Garder plusieurs matchs par séance : aujourd'hui on peut en enregistrer plusieurs entre les mêmes équipes, chacun avec son score |
| 6 | L'historique `audit_logs` sort de la base | Le bouton « Rétablir » de l'historique lit cette table. Il faut le remplacer, ou décider de le retirer |
| 7 | Les numéros de fiche deviennent des entiers | Des droits sont écrits dans le code avec les anciens numéros (`"003"`, `"022"`). Il faut les reporter dans la même version, sinon ils disparaissent |
| 8 | L'année de naissance remplace la date | Suffisant pour les catégories. La fiche joueur affiche aujourd'hui la date complète et l'âge (`Players.tsx`, ligne 800) : il faut l'adapter |

### Pour les notes et le carnet
| | Le plan dit | À prévoir |
|---|---|---|
| 9 | `players.rating` : une seule note par joueur | Une note par catégorie, avec historique : tables de la [fiche 8](08-notes-des-joueurs.md) |
| 10 | `training_log` n'est pas relié aux événements | Le carnet Prisme garde une intensité et un commentaire sur les séances du club. Ajouter une colonne `event_id` qui peut être vide, sinon ce lien est perdu |
| 11 | `team_face_orders` est supprimée, l'ordre passe côté navigateur | La fiche de Kaëlig décrit un ordre sauvegardé. À trancher : ordre partagé par l'équipe, ou propre à chaque appareil |
| 12 | L'année de naissance remplace la date | Suffisant aussi pour la Régularité, à un an près |

Pour le point 5, une table de plus suffit :

```sql
CREATE TABLE training_side_matches (
  id         INTEGER PRIMARY KEY,
  event_id   INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  side_a_id  INTEGER NOT NULL REFERENCES training_sides(id),
  side_b_id  INTEGER NOT NULL REFERENCES training_sides(id),
  score_a    INTEGER NOT NULL DEFAULT 0,
  score_b    INTEGER NOT NULL DEFAULT 0,
  played_at  TEXT NOT NULL,
  created_by INTEGER REFERENCES users(id),
  CHECK (side_a_id <> side_b_id)
);
```

### Deux détails du SQL
- `event_invitations` et `training_side_players` ont une clé primaire avec des colonnes qui peuvent être vides. SQLite accepte alors deux lignes identiques. Des index uniques partiels règlent ce point, par exemple :

```sql
CREATE UNIQUE INDEX one_team_invitation
  ON event_invitations (event_id, team_id) WHERE team_id IS NOT NULL;
CREATE UNIQUE INDEX one_user_invitation
  ON event_invitations (event_id, user_id) WHERE user_id IS NOT NULL;
```

- Une requête de `training_sides et training_side_players.md` lit `events.deleted_at`, mais cette colonne n'est pas dans la table `events` proposée. Sans elle, la corbeille des séances disparaît aussi.

### Ce qu'on ajoute
Chaque idée a ses tables, décrites dans sa fiche : saisons et catégories ([2](02-clubs-et-appartenance.md)), changements de rôle ([3](03-roles-et-droits.md)), demandes ([4](04-inscription.md)), demandes sur les données ([5](05-donnees-personnelles.md)), ouvertures et places ([6](06-seances-ouvertes.md)), historique des réponses ([7](07-presences-fiables.md)), notes et tests ([8](08-notes-des-joueurs.md)).

## Découpage en tickets
Une décision par ticket, en commençant par les points 1 à 3.

## Questions ouvertes
- Le journal sort-il vraiment de la base ? Lucas préfère garder le plus de choses possible en base. Une solution : garder en base qui a fait quoi et quand, sans le contenu personnel.
- Dans quel ordre passent la migration et les corrections des bugs actuels ?

## Issues liées
- [#8](https://github.com/Kaelig8aranton/Presence/issues/8) : annuler une suppression depuis l'historique perd les présences et les équipes.
- [#9](https://github.com/Kaelig8aranton/Presence/issues/9) : l'import JSON échoue dès que le fichier contient une séance.
- [#10](https://github.com/Kaelig8aranton/Presence/issues/10) : la sauvegarde automatique ne contient pas les dernières modifications. Proposition : la corriger avant la migration, pour pouvoir revenir en arrière.
- [#13](https://github.com/Kaelig8aranton/Presence/issues/13) : une équipe ne peut pas reprendre le nom d'une équipe supprimée.
