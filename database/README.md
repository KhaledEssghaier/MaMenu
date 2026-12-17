# Base de données MaMenu (Supabase / PostgreSQL)

```
database/
├── migrations/   Changements du schéma, à lancer dans l'ordre, une seule fois chacun
├── tests/        Tests à lancer dans l'éditeur SQL de Supabase après les migrations
└── setup/        Scripts d'installation (rôles des services, imitation locale de Supabase)
```

## Migrations

| N° | Fichier | Contenu |
| --- | --- | --- |
| 1 | `20261213000001_schema_initial.sql` | Les 27 tables, règles d'accès par établissement, PIN, commandes, avis |
| 2 | `20261214000001_microservices.sql` | Un rôle par microservice limité à ses tables ; appareils liés ; sessions de 12 h ; évènements entre services |
| 3 | `20261215000001_garde_produits_services.sql` | La garde des produits laisse écrire menu-service (rôle `svc_menu`) |
| 4 | `20261216000001_photos_produits.sql` | Bucket public `menu-photos` (Supabase Storage), écrit seulement par menu-service — test : `tests/test_photos_supabase.sql` |
| 5 | `20261217000001_tables_qr.sql` | Jetons des QR courts (12 caractères) ; règles RLS de la migration 1 réservées à anon/authenticated — test : `tests/test_tables_qr_supabase.sql` |
| 6 | `20261217000002_apparence.sql` | Wi-Fi du café, style par défaut « Sombre chic », PNG accepté — test : `tests/test_apparence_supabase.sql` |

Une nouvelle modification de la base = un **nouveau fichier** `AAAAMMJJ000001_description.sql`. On ne modifie jamais une migration déjà lancée.

## Installer sur un projet Supabase (test d'abord)

1. Éditeur SQL : lancer la migration 1, puis la migration 2.
2. Lancer `tests/test_schema_supabase.sql` → « 14 tests réussis sur 14 ».
3. Lancer `tests/test_microservices_supabase.sql` → « 9 tests réussis sur 9 ».
   L'erreur finale de chaque test est volontaire : elle annule les données de test.
4. Brancher les services : voir « Connecter les services à la base » ci-dessous.

## Connecter les services à la base

Chaque microservice se connecte avec **son propre rôle** et refuse de démarrer avec le compte `postgres`.

1. Générer 7 mots de passe différents sur le Mac : `openssl rand -hex 24` (une fois par service).
2. Dans l'éditeur SQL de Supabase, lancer `setup/activer_roles_services.sql` après y avoir mis ces mots de passe. **Ne pas enregistrer** le fichier rempli.
3. Dans Supabase → **Connect** → « Transaction pooler », copier l'adresse et remplacer l'utilisateur `postgres.REF` par celui du service :
   `postgresql://svc_menu.REF:MOT_DE_PASSE@aws-0-eu-west-2.pooler.supabase.com:6543/postgres`
4. Dans Render, pour chaque service (`mamenu-auth`, `mamenu-menu`…) → **Environment** → ajouter `DATABASE_URL` avec son adresse.
5. Vérifier : `https://mamenu-gateway.onrender.com/health/services` doit rester entièrement « ok » ; chaque service vérifie aussi qu'il est connecté avec le bon rôle.

## Qui possède quoi

Chaque table appartient à **un seul** microservice, et la base l'impose : le rôle `svc_menu` ne peut ni lire les commandes ni voir les PIN.

| Service | Rôle | Tables |
| --- | --- | --- |
| auth-service | `svc_auth` | platform_admins, staff, admin_audit_log, staff_devices, device_link_codes, staff_sessions |
| establishment-service | `svc_establishment` | establishments, themes, dining_tables, tv_screens |
| menu-service | `svc_menu` | menu_schedules, categories, products, product_schedules, option_groups, options, upsell_rules, menu_visits |
| order-service | `svc_order` | customers, order_counters, orders, order_client_tokens, order_items, order_events, order_messages, table_calls |
| notification-service | `svc_notification` | push_subscriptions |
| review-service | `svc_review` | reviews |
| billing-service | `svc_billing` | subscriptions, subscription_payments |
| tous | — | service_events, service_event_cursors (évènements entre services) |

## Évènements entre services

Sans broker de messages : un service écrit dans `service_events` (par exemple `order.ready`), Postgres prévient aussitôt les services à l'écoute sur le canal `service_events`, et chacun note dans `service_event_cursors` le dernier évènement traité. Un service ne peut publier qu'en son propre nom.

## Tester en local (facultatif, Postgres 15+)

```bash
createdb mamenu_test
psql -d mamenu_test -f setup/supabase_stub_local.sql   # LOCAL UNIQUEMENT
psql -d mamenu_test -f migrations/20261213000001_schema_initial.sql
psql -d mamenu_test -f migrations/20261214000001_microservices.sql
psql -d mamenu_test -f tests/test_microservices_supabase.sql
```

## Tests du code sur une base réelle

Après les étapes « Tester en local », activer les rôles utilisés par les tests puis lancer :

```bash
TEST_DB_MENU_URL=postgresql://svc_menu:…@localhost:5432/mamenu_test \
TEST_DB_AUTH_URL=postgresql://svc_auth:…@localhost:5432/mamenu_test \
TEST_DB_ESTABLISHMENT_URL=postgresql://svc_establishment:…@localhost:5432/mamenu_test \
TEST_DB_ADMIN_URL=postgresql://postgres:…@localhost:5432/mamenu_test \
npm test
```

Sans ces variables, ces tests sont simplement sautés.

