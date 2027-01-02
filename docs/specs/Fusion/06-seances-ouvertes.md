# Spec : Séances ouvertes aux extérieurs

Statut : règle retenue, détails à décider
Origine : [fiche 6 de Lucas](../Lucas/06-seances-ouvertes.md)

Ticket : à créer
Dépend de : [clubs et appartenance](02-clubs-et-appartenance.md)

## Problème
Un club accueille parfois des joueurs d'autres clubs à une séance. Aujourd'hui, un coach les ajoute à la main comme invités. On ne sait pas à l'avance combien viendront, et leur présence n'apparaît pas dans leur propre historique.

## Critères d'acceptation
- Étant donné une nouvelle séance, quand elle est créée, alors elle est **fermée** aux extérieurs.
- Étant donné le club de Lagny, quand un joueur ou un coach essaie d'ouvrir une séance, alors le serveur refuse. Seul un admin peut le faire.
- Étant donné un autre club, quand une séance est à ouvrir, alors ce sont les représentants de ce club qui choisissent.
- Étant donné une séance normale, quand un joueur d'un autre club ouvre l'application, alors il ne la voit pas.
- Étant donné une séance ouverte avec 5 places, quand un joueur extérieur s'inscrit, alors il lui reste 4 places affichées.
- Étant donné une seule place restante, quand deux joueurs s'inscrivent au même moment, alors un seul est accepté, et l'autre est prévenu.
- Étant donné un joueur extérieur inscrit, quand il se désinscrit, alors la place se libère.
- Étant donné un joueur extérieur inscrit, quand le coach ouvre la séance, alors il voit son nom et son club, pas ses coordonnées.
- Étant donné une séance annulée, quand elle était ouverte, alors les extérieurs inscrits sont prévenus.

## Hors périmètre
- Ouvrir toutes les séances d'un club d'un coup.
- Une liste d'attente quand la séance est complète.
- Les tournois.

## Droits
- **Lagny** : toutes les séances sont fermées. Un admin peut en ouvrir une et choisir le nombre de places.
- **Autres clubs** : les représentants du club choisissent.
- Un joueur extérieur doit avoir un compte. Il ne voit ni la liste des présents, ni les autres séances du club.

## Données (mineurs ?)
Oui. Le club qui accueille voit le nom et le club d'origine, rien de plus.

## Solution proposée
Une case « Ouvrir aux extérieurs » et un nombre de places dans la séance. Les joueurs trouvent ces séances dans une liste à part : club, date, horaire, lieu, places restantes.

```sql
CREATE TABLE event_openings (
  event_id   INTEGER PRIMARY KEY REFERENCES events(id) ON DELETE CASCADE,
  capacity   INTEGER CHECK (capacity IS NULL OR capacity > 0),  -- NULL = sans limite
  opened_by  INTEGER REFERENCES users(id),
  opened_at  TEXT NOT NULL,
  closes_at  TEXT                     -- fin des inscriptions
);

CREATE TABLE event_guest_bookings (
  event_id     INTEGER NOT NULL REFERENCES event_openings(event_id) ON DELETE CASCADE,
  player_id    INTEGER NOT NULL REFERENCES players(id),
  from_club_id INTEGER REFERENCES clubs(id),
  booked_at    TEXT NOT NULL,
  canceled_at  TEXT,
  PRIMARY KEY (event_id, player_id)
);
```

Le nombre de places est vérifié au moment même de l'inscription, dans une seule commande SQL. Les invités ajoutés à la main (`guest_appearances` dans le plan de la base) comptent aussi.

## Découpage en tickets
1. Ouvrir une séance et fixer les places.
2. Liste des séances ouvertes et inscription.
3. Notifications aux extérieurs inscrits.

## Questions ouvertes
- « Représentants du club » est compris ici comme les admins et les gérants de la [fiche 3](03-roles-et-droits.md). À confirmer.
- Une inscription est-elle acceptée tout de suite tant qu'il reste une place ? Proposition : oui, l'ouverture vaut accord.
- Un joueur extérieur participe-t-il au tirage des équipes d'entraînement ? Proposition : oui, sans note. Le tirage utilise alors la règle de repli de la [fiche 9](09-tirage-des-equipes.md).
