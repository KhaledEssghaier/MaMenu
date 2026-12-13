# MaMenu

Menu QR, commande à table et suivi en direct pour les cafés, restaurants et fast-foods en Tunisie.

Le projet est découpé en un **frontend** et un **backend**. Le backend est un seul serveur organisé en **modules indépendants**, chacun pouvant devenir un microservice plus tard.

```
apps/
  web/        Frontend Next.js : site vitrine, menu client, comptoir, cuisine, TV, espace Pro, Admin
  api/        Backend NestJS, découpé en modules :
              auth · establishments · menu · orders · notifications · reviews · billing
packages/
  shared/     Code commun aux deux : statuts de commande, rôles, langues, thèmes, contraste
database/
  migrations/ Schéma de la base Supabase (règles d'accès par établissement)
  tests/      Tests du schéma, à lancer dans l'éditeur SQL de Supabase
docs/         Liens vers les fiches du projet
```

## Hébergement

| Partie | Hébergeur | Fichier de réglage |
| --- | --- | --- |
| Frontend | Netlify | `apps/web/netlify.toml` |
| Backend | Render | `render.yaml` |
| Base de données, photos | Supabase | `database/` |

Chaque `git push` sur `main` met à jour Netlify et Render automatiquement.

## Démarrer en local

Prérequis : Node.js 20.9 ou plus récent.

```bash
npm install                                  # installe tout et construit packages/shared
cp apps/web/.env.example apps/web/.env.local # puis remplir
cp apps/api/.env.example apps/api/.env       # puis remplir (clés secrètes)
npm run dev:api                              # backend  → http://localhost:4000/health
npm run dev:web                              # frontend → http://localhost:3000
```

| Commande | Rôle |
| --- | --- |
| `npm run dev:web` / `npm run dev:api` | Lance le frontend / le backend en local |
| `npm run build:web` / `npm run build:api` | Construit la version de production |
| `npm test` | Tous les tests (paquet partagé, backend, frontend) |
| `npm run test:e2e -w @mamenu/api` | Test de bout en bout du backend |
| `npm run typecheck` | Vérifie les types TypeScript partout |

## Règles du projet

- **Un module ne touche pas aux tables d'un autre module.** Il passe par le service que l'autre module exporte. C'est ce qui permettra de séparer les modules en microservices sans réécriture.
- **Tout ce qui est partagé va dans `packages/shared`** : statuts, rôles, règles de passage d'un statut à l'autre. Un test vérifie que ces listes restent identiques aux types de la base.
- **Les secrets restent dans le backend** (`apps/api/.env`, variables Render). Le frontend ne reçoit que des valeurs publiques (`NEXT_PUBLIC_…`).
- **Les règles d'accès de la base (RLS) restent actives**, comme deuxième protection derrière le backend.

## Langues

Le français est la langue de référence. Pour ajouter un texte, l'ajouter dans les **trois** fichiers de `apps/web/messages/`, avec la même clé. `npm test` vérifie que les trois fichiers ont les mêmes clés et les mêmes variables `{…}`.

Les traductions arabes et anglaises sont à faire relire par une personne de langue maternelle avant le lancement.

## Base de données

1. Sur le projet Supabase de **test**, lancer `database/migrations/20261213000001_schema_initial.sql` dans l'éditeur SQL.
2. Lancer `database/tests/test_schema_supabase.sql`. Il doit afficher « 14 tests réussis sur 14 » ; l'erreur finale est volontaire et annule les données de test.

## Versions

Next.js 16 et NestJS 12 fonctionnent différemment des anciennes versions. Voir `apps/web/AGENTS.md` et `apps/api/AGENTS.md`.
