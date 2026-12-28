# Spec : Évaluation FIFA des joueurs de hockey subaquatique

Fichier : docs/specs/feat-fifa.md
Version : 1.0
Date : 28/12/2026
Statut : Proposition

## Ticket
Type : Feature
Priorité : Pas urgent
Statut : À spécifier
Epic : Gestion et suivi des performances sportives

## Problème
### Contexte

Actuellement, l'évaluation des joueurs de hockey subaquatique repose principalement sur les observations des entraîneurs, les résultats de quelques tests physiques et les appréciations individuelles.

Ces informations sont souvent dispersées et difficiles à comparer.

Il n'existe pas nécessairement de méthode commune permettant de :

Évaluer objectivement les compétences des joueurs.
Comparer les performances individuelles.
Identifier les qualités et les lacunes.
Suivre l'évolution d'un joueur sur plusieurs saisons.
Identifier les postes adaptés à chaque profil.
Construire des programmes d'entraînement individualisés.

De plus, les particularités du hockey subaquatique rendent les référentiels sportifs classiques insuffisants.

La performance dépend simultanément de qualités physiques, techniques, tactiques et physiologiques.

La vitesse de nage seule ne permet pas, par exemple, d'évaluer la capacité d'un joueur à progresser avec le palet ou à prendre une décision pertinente sous pression.

### Problème à résoudre

Développer un système commun d'évaluation des joueurs, inspiré des cartes FIFA / EA Sports FC, permettant de transformer des résultats sportifs en un profil individuel lisible et comparable.

Le système doit s'appuyer prioritairement sur des données mesurables et reproductibles.

Il doit également permettre d'intégrer des observations tactiques réalisées en entraînement ou en match.

### Objectifs

La fonctionnalité doit permettre de :

Centraliser les résultats des tests sportifs.
Évaluer les compétences physiques et techniques.
Évaluer les compétences tactiques.
Normaliser les résultats sur une échelle de 0 à 100.
Générer une carte FIFA individuelle.
Comparer plusieurs joueurs.
Suivre la progression dans le temps.
Identifier les points forts et les axes d'amélioration.
Proposer des postes adaptés aux caractéristiques du joueur.
Générer des recommandations d'entraînement.
### Principes fondamentaux

Le système doit respecter les principes suivants :

Objectivité : privilégier les mesures plutôt que les appréciations subjectives.
Reproductibilité : utiliser des protocoles documentés.
Transparence : expliquer la construction de chaque note.
Traçabilité : conserver les résultats bruts.
Évolutivité : permettre de modifier les pondérations et les référentiels.
Sécurité : ne jamais encourager des pratiques dangereuses.
Prudence : ne pas présenter une estimation comme une mesure scientifique.

Chaque donnée doit être identifiable comme :

Mesurée.
Observée.
Estimée.
Non renseignée.
## Critères d'acceptation

La fonctionnalité sera considérée comme opérationnelle lorsque les critères suivants seront satisfaits.

### Gestion des tests
Un utilisateur autorisé peut consulter la liste des tests disponibles.
Un administrateur peut créer et modifier une définition de test.
Chaque test possède un protocole documenté.
Chaque test possède une catégorie et une unité de mesure.
Chaque test indique son origine méthodologique.
Les variantes d'un même test sont identifiées séparément.
Un utilisateur autorisé peut enregistrer plusieurs résultats pour un joueur.
Les résultats bruts sont conservés.
### Évaluation des joueurs
Le système peut calculer les notes des attributs individuels.
Le système peut calculer les sept familles FIFA.
Le système peut calculer une note générale.
Les pondérations sont configurables.
Les résultats peuvent être normalisés à partir de référentiels.
Les données manquantes ne sont pas assimilées à une note de zéro.
Une évaluation partielle est possible.
Le taux de couverture est affiché.
Un niveau de confiance est disponible.
Chaque évaluation conserve la version du modèle utilisée.
### Carte FIFA
Une carte FIFA peut être générée pour un joueur.
La note générale est affichée.
Les sept familles sont affichées.
Les attributs détaillés sont consultables.
Les données non évaluées sont clairement identifiées.
Les évaluations partielles sont visuellement distinctes des évaluations complètes.
### Comparaison
Plusieurs joueurs peuvent être comparés.
Les notes générales peuvent être comparées.
Les sept familles peuvent être comparées.
Les attributs individuels peuvent être comparés.
Les résultats non comparables sont signalés.
Les comparaisons respectent les droits d'accès.
### Historique
Les évaluations précédentes sont conservées.
La progression peut être visualisée.
Les résultats bruts restent consultables.
Une nouvelle version du modèle ne modifie pas les évaluations historiques.
Une nouvelle évaluation peut être recalculée avec une nouvelle version du modèle.
### Analyse sportive
Le système peut identifier les attributs faibles.
Le système peut identifier les points forts.
Des profils de poste peuvent être calculés.
Les recommandations de poste sont explicables.
Des recommandations d'entraînement peuvent être proposées.
Les recommandations tiennent compte des données disponibles.
### Sécurité
Les permissions sont appliquées aux données individuelles.
Les données des mineurs bénéficient de protections adaptées.
Les données physiologiques sensibles sont protégées.
Les modifications importantes sont traçables.
Aucun test dangereux d'apnée maximale n'est proposé.
## Hors périmètre

