-- =====================================================================
-- MaMenu — Migration 2 : adaptation aux microservices
-- À lancer APRÈS la migration 1 (20261213000001_schema_initial.sql).
--
-- 1. Un rôle de base de données par microservice (svc_auth, svc_menu…).
--    Chaque rôle ne peut lire et écrire QUE les tables de son service :
--    la règle « chaque table appartient à un seul service » est imposée
--    par la base elle-même, pas seulement par le code.
-- 2. Appareils liés : seuls les téléphones et tablettes autorisés par le
--    patron affichent la connexion de l'équipe par PIN.
-- 3. Sessions de l'équipe : 12 heures maximum, révocables par le patron.
-- 4. Évènements entre services (sans broker) : un service publie
--    « commande prête », un autre le reçoit (table + notification Postgres).
--
-- Les rôles sont créés sans mot de passe (NOLOGIN). Pour les activer,
-- lancer database/setup/activer_roles_services.sql avec vos propres mots
-- de passe — ils ne doivent jamais être écrits dans Git.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Rôles des microservices
-- ---------------------------------------------------------------------
do $$
declare r text;
begin
  foreach r in array array['svc_auth', 'svc_establishment', 'svc_menu', 'svc_order',
                           'svc_notification', 'svc_review', 'svc_billing'] loop
    if not exists (select 1 from pg_roles where rolname = r) then
      execute format('create role %I nologin noinherit', r);
    end if;
    execute format('grant usage on schema public, app to %I', r);
  end loop;
end $$;

-- Donne à un rôle de service tous les droits sur ses tables, et rien d'autre.
-- La RLS reste active : une règle dédiée laisse passer le service sur ses
-- tables ; c'est le service qui vérifie l'établissement dans son code.
create or replace function app.grant_service_tables(p_role text, p_tables text[])
returns void language plpgsql as $$
declare t text;
begin
  foreach t in array p_tables loop
    execute format('grant select, insert, update, delete on public.%I to %I', t, p_role);
    execute format('create policy %I on public.%I for all to %I using (true) with check (true)',
                   'svc_' || t, t, p_role);
  end loop;
end;
$$;
revoke all on function app.grant_service_tables(text, text[]) from public;

-- ---------------------------------------------------------------------
-- 2. Appareils liés (auth-service)
-- ---------------------------------------------------------------------
create table public.staff_devices (
  id               uuid primary key default gen_random_uuid(),
  establishment_id uuid not null references public.establishments (id) on delete cascade,
  label            text not null check (length(label) between 1 and 60),   -- ex. « Tablette comptoir »
  token_hash       text not null unique,                                    -- SHA-256 du jeton de l'appareil
  created_at       timestamptz not null default now(),
  last_seen_at     timestamptz,
  revoked_at       timestamptz
);
create index staff_devices_establishment on public.staff_devices (establishment_id) where revoked_at is null;

-- Code d'association à usage unique, valable 10 minutes, affiché au patron
create table public.device_link_codes (
  code_hash        text primary key,                                        -- SHA-256 du code
  establishment_id uuid not null references public.establishments (id) on delete cascade,
  created_at       timestamptz not null default now(),
  expires_at       timestamptz not null default now() + interval '10 minutes',
  used_at          timestamptz
);

-- ---------------------------------------------------------------------
-- 3. Sessions de l'équipe (auth-service)
-- ---------------------------------------------------------------------
create table public.staff_sessions (
  id               uuid primary key default gen_random_uuid(),
  staff_id         uuid not null references public.staff (id) on delete cascade,
  establishment_id uuid not null references public.establishments (id) on delete cascade,
  device_id        uuid references public.staff_devices (id) on delete set null,
  created_at       timestamptz not null default now(),
  expires_at       timestamptz not null default now() + interval '12 hours',
  last_seen_at     timestamptz,
  revoked_at       timestamptz,
  check (expires_at > created_at and expires_at <= created_at + interval '12 hours')
);
create index staff_sessions_active on public.staff_sessions (establishment_id) where revoked_at is null;

-- Une session est valable si elle n'est ni expirée ni révoquée,
-- et si l'employé et l'appareil sont toujours actifs.
create or replace function app.staff_session_valid(p_session uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
      from public.staff_sessions s
      join public.staff st on st.id = s.staff_id and st.active
      left join public.staff_devices d on d.id = s.device_id
     where s.id = p_session
       and s.revoked_at is null
       and s.expires_at > now()
       and (s.device_id is null or d.revoked_at is null)
  );
$$;

-- « Déconnecter toute l'équipe » en un clic
create or replace function app.revoke_all_staff_sessions(p_establishment uuid)
returns integer language sql security definer set search_path = public as $$
  with revoked as (
    update public.staff_sessions set revoked_at = now()
     where establishment_id = p_establishment and revoked_at is null and expires_at > now()
    returning 1
  )
  select count(*)::int from revoked;
