# Spec : Notes des joueurs, 5 catégories sur 20

Statut : catégories et échelle décidées en réunion, plusieurs détails à décider
Origine : [fiche 3 de Kaëlig](../Kaelig/03-notes-ponderees-et-matchs.md), [fiche 8 de Lucas](../Lucas/08-notes-detaillees.md), [évaluation FIFA de Reidrev](../Reidrev/feat-fifa.md)

Ticket : à créer
Lié à : [tirage des équipes](09-tirage-des-equipes.md), [carte du joueur](12-carte-joueur.md)

## Problème
L'application garde une seule note sur 20 par joueur. Elle ne dit pas si un joueur est fort en apnée ou en vision de jeu. Nos trois fiches proposaient trois systèmes différents : 5 catégories chez Lucas, 5 axes chez Kaëlig, 7 familles sur 100 chez Reidrev. Il en faut un seul.

## Critères d'acceptation
- Étant donné un joueur de Lagny, quand il est évalué, alors il a une note de 0 à 20 dans chacune des 5 catégories : Apnée, Technique, Palmage, Vision de jeu, Régularité.
- Étant donné une catégorie sans note, quand la note globale est calculée, alors cette catégorie est ignorée. Elle ne compte jamais comme zéro.
- Étant donné un test de nage, quand il est enregistré, alors la distance parcourue est gardée telle quelle, à côté de la note qui en découle.
- Étant donné une nouvelle note, quand elle remplace une ancienne, alors l'ancienne reste dans l'historique avec sa date et son auteur.
- Étant donné un coach, quand il ouvre les notes, alors il voit seulement les joueurs des équipes qu'il coache.
- Étant donné une personne sans accès aux notes, quand elle utilise l'application, alors le serveur ne lui envoie aucune note.
- Étant donné un autre club que Lagny, quand il utilise l'application, alors il ne voit pas cette fonction.

## Hors périmètre
- Les notes pour les autres clubs. Elles restent réservées à Lagny.
- Un test d'apnée maximale, seul ou en concours. C'est dangereux, et Reidrev l'exclut dans sa fiche.
- Une intelligence artificielle qui note les joueurs.
- Un classement des joueurs, public ou non.

## Droits

| Personne | Ce qu'elle voit |
|---|---|
| Kaëlig, Lucas et Reidrev | Les notes de tous les joueurs |
| Coach | Les notes des joueurs des équipes qu'il coache |
| Joueur | À décider avec la [carte du joueur](12-carte-joueur.md). En attendant, rien |
| Admin ou gérant sans accès donné | Rien |
| Visiteur | Rien |

Ce tableau est la proposition de Lucas après la réunion, à confirmer par Kaëlig et Reidrev. Il remplace son ancienne règle, où personne ne voyait les notes.

L'accès complet est enregistré en base, personne par personne. On peut l'ajouter ou le retirer sans toucher au code.

## Données (mineurs ?)
Oui. Une note sur un mineur est sensible pour lui et pour sa famille.
- Les notes ne sortent pas du serveur, sauf vers les personnes du tableau.
- Elles n'apparaissent ni dans le carnet Prisme, ni dans les PDF.
- L'année de naissance suffit pour calculer la Régularité.
- L'historique des notes est supprimé ou anonymisé avec la fiche du joueur.

## Solution proposée

### Les 5 catégories

| Catégorie | Ce qu'elle mesure | D'où vient la note | État |
|---|---|---|---|
| **Apnée** | Gérer ses immersions et récupérer | À décider. Jamais un test maximal | Méthode à décider |
| **Technique** | Contrôle du palet, conduite, passes | À décider | Méthode à décider |
| **Palmage** | Se déplacer vite et longtemps | Test de nage de 11 minutes **et** explosivité | Décidé, barème à fixer |
| **Vision de jeu** | Lire le jeu, se placer, choisir | À décider | Méthode à décider |
| **Régularité** | Être au même niveau d'une séance à l'autre | Calculée par l'application | Calcul de Kaëlig gardé |

Le **placement** n'est pas une catégorie. Kaëlig l'a retiré car il dépend déjà du palmage (arriver à temps) et de la vision de jeu (savoir où aller).

### Palmage
Deux parties :
1. **Test de nage** : nager 11 minutes sans s'arrêter, et noter la distance parcourue en mètres.
2. **Explosivité** : la capacité à démarrer vite. La façon de la mesurer reste à choisir.

Il faut ensuite un barème pour passer d'une distance à une note sur 20. Il se fixe avec de vrais résultats, pas à l'avance. En attendant, on enregistre les distances.

### Régularité
C'est le calcul de Kaëlig, avec les réglages donnés en exemple dans sa fiche. Il donne un nombre entre 0 et 1, que l'on multiplie par 20.

**Au départ, selon l'âge** : les jeunes varient plus que les adultes d'une séance à l'autre.

`R_age = 0,35 + 0,55 × (1 - e^(-(âge - 10) / 8))`, avec un âge compté à partir de 10 ans

| Âge | 12 ans | 15 ans | 18 ans | 30 ans | 40 ans |
|---|---|---|---|---|---|
| Régularité de départ sur 20 | 9,4 | 12,1 | 14,0 | 17,1 | 17,7 |

**Ensuite, selon les matchs** : plus le joueur a de matchs d'entraînement enregistrés, plus ses matchs comptent et moins son âge compte.

`R = (5 × R_age + n × R_matchs) / (n + 5)`, où `n` est le nombre de matchs récents