Les fonctionnalités suivantes ne sont pas prévues dans cette première version.

### Analyse vidéo automatisée
Détection automatique des joueurs.
Reconnaissance des gestes techniques.
Analyse automatique des déplacements.
Identification automatique des décisions tactiques.
Extraction automatique des statistiques depuis une vidéo.

L'analyse vidéo manuelle et la saisie d'observations pourront néanmoins être utilisées.

### Mesures connectées
Connexion directe à des capteurs physiologiques.
Synchronisation automatique avec des montres sportives.
Mesure en temps réel de la fréquence cardiaque.
Mesure automatique de la saturation en oxygène.
Collecte automatique des données des équipements sportifs.
### Intelligence artificielle prédictive

La première version ne doit pas :

Prédire le potentiel futur d'un joueur.
Prédire ses performances en compétition.
Décider automatiquement de sa sélection.
Remplacer les décisions des entraîneurs.
Générer des notes sans données suffisantes.

L'utilisation d'un agent IA pour analyser les résultats pourra être envisagée ultérieurement.

### Référentiel international

La création d'un classement international des joueurs n'est pas prévue.

Les comparaisons seront limitées aux populations de référence disponibles.

### Tests physiologiques à risque

Les tests maximaux d'apnée et les concours de durée d'immersion sont exclus.

La fonctionnalité ne doit jamais encourager les joueurs à repousser leurs limites respiratoires.

## Droits

Les permissions doivent s'appuyer sur le système de rôles et d'autorisations déjà présent dans l'application.

### Rôles fonctionnels
Rôle	Consulter	Créer	Modifier	Administrer
Joueur	Ses propres résultats	Non	Non	Non
Entraîneur	Joueurs autorisés	Observations et évaluations autorisées	Données autorisées	Non
Évaluateur	Joueurs autorisés	Résultats de tests	Ses résultats selon permissions	Non
Responsable sportif	Joueurs de son périmètre	Évaluations autorisées	Selon permissions	Référentiels sportifs selon permissions
Administrateur	Selon droits globaux	Tests et modèles	Tests et modèles	Oui
### Règles d'accès
Un joueur ne peut consulter que ses propres évaluations.
Un entraîneur ne peut consulter que les joueurs de son périmètre.
Un évaluateur ne peut saisir des résultats que dans les périmètres qui lui sont attribués.
Un administrateur peut gérer les définitions de tests et les modèles de notation.
Les accès aux données sensibles doivent être limités.
Les comparaisons entre joueurs doivent respecter les permissions individuelles.
### Traçabilité

Le système doit enregistrer :

L'auteur d'une modification.
La date de modification.
La nature de la modification.
L'ancienne valeur lorsque cela est pertinent.
La nouvelle valeur.
Le motif de modification lorsque nécessaire.

Une évaluation validée ne doit pas être modifiée silencieusement.

## Données
### Données nécessaires

Chaque joueur possède une fiche d'évaluation.

Donnée	Description	Obligatoire
Identifiant	Identifiant non nominatif	Oui
Catégorie d'âge	Junior, adulte, etc.	Oui
Catégorie de compétition	Niveau ou catégorie	Non
Niveau sportif	Régional, national, international	Non
Poste principal	Poste habituel	Non
Postes secondaires	Autres postes	Non
Main de jeu	Gauche ou droite	Non
Taille	Taille du joueur	Non
Masse corporelle	Masse du joueur	Non
Historique des tests	Résultats précédents	Non
Observations	Commentaires sportifs	Non

Les données physiques telles que la taille et la masse corporelle doivent être facultatives, sauf si elles sont nécessaires à un calcul ou à une interprétation spécifique.

### Données de test

Pour chaque test :

Identifiant du joueur.
Identifiant du test.
Date de réalisation.
Session de test.
Protocole utilisé.
Variante du test.
Résultats bruts.
Résultats normalisés.
Observations.
Évaluateur.
Conditions de réalisation.
Statut de validation.

Les résultats bruts doivent être conservés indépendamment des notes calculées.

### Données d'évaluation

Pour chaque évaluation :

Identifiant du joueur.
Date.
Version du modèle.
Note générale.
Notes des sept familles.
Notes des attributs.
Taux de couverture.
Niveau de confiance.
Statut de l'évaluation.
Référentiel de comparaison.
### Gestion des mineurs

La fonctionnalité doit pouvoir être utilisée pour des joueurs mineurs.

Des règles spécifiques doivent être appliquées.

Principes :

La catégorie d'âge doit être enregistrée.
Les données personnelles doivent être limitées au nécessaire.
Les accès doivent être strictement contrôlés.
Les évaluations ne doivent pas être accessibles publiquement par défaut.
Les données physiologiques sensibles doivent faire l'objet d'une protection renforcée.
Les comparaisons de mineurs doivent être limitées aux personnes autorisées.
Les informations relatives au représentant légal doivent être gérées par le système global de gestion des consentements, si nécessaire.

Le système doit respecter les exigences applicables du RGPD et les règles spécifiques relatives aux données des mineurs.

