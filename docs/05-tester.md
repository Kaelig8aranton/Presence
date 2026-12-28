# Tester

Sans CI pour l'instant, **l'auteur lance tout à la main** et colle le résultat dans la MR. Le relecteur relance.

| Niveau | Vérifie | Quand |
|---|---|---|
| Unitaire | Une règle (ex. composition des équipes) | Toute logique |
| Intégration | API + base + droits | Tout point d'entrée |
| Manuel | Parcours réel, sur téléphone | Chaque MR visible |

## Règles
- Un bug corrigé = un test qui échouait avant.
- Tester le cas normal, les limites et l'accès interdit.
- Aléatoire : fixer la graine pour obtenir un résultat reproductible.
- Données fictives uniquement.

Pour apprendre : chercher « tests » sur https://www.stephane-robert.info
