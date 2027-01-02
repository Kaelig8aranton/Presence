# Spec : Rôles et droits par club

Statut : retenu
Origine : [fiche 3 de Lucas](../Lucas/03-roles-et-droits.md)

Ticket : à créer
Dépend de : [clubs et appartenance](02-clubs-et-appartenance.md)

## Problème
Le rôle est aujourd'hui unique pour toute l'application. Avec plusieurs clubs, un joueur peut être coach dans un club et simple joueur dans un autre. Il faut aussi une personne responsable des données de chaque club.

Le plan de la base prévoit une table des rôles par club « plus tard ». La proposition est de la créer dès le départ : l'ajouter après obligerait à revoir tous les contrôles une deuxième fois.

## Critères d'acceptation
- Étant donné un coach du club A, simple joueur au club B, quand il ouvre B, alors il n'a aucun droit de coach dans B.
- Étant donné un joueur, quand il répond à une séance, alors il répond seulement pour lui-même.
- Étant donné un coach ou un admin, quand un joueur a oublié de répondre, alors il peut répondre à sa place, et l'application garde qui l'a fait.
- Étant donné un joueur ou un coach, quand il essaie de nommer un coach, alors le serveur refuse. Seul un admin du club peut le faire.
- Étant donné un club avec un seul gérant, quand on essaie de le retirer, alors l'application refuse et demande d'en nommer un autre.
- Étant donné une personne retirée d'un club, quand elle recharge l'application, alors elle n'y a plus accès, sans attendre une reconnexion.

## Hors périmètre
- Des rôles personnalisés créés par chaque club.
- Les droits particuliers déjà attribués à deux fiches de joueurs : ils restent tels quels. Voir la [fiche 13](13-base-de-donnees.md).

## Droits
Chaque droit s'arrête au club où la personne a le rôle.

| Action | Joueur | Coach | Admin du club | Gérant |
|---|---|---|---|---|
| Répondre pour soi | oui | oui | oui | oui |
| Répondre pour un autre | non | oui | oui | oui |
| Modifier sa fiche | oui, sauf ses équipes | oui | oui | oui |
| Gérer les autres fiches | non | oui | oui | oui |
| Gérer les équipes et la corbeille | non | oui | oui | oui |
| Voir les coordonnées | soi et ses équipes | tout le club | tout le club | tout le club |
| Ouvrir une séance aux extérieurs | non | non | oui | oui |
| Voir les notes des joueurs (Lagny) | à décider | ses équipes | non, sauf accès donné | non, sauf accès donné |
| Accepter une demande d'entrée | non | non | oui | oui |
| Nommer ou retirer un coach | non | non | oui | oui |
| Nommer ou retirer un admin | non | non | non | oui |
| Nommer un autre gérant | non | non | non | oui |
| Traiter une demande sur les données personnelles | non | non | non | oui |

Le **gérant** est un admin avec trois pouvoirs de plus. Un club peut en avoir plusieurs. Pour Lagny : Kaëlig d'abord, puis Lucas.

Le **super-admin** gère la plateforme : il crée un club et choisit son premier gérant.

**Notes des joueurs.** L'accès à toutes les notes est donné à des personnes, pas à un rôle : Kaëlig, Lucas et Reidrev. Détail dans la [fiche 8](08-notes-des-joueurs.md).

**Carnet et exports.** Leurs droits dépendent aussi de l'équipe. Voir les fiches [10](10-carnet-prisme.md) et [11](11-exports-pdf-zip.md).

## Données (mineurs ?)
Oui : ces droits décident qui voit les coordonnées de mineurs. Voir la [fiche 5](05-donnees-personnelles.md).

## Solution proposée
- Le rôle est lu dans `club_members` à chaque demande, jamais mémorisé dans la connexion.
- Une seule fonction du serveur répond à la question « cette personne a-t-elle ce rôle dans le club de cet objet ? ».
- Chaque changement de rôle est enregistré :

```sql
CREATE TABLE club_role_changes (
  id          INTEGER PRIMARY KEY,
  club_id     INTEGER NOT NULL REFERENCES clubs(id),
  player_id   INTEGER NOT NULL REFERENCES players(id),
  old_role    TEXT,
  new_role    TEXT,                       -- NULL = retiré du club
  old_manager INTEGER NOT NULL DEFAULT 0,
  new_manager INTEGER NOT NULL DEFAULT 0,
  changed_by  INTEGER REFERENCES users(id),
  changed_at  TEXT NOT NULL
);
```

- `attendance` garde qui a répondu : une colonne `answered_by` et une colonne `answered_at`.

## Découpage en tickets
1. Lire le rôle dans `club_members`, avec Lagny seul.
2. Appliquer le tableau des droits, avec un test par ligne.
3. Écran des membres et des rôles pour l'admin et le gérant.
4. Historique des changements de rôle.

## Questions ouvertes
- Un coach gère-t-il toutes les équipes du club ou seulement les siennes ? Proposition : toutes, plus simple pour un petit club. Les notes, le carnet et les exports restent limités aux équipes qu'il coache.