Le consentement ne doit pas être considéré comme l'unique base légale possible : sa nécessité et ses modalités doivent être déterminées selon la finalité du traitement et le contexte juridique.

La base légale, les modalités d'information et les éventuelles autorisations du représentant légal doivent être validées avant la mise en production.

### Consentement

Le système doit permettre de gérer les autorisations nécessaires à la collecte et à l'utilisation des données.

Les autorisations peuvent concerner :

La réalisation des tests.
La conservation des résultats.
La consultation par les entraîneurs.
L'utilisation des résultats dans les comparaisons.
L'exploitation de données à des fins statistiques.

Les données utilisées pour produire des statistiques doivent être anonymisées lorsque cela est possible.

Le consentement à l'utilisation des données ne doit pas être confondu avec l'aptitude médicale à pratiquer un test.

### Conservation

Les durées de conservation doivent être définies en fonction :

De la finalité du traitement.
De la catégorie de données.
De l'âge du joueur.
Des obligations légales.
Des règles de conservation de l'application.

Les résultats historiques doivent être conservés uniquement pendant la durée justifiée par leur finalité.

Une politique de conservation spécifique aux données physiologiques doit être envisagée.

### Suppression

Le système doit permettre :

La suppression des données lorsque cela est juridiquement applicable.
L'anonymisation des données lorsque leur conservation statistique est justifiée.
La suppression des données devenues inutiles.
La prise en compte des demandes d'exercice des droits des personnes concernées.

La suppression d'un joueur doit également être traitée dans les historiques et les comparaisons.

Les éventuelles obligations légales de conservation doivent être respectées.

### Confidentialité

Les évaluations individuelles ne doivent pas être accessibles publiquement par défaut.

Les notes FIFA ne doivent pas être considérées comme des données publiques simplement parce qu'elles sont présentées sous forme de carte graphique.

Les exports et les comparaisons doivent appliquer les mêmes règles d'autorisation que les vues individuelles.

## Solution proposée
### Fonctionnement général

La fonctionnalité repose sur un processus en plusieurs étapes.

Un administrateur configure les tests disponibles.
Un évaluateur réalise les tests.
Les résultats bruts sont enregistrés.
Le moteur de notation normalise les résultats.
Les attributs individuels sont calculés.
Les sept familles FIFA sont calculées.
La note générale est produite.
Une carte FIFA est générée.
Les résultats sont disponibles pour comparaison et suivi.
Des recommandations peuvent être proposées.

Le processus doit être reproductible : à résultats identiques, protocole identique et version de modèle identique, le calcul doit produire les mêmes notes.

### Modèle de notation
#### Les sept familles
Code	Famille	Pondération
PAC	Vitesse / mobilité	15 %
TEC	Technique de stick	20 %
PAS	Passes / vision	15 %
ATT	Attaque / finition	10 %
DEF	Défense / interception	15 %
PHY	Physique / explosivité	10 %
REC	Apnée / récupération	15 %
	Total	100 %

Ces pondérations constituent une hypothèse initiale. Elles doivent pouvoir être modifiées sans intervention dans le code métier.

#### Attributs

PAC — Vitesse / mobilité

Accélération.
Vitesse.
Agilité.
Mobilité.
Stabilité.

TEC — Technique de stick

Dribbles.
Conduite.
Contrôle.
Protection.
Réactivité technique.

PAS — Passes / vision

Passes courtes.
Passes longues.
Flick.
Vista.
Décision.

ATT — Attaque / finition

Placement offensif.
Finition.
Puissance.
Efficacité en mouvement.

DEF — Défense / interception

Placement défensif.
Interception.
Duel.
Anticipation.
Replacement.

PHY — Physique / explosivité

Explosivité.
Endurance.
Force.
Intensité.

REC — Apnée / récupération

Gestion de l'immersion.
Résistance intermittente.
Récupération respiratoire.
#### Conversion des résultats

Les notes sont comprises entre 0 et 100.

Le moteur doit supporter plusieurs méthodes de normalisation.

Pourcentage de réussite

note = (réussites / tentatives) × 100

Résultat chronométrique

Le temps inférieur correspond à une meilleure performance.

La conversion doit être effectuée à partir d'un référentiel configuré.

Percentile

Le joueur est positionné par rapport à une population de référence.

Le référentiel doit préciser :

La catégorie d'âge.
Le niveau sportif.
La variante du test.
Les conditions de réalisation.
La date ou période de référence.
Le nombre de joueurs de référence.

Observation tactique

Les observations utilisent une échelle de 1 à 5.

Note	Signification
1	Très insuffisant
2	Insuffisant
3	Correct
4	Très bon
5	Excellent

Conversion :

note = (score obtenu / score maximal) × 100

Pour limiter la subjectivité, les observations doivent idéalement s'appuyer sur plusieurs situations et plusieurs observateurs.

#### Gestion des données manquantes

Les statuts suivants doivent être disponibles :

MEASURED : résultat mesuré.
OBSERVED : résultat observé.
ESTIMATED : résultat estimé.
MISSING : résultat non renseigné.

Une donnée manquante ne doit jamais être convertie en zéro.

