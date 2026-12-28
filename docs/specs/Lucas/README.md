# Idées de Lucas

Une fiche par idée, sur le modèle [`_modele.md`](../_modele.md). Ce sont des propositions : on choisit ensemble les meilleures, puis on crée les tickets.

- **Ici** : les idées et les améliorations.
- **Dans les [Issues](https://github.com/Kaelig8aranton/Presence/issues)** : les problèmes qui existent déjà dans l'application. Chaque fiche renvoie vers les issues liées.

## Les fiches

| Fiche | L'idée en une phrase | Avancement de l'idée |
|---|---|---|
| [1. Multi-clubs : vue d'ensemble](01-multi-clubs.md) | Une seule application pour plusieurs clubs, où chaque club ne voit que ses données | Principe décidé par Lucas |
| [2. Clubs et appartenance](02-clubs-et-appartenance.md) | Une licence dans un club, des entraînements dans plusieurs | Règles décidées, tables à discuter |
| [3. Rôles et droits](03-roles-et-droits.md) | Un rôle par club, et un ou plusieurs gérants | Décidé, sauf la nomination des coachs |
| [4. Inscription](04-inscription.md) | Demander un compte ou un club, un admin du club valide | Parcours décidé, stockage à discuter |
| [5. Données personnelles et mineurs](05-donnees-personnelles.md) | Chacun voit seulement ce dont il a besoin | Décidé, un point légal à vérifier |
| [6. Séances ouvertes aux extérieurs](06-seances-ouvertes.md) | Ouvrir une séance à d'autres clubs, avec un nombre de places | Principe décidé, détails à discuter |
| [7. Présences fiables](07-presences-fiables.md) | Ne plus jamais croire qu'on est inscrit alors que non | Proposition |
| [8. Notes détaillées des joueurs](08-notes-detaillees.md) | Plusieurs notes par joueur, à fusionner avec la carte FIFA | À décider ensemble |
| [9. Écarts avec le plan de la base](09-ecarts-plan-base.md) | Ce que ces idées changent dans `docs/database` | À décider avant la migration |

## Trois principes communs

1. **Tout ce qui compte est enregistré en base.** Chaque ajout a ses propres tables, détaillées, plutôt que des réglages écrits dans le code ou gardés dans le navigateur. On garde aussi qui a fait l'action et quand.
2. **Le serveur décide.** Cacher un bouton à l'écran ne suffit pas : chaque droit est vérifié par le serveur.
3. **Rien ne change pour Lagny** tant qu'un deuxième club n'est pas créé, sauf ce qui est écrit dans les fiches.

## À décider en premier

1. Un joueur peut-il appartenir à **plusieurs clubs** ? Le plan de la base dit un seul. Voir la [fiche 9](09-ecarts-plan-base.md).
2. Le rôle dépend-il du **club** dès la première version ? Voir la [fiche 3](03-roles-et-droits.md).
3. Qui voit les **notes** des joueurs ? Voir la [fiche 8](08-notes-detaillees.md).
