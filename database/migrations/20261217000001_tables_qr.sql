-- =====================================================================
-- MaMenu — Migration 5 : QR codes courts et règles d'accès des clients Supabase
-- À lancer APRÈS les migrations 1 à 4.
--
-- Le jeton d'un QR passe de 32 caractères hexadécimaux à 12 caractères
-- (72 bits de hasard, impossible à deviner) : adresse plus courte, donc QR
-- moins dense, plus lisible même imprimé petit.
--   https://mamenutn.vercel.app/t/Xk3_q9LmZ2aB
-- Les jetons existants sont remplacés (aucun QR n'était encore imprimé).
--
-- Les règles (RLS) de la migration 1 ne nommaient aucun rôle : elles
-- s'appliquaient aussi aux rôles des microservices, et Postgres pouvait
-- évaluer auth.uid() pour eux (« permission denied for schema auth »).
-- Elles sont réservées désormais aux clients Supabase (anon, authenticated) ;
-- chaque service garde sa règle svc_… de la migration 2.
-- =====================================================================

create or replace function app.new_qr_token()
returns text language sql volatile security definer set search_path = '' as $$
  select translate(encode(extensions.gen_random_bytes(9), 'base64'), '+/', '-_');
$$;
revoke all on function app.new_qr_token() from public;
grant execute on function app.new_qr_token() to svc_establishment, authenticated;

alter table public.dining_tables alter column qr_token set default app.new_qr_token();
update public.dining_tables set qr_token = app.new_qr_token() where length(qr_token) <> 12;

do $$
declare p record;
begin
  for p in
    select tablename, policyname from pg_policies
     where schemaname = 'public' and roles = '{public}'
       -- les règles des évènements entre services (migration 2) visent les services : on n'y touche pas
       and coalesce(qual, '') || coalesce(with_check, '') not like '%current_service()%'
  loop
    execute format('alter policy %I on public.%I to anon, authenticated', p.policyname, p.tablename);
  end loop;
end;
$$;