Le système doit pouvoir calculer une évaluation partielle.

Les pondérations disponibles peuvent être renormalisées pour produire une note provisoire.

La couverture doit être affichée afin que l'utilisateur comprenne le niveau de complétude.

#### Calcul des familles

Chaque famille correspond à une moyenne pondérée de ses attributs.

Les pondérations des attributs sont configurables.

#### Note générale

La note générale est calculée selon la formule :

OVERALL = Σ(note_famille × poids_famille)

Les poids sont exprimés sous forme décimale.

Si certaines familles sont manquantes, une note provisoire peut être calculée à partir des familles disponibles, après renormalisation des poids.

#### Niveau de confiance

Un indicateur de confiance indépendant de la note générale doit être disponible.

Il prend en compte :

La couverture des attributs.
Le nombre de tests réalisés.
La qualité des mesures.
La pertinence du référentiel.
La proportion de données estimées.

La formule de calcul devra être définie et versionnée.

#### Versionnement

Chaque modèle de notation doit posséder une version.

Une modification des coefficients ne doit pas modifier les évaluations historiques.

Une nouvelle évaluation peut être calculée avec une version différente du modèle.

### Tests sportifs
#### Principes

Chaque test doit posséder :

Un nom.
Une description.
Un protocole.
Une catégorie.
Une unité.
Un nombre d'essais.
Une méthode de calcul.
Un ou plusieurs attributs associés.
Une origine méthodologique.
Une version.
#### Origine des tests

Chaque test est identifié selon son origine :

Code	Origine
SCIENTIFIC	Protocole issu de travaux scientifiques
FEDERATION	Protocole issu d'un référentiel fédéral
CLUB	Protocole utilisé par un club
ADAPTED	Adaptation proposée pour le hockey subaquatique
OBSERVATION	Évaluation en situation de jeu

Une adaptation proposée ne doit jamais être présentée comme une norme scientifiquement validée.

#### Tests physiques

Sprint 15 mètres

Objectif : mesurer la vitesse sur une courte distance.

Protocole :

Départ poussé depuis le mur.
Nage maximale sur 15 mètres.
Trois essais.
Conservation du meilleur temps et de la moyenne.

Variantes :

Nage classique.
Avec palmes.
Avec palmes et palet.

Les variantes sont évaluées séparément.

Sprint 25 mètres

Objectif : mesurer la vitesse de déplacement.

Protocole :

Départ standardisé.
Nage maximale sur 25 mètres.
Deux ou trois essais.
Récupération complète.
Chronométrage électronique si disponible.

Repeated Sprint Test 8 × 15 mètres

Objectif : mesurer la capacité à répéter des efforts intenses.

Protocole documenté :

Huit répétitions de 15 mètres.
Effort maximal.
30 secondes de récupération entre les répétitions.
Mesure du temps de chaque répétition.

Calcul de la dégradation :

Dégradation (%) = ((temps total / temps idéal) - 1) × 100

Avec :

Temps idéal = meilleur temps × nombre de répétitions

Les variantes nage classique, palmes et palmes avec palet doivent être séparées.

Test 12 × 25 mètres

Objectif : évaluer le maintien de la vitesse.

Protocole documenté :

Douze répétitions de 25 mètres.
Effort maximal.
Départ poussé.
Cinq secondes de récupération entre les répétitions.
Mesure de chaque temps.

Critical Swim Speed (CSS)

Objectif : caractériser la vitesse de référence aérobie.

Protocole :

400 mètres chronométrés.
Récupération active d'environ dix minutes.
50 mètres chronométrés.

Calcul :

CSS = (400 - 50) / (temps 400 m - temps 50 m)

Le résultat est exprimé en mètres par seconde.

Une version avec palmes peut être proposée, mais les résultats doivent rester séparés.

Test de virage 15 mètres

Objectif : évaluer les changements de direction.

Protocole adapté :

Parcourir 5 mètres.
Effectuer un demi-tour.
Revenir sur 10 mètres.
Chronométrer.
Répéter trois fois.
#### Tests physiques complémentaires
Test	Objectif	Attribut
CMJ	Saut vertical avec contre-mouvement	Explosivité
Squat jump	Saut vertical sans contre-mouvement	Force explosive
Dynamométrie	Force de préhension	Force
Gainage	Stabilité corporelle	Stabilité
Mobilité de cheville	Dorsiflexion	Mobilité
Force des jambes	Force fonctionnelle	Force

Ces tests sont issus de la préparation physique générale et ne constituent pas des tests officiels du hockey subaquatique.

#### Tests techniques

Tic-tacs

Position statique.
Palet sous contrôle.
Alternance de mouvements push-pull.
Durée : 15 secondes.
Comptage des mouvements corrects.

Attribut : Dribbles.

Star drill

Contrôle du palet autour du corps.
Progression vers la rotation corporelle.
Exécution en déplacement.

Attributs : Contrôle, conduite, coordination.

Slalom avec palet

Installation de cinq plots.
Parcours chronométré.
Conservation du palet.
Comptage des pertes de possession.

Attribut : Conduite.

Conservation en duel

Zone de jeu délimitée.
Un attaquant et un défenseur.
Objectif de conserver le palet pendant dix secondes.
Dix tentatives.

