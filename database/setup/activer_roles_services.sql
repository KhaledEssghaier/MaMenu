-- =====================================================================
-- MaMenu — Activer la connexion des microservices à la base
-- À lancer UNE FOIS dans l'éditeur SQL de Supabase, après les migrations,
-- en remplaçant chaque MOT_DE_PASSE_… par un mot de passe différent.
--
-- Générer un mot de passe sur le Mac :   openssl rand -hex 24
--
-- NE PAS enregistrer ce fichier une fois rempli : les mots de passe vont
-- uniquement dans Render (variable DATABASE_URL de chaque service).
-- =====================================================================
alter role svc_auth          with login password 'MOT_DE_PASSE_AUTH';
alter role svc_establishment with login password 'MOT_DE_PASSE_ESTABLISHMENT';
alter role svc_menu          with login password 'MOT_DE_PASSE_MENU';
alter role svc_order         with login password 'MOT_DE_PASSE_ORDER';
alter role svc_notification  with login password 'MOT_DE_PASSE_NOTIFICATION';
alter role svc_review        with login password 'MOT_DE_PASSE_REVIEW';
alter role svc_billing       with login password 'MOT_DE_PASSE_BILLING';

-- Adresse de connexion d'un service (Supabase → Connect → « Transaction pooler »),
-- en remplaçant l'utilisateur par celui du service, par exemple :
--   postgresql://svc_menu.VOTRE_REF:MOT_DE_PASSE_MENU@aws-0-eu-central-1.pooler.supabase.com:6543/postgres
