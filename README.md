# MaMenu

Menu QR, commande à table et suivi en direct pour les cafés, restaurants et fast-foods en Tunisie.

Le projet est organisé en deux parties indépendantes :

- **`frontend/`** : l'application Next.js (site vitrine, menu client, comptoir, cuisine, TV, espace Pro, Admin). Elle ne parle qu'à la gateway.
- **`backend/`** : des **microservices** Node.js + Express (TypeScript), derrière une **API Gateway**.

```
frontend/                    Next.js 16 · français, arabe (droite à gauche), anglais · 6 thèmes
backend/
├── gateway/                 Porte d'entrée unique (port 4000)
├── services/
│   ├── auth-service         4001  Connexions : patron, équipe (PIN), Admin (double authentification)
│   ├── establishment-service 4002 Cafés, tables et QR, personnalisation
│   ├── menu-service         4003  Catégories, produits, options, menus selon l'heure
│   ├── order-service        4004  Commandes, statuts, file d'attente, temps réel
│   ├── notification-service 4005  Notifications Web Push
│   ├── review-service       4006  Avis clients, statistiques
│   └── billing-service      4007  Formules, essai 14 jours, parrainage
└── shared/                  Code commun : configuration, journaux, erreurs, sécurité, carte des services
database/                    Base Supabase : migrations, tests, rôles des services (voir database/README.md)
```

## Comment une requête circule

```
Téléphone ──► frontend ──► gateway :4000 ──► /api/menu/...   ──► menu-service :4003
                               │            /api/orders/... ──► order-service :4004
                               │            ...
                               └─ ajoute le jeton interne et l'identifiant de requête
```

- Le frontend appelle `GET /api/<service>/...` sur la gateway. La gateway retire le préfixe et transmet au service.
- **Sécurité** :
  - Chaque service refuse toute requête qui ne porte pas le jeton interne (`INTERNAL_TOKEN`). On ne peut donc pas contourner la gateway.
  - La gateway efface les en-têtes réservés qu'un client essaierait d'envoyer (`x-internal-token`, `x-user-id`…).
  - Elle limite le nombre de requêtes par minute et n'accepte que le frontend MaMenu (CORS).
- **Suivi** : chaque requête reçoit un identifiant (`x-request-id`) qui suit la commande de la gateway jusqu'au service, dans les journaux.
- **Pannes** : si un service est arrêté, la gateway répond `502` en JSON pour ce service seulement ; les autres continuent. `GET /health/services` donne l'état de chacun.

## Base de données

Tous les services utilisent la même base Supabase, mais **chaque table appartient à un seul service, et la base l'impose** : chaque service se connecte avec son propre rôle (`svc_menu`, `svc_order`…) qui n'a de droits que sur ses tables. Les services échangent des évènements (« commande prête »…) par la table `service_events`, sans broker.

Installation, tests et tableau « qui possède quoi » : voir [`database/README.md`](database/README.md).

## Connexions

| Qui | Comment | Durée |
| --- | --- | --- |
| Patron | E-mail + mot de passe (Supabase Auth, appelé par `auth-service`) | 7 jours |
| Équipe | Tablette liée par un code à 6 chiffres (10 min, usage unique) → nom → PIN à 4 chiffres | 12 h, révocable |

- `auth-service` signe un **jeton MaMenu** ; la gateway le vérifie à chaque requête et indique au service qui appelle (`x-user-id`, `x-user-kind`, `x-establishment-id`, `x-user-role`). Les services lisent ces informations avec `requireUser()`.
- Une session d'équipe coupée (« Déconnecter toute l'équipe », appareil retiré, nouveau PIN) est refusée par la gateway au plus tard 30 secondes après.
- 5 PIN faux bloquent l'employé 5 minutes ; les essais (connexion, code d'appareil, PIN) sont limités par adresse IP.
- Les routes `/internal/...` servent aux échanges entre services : la gateway les bloque.

Principales routes (derrière `/api/auth`) : `POST /owner/signup`, `POST /owner/login`, `POST /owner/password-reset`, `GET /me`, `POST /devices/link-codes`, `POST /devices/link`, `GET /devices`, `DELETE /devices/:id`, `GET|POST /staff`, `PUT /staff/:id/pin`, `PATCH /staff/:id`, `POST /sessions/revoke-all`, `GET /staff/roster`, `POST /staff/login`, `POST /staff/logout`. Cafés (derrière `/api/establishments`) : `POST /`, `GET /mine`.

## Démarrer en local

Prérequis : Node.js 22.

```bash
npm install                                    # installe tout (backend/shared est construit au lancement)
cp backend/.env.example backend/.env           # réglages du backend
cp frontend/.env.example frontend/.env.local   # adresse de la gateway
npm run dev                                    # lance le frontend et les 8 parties du backend
```

Puis ouvrir http://localhost:3000/fr/statut : la page montre si chaque service répond.

| Commande | Rôle |
| --- | --- |
| `npm run dev` | Frontend + backend ensemble |
| `npm run dev:backend` / `npm run dev:frontend` | Une seule moitié |
| `npm test` | Tous les tests |
| `npm run typecheck` | Vérifie les types partout |
| `npm run build` | Construit tout pour la production |

## Ajouter un microservice

1. Copier un service existant dans `backend/services/<nom>-service` et changer son nom dans `package.json`.
2. L'ajouter à la carte `SERVICES` de `backend/shared/src/services.ts` (route, port, rôle, tables), et créer son rôle dans une nouvelle migration.
3. L'ajouter à `dev:backend` dans le `package.json` racine et à `render.yaml`.

La gateway le prend en compte automatiquement.

## Hébergement

| Partie | Hébergeur | Réglage |
| --- | --- | --- |
| Frontend | Vercel (`mamenutn.vercel.app`) | Projet `mamenutn` : Root Directory = `frontend`, installation `npm install --ignore-scripts`, variable `NEXT_PUBLIC_API_URL` |
| Gateway et services | Render | `render.yaml` (8 services, secret interne généré par Render) |
| Base et photos | Supabase | `database/` |

## Langues

Le français est la référence. Un nouveau texte va dans les **trois** fichiers `frontend/messages/{fr,ar,en}.json` avec la même clé ; `npm test` vérifie que les trois correspondent. L'arabe et l'anglais sont à faire relire par une personne de langue maternelle avant le lancement.
