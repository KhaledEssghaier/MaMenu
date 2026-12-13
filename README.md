# MaMenu

Menu QR, commande à table et suivi en direct pour les cafés, restaurants et fast-foods en Tunisie.

Une seule application Next.js contient les 7 briques : site vitrine, menu client, comptoir, cuisine (Premium), écran TV (Premium), espace Pro et Admin.

## Démarrer

Prérequis : Node.js 20 ou plus récent, et un projet Supabase de test.

```bash
npm install
cp .env.example .env.local   # puis remplir les clés Supabase
npm run dev                  # http://localhost:3000
```

| Commande | Rôle |
| --- | --- |
| `npm run dev` | Lance l'app en local |
| `npm run build` | Construit la version de production |
| `npm test` | Tests (traductions, thèmes, contraste) |
| `npm run typecheck` | Vérifie les types TypeScript |
| `npm run lint` | Vérifie le style du code |

## Organisation

```
messages/            Textes de l'interface : fr.json (référence), ar.json, en.json
src/app/[locale]/    Pages, une route par langue (/fr, /ar, /en)
src/i18n/            Langues, sens d'écriture (arabe de droite à gauche), navigation
src/themes/          Les 6 thèmes du menu client, en variables
src/lib/contrast.ts  Contrôle automatique de la lisibilité des couleurs
src/proxy.ts         Redirige "/" vers la langue du téléphone
supabase/migrations/ Schéma de la base (règles d'accès par établissement)
supabase/tests/      Tests du schéma à lancer dans l'éditeur SQL de Supabase
tests/               Tests automatiques (Vitest)
docs/                Liens vers les fiches du projet
```

## Langues

Le français est la langue de référence. Pour ajouter un texte : l'ajouter dans les **trois** fichiers de `messages/`, avec la même clé. `npm test` vérifie que les trois fichiers ont les mêmes clés et les mêmes variables `{…}`.

Les traductions arabes et anglaises sont à faire relire par une personne de langue maternelle avant le lancement.

## Base de données

1. Sur le projet Supabase de **test**, lancer `supabase/migrations/20261213000001_schema_initial.sql` dans l'éditeur SQL.
2. Lancer `supabase/tests/test_schema_supabase.sql` : il doit afficher « 14 tests réussis sur 14 » (l'erreur finale est volontaire et annule les données de test).

## Version de Next.js

Ce projet utilise Next.js 16 (Cache Components, `proxy.ts`, `next/root-params`). Voir `AGENTS.md` : la documentation à jour est dans `node_modules/next/dist/docs/`.
