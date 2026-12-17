-- =====================================================================
-- MaMenu — Migration 6 : apparence du menu client
-- À lancer APRÈS les migrations 1 à 5.
--
-- - Wi-Fi du café, affiché aux clients en bas du menu.
-- - Style par défaut des nouveaux cafés : « Sombre chic », couleur crema.
--   Les cafés qui n'avaient jamais changé leur thème passent à ce style.
-- - Le stockage accepte aussi le PNG (logos avec transparence).
-- =====================================================================

alter table public.establishments
  add column if not exists wifi_name     text check (char_length(wifi_name) <= 64),
  add column if not exists wifi_password text check (char_length(wifi_password) <= 64);

alter table public.themes alter column base_theme set default 'dark_luxury';
alter table public.themes alter column primary_color set default '#E8A33D';
update public.themes
   set base_theme = 'dark_luxury', primary_color = '#E8A33D'
 where base_theme = 'modern_glass' and primary_color = '#C2410C' and background_url is null;

do $$
begin
  if to_regclass('storage.buckets') is not null then
    update storage.buckets
       set allowed_mime_types = array['image/webp', 'image/jpeg', 'image/png']
     where id = 'menu-photos';
  end if;
end;
$$;
