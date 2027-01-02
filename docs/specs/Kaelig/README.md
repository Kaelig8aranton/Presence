# Idées et fonctionnalités de Kaëlig

Une fiche par fonctionnalité, sur le modèle [`_modele.md`](../_modele.md). Ces fiches décrivent des fonctionnalités déjà construites sur `main` (ou en cours d'évolution) afin que toute l'équipe partage exactement les mêmes règles métier, droits et réglages, notamment pour la suite du projet et la V2.

## Les fiches

| Fiche | La fonctionnalité en une phrase | État actuel |
|---|---|---|
| [1. Prisme 3D & Vue Grille (Carnet d'entraînement)](01-prisme-carnet-entrainement.md) | Un carnet d'entraînement collectif en 3D ou en grille synchronisée au jour près pour suivre club + hors-club | Implémenté sur `main` |
| [2. Exportation PDF & ZIP (individuel et collectif)](02-export-pdf-et-zip.md) | Extraire un carnet joueur, tous les carnets d'une équipe en `.zip`, ou un bilan d'équipe anonymisable avec graphes | Implémenté sur `main` |
| [3. Pondération des dimensions & stats de matchs](03-notes-ponderees-et-matchs.md) | Utiliser les matchs d'entraînement pour calibrer le poids des axes de Lucas/FIFA (sans IA vs avec IA) | Proposition (réponse à Lucas #8) |

## Principes communs

1. **Zéro fichier généré stocké sur le serveur** : les PDF et archives `.zip` sont construits directement dans le navigateur de l'utilisateur (pas de surcharge disque sur le serveur).
2. **Confidentialité et mineurs** : les exports nominatifs et carnets individuels d'autres joueurs sont réservés aux admins et aux coachs de l'équipe concernée. Les joueurs n'accèdent qu'à leur propre carnet et au bilan collectif anonymisé.
3. **Cohérence avec les deux timelines** : le carnet Prisme et les exports PDF s'appuient sur les mêmes séances passées (entraînements club où le joueur est présent + séances hors-club) et déduisent les retards et départs anticipés.
