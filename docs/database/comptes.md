# Dossier tables : `users`, `notification_prefs`, `login_tokens`, `push_subscriptions`

*Dossier n°4 de la documentation détaillée : le domaine comptes. Il est rédigé pour être lisible par quelqu'un qui ne connaît pas les bases de données, comme par une IA qui reprendrait le projet : chaque choix est expliqué, avec sa raison d'être, ses conséquences en matière de sécurité, de performance et d'évolutivité.*

---

## 1. À quoi sert ce domaine

L'application Présence distingue deux notions que le schéma actuel confond en partie :

- **Le joueur** (`players`) : la personne physique qui pratique le hockey subaquatique au club. C'est lui qui a un âge, un niveau, des présences.
- **Le compte** (`users`) : l'identité de connexion, c'est-à-dire ce qui permet de se connecter à l'application web. Un compte peut correspondre à un joueur, mais pas obligatoirement : l'administrateur système n'est pas un joueur, et demain un coach non-joueur ou un parent pourrait avoir un compte.

Pourquoi séparer les deux ? Parce que leurs cycles de vie diffèrent. Un joueur qui quitte le club reste dans l'historique des présences ; un compte, lui, doit être supprimé ou désactivé immédiatement quand son propriétaire part, pour des raisons de sécurité. Si les deux étaient fondus dans une seule table, chaque suppression de compte poserait la question « et mes présences, elles deviennent quoi ? ». Avec deux tables reliées par une clé, chaque entité vit sa vie de son côté.

Le reste du domaine gère **comment on entre dans l'application** et **ce qu'on accepte d'y recevoir** :