Attribut : Protection.

Passes courtes

Deux joueurs séparés de trois mètres.
Dix tentatives.
Réception contrôlée exigée.

Passes longues

Deux joueurs séparés de cinq mètres.
Dix tentatives.
Réception contrôlée exigée.

Flick

Dix tentatives.
Distance définie.
Cible définie.
Mesure de la précision et de la distance.

La puissance et la précision doivent être évaluées séparément.

Contrôle en rotation

Déplacement du palet autour du corps.
Rotation à 360 degrés.
Sens horaire puis antihoraire.
Évaluation du contrôle et des pertes de possession.

Aucune apnée prolongée ne doit être recherchée.

#### Tests tactiques

Les tests tactiques sont réalisés en situation réelle ou standardisée.

Vista et décision — 3 contre 2

Évaluer :

Identification du joueur libre.
Choix entre passe et progression.
Timing.
Lecture des espaces.
Anticipation.

Prévoir au moins vingt observations exploitables.

Placement offensif

Évaluer :

Disponibilité.
Création d'espace.
Soutien du porteur.
Déplacement après passe.
Positionnement par rapport au but.

Placement défensif

Évaluer :

Position entre le palet et le but.
Fermeture des espaces.
Couverture.
Replacement.
Anticipation.

Transition attaque-défense

Évaluer :

Temps de réaction.
Retour dans l'organisation.
Choix de la couverture.
Interruption de la progression adverse.

Travail collectif

Évaluer :

Communication.
Synchronisation.
Soutien.
Rotation.
Respect des rôles.
Adaptation à l'adversaire.

Les observations tactiques doivent idéalement être réalisées par plusieurs observateurs.

#### Tests de récupération et immersion

La famille REC ne doit pas reposer sur la durée d'une apnée maximale.

Tests retenus :

Récupération après effort aquatique standardisé

Effort de nage avec palmes à intensité contrôlée.
Retour à une respiration confortable.
Observation de la fréquence cardiaque si disponible.
Observation de la récupération fonctionnelle.
Comparaison entre plusieurs séances.

Répétition d'efforts sans apnée imposée

Séquences de nage avec palmes.
Récupération en surface.
Répétition des efforts.
Analyse de la vitesse et de la qualité gestuelle.

Observation de la gestion des immersions en match

Qualité de la descente.
Qualité du travail sous l'eau.
Choix du moment de remontée.
Reprise du jeu.
Coordination avec les partenaires.
#### Sécurité

Les règles suivantes sont obligatoires :

Ne jamais proposer d'apnée aquatique en solitaire.
Ne jamais proposer d'hyperventilation préalable.
Ne jamais encourager un joueur à repousser ses limites respiratoires.
Ne jamais organiser de concours de durée d'apnée.
Ne jamais utiliser un test maximal d'apnée comme critère de sélection.
Toute évaluation spécifique d'apnée doit être supervisée par un professionnel qualifié, avec un dispositif de sécurité adapté.
Toute anomalie ou manifestation de détresse impose l'arrêt de l'exercice et l'application du protocole de sécurité.
### Calcul des attributs

Chaque attribut peut être calculé à partir de plusieurs tests.

Les coefficients initiaux sont les suivants :

Attribut	Composition
Accélération	70 % sprint court + 30 % accélérations répétées
Vitesse	60 % vitesse sans palet + 40 % vitesse avec palet
Agilité	50 % slalom + 50 % changements de direction
Dribbles	50 % tic-tacs + 50 % conservation
Conduite	70 % slalom avec palet + 30 % conduite en mouvement
Passes courtes	80 % précision + 20 % vitesse d'exécution
Passes longues	80 % précision + 20 % distance
Vista	60 % décisions tactiques + 40 % lecture des espaces
Finition	60 % réussite des tirs + 40 % efficacité en mouvement
Défense	50 % interceptions + 50 % duels
Endurance	50 % maintien de vitesse + 50 % maintien technique
Récupération	50 % indicateurs de récupération + 50 % maintien des performances

Ces coefficients constituent une hypothèse initiale.

Ils ne sont pas scientifiquement validés et doivent être configurables.

Formule générale :

note_attribut = Σ(note_indicateur × coefficient) / Σ(coefficients applicables)

Les indicateurs indisponibles ne participent pas au calcul.

Le système doit enregistrer les indicateurs manquants et calculer la couverture de chaque attribut.

### Carte FIFA
#### Présentation

La carte FIFA représente visuellement le profil du joueur.

Elle doit contenir :

Identifiant du joueur.
Note générale.
Poste principal.
Sept familles de compétences.
Avatar facultatif.
Catégorie sportive.
#### Exemple
Famille	Note
PAC	84
TEC	91
PAS	86
ATT	78
DEF	72
PHY	81
REC	88
#### États

La carte doit gérer :

Évaluation complète.
Évaluation partielle.
Évaluation provisoire.
Données insuffisantes.

Les compétences non évaluées doivent être affichées comme indisponibles.

#### Consultation détaillée

L'utilisateur doit pouvoir consulter :

