# Spec : Données personnelles et mineurs

Statut : retenu, un point légal à vérifier
Origine : [fiche 5 de Lucas](../Lucas/05-donnees-personnelles.md), complétée par les droits des fiches 1 et 2 de Kaëlig

Ticket : à créer

## Problème
Le club compte des mineurs. Avec plusieurs clubs, plus de personnes utilisent la même application : il faut écrire noir sur blanc qui voit quoi, qui est responsable, et combien de temps on garde les données. Le plan de la base demande aussi d'écrire cette règle avant d'accueillir un autre club.

## Critères d'acceptation
- Étant donné un visiteur sans compte, quand il ouvre le calendrier d'un club qui l'a rendu visible, alors il voit la date, l'heure, le lieu et le type de séance. Il ne voit ni les présents, ni les absents, ni aucun nom.
- Étant donné un joueur, quand il ouvre la fiche d'un membre d'une autre équipe, alors il voit son nom mais pas ses coordonnées.
- Étant donné un coach, quand il ouvre une fiche de son club, alors il voit les coordonnées. Il ne voit les notes que des joueurs des équipes qu'il coache.
- Étant donné un joueur licencié à A qui s'entraîne à B, quand un membre de B ouvre le carnet d'entraînement, alors il ne voit pas l'entraînement personnel de ce joueur.
- Étant donné une demande d'accès ou de suppression, quand le gérant la traite, alors la date et la réponse sont enregistrées.
- Étant donné une fiche dont une information est masquée, quand quelqu'un l'enregistre, alors l'information masquée n'est pas effacée.

## Hors périmètre
- La vérification d'identité.
- Les données médicales.

## Droits

| Donnée | Sans compte | Joueur | Coach | Admin et gérant |
|---|---|---|---|---|
| Calendrier, sans aucun nom | si le club le choisit | oui | oui | oui |
| Noms et présences | non | son club | son club | son club |
| Naissance, téléphone, e-mail | non | soi et ses équipes | son club | son club |
| Carnet personnel | non | le sien et celui de ses équipes | les équipes qu'il coache | son club, si c'est le club de licence |
| Notes des joueurs (Lagny) | non | à décider | les équipes qu'il coache | non, sauf accès donné |
| PDF nominatif ou archive `.zip` | non | le sien | les équipes qu'il coache | son club |
| Bilan d'équipe anonyme | non | ses équipes | ses équipes | son club |

## Données (mineurs ?)
Oui, c'est le sujet de cette fiche.
- **Responsable** : le ou les gérants de chaque club, pour les données de leur club.
- **Minimum** : on ne demande que ce qui sert. L'année de naissance suffit.
- **Durées proposées** : demandes refusées 30 jours, demandes sans réponse 60 jours. Pour un joueur parti, on garde les présences sans son nom, comme le prévoit `docs/database/player.md`.

## Solution proposée
- Le serveur retire les informations avant de les envoyer. L'écran ne fait qu'afficher.
- Le calendrier public est un réglage du club, fermé par défaut. Lagny garde le sien.
- Les demandes sur les données sont enregistrées :

```sql
CREATE TABLE data_requests (
  id         INTEGER PRIMARY KEY,
  club_id    INTEGER NOT NULL REFERENCES clubs(id),
  player_id  INTEGER REFERENCES players(id),
  kind       TEXT NOT NULL CHECK (kind IN ('access','correction','deletion')),
  status     TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','done','refused')),
  created_at TEXT NOT NULL,
  handled_by INTEGER REFERENCES users(id),
  handled_at TEXT,
  answer     TEXT
);
```

- Si une personne demande la suppression de ses données, ses entrées du carnet, ses notes et ses tests sont supprimés ou anonymisés avec sa fiche.
- Un texte court « Vos données » dans Réglages : quelles données, pour quoi, combien de temps, à qui écrire.

## Découpage en tickets
1. Calendrier sans compte, sans aucun nom.
2. Coordonnées selon le rôle.
3. Carnet réservé au joueur et à son club de licence.
4. Page « Vos données » et suivi des demandes.

## Questions ouvertes
- **Accord d'un parent.** Lucas propose de ne pas le demander. À vérifier avant d'ouvrir l'inscription : pour les moins de 15 ans, [l'article 45 de la loi Informatique et Libertés](https://www.legifrance.gouv.fr/loda/id/JORFTEXT000000886460) demande l'accord d'un parent quand le traitement repose sur le consentement.
- Combien de temps garde-t-on le compte d'un joueur qui ne revient pas ?
- Les jeunes voient-ils leurs notes ou leur carte ? Voir la [fiche 12](12-carte-joueur.md).
- Combien de temps garde-t-on les notes et les résultats de tests ?
