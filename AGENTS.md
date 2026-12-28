# Règles pour les agents IA

Lis ce fichier avant toute action. Lis aussi le document lié à ta tâche.

| Tâche | Document |
|---|---|
| Savoir qui décide quoi | docs/01-collaboration.md |
| Branche, commit, merge request | docs/02-git.md |
| Réfléchir à une fonctionnalité | docs/03-concevoir.md |
| Écrire du code | docs/04-implementer.md |
| Tester | docs/05-tester.md |
| Déployer | docs/06-deployer.md |
| Commandes du projet | docs/commandes.md |

## Toujours
1. Reformuler la demande et proposer un plan avant de coder. Attendre l'accord de l'humain.
2. Travailler sur une branche, jamais sur `main`.
3. Faire le plus petit changement qui répond à la demande.
4. Lancer les vérifications de docs/commandes.md et rapporter le résultat réel.
5. Signaler ce que tu ne sais pas ou n'as pas vérifié.
6. Expliquer tes choix simplement : l'humain apprend.

## Jamais
- Inventer une commande, une API ou un résultat de test.
- Pousser sur `main`, forcer un push sur une branche partagée, fusionner une MR.
- Déployer ou toucher à la production.
- Lire, copier ou commiter un secret (.env, clé, mot de passe).
- Utiliser des données réelles d'adhérents (le club compte des mineurs).
- Désactiver ou supprimer un test pour le faire passer.
- Ajouter une dépendance sans accord.
