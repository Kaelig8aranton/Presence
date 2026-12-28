# Implémenter

## Démarche
1. Relire le ticket et le code voisin.
2. Écrire un plan court (fichiers touchés, étapes).
3. Avancer par petites étapes qui fonctionnent, avec un commit à chacune.
4. Relire son propre `git diff` avant d'ouvrir la MR.

## Règles
- Suivre le style existant.
- Noms explicites. Un commentaire explique le pourquoi.
- Les droits sont vérifiés côté serveur, pas seulement à l'écran.
- Valider toute donnée reçue.
- Aucun secret dans le code. Fournir un `.env.example` sans valeurs réelles.
- Migration de base de données : dans la même MR, testée, sans perte de données.
- Ne pas mélanger nettoyage et nouvelle fonctionnalité.

## Terminé quand
- [ ] Critères d'acceptation remplis
- [ ] Tests écrits et au vert
- [ ] Documentation à jour
- [ ] MR relue
