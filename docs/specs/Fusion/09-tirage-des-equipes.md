# Spec : Tirage des équipes équilibré par catégorie

Statut : principe décidé en réunion, réglage proposé
Origine : réunion, [fiche 3 de Kaëlig](../Kaelig/03-notes-ponderees-et-matchs.md), [fiche 8 de Lucas](../Lucas/08-notes-detaillees.md)

Ticket : à créer
Dépend de : [notes des joueurs](08-notes-des-joueurs.md)

## Problème
Le tirage « Par note » équilibre aujourd'hui la moyenne globale des équipes, et rien d'autre. Deux équipes peuvent avoir la même moyenne alors que l'une a tous les bons en apnée et l'autre tous les bons techniciens. Le match est alors moins équilibré que prévu.

## Critères d'acceptation
- Étant donné des joueurs notés, quand on tire les équipes « Par note », alors les moyennes globales sont équilibrées **en premier**.
- Étant donné des moyennes globales équilibrées, quand le tirage continue, alors il réduit aussi l'écart entre les équipes dans chacune des 5 catégories.
- Étant donné la deuxième étape, quand un échange de joueurs améliore une catégorie, alors il est refusé s'il fait dépasser l'écart global permis.
- Étant donné un nombre impair de joueurs, quand les équipes sont créées, alors leurs tailles diffèrent d'un joueur au plus.
- Étant donné l'option « Équilibrer » pour les départs anticipés, quand les équipes sont créées, alors ces joueurs restent répartis entre les équipes, comme aujourd'hui.
- Étant donné un joueur sans note, quand il est tiré, alors il reçoit une note de repli et n'est pas exclu.
- Étant donné le résultat affiché, quand quelqu'un le lit, alors il voit les équipes, jamais les notes.

## Hors périmètre
- Les autres modes de tirage : Niveaux Club, aléatoire, Postes et Niveaux, Équipes Club. Ils ne changent pas.
- Une intelligence artificielle qui compose les équipes.
- Un équilibre parfait dans chaque catégorie. Avec peu de joueurs, il n'existe pas toujours.

## Droits
- Pas de changement sur qui peut lancer un tirage.
- Le calcul se fait sur le serveur, qui renvoie seulement la composition des équipes.
- Les notes suivent les droits de la [fiche 8](08-notes-des-joueurs.md).

## Données (mineurs ?)
Oui, les notes de mineurs entrent dans le calcul. Elles ne quittent pas le serveur.

## Solution proposée

### Le calcul en deux étapes
1. **Équilibre global**, comme aujourd'hui. Chaque joueur rejoint l'équipe la moins remplie, puis celle dont le total est le plus bas. L'application échange ensuite des joueurs tant que les moyennes se rapprochent.
2. **Équilibre par catégorie**, nouveau. L'application continue d'échanger des joueurs pour réduire l'écart moyen dans les 5 catégories. Elle refuse tout échange qui creuse l'écart global au-delà d'une limite. Limite proposée : **0,25 point sur 20**.

Les 5 catégories comptent autant au début. Leurs poids viennent ensuite de la [fiche 8](08-notes-des-joueurs.md).

### Ce que ça change, essayé sur des joueurs inventés
Essai fait par Claude pour Lucas, hors de l'application : 100 tirages par ligne, avec des notes inventées dans les 5 catégories. Écart moyen entre la meilleure et la moins bonne équipe, en points sur 20 :

| Joueurs et équipes | Écart global, avant | Écart global, après | Écart par catégorie, avant | Écart par catégorie, après |
|---|---|---|---|---|
| 12 joueurs, 2 équipes | 0,03 | 0,11 | 1,03 | **0,54** |
| 18 joueurs, 3 équipes | 0,03 | 0,16 | 1,45 | **0,65** |
| 24 joueurs, 4 équipes | 0,03 | 0,18 | 1,82 | **0,72** |

L'écart par catégorie est à peu près divisé par deux, pour un écart global qui reste sous 0,2 point en moyenne. Avec une limite de 0,5 point, le gain supplémentaire est faible. Ces chiffres dépendent des notes inventées : il faudra refaire l'essai avec de vraies notes.

### Quand une note manque
Pour chaque catégorie, dans cet ordre :
1. la note du joueur dans cette catégorie ;
2. la moyenne de son équipe dans cette catégorie ;
3. la moyenne du club dans cette catégorie ;
4. 10 sur 20, si personne n'est noté.

C'est la règle actuelle, appliquée catégorie par catégorie. Un invité est estimé avec l'équipe qui correspond à son niveau.

Tant que les catégories ne sont pas remplies, le tirage garde son fonctionnement actuel avec la note unique.

### Apprendre des matchs
Les scores des matchs d'entraînement sont déjà enregistrables. Ils serviront à vérifier si les équipes dites équilibrées le sont vraiment, puis à régler les poids.

## Découpage en tickets
1. Garder l'étape 1 et la couvrir par des tests automatiques.
2. Ajouter l'étape 2 et la limite d'écart global.
3. Règle de repli par catégorie.
4. Mettre à jour le guide des tirages dans Réglages.
5. Plus tard : poids réglés avec les matchs.

## Questions ouvertes
- La limite de 0,25 point convient-elle ? À régler après quelques séances.
- Enregistre-t-on le poste joué à chaque match ? Question de Kaëlig, utile pour savoir quels joueurs se complètent.
- Faut-il un jour combiner les notes et les postes dans un même tirage ?