Les attributs détaillés.
Les tests ayant contribué aux notes.
Les résultats bruts.
La version du modèle.
Le niveau de confiance.
La couverture des données.
### Comparaison des joueurs
#### Objectif

Permettre de comparer plusieurs profils.

#### Données comparées
Note générale.
Sept familles.
Attributs individuels.
Résultats bruts.
Profils de poste.
Évolution dans le temps.
#### Compatibilité

Le système doit vérifier :

Les protocoles utilisés.
Les catégories d'âge.
Les niveaux sportifs.
Les conditions de réalisation.
Les référentiels.
Les dates de réalisation.

Les comparaisons non pertinentes doivent être signalées.

#### Visualisations

Prévoir :

Tableau comparatif.
Graphique radar.
Comparaison des notes par famille.
Comparaison des résultats bruts.
Identification des différences principales.

La comparaison doit toujours respecter les permissions d'accès.

### Historique et progression
#### Objectif

Permettre le suivi longitudinal des performances.

#### Données conservées
Campagnes de tests.
Résultats bruts.
Notes normalisées.
Notes FIFA.
Versions des modèles.
Observations tactiques.
#### Visualisations

Prévoir :

Évolution de la note générale.
Évolution des sept familles.
Évolution des attributs.
Évolution des résultats bruts.
Comparaison entre deux campagnes.

Une évolution des notes doit être interprétée en tenant compte des éventuelles modifications de protocole et de référentiel.

### Recommandations
#### Objectif

Proposer des axes de progression à partir des résultats.

#### Exemples
Déficience	Objectif	Exercice
Accélération faible	Améliorer le départ	Sprints courts avec palmes
Conduite faible	Améliorer le contrôle	Slalom avec palet
Passes imprécises	Améliorer la précision	Passes répétées à cible
Vista faible	Améliorer la lecture du jeu	Situations 3 contre 2
Replacement faible	Améliorer la transition défensive	Exercices de changement de possession
Endurance intermittente faible	Maintenir les performances	Efforts répétés avec récupération contrôlée
#### Structure d'une recommandation

Chaque recommandation doit contenir :

Attribut concerné.
Résultat actuel.
Objectif.
Exercice proposé.
Volume indicatif.
Fréquence indicative.
Indicateur de progression.
Test de réévaluation.

Les recommandations sont des aides à la préparation sportive et ne remplacent pas l'encadrement d'un entraîneur ou d'un préparateur physique.

#### Recommandations de poste

Le système doit pouvoir calculer un score de compatibilité entre le joueur et différents profils.

Profils initiaux :

Poste	Attributs prioritaires
Ailier technique	Agilité, conduite, passes courtes, vitesse, vista
Avant-centre	Finition, explosivité, placement offensif, conservation
Pivot	Force, conservation, endurance intermittente, couverture
Arrière central	Vista, passes longues, anticipation, placement défensif
Arrière latéral	Mobilité, interception, replacement, endurance

Ces profils sont indicatifs.

Le système doit tenir compte de l'organisation tactique de l'équipe avant de recommander un poste.

Les recommandations doivent être explicables et ne doivent pas constituer une décision automatique de sélection.

### Architecture technique
#### Principes

L'architecture doit séparer les responsabilités métier.

Trois composants principaux sont recommandés.

Test Engine

Responsabilités :

Gestion des définitions de tests.
Gestion des protocoles.
Enregistrement des résultats bruts.
Validation des résultats.
Gestion des campagnes de tests.

Rating Engine

Responsabilités :

Normalisation des résultats.
Calcul des attributs.
Calcul des familles.
Calcul de la note générale.
Calcul de la couverture.
Calcul du niveau de confiance.
Gestion des versions du modèle.

Player Profile

Responsabilités :

Affichage des cartes.
Consultation des attributs.
Comparaison des joueurs.
Historique.
Recommandations.

Les calculs doivent être centralisés dans le Rating Engine.

La présentation graphique ne doit pas contenir de logique métier de notation.

#### Modèle de données fonctionnel

Les entités suivantes sont nécessaires.

Player

Représente un joueur.

Champs principaux :

id
reference
age_category
competition_category
sporting_level
height
weight
playing_hand
primary_position
secondary_positions
created_at
updated_at

TestDefinition

Décrit un test sportif.

Champs principaux :

id
code
name
description
category
methodology_type
protocol
unit
result_type
scoring_method
direction
version
is_active

TestSession

Représente une campagne ou une séance de tests.

Champs principaux :

id
name
date
location
conditions
evaluator_id
created_at

TestResult

Contient les résultats d'un joueur.

Champs principaux :

id
player_id
test_definition_id
test_session_id
raw_results
normalized_score
data_status
observations
evaluator_id
performed_at
validated_at

AttributeDefinition

Définit un attribut FIFA.

Champs principaux :

id
code
name
family_id
description
calculation_method
weights
version

PlayerEvaluation

Contient une évaluation globale.

Champs principaux :

id
player_id
evaluation_date
model_version
overall_score
family_scores
attribute_scores
coverage
confidence
status

EvaluationModel

Définit les paramètres de notation.

Champs principaux :

id
version
family_weights
attribute_weights
normalization_rules
position_weights
effective_date
created_at

Les structures exactes doivent être adaptées à l'architecture technique existante du projet.

