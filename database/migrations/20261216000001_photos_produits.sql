-- =====================================================================
-- MaMenu — Migration 4 : stockage des photos des produits
-- À lancer APRÈS les migrations 1 à 3.
--
-- Crée le bucket public « menu-photos » de Supabase Storage :
--  - lecture publique par adresse directe (les clients voient les photos du menu) ;
--  - aucune règle d'écriture : seul menu-service écrit, avec la clé secrète
--    Supabase (jamais envoyée au navigateur) ;
--  - aucune règle de lecture sur storage.objects : impossible de lister les photos ;
--  - 1 Mo maximum, WebP ou JPEG seulement (le navigateur compresse avant l'envoi).
-- Sans Supabase (base locale de test), la migration ne fait rien.
-- =====================================================================

do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('menu-photos', 'menu-photos', true, 1048576, array['image/webp', 'image/jpeg'])
    on conflict (id) do update
      set public = excluded.public,
          file_size_limit = excluded.file_size_limit,
          allowed_mime_types = excluded.allowed_mime_types;
  end if;
end;
$$;