- `login_tokens` : la connexion par « lien magique ». Le club choisit de ne pas imposer de mot de passe : on saisit son identifiant, on reçoit un lien à usage unique, on clique, on est connecté. C'est le mécanisme le plus adapté à une association : pas de mot de passe oublié, pas de réinitialisation, pas de support.
- `push_subscriptions` : les inscriptions aux notifications web (le navigateur du membre s'enregistre pour recevoir les rappels d'événement).
- `notification_prefs` (nouvelle table) : les préférences de notification de chaque compte.
- `settings` : la petite table clé/valeur des paramètres de déploiement (aujourd'hui, la clé publique VAPID du serveur push).

## 2. L'état actuel, expliqué

Le profilage des données (décembre 2026) révèle un domaine fonctionnel mais accumulé, où chaque évolution passée a ajouté une colonne sans jamais restructurer.

### 2.1 `users` : 86 comptes pour 83 joueurs

Les trois comptes sans joueur sont normaux (dont l'administrateur système). Les anomalies de fond sont ailleurs.

**Cinq comptes ont un mot de passe vide.** En base SQLite, la colonne `password_hash` vaut `''` pour 5 des 86 lignes. Ce sont des comptes créés lors d'un import ou d'une inscription sans mot de passe : ils ne peuvent pas s'authentifier, mais ils apparaissent partout (listing des membres, affectations). C'est un état intermédiaire qui n'aurait jamais dû être stockable — c'est exactement le genre de règle qu'une contrainte de base de données (`CHECK`) impose mécaniquement, là où une vérification côté application peut être oubliée par un futur développeur.

**Deux mécanismes pour une seule notion de rôle.** La colonne `role` contient `admin` ou `player`, et une colonne séparée `is_super_admin` (0/1) existe à côté. Pour savoir qui peut tout faire, le code doit donc lire deux colonnes et croiser. Le risque d'une double source de vérité est classique : un jour, quelqu'un est `admin` avec `is_super_admin=1`, un autre `admin` avec `is_super_admin=0`, et personne ne sait plus ce que ça veut dire.

**Huit colonnes de notification dans la table.** `notif_browser`, `notif_reminder`, `notif_reminder_hours`, `notif_reminder_time`, `notif_cancel`, `notif_cancel_if_responded`, `notif_video`… Chaque nouveau canal de notification a été ajouté comme une colonne (`ALTER TABLE`). C'est la dynamique classique : au départ une colonne, puis deux, puis huit. L'une d'elles, `notif_reminder_time`, vaut NULL sur 100 % des lignes : l'option « rappeler à heure fixe » a été prévue mais jamais implémentée. On porte donc en permanence le poids d'une fonctionnalité fantôme.

**Le verrouillage de compte est éparpillé.** Six colonnes participent à la sécurité de connexion : `must_change_password`, `token_version`, `is_locked`, `failed_attempts_day`, `last_failed_day`, `password_compliant`. Chacune a un rôle, mais trois alertes ressortent : `password_compliant` prend trois valeurs dont `-1`, dont la sémantique n'est documentée nulle part (un futur repreneur, humain ou IA, ne peut pas la deviner) ; `is_locked` est un booléen sans date, donc impossible de déverrouiller automatiquement après 24 h sans tâche planifiée ; et rien n'indique pourquoi un compte est verrouillé.

**Deux formats d'identifiants.** `u_1782311394799` et `u_1787660305037_ewrc` coexistent : un ancien format et un format avec suffixe aléatoire. La cause exacte est dans l'historique du code, mais l'effet est le même que pour les équipes : les identifiants deviennent impossibles à valider, donc les jointures ne sont plus garanties.

### 2.2 `login_tokens` : 114 jetons en clair, jamais purgés

La table stocke le jeton de connexion **tel quel**, alors que le serveur pourrait n'en conserver qu'une empreinte (un hash SHA-256). La conséquence est simple et sérieuse : quiconque obtient une copie de la base (un dump, une sauvegarde, une fuite) obtient des jetons potentiellement encore valides, donc un accès au compte de n'importe quel membre sans mot de passe. Aucune purge n'existe non plus : les 114 jetons, y compris expirés depuis des mois, restent dans la base indéfiniment.

Pourquoi le hash suffit-il ? Parce que le serveur n'a jamais besoin de *retrouver* le jeton : le membre clique sur un lien qui contient le jeton brut, le serveur calcule l'empreinte de ce qu'il a reçu et cherche cette empreinte dans la table. Le jeton brut n'a donc jamais besoin d'exister côté serveur ; il ne vit que dans l'URL envoyée, qui a une durée de vie d'une semaine au plus.

### 2.3 `push_subscriptions` et `settings`

Ces deux tables sont saines. `push_subscriptions` contient 25 inscriptions aux notifications web (endpoint FCM + clés de chiffrement) : c'est une donnée personnelle (elle identifie un appareil), donc elle doit suivre le compte à la suppression, et être purgée quand l'appareil disparaît (le service push renvoie une erreur 410 « Gone » quand un endpoint n'existe plus). `settings` stocke la clé publique VAPID, qui permet aux navigateurs de chiffrer les notifications pour le serveur : c'est une donnée publique, son emplacement en clé/valeur est correct.

## 3. La cible, et pourquoi chaque choix

### 3.1 Schéma relationnel visé

```mermaid
erDiagram
    players ||--o| users : "a au plus un compte"
    users ||--o{ notification_prefs : "parametre 4 canaux"
    users ||--o{ login_tokens : "se connecte par lien magique"
    users ||--o{ push_subscriptions : "receoit les notifications"
    users ||--o{ events : "cree"
    users ||--o{ event_comments : "redige"
    event_series ||--o{ events : "instancie"
```

La lecture du diagramme : tout part de `users`, qui est relié à `players` par une relation 0-1 (un joueur a au plus un compte ; un compte peut n'avoir aucun joueur). Les trois tables de mécanismes (préférences, jetons, abonnements push) sont en cascade : supprimer le compte supprime automatiquement ses jetons et ses abonnements. À l'inverse, les créations (`events`, `event_comments`) référencent le compte par une clé **annulable** : si le compte disparaît, l'événement qu'il a créé reste, simplement sans auteur affichable. C'est une règle d'or : on ne détruit jamais un contenu parce que son auteur part.

### 3.2 DDL complet

```sql
CREATE TABLE users (
  id                   INTEGER PRIMARY KEY,
  player_id            INTEGER UNIQUE REFERENCES players(id),  -- NULL = compte sans joueur
  username             TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash        TEXT NOT NULL CHECK (length(password_hash) > 0),
  role                 TEXT NOT NULL DEFAULT 'player'
                         CHECK (role IN ('super_admin','admin','coach','player')),
  password_compliant   INTEGER NOT NULL DEFAULT 0,   -- 0 = non vérifié, 1 = conforme
  failed_attempts_day  INTEGER NOT NULL DEFAULT 0,
  last_failed_day      TEXT,
  locked_at            TEXT,                          -- NULL = déverrouillé
  must_change_password INTEGER NOT NULL DEFAULT 0,
  token_version        INTEGER NOT NULL DEFAULT 0,
  created_at           TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX idx_users_player ON users(player_id);

CREATE TABLE notification_prefs (
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL CHECK (kind IN ('reminder','cancel','video','browser')),
  enabled    INTEGER NOT NULL DEFAULT 1,
  lead_hours INTEGER,          -- rappel : X heures avant l'événement
  remind_at  TEXT,             -- option 'à heure fixe', aujourd'hui inutilisée
  PRIMARY KEY (user_id, kind)
);

CREATE TABLE login_tokens (
  token_hash TEXT PRIMARY KEY,  -- SHA-256 du jeton, jamais le jeton brut
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  expires_at TEXT NOT NULL,
  used_at    TEXT
);

CREATE INDEX idx_login_tokens_expiry ON login_tokens(expires_at);
```

`push_subscriptions` reste inchangée (son schéma est correct), avec l'ajout d'une purge des endpoints morts. `settings` reste inchangée.

### 3.3 Les décisions, une par une

**Les rôles deviennent une enum à 4 valeurs, `is_super_admin` disparaît.** Un seul mécanisme, une seule colonne, une contrainte CHECK qui interdit toute valeur inventée. Le rôle `coach` est ajouté dès maintenant alors que la délégation n'existe pas encore : il coûte zéro ligne aujourd'hui, et le jour où un coach non-joueur veut un compte, aucune migration n'est nécessaire. C'est le principe général de cette migration : payer un centime maintenant pour ne pas payer cent euros plus tard.

**Le mot de passe vide devient impossible.** La contrainte `CHECK (length(password_hash) > 0)` est exécutée par le moteur de base de données lui-même : même un bug d'application ne peut plus créer de compte fantôme. Pour les comptes « magic link only », on génère un hash d'un mot de passe aléatoire jamais communiqué : le compte existe, est entier, et ne peut être utilisé que par lien magique.

**Les notifications deviennent des lignes.** C'est le changement le plus important du domaine. La table `notification_prefs` remplace les 8 colonnes par un principe unique : une ligne par compte et par canal. Comparons les deux approches quand on veut ajouter le canal « résultat de match » :

- *Aujourd'hui* : `ALTER TABLE users ADD COLUMN notif_result INTEGER`, mise à jour du code de lecture, des formulaires, de l'API, des 86 lignes existantes à remplir.
- *Cible* : la valeur `'result'` est ajoutée à l'enum CHECK, le code d'envoi l'implémente, les préférences se créent à la demande. Aucune colonne, aucune migration.

C'est aussi une question de performance : la table reste étroite (8 colonnes de moins sur `users`), et une lecture des préférences d'un compte est un accès par clé primaire composite.

**Le jeton n'est plus stocké en clair.** Le serveur stocke `SHA-256(jeton)` ; à la connexion, il calcule l'empreinte du jeton reçu dans l'URL et cherche cette empreinte. La sécurité gagnée est mesurable : une fuite de la base ne donne plus aucun accès. Le coût est nul (un hash par connexion, microsecondes). Les 114 jetons existants restent valables : le serveur peut recalculer le hash du jeton qu'on lui présente sans migration des données.

**`is_locked` (booléen) devient `locked_at` (date).** Le booléen force une tâche planifiée pour déverrouiller « après 24 h ». La date permet une règle purement applicative : au moment du login, si `locked_at` date de plus de 24 h, on déverrouille. Une colonne en moins à maintenir, aucun job à surveiller, et on gagne l'information « depuis quand ce compte est bloqué », utile en support.

**`password_compliant` passe à 0/1.** La valeur `-1` actuelle est indocumentée : avant de la convertir, sa sémantique doit être retrouvée dans le code. Si elle signifiait « non-conformité connue », le flag `must_change_password` suffit à exprimer la même chose.

**Ce qui est volontairement conservé.** `token_version` est un mécanisme actif et bien conçu (6 valeurs distinctes en base) : il invalide toutes les sessions existantes après un changement de mot de passe en incrémentant un compteur, sans chercher les sessions une à une. Le verrouillage par compteur d'échecs journalier (`failed_attempts_day` + `last_failed_day`) reste adapté à l'échelle du club. Le principe de la migration est de corriger ce qui est cassé, pas de réécrire ce qui marche.

## 4. Comment le domaine fonctionne, bout en bout

Le schéma de connexion ci-dessous montre le parcours complet d'un membre, du clic sur le lien magique jusqu'à la notification push. C'est la vue à donner à un repreneur pour comprendre où chaque table intervient.

```mermaid
sequenceDiagram
    participant M as Membre
    participant A as Application
    participant T as login_tokens
    participant P as push_subscriptions

    M->>A: Saisit son identifiant
    A->>T: Crée un jeton (hash stocké, expiration + 7 j)
    A-->>M: Envoie le lien magique par le canal choisi
    M->>A: Clique sur le lien (jeton brut dans l'URL)
    A->>T: Vérifie : SHA-256(jeton) existe, non expiré, non utilisé
    T-->>A: Jeton valide
    A->>T: Marque used_at
    A-->>M: Session ouverte
    M->>A: Accepte les notifications
    A->>P: Enregistre l'abonnement FCM du navigateur
    P-->>A: Confirmé
    A-->>M: Les rappels d'événement arriveront
```

Trois protections ponctuent ce parcours et méritent d'être explicitées, car elles sont la raison d'être de colonnes qui semblent accessoires :

1. **Rate limiting** : trop d'échecs dans la journée (`failed_attempts_day`, remis à zéro à la date suivante via `last_failed_day`) verrouille le compte (`locked_at`). À l'échelle d'un club, ce n'est pas contre les attaques industrielles, c'est contre le membre qui cherche son identifiant en essayant tous ses pseudos.
2. **Invalidation de session** : `token_version` permet de révoquer toutes les sessions ouvertes d'un compte en une écriture, notamment après un changement de mot de passe.
3. **Éphéméritat** : un jeton expire et est purgé ; une session est révocable ; rien n'est permanent par défaut. C'est ce qui rend le domaine « oubliable » par conception, ce qui est exactement ce que le RGPD demande.

## 5. Interface avec le reste du schéma

| Relation | Tables | Contrainte | Pourquoi |
|---|---|---|---|
| identifie | `users` × `players` | 0-1, `UNIQUE(player_id)` | Un joueur ne doit pas pouvoir créer deux comptes ; un compte sans joueur est légitime (admin, futur coach non-joueur) |
| paramètre | `users` × `notification_prefs` | 1 ligne par canal, PK composite | 4 canaux actuels ; l'absence de ligne = défaut activé |
| authentifie | `users` × `login_tokens` | CASCADE | Supprimer le compte tue ses jetons ; personne ne se connecte plus en son nom |
| notifie | `users` × `push_subscriptions` | CASCADE + purge des 410 | L'abonnement est lié au device ET au compte |
| crée | `users` → `events.creator_id`, `event_comments.author_id`, `event_series.created_by` | FK NULL | Le contenu survit à son auteur |

Invariant documenté pour les repreneurs : *un utilisateur supprimé est anonymisé plutôt que supprimé si des contenus le référencent encore* — `creator_id`/`author_id` passent à NULL, le contenu reste, le nom disparaît des listings. La suppression physique n'est permise que pour un compte sans contenu créé.

## 6. Migration, étape par étape

1. **Créer** les tables cibles ; construire `id_map_users` (ancien `u_...` → nouvel entier), sur le même modèle que `id_map_teams`.
2. **Corriger les 5 comptes à hash vide** : générer un hash aléatoire, activer `must_change_password`. Ces comptes deviennent des comptes complets utilisables uniquement par lien magique.
3. **Fusionner `is_super_admin` dans `role`** : `is_super_admin=1` → `role='super_admin'`. Vérifier dans le code applicatif que les tests d'administration sont bien portés sur la colonne `role` après bascule.
4. **Investiguer `password_compliant = -1`** dans le code avant de convertir (hypothèse la plus probable : équivalent de 0).
5. **Générer `notification_prefs`** : 4 lignes par utilisateur à partir des colonnes `notif_*` ; `notif_reminder_time` (100 % NULL) → `remind_at` NULL partout, colonne conservée pour l'option future.
6. **Hacher les jetons** : stocker `SHA-256(token)` ; les 114 jetons actuels restent valables (le serveur recalcule le hash à la connexion) ; purger les expirés.
7. **Validation** avant bascule : 86 comptes, 0 hash vide, 344 lignes `notification_prefs` (86 × 4), 0 jeton en clair, 0 doublon d'username à casse près.

```sql
-- Validation : aucun doublon d'username à casse près (prérequis du COLLATE NOCASE)
SELECT lower(username), COUNT(*)
FROM users GROUP BY lower(username) HAVING COUNT(*) > 1;   -- attendu : 0
```

## 7. RGPD : pourquoi ce domaine concentre les obligations

Le domaine comptes est celui où la loi impose le plus, parce qu'il manipule des identités et des données de contact. Les règles se déduisent d'un principe unique : **une donnée qui n'est plus nécessaire à un usage précis est supprimée, automatiquement et sans intervention humaine.**

- **Durées de conservation** : les jetons de connexion sont purgés à expiration + 1 mois (tâche quotidienne, appuyée sur l'index `idx_login_tokens_expiry` : la purge est un parcours d'index, pas un balayage de table) ; les abonnements push sont purgés à la désactivation du compte et dès qu'un endpoint renvoie 410.
- **Droit à l'export** (article 15) : un compte doit pouvoir récupérer ses données. Avec le schéma cible, l'export est une requête : `users` + `notification_prefs` + le `players` lié + ses `attendance` + son `training_log`, sérialisés en JSON. Aucune donnée à reconstruire depuis des JSON imbriqués.
- **Droit à la suppression** (article 17) : le compte est supprimé (cascade sur jetons, préférences, push) ; le `players` lié est **anonymisé** et non supprimé — `first_name` devient `'Joueur'`, contacts et `birth_year` passent à NULL, `deleted_at` est posé — afin que les statistiques de présence restent justes sans garder d'identité.
- **Ce qui ne rentre plus en base** : le journal d'audit actuel stocke des données personnelles en clair dans `old_value`/`new_value` (noms, dates de naissance, téléphones) sans durée de conservation. Il est déplacé dans les logs applicatifs, avec purge à 12 mois et un contenu limité à l'action et l'identifiant d'entité, jamais le contenu modifié. Un journal d'audit ne doit jamais contenir plus de données personnelles que les tables qu'il audite.

## 8. Pérennité : comment ce schéma absorbe les évolutions

- **Multi-club** : un compte reste global (une personne peut coacher dans deux clubs). Les droits par club s'ajoutent plus tard via une table `club_members (user_id, club_id, role)`, sans toucher à `users`. Le piège à éviter est de poser `club_id` sur `users` maintenant : cela empêcherait tout compte transverse et imposerait des comptes dupliqués par club.
- **Multi-langue** : rien en base. La langue est une préférence d'affichage ; si elle devient utile, c'est une valeur de `kind` dans `notification_prefs` ou une donnée de session, jamais une colonne.
- **Nouveaux canaux de notification** (mail, WhatsApp via passerelle) : une valeur d'enum et des lignes. C'est précisément le scénario pour lequel la table a été conçue.
- **SSO / OAuth éventuel** : une table `user_identities (user_id, provider, subject)` s'ajoute à côté de `users` ; `password_hash` deviendrait alors nullable, ce qui se traite au moment du besoin — pas avant.
- **Volume** : à l'échelle du club (86 comptes, 114 jetons, 25 abonnements), toutes les requêtes de ce domaine sont des accès par clé primaire. La performance n'est jamais un critère ici ; la simplicité et la sécurité le sont. Les index posés le sont pour la purge et l'unicité, pas pour la vitesse.

## 9. Points de vigilance

1. **`token_version`** : mécanisme actif et sain, à conserver tel quel ; c'est lui qui révoque les sessions après un changement de mot de passe. Ne pas le supprimer en voulant « simplifier ».
2. **Unicité des usernames** : les identifiants actuels contiennent des accents (`kaëlig`) et de nombreuses variantes (`lucas`, `lucasj`, `lucasa`, `lucasdero`). Le `COLLATE NOCASE` suppose qu'aucun doublon à casse près n'existe : la requête de validation du §6 doit passer avant la bascule.
3. **Code et schéma basculent ensemble** : la logique de login lit `is_locked` et `password_compliant` ; la migration doit livrer le code adapté et le schéma dans la même version, sinon l'application lit des colonnes qui n'existent plus.
4. **La clé privée VAPID** ne doit jamais vivre dans cette base (seule la clé publique y est) : vérifier où la clé privée est stockée aujourd'hui et le documenter, car c'est un secret de déploiement, pas une donnée applicative.
5. **Les comptes sans joueur** : vérifier avec le mainteneur à quoi correspondent les 3 comptes `player_id` NULL actuels, et s'assurer que le nouveau schéma (rôle `coach`) couvre leur cas d'usage.