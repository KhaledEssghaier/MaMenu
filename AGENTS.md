# AGENTS.md — MaMenu

Monorepo npm (workspaces) : `apps/web` (Next.js 16), `apps/api` (NestJS 12, ESM), `packages/shared` (CommonJS, construit dans `dist/`).

- Lire `apps/web/AGENTS.md` avant de toucher au frontend et `apps/api/AGENTS.md` avant de toucher au backend.
- `packages/shared` doit être reconstruit (`npm run build:shared`) après chaque modification ; `npm install` le fait aussi.
- Les modules de `apps/api/src/modules/` ne s'importent pas entre eux sauf par un service exporté ; chacun doit pouvoir devenir un microservice.
- Les listes de `packages/shared/src/domain.ts` doivent rester identiques aux types `app.*` de `database/migrations/` (un test le vérifie).
- Textes de l'interface : toujours dans les trois fichiers `apps/web/messages/{fr,ar,en}.json`.
- Vérifier avant de livrer : `npm test`, `npm run test:e2e -w @mamenu/api`, `npm run typecheck`, `npm run build:web`, `npm run build:api`.
