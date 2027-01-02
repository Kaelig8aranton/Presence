# Spec : Multi-clubs, vue d'ensemble

Statut : retenu
Origine : [fiche 1 de Lucas](../Lucas/01-multi-clubs.md)

Ticket : à créer

## Problème
L'application sert un seul club. Or des joueurs ont leur licence dans un club et s'entraînent aussi dans un autre. Aujourd'hui, il faudrait installer une application par club, et ces joueurs auraient deux comptes.

## Critères d'acceptation
- Étant donné deux clubs A et B, quand un membre de A ouvre l'application, alors il ne voit aucun joueur, aucune équipe et aucune séance de B.
- Étant donné un joueur membre d'un seul club, quand il se connecte, alors il arrive directement dans son club.
- Étant donné un joueur membre de plusieurs clubs, quand il se connecte, alors il choisit son club dans une liste, et peut en changer ensuite.
- Étant donné un joueur membre de deux clubs, quand il répond présent dans le club B, alors sa réponse apparaît seulement dans B.
- Étant donné que Lagny est encore le seul club, quand on installe cette version, alors les comptes, séances, équipes, présences et notifications sont inchangés.

## Hors périmètre
- Les groupes entre clubs de la branche `feat/multi-club-groups` : c'est une fonctionnalité à part.
- Un changement de technologie. On garde Node, Express, SQLite et React.
- Un annuaire public des clubs et des joueurs.

## Droits
Les droits s'arrêtent aux clubs où la personne a un rôle. Détail dans la [fiche 3](03-roles-et-droits.md).

## Données (mineurs ?)
Oui, l'application contient des mineurs. Un club ne reçoit jamais les coordonnées des membres d'un autre club. Détail dans la [fiche 5](05-donnees-personnelles.md).

## Solution proposée
**Ce que voit le joueur**
1. Il se connecte comme aujourd'hui.
2. S'il a plusieurs clubs, l'écran « Mes clubs » affiche le nom, la couleur et son rôle dans chacun.
3. Le nom du club ouvert reste affiché en haut, et permet d'en changer.
4. Dans Réglages, il peut demander à rejoindre un autre club.

**Ce que fait le serveur**
- Chaque équipe et chaque séance appartient à un club (`club_id`).
- Le serveur retrouve le club à partir de l'objet demandé. Il ne fait pas confiance au club envoyé par le navigateur.
- L'application garde ses adresses actuelles et ajoute le club : `GET /api/data?clubId=…`.
- Une notification ouvre le bon club.

**Ce qu'on enregistre en base** : les clubs, les adhésions, les demandes, les places ouvertes et les saisons, chacun dans sa table. Les tables sont décrites dans les fiches 2, 4 et 6.

## Découpage en tickets
Un ticket par ligne, dans cet ordre :
1. Tables des clubs et des adhésions, rattachement de Lagny. Aucun changement visible.
2. Droits et filtres par club, côté serveur.
3. Création d'un club et écran « Mes clubs ».
4. Demandes de compte et de club ([fiche 4](04-inscription.md)).
5. Séances ouvertes aux extérieurs ([fiche 6](06-seances-ouvertes.md)).
6. Catégorie d'âge séparée du niveau ([fiche 2](02-clubs-et-appartenance.md)).

Les notes des joueurs ([fiche 8](08-notes-des-joueurs.md)) restent réservées à Lagny : un nouveau club ne voit pas cette fonction.

Chaque étape est testée avec deux clubs inventés : on cherche les données de l'un dans toutes les réponses de l'autre.

## Questions ouvertes
- La branche `feat/multi-club-groups` contient déjà des tables `clubs` et `club_memberships`. Repart-on d'elle ou du nouveau plan de `docs/database` ?
- Le carnet Prisme et les exports restent par équipe. Faut-il plus tard les ouvrir aux groupes entre clubs, comme l'équipe de France ? Voir la [fiche 11](11-exports-pdf-zip.md).
- Quel est le deuxième club, et quand ?
