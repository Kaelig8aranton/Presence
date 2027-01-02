# Spec : Carte du joueur, style FIFA

Statut : en attente de l'avis de Kaëlig
Origine : [évaluation FIFA de Reidrev](../Reidrev/feat-fifa.md)

Ticket : à créer après la décision
Dépend de : [notes des joueurs](08-notes-des-joueurs.md)

## Problème
Reidrev propose une carte par joueur, comme dans le jeu FIFA : une note globale, le détail par catégorie et la progression dans le temps. Elle est motivante et facile à lire. Mais montrée à des jeunes, elle peut créer de la concurrence ou blesser. **On ne la construit pas avant d'avoir décidé qui la voit.**

## Critères d'acceptation
Ils s'appliquent si la carte est retenue.
- Étant donné un joueur noté, quand une personne autorisée ouvre sa carte, alors elle voit la note globale et les 5 catégories sur 20.
- Étant donné une catégorie sans note, quand la carte s'affiche, alors elle indique « non évalué », jamais 0.
- Étant donné une carte incomplète, quand elle s'affiche, alors on voit qu'elle est partielle.
- Étant donné une personne non autorisée, quand elle demande la carte, alors le serveur refuse.
- Étant donné deux évaluations à des dates différentes, quand on ouvre la progression, alors on voit l'évolution de chaque catégorie.

## Hors périmètre
- Une carte publique, ou partageable hors du club.
- Un classement des joueurs.
- Prédire le futur niveau d'un joueur, ou décider d'une sélection à la place d'un coach.
- Les 7 familles sur 100 : la carte utilise les 5 catégories de la [fiche 8](08-notes-des-joueurs.md).

## Droits
À décider. Quatre possibilités :

| Choix | Qui voit la carte | Avantage | Risque |
|---|---|---|---|
| A | Les coachs et les personnes qui ont accès aux notes | Aucune comparaison entre joueurs | Le joueur ne voit pas sa progression |
| B | Comme A, et chaque joueur adulte voit la sienne | Protège les jeunes | Deux règles à expliquer |
| C | Comme A, et chaque joueur voit la sienne, jeunes compris | Motivant | Les jeunes peuvent se comparer entre eux |
| D | Pas de carte | Le plus simple | On perd l'idée de Reidrev |

Dans tous les cas, un joueur ne voit jamais la carte d'un autre.

## Données (mineurs ?)
Oui, c'est le cœur de la question. Les notes d'un mineur ne sont montrées ni aux autres joueurs, ni au public. Voir la [fiche 5](05-donnees-personnelles.md).

## Solution proposée
La carte n'ajoute aucune note : elle affiche celles de la [fiche 8](08-notes-des-joueurs.md).
- **En haut** : prénom, poste principal, note globale.
- **Au milieu** : les 5 catégories, sur un graphique en étoile.
- **En bas** : date de la dernière évaluation, et si elle est complète ou partielle.

Idées de Reidrev à garder pour une suite :
- comparer deux joueurs, pour les coachs seulement ;
- proposer un poste adapté, en expliquant pourquoi ;
- proposer des exercices pour la catégorie la plus faible.

## Découpage en tickets
1. Décider qui voit la carte.
2. Carte simple avec les 5 catégories.
3. Progression dans le temps.
4. Plus tard : comparaison, postes, exercices.

## Questions ouvertes
- **Pour Kaëlig** : les jeunes doivent-ils voir leur carte, ou est-ce une source de concurrence à éviter ?
- Si les adultes la voient, à partir de quel âge ? Proposition : la catégorie Adulte de la [fiche 2](02-clubs-et-appartenance.md).