#### Services applicatifs

Routes indicatives :

Méthode	Route	Description
GET	/players/{id}/evaluation	Dernière évaluation
GET	/players/{id}/evaluations	Historique
POST	/players/{id}/evaluations	Création d'une évaluation
POST	/players/{id}/tests	Enregistrement d'un test
GET	/tests	Liste des tests
POST	/tests	Création d'un test
GET	/evaluations/models	Liste des modèles
GET	/players/compare	Comparaison
GET	/players/{id}/positions	Recommandations de poste
GET	/players/{id}/progress	Progression

Ces routes sont indicatives et doivent être adaptées aux conventions de l'application.

#### Interface utilisateur

Prévoir les écrans suivants :

Fiche joueur

Carte générale.
Note générale.
Sept familles.
Attributs détaillés.
Couverture.
Niveau de confiance.

Saisie des tests

Sélection du joueur.
Sélection du test.
Saisie des résultats.
Saisie de plusieurs essais.
Observations.
Validation.

Comparaison

Sélection des joueurs.
Tableau comparatif.
Graphique radar.
Comparaison des attributs.

Progression

Historique.
Graphiques d'évolution.
Comparaison des campagnes.

Administration

Gestion des tests.
Gestion des protocoles.
Gestion des référentiels.
Gestion des pondérations.
Versionnement du modèle.

#### Références documentaires

Les sources suivantes servent de base à la définition des tests et des règles métier.

Hockey subaquatique

WUHA Coaching Schools Underwater Hockey : https://www.wuha.org.nz/uploads/6/1/4/5/6145499/word_wuha_manual_6.pdf
Australian 2023 UWH World Championships Selection Criteria : https://underwaterhockeyaustralia.org.au/wp-content/uploads/2022/11/Australian-2023-UWH-Worlds-Selection-Criteria.pdf
Alexandria UWH Drills : https://alexandriauwh.com/drills.html
Atlantis Sports – Teamwork : https://wiki.atlantissports.org/en/teams/teamwork

Préparation physique et natation

Repeated sprint capacity : https://pmc.ncbi.nlm.nih.gov/articles/PMC3873665/
Critical Swim Speed : https://www.thaiaquatics.or.th/NewsFile/2561-12-1316-30-41-%E0%B8%84%E0%B8%B9%E0%B9%88%E0%B8%A1%E0%B8%B7%E0%B8%AD%E0%B8%AD%E0%B8%9A%E0%B8%A3%E0%B8%A1%20%E0%B8%89%E0%B8%9A%E0%B8%B1%E0%B8%9A%E0%B9%81%E0%B8%9B%E0%B8%A5%E0%B8%A0%E0%B8%B2%E0%B8%A9%E0%B8%B2%E0%B9%84%E0%B8%97%E0%B8%A2.pdf
Canberra University – Swimming research : https://researchsystem.canberra.edu.au/ws/portalfiles/portal/41817676/LJG_Mitchell_M_PhD_Thesis.pdf

Physiologie et sécurité

Physiological responses to repeated apneas in underwater hockey players and controls : https://pubmed.ncbi.nlm.nih.gov/18251437/
Recovery after apnea training : https://pmc.ncbi.nlm.nih.gov/articles/PMC8026223/
AIDA Instructor Standards : https://aidafrance.fr/wp-includes/images/InstructorStandardsv.4.4_Jan2023.pdf

## Découpage en tickets

Le développement doit être découpé en tickets indépendants autant que possible.

Chaque ticket doit pouvoir être développé, testé et validé séparément.

