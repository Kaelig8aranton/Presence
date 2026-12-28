# Spec : Demander un compte ou un club

Ticket : à créer si l'idée est retenue
Voir aussi : [#4](https://github.com/Kaelig8aranton/Presence/issues/4) (mot de passe oublié)
Dépend de : [rôles et droits](03-roles-et-droits.md)

## Problème
Un nouveau joueur ne peut pas s'inscrire seul : un admin doit tout saisir. Avec plusieurs clubs, un joueur doit aussi pouvoir demander à en rejoindre un autre, sans que n'importe qui puisse entrer.

## Critères d'acceptation
**Demander un compte**
- Étant donné une personne sans compte, quand elle envoie le formulaire, alors aucun compte n'est actif avant l'accord d'un admin.
- Étant donné une demande envoyée, quand la personne revient sur son lien de suivi, alors elle voit si elle est en attente, acceptée ou non retenue.
- Étant donné deux clubs cochés, quand le club A accepte, alors la personne entre dans A seulement. Le club B décide de son côté.
- Étant donné un nom déjà connu dans le club, quand l'admin ouvre la demande, alors l'application le prévient, pour éviter une fiche en double. La personne qui fait la demande n'en sait rien.

**Rejoindre un autre club**
- Étant donné un joueur connecté, quand il va dans Réglages puis « Mes clubs », alors il peut demander à rejoindre un club.
- Étant donné une demande déjà en attente, quand il la renvoie, alors l'application n'en crée pas une deuxième.
- Étant donné une demande acceptée, quand il se reconnecte, alors le nouveau club est dans sa liste. Sa licence ne change pas.

## Hors périmètre
- L'inscription automatique sans accord d'un admin. Aucun club n'est public.
- Le paiement de la cotisation et le certificat médical.
- La récupération du mot de passe, traitée dans [#4](https://github.com/Kaelig8aranton/Presence/issues/4).

## Droits
- Tout le monde peut envoyer une demande, avec une limite d'envois.
- Seuls les admins d'un club voient et traitent les demandes de ce club.
- L'admin peut aussi créer le compte lui-même, comme aujourd'hui.

## Données (mineurs ?)
Oui. Le formulaire demande le strict minimum : prénom, nom, catégorie, club de licence, clubs d'entraînement. Pas de téléphone, ni d'e-mail, ni de date de naissance.
- Une phrase dit qui lira la demande et combien de temps elle est gardée.
- Demande refusée : effacée après 30 jours. Sans réponse : effacée après 60 jours.
- La notification envoyée aux admins ne contient pas le nom, car elle s'affiche sur un écran verrouillé.

## Solution proposée
La maquette des écrans est prête : connexion, demande de compte, attente, « Mes clubs », accueil du club, rejoindre un autre club. Lucas peut la montrer à l'équipe.

La demande est rangée dans une table à part. Aucun compte n'existe avant l'accord.

```sql
CREATE TABLE account_requests (
  id                INTEGER PRIMARY KEY,
  first_name        TEXT NOT NULL,
  last_name         TEXT NOT NULL,
  category          TEXT NOT NULL CHECK (category IN
                    ('poussin','benjamin','minime','cadet','junior','adulte')),
  license_club_id   INTEGER REFERENCES clubs(id),
  license_club_name TEXT,
  tracking_hash     TEXT NOT NULL UNIQUE,  -- empreinte du code de suivi
  created_at        TEXT NOT NULL,
  expires_at        TEXT NOT NULL
);

-- Une décision par club coché
CREATE TABLE account_request_clubs (
  request_id INTEGER NOT NULL REFERENCES account_requests(id) ON DELETE CASCADE,
  club_id    INTEGER NOT NULL REFERENCES clubs(id),
  status     TEXT NOT NULL DEFAULT 'pending'
             CHECK (status IN ('pending','approved','rejected')),
  decided_by INTEGER REFERENCES users(id),
  decided_at TEXT,
  PRIMARY KEY (request_id, club_id)
);

-- Joueur déjà inscrit qui veut un club de plus
CREATE TABLE club_join_requests (
  id         INTEGER PRIMARY KEY,
  club_id    INTEGER NOT NULL REFERENCES clubs(id),
  player_id  INTEGER NOT NULL REFERENCES players(id),
  message    TEXT,
  status     TEXT NOT NULL DEFAULT 'pending'
             CHECK (status IN ('pending','approved','rejected')),
  created_at TEXT NOT NULL,
  decided_by INTEGER REFERENCES users(id),
  decided_at TEXT
);
CREATE UNIQUE INDEX one_pending_join
  ON club_join_requests (club_id, player_id) WHERE status = 'pending';
```

## Découpage en tickets
1. Rejoindre un autre club depuis Réglages.
2. File des demandes pour l'admin.
3. Formulaire de demande de compte et suivi.
4. Effacement automatique des vieilles demandes.

## Questions ouvertes
- Table à part ou compte inactif ? La table à part est une proposition, pas encore validée par Lucas.
- Comment prévenir la personne acceptée si elle a perdu son lien ? Proposition : l'admin lui envoie un lien de connexion, comme aujourd'hui.
- La récupération du mot de passe ([#4](https://github.com/Kaelig8aranton/Presence/issues/4)) demande une adresse e-mail ou un numéro de téléphone, que ce formulaire ne demande pas. Proposition : la personne ajoute son e-mail plus tard dans ses Réglages, si elle le souhaite.
- Faut-il l'accord d'un parent pour un mineur ? Voir la [fiche 5](05-donnees-personnelles.md).

## Issues liées
- [#4](https://github.com/Kaelig8aranton/Presence/issues/4) : mot de passe oublié.
