# Déployer

| Environnement | Rôle | Données |
|---|---|---|
| Local | Développer | Fictives |
| Validation | Essayer avant le club | Fictives |
| Production | Utilisé par le club | Réelles |

Principe : la version validée est **exactement** celle mise en production.

## Validation
1. `main` à jour et vérifications au vert.
2. Poser un tag : `git tag -a v0.3.0 -m "v0.3.0"` puis `git push origin v0.3.0`.
3. Déployer ce tag (voir commandes.md).
4. Dérouler les critères d'acceptation et noter le résultat dans le ticket.

## Production (mainteneur)
1. Tag validé, hors séance d'entraînement.
2. **Sauvegarder la base** et savoir la restaurer.
3. Noter la version actuellement en ligne.
4. Déployer le même tag, appliquer les migrations.
5. Vérifier : connexion, présence, équipes.
6. Noter la date et la version dans CHANGELOG.md.

## Retour arrière
Redéployer le tag précédent. Si une migration a modifié la base, l'ancien code peut ne plus fonctionner : restaurer la sauvegarde (les saisies faites depuis sont perdues). Tester une restauration avant la première mise en production.

## Versions
`vMAJEUR.MINEUR.CORRECTIF` : rupture, nouveauté, correction.
