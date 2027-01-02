# Spec : Pondérer les 5 axes des joueurs grâce aux matchs d'entraînement

Ticket : à créer si l'idée est retenue
En réponse à : [Notes détaillées des joueurs, de Lucas](../Lucas/08-notes-detaillees.md)
Lié à : [Évaluation FIFA, de Reidrev](../Reidrev/feat-fifa.md)

## Problème
Une note unique `/20` (ou un score 1D type TrueSkill) ne suffit pas à équilibrer des équipes de hockey subaquatique. Si l'on représente chaque joueur sur plusieurs **axes**, comment choisir des axes indépendants, comment pondérer leur importance réelle grâce aux matchs d'entraînement (`training_matches`), et faut-il de l'IA ou des algorithmes statistiques classiques ?

## Critères d'acceptation
- Étant donné les **5 axes** (*Apnée, Technique, Palmage, Vision de jeu, Régularité*) et un historique de matchs (`training_matches`), quand on lance la calibration, alors le système estime le poids optimal de chaque axe de niveau avec un indicateur de fiabilité (nombre de matchs, erreur en validation croisée).
- Étant donné un joueur avec date de naissance mais peu de matchs, quand sa *Régularité* est calculée, alors elle part de son a priori d'âge puis bascule progressivement sur ses $X$ derniers matchs joués.
- Étant donné un tirage d'équipes « Par note », quand les équipes sont générées, alors elles sont équilibrées **sur les 5 axes** (niveaux pondérés + répartition des profils oscillants), sans jamais exposer les notes.

## Hors périmètre
- Les modèles 1D réducteurs (type TrueSkill seul) pour remplacer les 5 axes.
- L'hébergement d'un GPU / LLM ou l'envoi de données joueurs vers une API externe.
- Tout classement public ou affichage des notes aux mineurs.

## Droits
Mêmes règles à trancher que dans la [fiche 8 de Lucas](../Lucas/08-notes-detaillees.md) : les notes individuelles et la régularité restent côté serveur (coachs/admins autorisés uniquement). Seuls les poids globaux entre axes (sans données personnelles) sont partageables entre coachs.

## Données (mineurs ?)
Oui. Aucun score individuel ni date de naissance (`dob`) n'est exposé publiquement. Tous les calculs tournent localement sur le serveur.

## Solution proposée

### 1. Les 5 axes retenus (sans *Placement*, avec *Régularité*)
- **4 axes de niveau** *(tests physiques + observations coachs)* : **Apnée**, **Technique**, **Palmage**, **Vision de jeu**.
  - **Pourquoi retirer *Placement* ?** Au sens mathématique, le placement est lié (colinéaire) au **Palmage** (arriver au bon endroit à temps) et à la **Vision de jeu** (savoir où se placer). Le retirer évite la multicolinéarité et allège la notation.
- **5e axe : Régularité** *(stabilité d'une séance à l'autre — les jeunes oscillant plus que les adultes)* :
  - **A priori selon l'âge** (courbe de saturation exponentielle, pente forte chez les jeunes puis plateau adulte) :
    $$R_{\text{âge}}(a) = B + A \cdot \left(1 - e^{-\frac{\max(0,\; a - a_0)}{T}}\right)$$
    Ex. sur `[0 ; 1]` avec $a_0 = 10$, $B = 0{,}35$, $A = 0{,}55$, $T = 8\text{ ans}$ : 12 ans $\approx 0{,}47$, 15 ans $\approx 0{,}61$, 18 ans $\approx 0{,}70$, 30 ans $\approx 0{,}85$, 40 ans $\approx 0{,}89$.
  - **Transition douce vers les $X$ derniers matchs** ($n$ matchs observés dans la fenêtre, poids d'a priori $n_0$, ex. $n_0 = 5$) :
    $$R = \frac{n_0}{n + n_0}\, R_{\text{âge}} + \frac{n}{n + n_0}\, R_{\text{obs}}$$
  - En complément, la **charge récente du Prisme** (3–7 derniers jours) fournit déjà un signal de fatigue passagère.

### 2. Exploiter `training_matches` (pourquoi les scores seuls ne suffisent pas)
- **Déduire les 5 axes uniquement à partir des scores de matchs : impossible.** Un score (`4 - 2`) ne dit pas *pourquoi* un joueur fait gagner son équipe (apnée ? palmage ? technique ?). Les tests/observations restent nécessaires pour placer les joueurs sur les 4 axes de niveau ; les matchs servent à calibrer leurs **poids** et l'axe **Régularité**.
- **Approche retenue (sans IA)** :
  1. **RAPM multi-axes (Régression Ridge pondérée par la Régularité)** : estime la pondération optimale $w = (w_{\text{apnée}}, w_{\text{tech}}, w_{\text{palmage}}, w_{\text{vision}})$ à partir de $\Delta S \approx w \cdot (\bar{x}_A - \bar{x}_B)$, tout en réduisant le bruit des séances très oscillantes grâce à l'axe *Régularité*. Fiable dès **30 à 80 matchs**.
  2. **Factorization Machines / termes d'interaction** : capture les **synergies de duos, trios, quatuors et plus** en raisonnant sur la complémentarité des **profils/axes** plutôt que sur les noms bruts (évite l'explosion combinatoire — ex. 455 trios et 1 365 quatuors pour 15 joueurs — sujet proche des travaux en cours de Gérard Biau évoqués dans *La Science, CQFD*, non encore publiés sur Scholar/arXiv/HAL). Pertinent dès **~150–200 matchs**.
  3. **Tirage d'équipes multi-axes** : équilibre les équipes sur les 5 axes (4 axes de niveau pondérés par RAPM + axe *Régularité*).

### 3. Sans IA vs Avec IA : faisabilité et coût matériel

| Approche | Apport concret | Volume requis | Coût matériel |
|---|---|---|---|
| **Algo statistiques (sans IA)** *(RAPM Ridge + FM/interactions)* | Poids des 4 axes de niveau, mise à jour de *Régularité*, synergies de profils (duos/trios/quatuors), tirage multi-axes | 30–80 matchs (RAPM) ; 150+ (FM) | **~0 €** (< 5 ms sur CPU, XPS ou VPS 4 €/mois, zéro GPU) |
| **ML classique** *(Forêts aléatoires / Gradient Boosting)* | Effets non linéaires et de seuil entre profils | Centaines à milliers de matchs | **Très faible** (quelques secondes sur CPU, zéro GPU) |
| **Deep Learning / LLM** *(DeepSets, GNN / LLM)* | Interactions d'ordre élevé à l'échelle fédération / synthèses texte | Milliers de matchs (DL) | **Modéré à élevé** (GPU 20–300 €/mois ; attention RGPD via API) |

## Découpage en tickets
1. Valider les **5 axes** (*Apnée, Technique, Palmage, Vision de jeu, Régularité*) avec Lucas et Reidrev (raccord carte FIFA).
2. Vérifier la complétude de `training_matches` (compositions, scores, durée, et idéalement poste joué).
3. Implémenter la calibration **RAPM (Ridge pondéré)** + calcul glissant de **Régularité** (100 % CPU, sans IA).
4. Ajouter les **termes d'interaction / Factorization Machines** par profils (~150+ matchs) et brancher sur le tirage multi-axes.

## Questions ouvertes
- Quelle fenêtre **$X$** choisir pour la régularité glissante (`10`, `15` ou `20` derniers matchs) ?
- Intègre-t-on la **charge récente du Prisme** comme facteur de forme du jour ?
- Enregistre-t-on le **poste joué** à chaque match d'entraînement pour affiner les synergies de lignes ?