Epic : Évaluation FIFA des joueurs
Phase 1 — Socle métier
Ticket 1 : Modèle de données des évaluations
Créer les entités PlayerEvaluation, TestDefinition, TestSession, TestResult et EvaluationModel.
Définir les relations.
Ajouter les migrations.
Gérer les versions des modèles.
Ticket 2 : Gestion des définitions de tests
Créer les tests.
Définir les protocoles.
Gérer les catégories.
Gérer les variantes.
Identifier l'origine méthodologique.
Ticket 3 : Saisie des résultats
Enregistrer les résultats bruts.
Gérer les essais multiples.
Associer les résultats à une session.
Gérer les observations.
Valider les résultats.
Phase 2 — Moteur de notation
Ticket 4 : Normalisation des résultats
Conversion des pourcentages.
Conversion des temps.
Gestion des percentiles.
Gestion des grilles d'observation.
Gestion des données manquantes.
Ticket 5 : Calcul des attributs
Configurer les attributs.
Associer les tests aux attributs.
Configurer les coefficients.
Calculer les notes.
Calculer la couverture.
Ticket 6 : Calcul des familles et de la note générale
Calculer les sept familles.
Configurer les pondérations.
Calculer la note générale.
Gérer les évaluations partielles.
Calculer le niveau de confiance.
Ticket 7 : Versionnement des modèles
Versionner les coefficients.
Conserver les modèles historiques.
Permettre le recalcul avec une nouvelle version.
Garantir la reproductibilité des calculs.
Phase 3 — Interface FIFA
Ticket 8 : Carte FIFA joueur
Afficher la note générale.
Afficher les sept familles.
Afficher le poste.
Afficher le statut de l'évaluation.
Gérer les données manquantes.
Ticket 9 : Détail des attributs
Afficher les attributs.
Afficher les résultats sources.
Afficher les tests associés.
Afficher les versions de calcul.
Ticket 10 : Interface de saisie des tests
Sélection du joueur.
Sélection du test.
Saisie des résultats.
Validation.
Historique des sessions.
Phase 4 — Comparaison et progression
Ticket 11 : Comparaison des joueurs
Sélectionner plusieurs joueurs.
Comparer les notes.
Comparer les attributs.
Afficher un radar.
Contrôler la comparabilité des données.
Ticket 12 : Historique et progression
Afficher les campagnes.
Visualiser l'évolution des notes.
Comparer les résultats bruts.
Gérer les versions historiques.
Phase 5 — Analyse sportive
Ticket 13 : Profils et recommandations de poste
Définir les profils.
Configurer les pondérations.
Calculer la compatibilité.
Expliquer les recommandations.
Ticket 14 : Recommandations d'entraînement
Identifier les attributs faibles.
Associer des exercices.
Définir des objectifs.
Proposer des indicateurs de progression.
Phase 6 — Sécurité et qualité
Ticket 15 : Gestion des permissions
Contrôler les accès aux évaluations.
Contrôler les accès aux comparaisons.
Appliquer les permissions aux exports.
Tracer les modifications.
Ticket 16 : Protection des données des mineurs
Vérifier les règles de consentement.
Gérer les autorisations nécessaires.
Appliquer les règles de confidentialité.
Définir les règles de conservation et suppression.
Ticket 17 : Tests automatisés
Tester les conversions.
Tester les calculs.
Tester les pondérations.
Tester les données manquantes.
Tester les versions.
Tester les permissions.

## Questions ouvertes

Les points suivants doivent être arbitrés avant ou pendant le développement.

### Modèle sportif
Les pondérations initiales des sept familles sont-elles validées pour la première version ?
Les notes doivent-elles être calculées uniquement à partir de tests individuels ou également à partir de statistiques de match ?
Quelle population de référence doit être utilisée pour les percentiles ?
Faut-il disposer de référentiels distincts pour les hommes, les femmes et les catégories juniors ?
À partir de combien de résultats une évaluation peut-elle être considérée comme suffisamment fiable ?
Quel seuil de couverture doit être exigé pour afficher une note générale ?
Les notes doivent-elles être calculées automatiquement après chaque test ou uniquement à la validation d'une campagne ?

### Gestion des tests
Les tests doivent-ils être entièrement administrables ou une bibliothèque initiale doit-elle être fournie ?
Les entraîneurs peuvent-ils créer leurs propres tests ?
Faut-il permettre des tests personnalisés par club ?
Les protocoles doivent-ils être modifiables après leur création ?
Comment gérer les changements de matériel ou de conditions de réalisation ?

### Profils et postes
Les profils de poste doivent-ils être identiques pour tous les systèmes tactiques ?
Faut-il permettre à un entraîneur de définir ses propres profils ?
Les recommandations doivent-elles prendre en compte la formation utilisée par l'équipe (2-2-2, 2-1-2-1, 3-3) ?
Faut-il permettre plusieurs postes recommandés avec un score de compatibilité ?

### Mineurs et confidentialité
Quel est le système actuel de gestion des consentements dans l'application ?
Les représentants légaux doivent-ils pouvoir consulter les évaluations des mineurs ?
À quel âge et selon quelles règles les droits d'accès doivent-ils évoluer ?
Quelle durée de conservation appliquer aux résultats des mineurs ?
Les comparaisons entre mineurs doivent-elles être désactivées par défaut ?
Une validation juridique ou une analyse d'impact relative à la protection des données est-elle nécessaire ?

### Interface et expérience utilisateur
La carte FIFA doit-elle être exportable en image ou en PDF ?
Les joueurs peuvent-ils partager leur carte ?
Faut-il prévoir une carte publique avec des informations limitées ?
Quel outil de visualisation doit être utilisé pour les graphiques radar ?
Faut-il prévoir une interface mobile spécifique pour la saisie des tests au bord de la piscine ?

### Architecture et intégration
Quelle architecture technique existante doit être réutilisée ?
Le moteur de notation doit-il être un module interne ou un service indépendant ?
Les évaluations doivent-elles être recalculées automatiquement lors d'une modification du modèle ?
Quel système de permissions existant doit être utilisé ?
Les résultats doivent-ils être exportables dans un format standard (CSV, PDF) ?
Conclusion

Cette fonctionnalité doit fournir un référentiel commun d'évaluation des joueurs de hockey subaquatique.

Le modèle FIFA constitue une représentation synthétique des performances et doit rester explicable, mesurable et évolutif.

Les notes et les profils proposés sont des outils d'aide à l'analyse sportive. Ils ne constituent ni une certification de niveau, ni une décision automatique de sélection.

Les pondérations initiales et les méthodes de normalisation devront être progressivement validées à partir des résultats réels des joueurs.

Objectif final : transformer les résultats sportifs en profils individuels lisibles, comparables et exploitables par les joueurs et les entraîneurs.