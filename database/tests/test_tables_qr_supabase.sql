-- =====================================================================
-- MaMenu — Test de la migration 5 (QR courts, règles d'accès), éditeur SQL de Supabase
-- Ne modifie rien : une ligne par vérification, toutes à « true ».
-- =====================================================================
select 'tous les jetons QR font 12 caractères' as verification,
       not exists (select 1 from public.dining_tables where qr_token !~ '^[A-Za-z0-9_-]{12}$') as ok
union all
select 'jetons tous différents',
       (select count(*) = count(distinct qr_token) from public.dining_tables)
union all
select 'nouveau jeton par défaut',
       (select column_default like '%new_qr_token%' from information_schema.columns
         where table_schema = 'public' and table_name = 'dining_tables' and column_name = 'qr_token')
union all
select 'jeton créable par establishment-service et les patrons, pas par anon',
       has_function_privilege('svc_establishment', 'app.new_qr_token()', 'execute')
       and not has_function_privilege('anon', 'app.new_qr_token()', 'execute')
union all
select 'plus aucune règle de la migration 1 ne vise les services',
       not exists (select 1 from pg_policies where schemaname = 'public' and roles = '{public}'
                   and coalesce(qual, '') || coalesce(with_check, '') not like '%current_service()%')
union all
select 'les règles des évènements entre services sont intactes',
       (select count(*) = 3 from pg_policies where schemaname = 'public' and roles = '{public}'
          and policyname in ('events_publish', 'events_read', 'cursors_own'));
