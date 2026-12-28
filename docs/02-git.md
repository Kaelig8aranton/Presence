# Git

Modèle : `main` + branches courtes. `main` doit toujours fonctionner.

## Cycle
```bash
git switch main
git pull
git switch -c feat/12-presence-par-equipe
# ... travailler ...
git status
git diff
git add chemin/du/fichier
git commit -m "feat(presence): filtrer par équipe"
git push -u origin feat/12-presence-par-equipe
```
Puis ouvrir une MR.

## Noms de branche
`type/numéro-ticket-description`, avec type = `feat`, `fix`, `docs`, `refactor`, `test`, `chore`.

## Commits
Format Conventional Commits : `type(portée): action`. Un commit = une idée.

## Se mettre à jour
```bash
git fetch
git merge origin/main
```
En cas de conflit : ouvrir les fichiers signalés, garder le bon contenu, retirer les marqueurs `<<<<<<<`, retester, puis `git add` et `git commit`. En cas de doute : `git merge --abort` et demander.

## Merge request
- Petite (idéalement moins de 400 lignes modifiées), durée de vie de quelques jours.
- Fusion en **squash** par le mainteneur, puis suppression de la branche.
- Le titre suit le même format que les commits (il devient le commit sur `main`).

## Réglages GitLab (mainteneur)
Protéger `main` : aucun push direct, fusion réservée au mainteneur.

## Pour apprendre
- https://www.stephane-robert.info/docs/developper/version/git/
- https://www.stephane-robert.info/docs/developper/version/git/branches-git/
- https://www.stephane-robert.info/docs/developper/version/git/pull-requests-code-review/
- https://www.stephane-robert.info/docs/developper/conventional-commits/
