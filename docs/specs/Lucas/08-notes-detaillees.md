# Spec : Notes détaillées des joueurs

Ticket : à créer si l'idée est retenue
Lié à : [Évaluation FIFA, de Reidrev](../Reidrev/feat-fifa.md)

## Problème
Le tirage des équipes d'entraînement « Par note » utilise une seule note sur 20 par joueur. Elle ne dit pas si un joueur est fort en apnée ou en placement. Lucas et Kaëlig avaient discuté de plusieurs catégories. Reidrev propose maintenant une évaluation plus complète, sur le modèle des cartes FIFA.

Deux systèmes de notes en parallèle seraient une erreur. Cette fiche sert à les réunir.

## Critères d'acceptation
- Étant donné les catégories choisies ensemble, quand un joueur est évalué, alors chaque catégorie a sa note.
- Étant donné une catégorie sans note, quand la moyenne est calculée, alors elle est ignorée, pas comptée comme zéro.
- Étant donné un tirage « Par note », quand les équipes sont créées, alors personne ne voit les notes utilisées.
- Étant donné des matchs d'entraînement enregistrés, quand on compare les notes et les résultats, alors on repère les équipes qui gagnent plus que prévu.

## Hors périmètre
- Le détail des tests physiques, traité dans la fiche de Reidrev.
- Une intelligence artificielle qui compose les équipes.

## Droits
Règle voulue par Lucas pour la note /20 : elle reste cachée à tout le monde, coachs compris. Elle sert seulement au tirage.

La fiche FIFA prévoit l'inverse : le joueur voit sa carte, et le coach celles de son périmètre. **C'est le point à trancher ensemble.** Une solution possible : la carte FIFA est visible selon la fiche de Reidrev, et la note du tirage reste cachée.

## Données (mineurs ?)
Oui. Une note sur un mineur est une donnée sensible pour lui et sa famille. Aucun classement public de mineurs.

## Solution proposée
Catégories évoquées par Lucas : palmage, apnée, technique, vision de jeu, placement. Une correspondance possible avec les familles de Reidrev :

| Idée de Lucas | Famille de la carte FIFA |
|---|---|
| Palmage | PAC, vitesse et mobilité |
| Apnée | REC, apnée et récupération |
| Technique | TEC, technique de stick |
| Vision de jeu | PAS, passes et vision |
| Placement | DEF, défense, ou ATT, attaque, selon le poste |

Proposition : garder les sept familles de Reidrev comme base unique, et calculer la note du tirage à partir d'elles. Les catégories et leur poids sont enregistrés en base, comme dans sa fiche.

Les résultats des matchs d'entraînement sont déjà enregistrés. Les garder permet de vérifier si les notes sont justes, et de repérer les joueurs qui jouent bien ensemble.

## Découpage en tickets
1. Choisir les catégories et qui les voit.
2. Enregistrer les notes par catégorie, avec date et auteur.
3. Brancher le tirage « Par note » dessus.
4. Comparer notes et résultats des matchs d'entraînement.

## Questions ouvertes
- Les catégories de Lucas suffisent-elles pour une première version ? C'est moins long à remplir que sept familles avec tests.
- Qui donne les notes : un coach, plusieurs, ou les joueurs entre eux ?
- La note dépend-elle du club, pour un joueur qui en a plusieurs ?
