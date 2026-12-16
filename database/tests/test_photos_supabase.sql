-- =====================================================================
-- MaMenu — Test de la migration 4 (photos), éditeur SQL de Supabase
-- Ne modifie rien : affiche une ligne par vérification, toutes à « true ».
-- =====================================================================
select 'bucket menu-photos public' as verification,
       exists (select 1 from storage.buckets where id = 'menu-photos' and public) as ok
union all
select 'limite de 1 Mo',
       exists (select 1 from storage.buckets where id = 'menu-photos' and file_size_limit = 1048576)
union all
select 'WebP et JPEG seulement',
       exists (select 1 from storage.buckets where id = 'menu-photos'
               and allowed_mime_types @> array['image/webp', 'image/jpeg']
               and cardinality(allowed_mime_types) = 2)
union all
select 'aucune règle qui ouvre storage.objects au public pour ce bucket',
       not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects'
                   and coalesce(qual, '') || coalesce(with_check, '') like '%menu-photos%');
