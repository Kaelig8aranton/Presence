# Spec : Des présences fiables

Statut : proposé, pas encore discuté en réunion
Origine : [fiche 7 de Lucas](../Lucas/07-presences-fiables.md) et issue #3 de Kaëlig

Ticket : [#3](https://github.com/Kaelig8aranton/Presence/issues/3)

## Problème
Des joueurs se mettent présents, puis découvrent que leur réponse n'a pas été comptée. Quand la connexion est faible, le bouton affiche « Présent », se décoche, puis se recoche parfois ([#3](https://github.com/Kaelig8aranton/Presence/issues/3)).

Les essais sur une copie locale de l'application, avec des données inventées (version `05af720`), reproduisent le problème :

| Situation | À l'écran après le clic | Après un retour dans l'application | Enregistré ? |
|---|---|---|---|
| Connexion normale | Présent | Présent | oui |
| Connexion coupée | Présent | décoché | **non**, sans aucun message |
| Le serveur répond par une erreur | Présent | décoché | **non**, sans aucun message |
| Connexion lente (3 secondes) | Présent | décoché, puis Présent quelques secondes après | oui |

Trois causes sont visibles dans le code :
1. L'écran affiche « Présent » avant la réponse du serveur, et une erreur n'est écrite que dans la console du navigateur ([`DataContext.tsx`, lignes 649 à 653](https://github.com/Kaelig8aranton/Presence/blob/05af720/Derniere_Version/presence-app/webapp/src/context/DataContext.tsx#L649-L653)).
2. Un rechargement des données pendant l'envoi remplace la réponse affichée par l'ancienne ([`DataContext.tsx`, lignes 471 à 537](https://github.com/Kaelig8aranton/Presence/blob/05af720/Derniere_Version/presence-app/webapp/src/context/DataContext.tsx#L471-L537)).
3. Côté serveur, une réponse confirmée peut être effacée si deux séances sont enregistrées au même moment. Voir [#6](https://github.com/Kaelig8aranton/Presence/issues/6).

Une quatrième piste, sans preuve : pendant le tutoriel, la réponse donnée est annulée au bout de 0,8 seconde. C'est voulu et écrit dans la bulle, mais un nouveau joueur peut croire qu'il a répondu.

On ne sait pas laquelle de ces causes a touché chaque joueur cité dans [#3](https://github.com/Kaelig8aranton/Presence/issues/3).

## Critères d'acceptation
- Étant donné une connexion normale, quand je réponds, alors le bouton indique « enregistré » seulement après l'accord du serveur.
- Étant donné une connexion coupée, quand je réponds, alors je vois « non envoyé », et l'application réessaie toute seule au retour du réseau.
- Étant donné une réponse en cours d'envoi, quand les données se rechargent, alors ma réponse reste affichée comme « en cours ».
- Étant donné une réponse refusée par le serveur, quand l'erreur arrive, alors un message l'explique et le bouton revient à l'ancienne réponse.
- Étant donné une réponse confirmée, quand d'autres personnes enregistrent des séances au même moment, alors elle n'est jamais perdue.
- Étant donné deux réponses rapides (présent puis absent), quand elles arrivent dans le désordre, alors la dernière choisie est gardée.
- Étant donné un joueur qui conteste, quand un admin regarde l'historique, alors il voit chaque réponse, avec sa date et son auteur.

## Hors périmètre
- Utiliser toute l'application sans connexion.

## Droits
Pas de changement par rapport à la [fiche 3](03-roles-et-droits.md).

## Données (mineurs ?)
L'historique garde un identifiant de joueur, une réponse et une date. Pas de nom ni de coordonnées.

## Solution proposée
**À l'écran** : trois états sur le bouton, « en cours », « enregistré », « non envoyé ». Les réponses non envoyées restent sur le téléphone et partent dès que possible.

**Sur le serveur** : les enregistrements qui utilisent une transaction passent l'un après l'autre, sans se mélanger aux autres écritures.

**En base** : on garde chaque réponse, pas seulement la dernière.

```sql
CREATE TABLE attendance_history (
  id          INTEGER PRIMARY KEY,
  request_id  TEXT NOT NULL UNIQUE,   -- créé par le téléphone : un renvoi ne compte qu'une fois
  event_id    INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  player_id   INTEGER NOT NULL REFERENCES players(id),
  old_status  TEXT,
  new_status  TEXT NOT NULL,
  answered_by INTEGER REFERENCES users(id),
  source      TEXT NOT NULL CHECK (source IN ('player','coach','admin')),
  chosen_at   TEXT NOT NULL,          -- moment du clic
  received_at TEXT NOT NULL           -- moment où le serveur l'a reçue
);
```

L'écart entre `chosen_at` et `received_at` montrera si les problèmes viennent bien de la connexion.

## Découpage en tickets
1. Corriger l'enregistrement simultané côté serveur.
2. Afficher l'état d'envoi et les erreurs.
3. Garder et renvoyer les réponses non envoyées.
4. Historique des réponses.

Le même défaut touche les autres enregistrements (séances, équipes, joueurs) : l'erreur y est aussi écrite seulement dans la console. La solution doit pouvoir leur servir.

## Questions ouvertes
- Combien de temps garde-t-on l'historique ? Proposition : la saison en cours et la précédente.
- Jusqu'à quand une réponse non envoyée peut-elle partir ? Proposition : jusqu'au début de la séance.

## Issues liées
- [#3](https://github.com/Kaelig8aranton/Presence/issues/3) : présence non comptabilisée.
- [#6](https://github.com/Kaelig8aranton/Presence/issues/6) : une présence confirmée peut disparaître quand deux séances sont enregistrées en même temps. La cause côté serveur.
- [#12](https://github.com/Kaelig8aranton/Presence/issues/12) : les ajouts et suppressions n'apparaissent pas en direct sur les autres écrans.