À ne pas confondre avec la « régularité » du bilan PDF, qui compte les semaines où un joueur s'est entraîné.

À 5 matchs, l'âge et les matchs comptent autant. La façon de calculer `R_matchs` n'est pas encore écrite : sans elle, seule la partie selon l'âge fonctionne.

### Note globale
C'est la moyenne des catégories notées. Les 5 comptent autant au début. Les poids sont en base, donc modifiables.

**Plus tard, régler les poids avec les matchs.** C'est l'idée de Kaëlig : comparer les notes des équipes et les scores montre quelles catégories font vraiment gagner. Il l'estime fiable à partir de 30 à 80 matchs. Une deuxième étape, les joueurs qui se complètent bien, demande 150 à 200 matchs. Les deux sont des calculs statistiques classiques, sans IA. Le plan de la base ne compte qu'**un seul match enregistré** : il faut donc d'abord prendre l'habitude de saisir les scores.

### Ce qu'on garde de la fiche de Reidrev
- Les résultats bruts sont conservés.
- Une note manquante n'est pas un zéro.
- On sait si une note est mesurée, observée ou calculée.
- Ses tests servent de réserve d'idées pour les catégories sans méthode.

Ses 7 familles sur 100 ne sont pas reprises. Correspondance :

| Famille de Reidrev | Catégorie retenue |
|---|---|
| PAC, vitesse et mobilité | Palmage |
| PHY, physique et explosivité | Palmage |
| REC, apnée et récupération | Apnée |
| TEC, technique de stick | Technique |
| PAS, passes et vision | Vision de jeu, et Technique pour le geste |
| ATT et DEF, attaque et défense | Pas de catégorie propre |

### Tables

```sql
-- Fonction activée club par club : Lagny seulement au début
CREATE TABLE club_rating_settings (
  club_id INTEGER PRIMARY KEY REFERENCES clubs(id),
  enabled INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0, 1))
);

-- Une ligne par note donnée : l'historique est gardé
CREATE TABLE player_ratings (
  id        INTEGER PRIMARY KEY,
  club_id   INTEGER NOT NULL REFERENCES clubs(id),
  player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  category  TEXT NOT NULL CHECK (category IN
            ('apnee','technique','palmage','vision','regularite')),
  score     REAL NOT NULL CHECK (score BETWEEN 0 AND 20),
  source    TEXT NOT NULL CHECK (source IN ('mesure','observation','calcul')),
  rated_by  INTEGER REFERENCES users(id),   -- vide si calculée
  rated_at  TEXT NOT NULL
);
CREATE INDEX idx_ratings_player ON player_ratings(player_id, category, rated_at);

-- Résultats bruts : ils servent à recalculer si le barème change
CREATE TABLE player_test_results (
  id           INTEGER PRIMARY KEY,
  club_id      INTEGER NOT NULL REFERENCES clubs(id),
  player_id    INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  test         TEXT NOT NULL CHECK (test IN ('nage_11min','explosivite')),
  value        REAL NOT NULL CHECK (value >= 0),
  unit         TEXT NOT NULL,               -- 'm' pour le test de nage
  performed_on TEXT NOT NULL,
  recorded_by  INTEGER REFERENCES users(id)
);

-- Poids de chaque catégorie dans la note globale
CREATE TABLE rating_weights (
  club_id  INTEGER NOT NULL REFERENCES clubs(id),
  category TEXT NOT NULL,
  weight   REAL NOT NULL DEFAULT 1 CHECK (weight >= 0),
  PRIMARY KEY (club_id, category)
);

-- Personnes qui voient toutes les notes du club
CREATE TABLE rating_viewers (
  club_id    INTEGER NOT NULL REFERENCES clubs(id),
  user_id    INTEGER NOT NULL REFERENCES users(id),
  granted_by INTEGER REFERENCES users(id),
  granted_at TEXT NOT NULL,
  PRIMARY KEY (club_id, user_id)
);
```

La note unique actuelle est gardée pendant la transition : le tirage l'utilise tant qu'un joueur n'a aucune note par catégorie.

## Découpage en tickets
1. Tables, et accès aux notes vérifié par le serveur.
2. Saisie des notes et historique.
3. Saisie du test de nage de 11 minutes.
4. Régularité, d'abord selon l'âge.
5. Note globale et branchement sur le [tirage](09-tirage-des-equipes.md).
6. Plus tard : poids réglés avec les matchs.

## Questions ouvertes
- **Qui note** l'Apnée, la Technique et la Vision de jeu ? Un coach, plusieurs coachs, ou des tests ? Pas encore décidé.
- Test de 11 minutes : avec ou sans palmes ? En bassin de 25 ou de 50 m ?
- Comment mesurer l'explosivité ? Piste tirée de la fiche de Reidrev : un sprint de 15 m, trois essais.
- Quelle part du Palmage pour le test de nage, et quelle part pour l'explosivité ? Proposition : moitié-moitié.
- Quel barème pour passer d'une distance à une note ? Le même pour tous, ou par âge ?
- Comment calculer la Régularité à partir des matchs, et sur combien : 10, 15 ou 20 derniers ? Question de Kaëlig.
- La Régularité de départ donne toujours plus de points aux adultes qu'aux jeunes. Est-ce bien voulu dans la note globale ?
- Tient-on compte de la fatigue récente visible dans le carnet Prisme ? Question de Kaëlig.
- L'Attaque et la Défense manquent-elles ?
