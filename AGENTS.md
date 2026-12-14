# AGENTS.md — MaMenu

Dépôt npm (workspaces) en deux moitiés : `frontend/` (Next.js 16) et `backend/` (microservices Express 5 en TypeScript, ESM, NodeNext).

- Frontend : lire `frontend/AGENTS.md` avant d'écrire du code Next.js. Le frontend n'appelle que la gateway (`NEXT_PUBLIC_API_URL`), jamais un service.
- Backend : chaque service se construit avec `createServiceApp` de `@mamenu/backend-shared` (jeton interne, `/health`, erreurs JSON). Ne pas réécrire ces mécanismes dans un service.
- La carte `SERVICES` de `backend/shared/src/services.ts` est la seule source pour les routes, ports, rôles et tables ; elle doit rester identique aux droits donnés dans `database/migrations/` (un test le vérifie). Un service ne touche qu’à ses propres tables.
- Base : une modification = un nouveau fichier de migration dans `database/migrations/` + son test dans `database/tests/`. Ne jamais modifier une migration déjà lancée.
- `backend/shared` doit être reconstruit après modification (`npm run build -w @mamenu/backend-shared`) ; `npm install` le fait aussi.
- Imports relatifs du backend : extension `.js` obligatoire (NodeNext).
- Textes de l'interface : toujours dans les trois fichiers `frontend/messages/{fr,ar,en}.json`.
- Vérifier avant de livrer : `npm test`, `npm run typecheck`, `npm run build`, puis `npm run dev:backend` et `curl localhost:4000/health/services`.
