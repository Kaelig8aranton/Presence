# Fusion : la version commune de nos idées

Ce dossier réunit les fiches de Kaëlig, Lucas et Reidrev en une seule version. **Ce README suffit pour tout comprendre.** Les fiches servent quand on passe au développement : elles contiennent les critères précis, les tables et les tickets.

Mis à jour le 2 janvier 2027, après notre deuxième réunion.

## Sommaire
1. [L'essentiel en une minute](#1-lessentiel-en-une-minute)
2. [Ce qu'on attend de vous](#2-ce-quon-attend-de-vous)
3. [Toutes les fiches](#3-toutes-les-fiches)
4. [Les notes des joueurs](#4-les-notes-des-joueurs)
5. [Le tirage des équipes](#5-le-tirage-des-équipes)
6. [La carte du joueur](#6-la-carte-du-joueur)
7. [Le multi-clubs](#7-le-multi-clubs)
8. [Le carnet Prisme et les exports](#8-le-carnet-prisme-et-les-exports)
9. [Les présences fiables](#9-les-présences-fiables)
10. [Qui a le droit de faire quoi](#10-qui-a-le-droit-de-faire-quoi)
11. [Les données personnelles et les mineurs](#11-les-données-personnelles-et-les-mineurs)
12. [La base de données](#12-la-base-de-données)
13. [Les problèmes déjà signalés](#13-les-problèmes-déjà-signalés)
14. [Dans quel ordre le faire](#14-dans-quel-ordre-le-faire)
15. [Ce qui vient de qui, et ce qui a changé](#15-ce-qui-vient-de-qui-et-ce-qui-a-changé)

## 1. L'essentiel en une minute

- **Notes** : chaque joueur de Lagny a 5 notes sur 20, avec les catégories de Kaëlig : Apnée, Technique, Palmage, Vision de jeu, Régularité.
- **Équipes** : le tirage équilibre d'abord la moyenne globale, puis chaque catégorie.
- **Multi-clubs** : une seule application pour plusieurs clubs. Un joueur a une licence dans un club et peut s'entraîner dans plusieurs.
- **Inscription** : on demande un compte, et un admin du club accepte.
- **Séances ouvertes** : à Lagny, tout est fermé par défaut. Seul un admin ouvre une séance à d'autres clubs.
- **Carnet Prisme et exports PDF** : on les garde.
- **Carte style FIFA** : en attente. Il faut d'abord savoir si les jeunes peuvent la voir.

**Comment lire les statuts**

| Statut | Signification |
|---|---|
| ✅ Retenu | On le fait |
| 🟢 En place | Existe déjà dans l'application, on le garde |
| 🟡 À confirmer | Une proposition existe, il manque l'accord de quelqu'un |
| ⏳ En attente | Rien ne commence avant une réponse |

## 2. Ce qu'on attend de vous

**Kaëlig**
1. Les jeunes peuvent-ils voir leurs notes ou leur carte, ou est-ce une source de concurrence à éviter ? ([partie 6](#6-la-carte-du-joueur))
2. Comment calcules-tu la Régularité à partir des matchs, et sur combien de matchs ? ([partie 4](#4-les-notes-des-joueurs))
3. L'ordre des joueurs dans le Prisme est-il le même pour toute l'équipe, ou propre à chacun ? ([partie 12](#12-la-base-de-données))

**Reidrev**
1. Es-tu d'accord pour remplacer tes 7 familles sur 100 par les 5 catégories sur 20 ? ([partie 4](#4-les-notes-des-joueurs))
2. Peut-on adapter le plan de la base sur les 12 points listés ? ([partie 12](#12-la-base-de-données))

**Tous les trois**
1. Qui note l'Apnée, la Technique et la Vision de jeu ?
2. Comment mesure-t-on l'explosivité ?
3. Est-on d'accord sur qui voit les notes ? ([partie 4](#4-les-notes-des-joueurs))
4. Les présences fiables passent-elles en premier ? ([partie 14](#14-dans-quel-ordre-le-faire))

## 3. Toutes les fiches

| Fiche | En une phrase | Statut | Vient de |
|---|---|---|---|
| [1. Multi-clubs](01-multi-clubs.md) | Une application, plusieurs clubs, chacun ne voit que ses données | ✅ Retenu | Lucas |
| [2. Clubs et appartenance](02-clubs-et-appartenance.md) | Une licence, plusieurs clubs d'entraînement, une catégorie d'âge calculée | ✅ Retenu | Lucas |
| [3. Rôles et droits](03-roles-et-droits.md) | Un rôle par club, et un ou plusieurs gérants | ✅ Retenu | Lucas |
| [4. Inscription](04-inscription.md) | Demander un compte ou un club, un admin valide | ✅ Retenu | Lucas |
| [5. Données personnelles](05-donnees-personnelles.md) | Chacun voit seulement ce dont il a besoin | ✅ Retenu, un point légal à vérifier | Lucas |
| [6. Séances ouvertes](06-seances-ouvertes.md) | Fermées par défaut, un admin les ouvre à Lagny | ✅ Retenu, détails à décider | Lucas |
| [7. Présences fiables](07-presences-fiables.md) | Ne plus croire qu'on est inscrit alors que non | 🟡 À confirmer | Kaëlig (problème), Lucas (solution) |
| [8. Notes des joueurs](08-notes-des-joueurs.md) | 5 catégories sur 20, pour Lagny | ✅ Retenu, méthode à finir | Les trois |
| [9. Tirage des équipes](09-tirage-des-equipes.md) | Équilibrer la moyenne, puis chaque catégorie | ✅ Retenu, réglage à essayer | Les trois |
| [10. Carnet Prisme](10-carnet-prisme.md) | Le carnet d'entraînement de l'équipe, en 3D ou en grille | 🟢 En place | Kaëlig |
| [11. Exports PDF et ZIP](11-exports-pdf-zip.md) | Le carnet d'un joueur, d'une équipe, ou un bilan anonyme | 🟢 En place | Kaëlig |
| [12. Carte du joueur](12-carte-joueur.md) | Une carte style FIFA avec les 5 catégories | ⏳ En attente de Kaëlig | Reidrev |
| [13. Base de données](13-base-de-donnees.md) | Ce que ces idées changent dans le plan de la base | 🟡 À confirmer avant la migration | Reidrev (plan), Lucas (écarts) |

## 4. Les notes des joueurs
Détail : [fiche 8](08-notes-des-joueurs.md)

**Aujourd'hui**, chaque joueur a une seule note sur 20. **Demain**, il en a 5, toutes sur 20. Cette fonction est réservée à Lagny : les autres clubs ne la voient pas.

| Catégorie | Ce qu'elle mesure | Comment on la note | État |
|---|---|---|---|
| **Apnée** | Gérer ses immersions et récupérer | Pas encore choisi. Jamais un test d'apnée maximale, trop dangereux | À décider |
| **Technique** | Contrôle du palet, conduite, passes | Pas encore choisi | À décider |
| **Palmage** | Se déplacer vite et longtemps | Test de nage et explosivité | ✅ Décidé, barème à fixer |
| **Vision de jeu** | Lire le jeu, se placer, choisir | Pas encore choisi | À décider |
| **Régularité** | Être au même niveau d'une séance à l'autre | Calculée par l'application | ✅ Calcul de Kaëlig gardé |

**Le test de nage** : nager 11 minutes sans s'arrêter, et noter la distance. On enregistre la distance exacte, puis on la transforme en note quand on aura un barème.

**La Régularité** part de l'âge, puis s'ajuste avec les matchs. Exemple de départ : 9,4 sur 20 à 12 ans, 14 à 18 ans, 17,1 à 30 ans. Après 5 matchs enregistrés, les matchs comptent autant que l'âge.

**La note globale** est la moyenne des catégories notées. Les 5 comptent autant au début. Une note manquante est ignorée, jamais comptée comme un zéro.

**Plus tard**, les scores des matchs d'entraînement diront quelles catégories font vraiment gagner. Kaëlig estime qu'il en faut 30 à 80. Le plan de la base n'en compte qu'un seul aujourd'hui : il faut prendre l'habitude de saisir les scores.

**Qui voit les notes ?** 🟡 Proposition de Lucas, à confirmer :

| Personne | Ce qu'elle voit |
|---|---|
| Kaëlig, Lucas, Reidrev | Les notes de tout le monde |
| Coach | Les notes des joueurs des équipes qu'il coache |
| Joueur | À décider avec la carte. En attendant, rien |
| Les autres | Rien |

**Encore à décider**
- Qui note l'Apnée, la Technique et la Vision de jeu ?
- Le test de 11 minutes se fait-il avec ou sans palmes, et dans quel bassin ?
- Comment mesurer l'explosivité, et quelle part lui donner dans le Palmage ? Proposition : moitié-moitié.
- Le barème est-il le même pour tous, ou par âge ?
- La Régularité de départ donne plus de points aux adultes qu'aux jeunes. Est-ce voulu dans la note globale ?

## 5. Le tirage des équipes
Détail : [fiche 9](09-tirage-des-equipes.md)

**Le problème** : le tirage « Par note » équilibre seulement la moyenne globale. Une équipe peut avoir tous les bons en apnée, et l'autre tous les bons techniciens.

**La solution**, en deux étapes :
1. Équilibrer la moyenne globale, comme aujourd'hui.
2. Échanger encore des joueurs pour rapprocher les équipes dans chaque catégorie, sans creuser l'écart global de plus de 0,25 point sur 20.

**Essai sur des joueurs inventés**, 100 tirages par ligne. Écart moyen entre la meilleure et la moins bonne équipe :

| Joueurs et équipes | Écart global, avant → après | Écart par catégorie, avant → après |
|---|---|---|
| 12 joueurs, 2 équipes | 0,03 → 0,11 | 1,03 → **0,54** |
| 18 joueurs, 3 équipes | 0,03 → 0,16 | 1,45 → **0,65** |
| 24 joueurs, 4 équipes | 0,03 → 0,18 | 1,82 → **0,72** |

L'écart par catégorie est à peu près divisé par deux. C'est un essai hors de l'application : il faudra le refaire avec de vraies notes.

**Ce qui ne change pas**
- Les autres modes de tirage restent identiques.
- Les départs anticipés restent répartis entre les équipes.
- Le résultat montre les équipes, jamais les notes.
- Un joueur sans note n'est pas exclu. Il reçoit la moyenne de son équipe, sinon celle du club.

## 6. La carte du joueur
Détail : [fiche 12](12-carte-joueur.md)

⏳ **En attente de Kaëlig.** L'idée de Reidrev : une carte comme dans FIFA, avec la note globale, les 5 catégories et la progression. Elle est motivante, mais montrée à des jeunes elle peut créer de la concurrence.

| Choix | Qui voit la carte |
|---|---|
| A | Les coachs et les personnes qui ont accès aux notes |
| B | Comme A, et chaque joueur adulte voit la sienne |
| C | Comme A, et chaque joueur voit la sienne, jeunes compris |
| D | Pas de carte |

Dans tous les cas : pas de classement, pas de carte publique, et un joueur ne voit jamais la carte d'un autre. Les notes et le tirage avancent sans attendre cette réponse.

## 7. Le multi-clubs
Détail : fiches [1](01-multi-clubs.md), [2](02-clubs-et-appartenance.md), [3](03-roles-et-droits.md), [4](04-inscription.md) et [6](06-seances-ouvertes.md)

**Ce que voit un joueur**
- Un seul club : il arrive directement dedans, comme aujourd'hui.
- Plusieurs clubs : il choisit dans une liste « Mes clubs », et peut changer ensuite.
- Il a un seul compte et une seule fiche, même avec plusieurs clubs.

**La règle de base** : une licence dans un seul club, des entraînements dans plusieurs. Un club ne voit jamais les joueurs, équipes et séances d'un autre.

**Les catégories d'âge** sont calculées avec l'année de naissance, puis un coach ou un admin peut corriger pour un surclassement. La correction vaut pour une saison.

| Poussin | Benjamin | Minime | Cadet | Junior | Adulte |
|---|---|---|---|---|---|
| moins de 10 ans | 10 à 12 | 13 à 14 | 15 à 16 | 17 à 18 | 19 et plus |

**L'inscription**
1. La personne envoie une demande : prénom, nom, catégorie, club de licence, clubs d'entraînement. Rien d'autre.
2. Un admin de chaque club demandé accepte ou refuse, chacun pour son club.
3. Le compte est créé seulement après un accord.
4. L'e-mail s'ajoute plus tard dans les Réglages, si la personne le souhaite. Il servira au mot de passe oublié ([#4](https://github.com/Kaelig8aranton/Presence/issues/4)).

**Les séances ouvertes aux autres clubs**
- À Lagny, toutes les séances sont fermées. Seul un admin peut en ouvrir une, avec un nombre de places.
- Dans les autres clubs, ce sont les représentants du club qui choisissent.
- Un joueur extérieur voit la séance et les places restantes, pas la liste des présents.
- Deux joueurs ne peuvent pas prendre la même dernière place.

**Rien ne change pour Lagny** tant qu'un deuxième club n'existe pas.

**Encore à décider**
- Quel est le deuxième club, et quand ?
- Repart-on de la branche `feat/multi-club-groups` ou du nouveau plan de la base ?
- « Représentants du club » est compris comme les admins et les gérants. Est-ce bien ça ?

## 8. Le carnet Prisme et les exports
Détail : fiches [10](10-carnet-prisme.md) et [11](11-exports-pdf-zip.md)

🟢 **Ces deux fonctions existent déjà et on les garde.**

**Le carnet Prisme** montre les séances passées de toute une équipe, club et hors club.
- Deux vues : un prisme en 3D avec une face par personne, ou une grille avec une ligne par jour.
- Une séance contient une date, une activité, une durée, une intensité de 0 à 10 et un commentaire.
- Un entraînement du club apparaît seulement si le joueur était présent. Les retards et départs anticipés sont déduits.
- Un joueur modifie seulement ses propres séances.

**Les exports** sont fabriqués dans le navigateur. Aucun PDF n'est gardé sur le serveur.

| Export | Contenu | Pour qui |
|---|---|---|
| PDF d'un joueur | Temps de sport, activités, semaines, détail des séances | Le joueur, les coachs de l'équipe, les admins |
| Archive `.zip` | Tous les PDF des joueurs d'une équipe | Les coachs de l'équipe et les admins |
| Bilan d'équipe | Moyennes, objectif, graphiques, retards | Coachs et admins, avec ou sans noms. Joueurs de l'équipe, toujours sans noms |

Les notes des joueurs n'apparaissent ni dans le carnet, ni dans les exports.

**Encore à décider**
- Ouvre-t-on le carnet en grille ou en 3D par défaut ?
- Un joueur peut-il ouvrir le carnet d'une autre équipe ?
- Un coach peut-il modifier les séances de ses joueurs ?
- Bloque-t-on le bilan anonyme pour une très petite équipe, où l'on devine qui est qui ?

## 9. Les présences fiables
Détail : [fiche 7](07-presences-fiables.md)

🟡 **Pas encore discuté en réunion.** Des joueurs se mettent présents et ne sont pas comptés ([#3](https://github.com/Kaelig8aranton/Presence/issues/3)). Le problème a été reproduit avec une connexion coupée ou lente : l'écran affiche « Présent » avant que le serveur ait répondu, et l'erreur n'est montrée à personne. Un autre cas existe côté serveur ([#6](https://github.com/Kaelig8aranton/Presence/issues/6)).

**La solution**
- Le bouton indique « en cours », « enregistré » ou « non envoyé ».
- Une réponse non envoyée repart toute seule au retour du réseau.
- Chaque réponse est gardée avec sa date et son auteur, pour vérifier en cas de doute.

## 10. Qui a le droit de faire quoi
Détail : [fiche 3](03-roles-et-droits.md)

Chaque droit s'arrête au club où la personne a le rôle. On peut être coach dans un club et joueur dans un autre. C'est toujours le serveur qui vérifie, pas seulement l'écran.

| Action | Joueur | Coach | Admin du club | Gérant |
|---|---|---|---|---|
| Répondre à une séance pour soi | oui | oui | oui | oui |
| Répondre pour un autre | non | oui | oui | oui |
| Gérer les joueurs, les équipes et la corbeille | non | oui | oui | oui |
| Voir les coordonnées | soi et ses équipes | tout le club | tout le club | tout le club |
| Voir les notes (Lagny) | à décider | ses équipes | non, sauf accès donné | non, sauf accès donné |
| Ouvrir une séance aux extérieurs | non | non | oui | oui |
| Accepter une demande d'entrée | non | non | oui | oui |
| Nommer un coach | non | non | oui | oui |
| Nommer un admin ou un autre gérant | non | non | non | oui |
| Traiter une demande sur les données personnelles | non | non | non | oui |

- Le **gérant** est l'admin responsable des données de son club. Il peut y en avoir plusieurs. Pour Lagny, proposition : Kaëlig d'abord, puis Lucas.
- Le **super-admin** crée les clubs et choisit leur premier gérant.

## 11. Les données personnelles et les mineurs
Détail : [fiche 5](05-donnees-personnelles.md)

- On demande le minimum. L'année de naissance suffit, pas la date complète.
- Un visiteur sans compte voit au mieux le calendrier, si le club le veut, et jamais un nom.
- Un club ne reçoit jamais les coordonnées des membres d'un autre club.
- L'entraînement personnel reste dans le club de licence du joueur.
- Les notes d'un mineur ne sont montrées ni aux autres joueurs, ni au public.
- Une demande refusée est effacée après 30 jours, une demande sans réponse après 60 jours. Durées proposées.

**À vérifier avant d'ouvrir l'inscription** : faut-il l'accord d'un parent pour les moins de 15 ans ? [L'article 45 de la loi Informatique et Libertés](https://www.legifrance.gouv.fr/loda/id/JORFTEXT000000886460) le demande quand le traitement repose sur le consentement.

## 12. La base de données
Détail : [fiche 13](13-base-de-donnees.md)

Le [plan de Reidrev](../../database) est une bonne base. Douze points sont à régler **avant** la migration, car les changer après coûte plus cher.

| | Le plan dit | Ce qu'il faudrait |
|---|---|---|
| 1 | Un seul club par joueur | Plusieurs clubs, et le club de licence à part |
| 2 | Un rôle unique, les rôles par club plus tard | Un rôle par club dès le départ |
| 3 | Un nom d'équipe unique dans toute la base | Un nom unique par club |
| 4 | Présent, absent ou inconnu | Garder aussi « ne joue pas » |
| 5 | Un score par équipe d'entraînement | Garder plusieurs matchs par séance |
| 6 | L'historique sort de la base | Remplacer le bouton « Rétablir », ou décider de le retirer |
| 7 | Les numéros de fiche changent de format | Reporter les droits liés aux anciens numéros |
| 8 | L'année de naissance remplace la date | D'accord, mais adapter la fiche joueur |
| 9 | Une seule note par joueur | Une note par catégorie, avec historique |
| 10 | Le carnet n'est pas relié aux séances du club | Garder ce lien, sinon l'intensité et le commentaire sont perdus |
| 11 | L'ordre des faces du Prisme quitte la base | À trancher avec Kaëlig |
| 12 | L'année de naissance seule | Suffit aussi pour la Régularité |

## 13. Les problèmes déjà signalés

| Issue | Sujet | Fiche |
|---|---|---|
| [#3](https://github.com/Kaelig8aranton/Presence/issues/3) | Présence non comptabilisée | [7](07-presences-fiables.md) |
| [#4](https://github.com/Kaelig8aranton/Presence/issues/4) | Mot de passe oublié | [4](04-inscription.md) |
| [#6](https://github.com/Kaelig8aranton/Presence/issues/6) | Une présence confirmée peut disparaître | [7](07-presences-fiables.md) |
| [#7](https://github.com/Kaelig8aranton/Presence/issues/7) | Modifier une série affiche une erreur à tort | aucune |
| [#8](https://github.com/Kaelig8aranton/Presence/issues/8) | Annuler une suppression perd des données | [13](13-base-de-donnees.md) |
| [#9](https://github.com/Kaelig8aranton/Presence/issues/9) | L'import JSON échoue avec une séance | [13](13-base-de-donnees.md) |
| [#10](https://github.com/Kaelig8aranton/Presence/issues/10) | La sauvegarde oublie les dernières modifications | [13](13-base-de-donnees.md) |
| [#11](https://github.com/Kaelig8aranton/Presence/issues/11) | Une nouvelle installation n'a aucun compte utilisable | aucune |
| [#12](https://github.com/Kaelig8aranton/Presence/issues/12) | Pas de mise à jour en direct des ajouts et suppressions | [7](07-presences-fiables.md) |
| [#13](https://github.com/Kaelig8aranton/Presence/issues/13) | Nom d'une équipe supprimée impossible à reprendre | [2](02-clubs-et-appartenance.md), [13](13-base-de-donnees.md) |
| [#14](https://github.com/Kaelig8aranton/Presence/issues/14) | La documentation ne décrit pas `develop` | aucune |
| [#15](https://github.com/Kaelig8aranton/Presence/issues/15) | Reporter les corrections de sécurité déjà prêtes | aucune |

## 14. Dans quel ordre le faire

🟡 Proposition, à confirmer ensemble :

1. **Réparer** : corrections de sécurité ([#15](https://github.com/Kaelig8aranton/Presence/issues/15)), sauvegarde ([#10](https://github.com/Kaelig8aranton/Presence/issues/10)), présences ([#3](https://github.com/Kaelig8aranton/Presence/issues/3) et [#6](https://github.com/Kaelig8aranton/Presence/issues/6)).
2. **Décider la base** : les 12 points de la partie 12, puis la migration.
3. **Notes et tirage** : saisie des 5 catégories, puis nouvel équilibrage. On peut enregistrer les distances du test de nage dès maintenant sur papier.
4. **Multi-clubs** : clubs et rôles, puis inscription, puis séances ouvertes.
5. **Carte du joueur**, si elle est retenue.

Le carnet et les exports continuent de fonctionner pendant tout ce temps. Chaque étape est découpée en tickets dans sa fiche.

## 15. Ce qui vient de qui, et ce qui a changé

| Sujet | Kaëlig | Lucas | Reidrev | Version commune |
|---|---|---|---|---|
| Catégories de notes | 5, dont Régularité | 5, dont Placement | 7 familles | Les 5 de Kaëlig |
| Échelle | Pas précisée | Sur 20 | Sur 100 | Sur 20 |
| Palmage | Tests et coachs | Pas précisé | Sprints et tests | Nage de 11 minutes et explosivité |
| Qui voit les notes | Coachs et admins autorisés | Personne | Le joueur et ses coachs | Coach : ses équipes. Kaëlig, Lucas et Reidrev : tout. À confirmer |
| Tirage | Équilibrer sur les 5 axes | Notes cachées | Non traité | Moyenne d'abord, puis catégories, notes cachées |
| Poids des catégories | Calculés avec les matchs | Enregistrés en base | Réglables | Égaux au début, puis calculés avec les matchs |
| Qui ouvre une séance | Non traité | Admin ou coach | Non traité | À Lagny, un admin seulement |

**Ce qui n'est pas repris** : les 7 familles sur 100, la catégorie Placement, tout test d'apnée maximale, tout classement de joueurs, et une IA qui compose les équipes.

Les fiches d'origine restent dans [`Kaelig/`](../Kaelig), [`Lucas/`](../Lucas) et [`Reidrev/`](../Reidrev). En cas de différence, c'est ce dossier qui compte.