$$;

-- ---------------------------------------------------------------------
-- 4. Évènements entre services (sans broker de messages)
-- ---------------------------------------------------------------------
-- Un service publie un évènement ; les autres le lisent dans l'ordre et
-- notent où ils en sont. Postgres prévient aussitôt les services à l'écoute
-- (canal « service_events »), sans attendre la lecture suivante.
create table public.service_events (
  id               bigint generated always as identity primary key,
  type             text not null check (type ~ '^[a-z_]+\.[a-z_]+$'),      -- ex. order.ready
  producer         text not null,                                          -- ex. order-service
  establishment_id uuid references public.establishments (id) on delete cascade,
  payload          jsonb not null default '{}'::jsonb,
  created_at       timestamptz not null default now()
);
create index service_events_type on public.service_events (type, id);

create table public.service_event_cursors (
  consumer         text primary key,                                       -- ex. notification-service
  last_event_id    bigint not null default 0,
  updated_at       timestamptz not null default now()
);

-- Nom du service correspondant au rôle connecté : svc_order → order-service
create or replace function app.current_service()
returns text language sql stable as $$
  select case when current_user like 'svc\_%' then replace(substr(current_user, 5), '_', '-') || '-service' end;
$$;

-- Un service ne peut publier qu'en son nom, et ne déplacer que son propre curseur
alter table public.service_events        enable row level security;
alter table public.service_event_cursors enable row level security;
alter table public.staff_devices         enable row level security;
alter table public.device_link_codes     enable row level security;
alter table public.staff_sessions        enable row level security;

create policy events_publish on public.service_events for insert
  with check (producer = app.current_service());
create policy events_read on public.service_events for select
  using (app.current_service() is not null);
create policy cursors_own on public.service_event_cursors for all
  using (consumer = app.current_service()) with check (consumer = app.current_service());

create or replace function app.notify_service_event()
returns trigger language plpgsql as $$
begin
  perform pg_notify('service_events', json_build_object('id', new.id, 'type', new.type)::text);
  return new;
end;
$$;
create trigger service_events_notify after insert on public.service_events
  for each row execute function app.notify_service_event();

-- Les évènements sont gardés 30 jours (nettoyage à planifier avec pg_cron)
create or replace function app.purge_service_events()
returns integer language sql security definer set search_path = public as $$
  with gone as (delete from public.service_events where created_at < now() - interval '30 days' returning 1)
  select count(*)::int from gone;
$$;

-- ---------------------------------------------------------------------
-- 5. Droits de chaque service
-- ---------------------------------------------------------------------
do $$ begin
  perform app.grant_service_tables('svc_auth',
    array['platform_admins', 'staff', 'admin_audit_log', 'staff_devices', 'device_link_codes', 'staff_sessions']);
  perform app.grant_service_tables('svc_establishment',
    array['establishments', 'themes', 'dining_tables', 'tv_screens']);
  perform app.grant_service_tables('svc_menu',
    array['menu_schedules', 'categories', 'products', 'product_schedules', 'option_groups', 'options',
          'upsell_rules', 'menu_visits']);
  perform app.grant_service_tables('svc_order',
    array['customers', 'order_counters', 'orders', 'order_client_tokens', 'order_items', 'order_events',
          'order_messages', 'table_calls']);
  perform app.grant_service_tables('svc_notification', array['push_subscriptions']);
  perform app.grant_service_tables('svc_review', array['reviews']);
  perform app.grant_service_tables('svc_billing', array['subscriptions', 'subscription_payments']);
end $$;

-- Évènements : tous les services publient et lisent ; chacun gère son curseur
grant select, insert on public.service_events to
  svc_auth, svc_establishment, svc_menu, svc_order, svc_notification, svc_review, svc_billing;
grant select, insert, update on public.service_event_cursors to
  svc_auth, svc_establishment, svc_menu, svc_order, svc_notification, svc_review, svc_billing;

-- Fonctions utiles à certains services seulement
grant usage on schema extensions to svc_auth;
grant execute on function extensions.crypt(text, text), extensions.gen_salt(text) to svc_auth;
grant execute on function app.verify_staff_pin(uuid, text) to svc_auth;
grant execute on function app.staff_session_valid(uuid) to svc_auth;
grant execute on function app.revoke_all_staff_sessions(uuid) to svc_auth;
grant execute on function app.next_daily_number(uuid, date) to svc_order;
grant execute on function app.purge_service_events() to svc_order;

-- Ces fonctions ne sont pas pour le navigateur
revoke all on function app.staff_session_valid(uuid) from public, anon, authenticated;
revoke all on function app.revoke_all_staff_sessions(uuid) from public, anon, authenticated;
revoke all on function app.purge_service_events() from public, anon, authenticated;

-- Le hash du PIN reste invisible pour tous les services sauf auth-service
-- (déjà le cas : seul svc_auth a des droits sur la table staff).
