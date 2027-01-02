# Spec : Exportation PDF & ZIP (individuel et collectif)

Ticket : fonctionnalité déjà en place sur `main` — fiche de référence pour l'équipe et la V2

## Problème
Les joueurs ont besoin d'extraire proprement leur carnet d'entraînement pour le partager à d'autres coachs (sélections, équipe de France, préparateurs physiques). De leur côté, les coachs et admins ont besoin soit de récupérer tous les carnets individuels d'une équipe en une seule fois, soit d'obtenir un bilan global de l'équipe (avec graphiques et possibilité d'anonymisation) pour analyser la charge d'entraînement, repérer les écarts entre joueurs et suivre les retards.

## Critères d'acceptation

### 1. Export PDF individuel (carnet d'un joueur)
- Étant donné un utilisateur autorisé, quand il clique sur le bouton vert d'export PDF (dans le Prisme 3D ou sur la fiche joueur), alors une fenêtre s'ouvre pour choisir la plage de temps avant de générer le fichier.
- Étant donné la fenêtre d'export individuel, l'utilisateur peut régler :
  - **Plage de dates** : raccourcis (`7 jours`, `30 jours`, `3 mois`, `Saison`, `Tout`) ou dates de début / fin libres.
  - **Retards et départs anticipés** : case à cocher pour choisir d'inclure ou non la déduction des retards / départs anticipés dans les durées.
- Étant donné le PDF individuel généré (A4 portrait vectoriel), alors il contient :
  - En-tête avec nom du joueur, équipe, période et date d'édition.
  - **4 cartes KPI** : Période, Temps de sport total (club + hors club), Moyenne hebdomadaire globale, et **Retards cumulés** (nombre de retards + durée totale cumulée, ou « Aucun retard — Ponctualité 100 % »). *(Pas d'intensité moyenne.)*
  - **Tableau par activité** : nombre de séances, durée totale sur la plage, durée moyenne par semaine.
  - **Tableau par semaine civile** : temps de sport pour chacune des semaines incluses dans la plage.
  - **Tableau détaillé des séances** : date, activité, durée, intensité, commentaire.
  - **Pied de page** : lien cliquable `https://presence.baranton.com` et numérotation des pages.
- Étant donné un téléchargement terminé, quand la fenêtre se ferme, alors l'utilisateur peut enchaîner d'autres téléchargements sans recharger la page, et **aucun fichier PDF n'est conservé sur le serveur**.

### 2. Export `.zip` des PDF individuels d'une équipe
- Étant donné un admin ou un coach de l'équipe, quand il ouvre **Export PDF / ZIP** depuis la fiche équipe et choisit le mode **PDFs individuels (.zip)**, alors tous les carnets PDF individuels des membres de l'équipe sont générés simultanément sur la même plage de dates et téléchargés dans une seule archive `.zip`.

### 3. Export PDF collectif (Bilan d'équipe) et ses réglages
- Étant donné la modale **Export PDF / ZIP** sur la fiche équipe en mode **Bilan Équipe (1 PDF)**, les réglages disponibles sont :
  - **Plage de dates** : raccourcis (`7 jours`, `30 jours`, `3 mois`, `Saison`, `Tout`) ou dates libres.
  - **Déduire les retards et départs anticipés** (case à cocher, cochée par défaut).
  - **Inclure les coachs de l'équipe** (case à cocher, décochée par défaut).
  - **Anonymiser le PDF (aucun nom)** : case à cocher libre pour admins/coachs de l'équipe, **forcée et verrouillée** pour les joueurs.
  - **Seuil objectif (h / semaine)** : `10h` par défaut, raccourcis `6h`, `8h`, `10h`, `12h` ou saisie libre.
  - **Joueurs non représentatifs (facultatif)** : vide = mode automatique selon la durée de la plage, ou nombre entier `K` saisi manuellement (les `K` joueurs ayant le moins de séances sont alors marqués comme non représentatifs et exclus des moyennes/médiane/écart-type/tiers).
  - **Aperçu chiffré en direct** dans la modale avant de télécharger.
- Étant donné le PDF Bilan Équipe généré, alors il contient :
  - **4 cartes KPI** : Moyenne / semaine (+ médiane), Objectif atteint (`X / N`), Répartition Club vs Hors-club (`% / %`), Données insuffisantes (`Y / N`).
  - **Points clés & lecture rapide** (avec mise en gras des indicateurs clés) :
    - nombre de joueurs au-dessus du seuil objectif ;
    - nombre de joueurs aux données insuffisantes (ou « Tous les joueurs ») ;
    - diagnostic d'homogénéité / dispersion avec écart-type et détail en 3 sous-puces lorsque le groupe est hétérogène/polarisé (**tiers le plus actif**, **tiers du milieu**, **tiers le moins actif**) ;
    - régularité moyenne (% de semaines actives) ;
    - répartition Club vs Hors-club ;
    - **retards cumulés de l'équipe** (nombre total de retards, durée totale cumulée, nombre de joueurs concernés) ;
    - tendance entre la 1re et la 2e moitié de la période (si au moins 4 semaines).
  - **3 graphiques vectoriels** :
    1. *Distribution du volume hebdomadaire par joueur* (barres triées du moins au plus actif, sans noms en mode anonyme, avec lignes de repère Seuil objectif et Moyenne, et couleur grise pour les données insuffisantes).
    2. *Nuage de profils : Régularité (% semaines actives) vs Volume hebdomadaire* (4 quadrants, points anonymes en mode anonyme, ou prénoms avec placement anti-superposition et traits de rappel en mode nominatif).
    3. *Évolution hebdomadaire* (volume moyen par joueur représentatif, semaine par semaine).
  - **Tableau de répartition par activité** (équipe entière).
  - **Vue effectif** :
    - en mode **anonymisé** : tableau par tranches de volume (`Données insuffisantes`, `< low`, `low-mid`, `mid-seuil`, `>= seuil`), **zéro nom dans tout le document** ;
    - en mode **nominatif** : tableau individuel classé par volume décroissant avec colonne **Retards (cumul)** par joueur + ligne **TOTAL ÉQUIPE** (séances, durée totale, retards totaux et durée cumulée).
  - **Bloc « Méthodologie & explication des indicateurs »** en fin de PDF détaillant chaque formule (moyenne, médiane, écart-type, coefficient de variation, tiers, régularité, tendance, joueurs non représentatifs).

## Hors périmètre
- Stockage ou archivage des PDF générés côté serveur (toute la génération reste 100 % côté navigateur).
- Envoi automatique des PDF par email ou notification.
- Export Excel / CSV avancé des carnets individuels (le bilan EDF/transverse a son propre export dans la branche bêta).

## Droits

| Profil | PDF individuel (Prisme / Fiche joueur) | Archive `.zip` (tous les PDF de l'équipe) | Bilan PDF global d'équipe |
|---|---|---|---|
| **Admin** | Tous les joueurs | Toutes les équipes | Toutes les équipes — Anonyme ou Nominatif (réglages libres) |
| **Coach de l'équipe** | Tous les membres **de son équipe** | **Son équipe** uniquement | **Son équipe** — Anonyme ou Nominatif (réglages libres) |
| **Joueur** *(ou coach sur une autre équipe)* | **Son propre PDF uniquement** | Non accessible | **Ses équipes uniquement** — **Anonymisé obligatoire** (case verrouillée) |
| **Non connecté** | Non accessible | Non accessible | Non accessible |

> **Point d'attention V2** : aujourd'hui, ces droits sont appliqués dans l'interface React (boutons masqués et mode anonyme verrouillé) car les PDF sont générés dans le navigateur. En V2, l'API serveur devra également filtrer les données renvoyées pour qu'un joueur ne reçoive pas les séances détaillées nominatives des autres joueurs s'il n'est ni admin ni coach.

## Données (mineurs ?)
Oui, l'application contient des mineurs.
- Les PDF nominatifs et archives `.zip` contiennent les noms, prénoms, activités, commentaires personnels et retards : ils ne sont accessibles qu'aux admins et aux coachs de l'équipe concernée.
- Le bilan collectif anonymisé ne contient **aucun nom ni identifiant individuel** : il peut être partagé au sein du groupe pour discuter de la dynamique collective sans exposer de joueur en particulier.
- Aucune copie n'est écrite sur le disque du serveur.

## Solution proposée (architecture actuelle)
- **`webapp/src/utils/pdfExport.ts`** : générateur PDF 1.4 vectoriel autonome (zéro dépendance externe, encodage WinAnsi, blocs `BT...ET` natifs pour le gras/normal, graphes vectoriels avec primitives PDF).
- **`webapp/src/utils/zipBuilder.ts`** : générateur d'archive PKZIP standard autonome (CRC-32, support UTF-8 des noms de fichiers).
- **`webapp/src/components/PlayerPdfExportModal.tsx`** : modale d'export individuel.
- **`webapp/src/components/TeamExportModal.tsx`** : modale d'export d'équipe (Bilan PDF + ZIP + contrôles de droits).
- Points d'entrée contrôlés : `Teams.tsx`, `TeamPrismNotebookModal.tsx`, `Players.tsx`.

## Découpage en tickets (évolutions / V2)
La fonctionnalité existe déjà sur `main`. Pour la V2 / consolidation :
1. Contrôler les permissions de lecture des séances détaillées côté API serveur (pour garantir la confidentialité même hors interface).
2. Mutualiser le générateur PDF avec les groupes transverses (ex. Équipe de France) lors de l'intégration du multi-clubs.
3. Ajouter des tests automatisés sur les calculs statistiques (`computeTeamSummaryAnalytics` : médiane, écart-type, tiers, retards, mode manuel non représentatif).

## Questions ouvertes
- En mode **PDF collectif**, souhaite-t-on aussi afficher le cumul des **départs anticipés** à côté des retards, ou uniquement les retards ?
- Dans le bilan collectif anonymisé, faut-il empêcher la génération si l'équipe compte très peu de joueurs (ex. moins de 4 joueurs, où l'anonymat deviendrait facile à deviner) ?
- Veut-on que les coachs puissent aussi exporter le bilan d'un **groupe transverse** (EDF) avec exactement les mêmes graphes et options d'anonymisation ?
