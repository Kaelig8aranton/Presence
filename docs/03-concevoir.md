# Concevoir une fonctionnalité

Avant de coder, répondre dans le ticket :
1. **Problème** : qui a besoin de quoi, et pourquoi ?
2. **Critères d'acceptation** : « Étant donné…, quand…, alors… ».
3. **Hors périmètre** : ce qu'on ne fait pas.
4. **Droits** : qui peut voir et modifier ?
5. **Données** : lesquelles, pourquoi, combien de temps ? Concernent-elles des mineurs ?
6. **Plus simple** : quelle est la plus petite version utile ?

## Selon la taille
| Taille | Il faut |
|---|---|
| Petite (un jour ou moins) | Le ticket suffit |
| Moyenne ou grande | Une spec dans docs/specs/, validée par le mainteneur, puis découpage en tickets |
| Choix technique durable | Une décision dans docs/adr/ |

Découper en tranches qui fonctionnent de bout en bout (écran, API, base), plutôt que « tout le back puis tout le front ».

**Prêt à coder** : problème clair, critères testables, droits et données traités.
