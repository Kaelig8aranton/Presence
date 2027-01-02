# Spec : Prisme 3D & Vue Grille (Carnet d'entraînement)

Ticket : fonctionnalité déjà en place sur `main` — fiche de référence pour l'équipe et la V2

## Problème
Pour suivre la charge d'entraînement d'une équipe (entraînements club + préparation physique individuelle hors club), les outils classiques (Google Forms, tableurs, notes séparées) sont peu ergonomiques sur smartphone et rendent la comparaison entre joueurs difficile. L'objectif est d'offrir un carnet d'entraînement collectif fluide sur mobile comme sur ordinateur, directement relié aux présences du site.

## Critères d'acceptation

### Accès et structure
- Étant donné une équipe de `N` membres (joueurs + coachs), quand on clique sur le bouton **cercle en pointillés longs** (présent dans l'onglet Équipes à côté du nom de chaque équipe, et dans la fiche équipe), alors le carnet s'ouvre avec exactement `N` faces/colonnes.
- Étant donné le thème choisi dans les paramètres (Clair, Sombre, OLED, Système), quand on ouvre le Prisme, alors son interface suit automatiquement ce thème.

### Vue Prisme 3D
- Étant donné la vue Prisme 3D (prisme droit à base régulière de `N` faces), quand l'utilisateur glisse latéralement sur smartphone, utilise 2 doigts sur trackpad ou appuie sur les flèches gauche/droite, alors le prisme tourne autour de son axe vertical pour afficher les autres membres.
- Étant donné la vue Prisme 3D, quand l'utilisateur scrolle verticalement ou utilise la molette, alors le contenu de la face défile verticalement pendant que le **prénom du joueur reste figé** en haut.
- Étant donné une face de joueur, quand elle s'affiche, alors les séances sont triées **de la plus récente en haut à la plus ancienne en bas**, sans ligne d'en-tête de colonnes répétitive, avec un bouton `+` pour ajouter une séance.

### Vue Grille (prisme déplié)
- Étant donné la vue Prisme 3D, quand l'utilisateur dézoome (pincement sur mobile/trackpad), appuie sur flèche haut ou clique sur le bouton de bascule (icône quadrillage / prisme), alors le prisme se déplie en un **seul grand tableau plat** regroupant tous les membres côte à côte.
- Étant donné la vue Grille, quand plusieurs joueurs ont des séances, alors les lignes sont **synchronisées au jour près** (une ligne par journée où au moins un membre de l'équipe a fait une séance) et chaque vignette affiche l'essentiel (nom de l'activité) pour offrir une vue d'ensemble compacte.
- Étant donné la vue Grille, quand l'utilisateur maintient un appui long sur une colonne et la glisse, alors il peut **réordonner les faces/colonnes** de l'équipe (ordre sauvegardé).
- Étant donné un smartphone en rotation automatique, quand l'utilisateur tourne son téléphone en **mode paysage**, alors le tableau pivote effectivement pour afficher plus de colonnes.

### Saisie et édition d'une séance
- Étant donné la fenêtre d'ajout/édition d'une séance, quand l'utilisateur remplit ses données, alors chaque champ affiche clairement son libellé :
  1. **Date** : menu déroulant proposant les dates entre aujourd'hui et la dernière séance personnelle du joueur (inclus des deux côtés, en **excluant les entraînements club** du calcul de la dernière date), plus « Autre » pour choisir librement. Affichage au format `3 lettres du jour + numéro + mois + année` (ex. `Ven 6 nov 2026`).
  2. **Activité** : menu déroulant listant les activités déjà faites par ce joueur, triées **de la plus fréquente à la moins fréquente**, terminé par « Autre » pour créer une nouvelle activité. Sélectionner une activité déjà pratiquée pré-remplit automatiquement les autres champs avec les valeurs de la dernière fois que cette activité a été saisie par ce joueur.
  3. **Durée** : menu déroulant proposant les **3 dernières durées utilisées** par le joueur, puis « Custom » (qui sélectionne automatiquement le texte du champ pour taper directement la nouvelle durée).
  4. **Intensité** : note de `0` à `10` réglable via un curseur vertical (au survol sur ordinateur ou au toucher sur mobile).
  5. **Commentaire** : zone de texte extensible verticalement, affichée sur toute la largeur sous les 4 cases dans la vignette de la séance.

### Lien avec les timelines et calcul des durées
- Étant donné les deux timelines du site, quand on ouvre le Prisme, alors seules les **séances passées** apparaissent :
  - un entraînement club apparaît dans la face d'un joueur **si et seulement si** ce joueur est marqué présent ;
  - les séances hors-club et les séances saisies dans le Prisme apparaissent toutes et sont comptabilisées dans le **temps d'effort / investissement perso**.
- Étant donné un joueur arrivé en retard ou parti en avance sur un entraînement, quand la durée de sa séance est calculée pour le Prisme et l'investissement perso, alors les **retards et départs anticipés sont soustraits** de la durée totale (sans surcharger visuellement la vignette du Prisme).

### Import en masse (API IA)
- Étant donné un admin ou un coach qui dispose de notes de séances en vrac (ex. tableau Obsidian ou WhatsApp), quand il utilise le bouton `IA` dans le Prisme, alors il peut générer un prompt prêt à l'emploi et importer plusieurs séances d'un coup via l'API dédiée (`POST /api/notebook/bulk-import`).

## Hors périmètre
- Les séances futures (le Prisme est un carnet de suivi du réalisé, pas un agenda prévisionnel).
- L'affichage des notes `/20` ou des cartes FIFA dans le Prisme.
- Le partage sélectif entre clubs ou groupes transverses (traité à part dans les specs multi-clubs / EDF).

## Droits
- **Joueur connecté** : peut consulter le carnet de son équipe, et **ajouter / modifier / supprimer uniquement ses propres séances**.
- **Admin** : peut tout voir, tout modifier et utiliser l'import IA en masse.
- **Non connecté** : pas d'édition possible.

> **Point d'attention V2** : comme rappelé dans les principes de `docs/specs/Lucas/`, chaque vérification de droit sur l'ajout/modification/suppression d'une séance du carnet doit être contrôlée côté serveur (pas uniquement en masquant les boutons dans l'interface).

## Données (mineurs ?)
Oui, des équipes comptent des mineurs (ex. Junior).
- Les commentaires d'entraînement peuvent contenir des informations personnelles ou de forme physique (fatigue, kiné, blessure).
- L'accès au carnet ne doit jamais être exposé publiquement sans connexion.
- Si un utilisateur demande l'effacement de son compte (RGPD), ses entrées dans `training_notebook_entries` doivent être supprimées ou anonymisées avec son profil.

## Solution proposée (architecture actuelle)
**Côté interface (`TeamPrismNotebookModal.tsx`)**
- Barre supérieure compacte sur une seule ligne mobile : navigation / `IA` / bascule Prisme ↔ Grille (icône) / fermeture `X`.
- Deux modes de rendu partageant les mêmes données unifiées (`sessionsByPlayer`) :
  - **Prisme 3D** : cylindre CSS 3D (`rotateY`, `translateZ`) avec gestion tactile + trackpad + clavier.
  - **Vue Grille** : tableau sticky (colonne dates + en-têtes prénoms figés) synchronisé par journée, drag-and-drop par appui long.

**Côté serveur & base de données**
- Table `training_notebook_entries` : stocke les séances individuelles saisies dans le Prisme ainsi que les métadonnées (intensité, commentaire enrichi) rattachées aux événements existants (`meta_<playerId>_<eventId>`).
- Table `team_face_orders` : stocke l'ordre personnalisé des faces/colonnes par équipe.
- Endpoints : `GET /api/notebook`, `POST /api/notebook/entry`, `PUT /api/notebook/entry/:id`, `DELETE /api/notebook/entry/:id`, `PUT /api/notebook/order/:teamId`, `GET /api/notebook/ai-info`, `POST /api/notebook/bulk-import`.

## Découpage en tickets (évolutions / V2)
La fonctionnalité existe déjà sur `main`. Pour la V2 / consolidation :
1. Vérifier et durcir les droits côté serveur sur toutes les routes `/api/notebook/*` (un joueur ne peut modifier que ses propres entrées ; un coach uniquement son équipe).
2. Aligner le mode par défaut (vue Grille par défaut déjà adoptée sur la bêta) si souhaité sur `main`.
3. Intégrer `training_notebook_entries` dans la procédure de suppression/anonymisation RGPD.

## Questions ouvertes
- Sur `main`, veut-on passer la **vue Grille par défaut** à l'ouverture du Prisme (comme sur la bêta) ou garder la vue Prisme 3D en premier ?
- Un joueur d'une équipe A doit-il pouvoir ouvrir le carnet Prisme d'une équipe B dont il ne fait pas partie ?
- Dans un futur mode multi-clubs, l'ordre des faces (`team_face_orders`) reste-t-il partagé pour toute l'équipe ou propre à chaque utilisateur ?
