-- =====================================================================
-- MaMenu — Test de la migration 6 (apparence), éditeur SQL de Supabase
-- Ne modifie rien : une ligne par vérification, toutes à « true ».
-- =====================================================================
select 'colonnes Wi-Fi présentes' as verification,
       (select count(*) = 2 from information_schema.columns
         where table_schema = 'public' and table_name = 'establishments'
           and column_name in ('wifi_name', 'wifi_password')) as ok
union all
select 'style par défaut : Sombre chic',
       (select column_default like '%dark_luxury%' from information_schema.columns
         where table_schema = 'public' and table_name = 'themes' and column_name = 'base_theme')
union all
select 'le stockage accepte le PNG',
       exists (select 1 from storage.buckets where id = 'menu-photos' and 'image/png' = any(allowed_mime_types));
