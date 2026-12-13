-- =====================================================================
-- Menu AppWeb — Migration 1 : schéma initial
-- Base : Supabase (PostgreSQL 15+)
-- Source : Fiche descriptive v1.1 et Fiche technique des outils
--
-- Principes :
--   * Toute donnée d'un commerçant porte establishment_id (isolation).
--   * Row Level Security (RLS) activée sur toutes les tables.
--   * Les clients (menu QR) ne sont pas des utilisateurs Supabase :
--     ils lisent le menu en "anon" et passent par des Edge Functions
--     (service_role) pour commander, suivre et noter.
--   * Les employés (PIN) reçoivent un JWT émis par l'Edge Function
--     "staff-login" avec les claims : establishment_id, staff_id, staff_role.
--   * Prix en dinars tunisiens avec 3 décimales (millimes).
-- =====================================================================

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

create schema if not exists app;
grant usage on schema app to anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------
create type app.staff_role          as enum ('manager', 'waiter', 'chef');
create type app.plan                as enum ('standard', 'premium');
create type app.subscription_status as enum ('trial', 'active', 'suspended', 'expired');
create type app.order_type          as enum ('table', 'takeaway', 'online');
create type app.order_status        as enum ('new', 'waiting', 'preparing', 'ready', 'served', 'cancelled_by_client', 'refused');
create type app.station             as enum ('kitchen', 'bar');
create type app.station_status      as enum ('waiting', 'preparing', 'ready');
create type app.event_actor         as enum ('client', 'staff', 'chef', 'owner', 'system');
create type app.call_type           as enum ('waiter', 'bill');
create type app.message_author      as enum ('client', 'staff');
create type app.table_kind          as enum ('table', 'takeaway');
create type app.card_style          as enum ('glass', 'solid', 'minimal');
create type app.cover_type          as enum ('background', 'dish_of_day', 'plain');

-- ---------------------------------------------------------------------
-- Plateforme et établissements
-- ---------------------------------------------------------------------
create table public.platform_admins (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.establishments (
  id                uuid primary key default gen_random_uuid(),
  owner_id          uuid not null references auth.users (id) on delete restrict,
  name              text not null,
  slug              text not null unique check (slug ~ '^[a-z0-9-]{3,60}$'),
  logo_url          text,
  address           text,
  city              text,
  phone             text,
  opening_hours     jsonb not null default '{}'::jsonb,   -- {"mon":[["07:00","23:00"]], ...}
  social_links      jsonb not null default '{}'::jsonb,   -- {"facebook":"...","instagram":"..."}
  google_review_url text,
  languages         text[] not null default array['fr'],  -- fr, ar, en
  timezone          text not null default 'Africa/Tunis',
  ordering_enabled  boolean not null default true,
  is_demo           boolean not null default false,        -- mode démo commercial
  created_at        timestamptz not null default now()
);
create index on public.establishments (owner_id);

create table public.subscriptions (
  establishment_id   uuid primary key references public.establishments (id) on delete cascade,
  plan               app.plan not null default 'standard',
  status             app.subscription_status not null default 'trial',
  trial_ends_at      timestamptz not null default (now() + interval '14 days'),
  current_period_end timestamptz,
  referral_code      text not null unique default upper(encode(extensions.gen_random_bytes(4), 'hex')),
  referred_by        uuid references public.establishments (id) on delete set null,
  updated_at         timestamptz not null default now()
);

-- Paiements saisis à la main par l'Admin en v1
create table public.subscription_payments (
  id               uuid primary key default gen_random_uuid(),
  establishment_id uuid not null references public.establishments (id) on delete cascade,
  amount_tnd       numeric(10,3) not null check (amount_tnd >= 0),
  paid_at          date not null default current_date,
  period_end       date,
  note             text,
  recorded_by      uuid references auth.users (id),
  created_at       timestamptz not null default now()
);
create index on public.subscription_payments (establishment_id);

create table public.themes (
  establishment_id uuid primary key references public.establishments (id) on delete cascade,
  base_theme       text not null default 'modern_glass'
                   check (base_theme in ('modern_glass', 'retro', 'classic_paper', 'dark_luxury', 'editorial', 'generated')),
  primary_color    text not null default '#C2410C' check (primary_color ~ '^#[0-9A-Fa-f]{6}$'),
  heading_font     text,
  card_style       app.card_style not null default 'glass',
  background_url   text,
  background_dim   smallint not null default 55 check (background_dim between 0 and 90),
  show_cover       boolean not null default true,
  cover_type       app.cover_type not null default 'background',
  extra            jsonb not null default '{}'::jsonb,       -- couleurs générées, réglages futurs
  updated_at       timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Équipe
-- ---------------------------------------------------------------------
create table public.staff (
  id               uuid primary key default gen_random_uuid(),
  establishment_id uuid not null references public.establishments (id) on delete cascade,
  display_name     text not null,
  role             app.staff_role not null default 'waiter',
  pin_hash         text not null,                          -- crypt(pin, gen_salt('bf'))
  active           boolean not null default true,
  failed_attempts  smallint not null default 0,
  locked_until     timestamptz,
  created_at       timestamptz not null default now(),
  unique (establishment_id, display_name)
);

-- ---------------------------------------------------------------------
-- Tables, QR et écrans TV
-- ---------------------------------------------------------------------
create table public.dining_tables (
  id               uuid primary key default gen_random_uuid(),
  establishment_id uuid not null references public.establishments (id) on delete cascade,
  name             text not null,                          -- "Table 7", "Terrasse 1", "À emporter"
  zone             text,
  kind             app.table_kind not null default 'table',
  qr_token         text not null unique default encode(extensions.gen_random_bytes(16), 'hex'),
  active           boolean not null default true,
  created_at       timestamptz not null default now(),
  unique (establishment_id, name)
);

create table public.tv_screens (
  id               uuid primary key default gen_random_uuid(),
  establishment_id uuid not null references public.establishments (id) on delete cascade,
  display_code     text not null unique default lpad((floor(random() * 1000000))::int::text, 6, '0'),
  active           boolean not null default true,
  created_at       timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Menu (les textes sont traduits : {"fr":"...","ar":"...","en":"..."})
-- ---------------------------------------------------------------------
create table public.menu_schedules (
  id               uuid primary key default gen_random_uuid(),
  establishment_id uuid not null references public.establishments (id) on delete cascade,
  name             jsonb not null,                         -- Petit-déjeuner, Midi, Happy hour, Soir
  starts_at        time not null,
  ends_at          time not null,
  days             smallint[] not null default array[1,2,3,4,5,6,7],
  sort             int not null default 0
);
create index on public.menu_schedules (establishment_id);

create table public.categories (
  id               uuid primary key default gen_random_uuid(),
  establishment_id uuid not null references public.establishments (id) on delete cascade,
  name             jsonb not null,
  sort             int not null default 0,
  active           boolean not null default true
);
create index on public.categories (establishment_id, sort);

create table public.products (
  id               uuid primary key default gen_random_uuid(),
  establishment_id uuid not null references public.establishments (id) on delete cascade,
  category_id      uuid not null references public.categories (id) on delete cascade,
  name             jsonb not null,
  description      jsonb not null default '{}'::jsonb,
  photo_url        text,
  price            numeric(10,3) not null check (price >= 0),
  available        boolean not null default true,         -- "Épuisé" quand false
  prep_minutes     smallint not null default 5 check (prep_minutes between 0 and 240),
  station          app.station not null default 'kitchen',
  badges           text[] not null default '{}'          -- dish_of_day, new, spicy, vegetarian ("popular" est calculé)
                   check (badges <@ array['dish_of_day', 'new', 'spicy', 'vegetarian']),
  new_until        date,                                   -- le badge "Nouveau" disparaît après cette date
  sort             int not null default 0,
  created_at       timestamptz not null default now()
);
create index on public.products (establishment_id, category_id, sort);

create table public.product_schedules (
  product_id  uuid not null references public.products (id) on delete cascade,
  schedule_id uuid not null references public.menu_schedules (id) on delete cascade,
  primary key (product_id, schedule_id)
);

create table public.option_groups (
  id               uuid primary key default gen_random_uuid(),
  establishment_id uuid not null references public.establishments (id) on delete cascade,
  product_id       uuid not null references public.products (id) on delete cascade,
  name             jsonb not null,                         -- Taille, Suppléments
  min_select       smallint not null default 0,
  max_select       smallint not null default 1,
  sort             int not null default 0
);

create table public.options (
  id               uuid primary key default gen_random_uuid(),
  establishment_id uuid not null references public.establishments (id) on delete cascade,
  group_id         uuid not null references public.option_groups (id) on delete cascade,
  name             jsonb not null,
  price_delta      numeric(10,3) not null default 0,
  sort             int not null default 0
);

create table public.upsell_rules (
  id                   uuid primary key default gen_random_uuid(),
  establishment_id     uuid not null references public.establishments (id) on delete cascade,
  trigger_product_id   uuid not null references public.products (id) on delete cascade,
  suggested_product_id uuid not null references public.products (id) on delete cascade,
  check (trigger_product_id <> suggested_product_id),
  unique (trigger_product_id, suggested_product_id)
);

-- ---------------------------------------------------------------------
-- Clients (prénom + téléphone, avec accords séparés)
-- ---------------------------------------------------------------------
create table public.customers (
  id                   uuid primary key default gen_random_uuid(),
  establishment_id     uuid not null references public.establishments (id) on delete cascade,
  first_name           text not null,
  phone                text not null,                      -- format +216XXXXXXXX
  consent_order        boolean not null default true,      -- prévenir / appeler pour la commande
  consent_marketing    boolean not null default false,     -- offres : case décochée par défaut
  consent_marketing_at timestamptz,
  visits               int not null default 0,
  total_spent          numeric(12,3) not null default 0,
  last_order_at        timestamptz,
  created_at           timestamptz not null default now(),
  unique (establishment_id, phone)
);

-- ---------------------------------------------------------------------
-- Commandes
-- ---------------------------------------------------------------------
create table public.order_counters (
  establishment_id uuid not null references public.establishments (id) on delete cascade,
  business_date    date not null,
  last_number      int not null default 0,
  primary key (establishment_id, business_date)
);

create table public.orders (
  id               uuid primary key default gen_random_uuid(),
  establishment_id uuid not null references public.establishments (id) on delete cascade,
  business_date    date not null,
  daily_number     int not null,                           -- #047
  type             app.order_type not null,
  table_id         uuid references public.dining_tables (id) on delete set null,
  customer_id      uuid references public.customers (id) on delete set null,
  status           app.order_status not null default 'new',
  total            numeric(12,3) not null check (total >= 0),
  note             text,
  language         text not null default 'fr',
  refusal_reason   text,
  handled_by       uuid references public.staff (id) on delete set null,
  estimated_ready_at timestamptz,
  created_at       timestamptz not null default now(),
  unique (establishment_id, business_date, daily_number),
  check (type <> 'table' or table_id is not null),
  check (type = 'table' or customer_id is not null)       -- coordonnées obligatoires à emporter / en ligne
);
create index on public.orders (establishment_id, status, created_at);
create index on public.orders (customer_id);

-- Jeton secret du client pour suivre sa commande (aucune règle RLS : lu seulement par les fonctions)
create table public.order_client_tokens (
  order_id uuid primary key references public.orders (id) on delete cascade,
  token    text not null default encode(extensions.gen_random_bytes(16), 'hex')
);

create table public.order_items (
  id               uuid primary key default gen_random_uuid(),
  order_id         uuid not null references public.orders (id) on delete cascade,
  establishment_id uuid not null references public.establishments (id) on delete cascade,
  product_id       uuid references public.products (id) on delete set null,
  product_name     jsonb not null,                         -- copie figée au moment de la commande
  options          jsonb not null default '[]'::jsonb,     -- copie figée : [{"name":{...},"price_delta":0.5}]
  quantity         smallint not null check (quantity between 1 and 50),
  unit_price       numeric(10,3) not null,                 -- prix figé (produit + options)
  station          app.station not null default 'kitchen',
  station_status   app.station_status not null default 'waiting',
  removed          boolean not null default false          -- retiré après une rupture
);
create index on public.order_items (order_id);

-- Historique horodaté de chaque changement de statut
create table public.order_events (
  id               bigint generated always as identity primary key,
  order_id         uuid not null references public.orders (id) on delete cascade,
  establishment_id uuid not null references public.establishments (id) on delete cascade,
  status           app.order_status not null,
  actor            app.event_actor not null,
  staff_id         uuid references public.staff (id) on delete set null,
  created_at       timestamptz not null default now()
);
create index on public.order_events (order_id, created_at);
create index on public.order_events (establishment_id, created_at);

create table public.order_messages (
  id               uuid primary key default gen_random_uuid(),
  order_id         uuid not null references public.orders (id) on delete cascade,
  establishment_id uuid not null references public.establishments (id) on delete cascade,
  author           app.message_author not null,
  body             text not null,
  quick_reply      text check (quick_reply in ('replace', 'remove', 'cancel')),
  created_at       timestamptz not null default now()
);
create index on public.order_messages (order_id);

create table public.table_calls (
  id               uuid primary key default gen_random_uuid(),
  establishment_id uuid not null references public.establishments (id) on delete cascade,
  table_id         uuid not null references public.dining_tables (id) on delete cascade,
  type             app.call_type not null,
  handled_at       timestamptz,
  handled_by       uuid references public.staff (id) on delete set null,
  created_at       timestamptz not null default now()
);
create index on public.table_calls (establishment_id, handled_at);

create table public.reviews (
  id               uuid primary key default gen_random_uuid(),
  order_id         uuid not null unique references public.orders (id) on delete cascade,
  establishment_id uuid not null references public.establishments (id) on delete cascade,
  product_rating   smallint not null check (product_rating between 1 and 5),
  service_rating   smallint not null check (service_rating between 1 and 5),
  comment          text,
  is_negative      boolean generated always as (least(product_rating, service_rating) <= 3) stored,
  alert_handled_by uuid references public.staff (id) on delete set null,
  alert_handled_at timestamptz,
  created_at       timestamptz not null default now()
);
create index on public.reviews (establishment_id, created_at);

-- Visites du menu (scans) pour les statistiques
create table public.menu_visits (
  id               bigint generated always as identity primary key,
  establishment_id uuid not null references public.establishments (id) on delete cascade,
  table_id         uuid references public.dining_tables (id) on delete set null,
  language         text,
  visited_at       timestamptz not null default now()
);
create index on public.menu_visits (establishment_id, visited_at);

-- Abonnements Web Push (client pour sa commande, équipe, patron)
create table public.push_subscriptions (
  id               uuid primary key default gen_random_uuid(),
  establishment_id uuid not null references public.establishments (id) on delete cascade,
  staff_id         uuid references public.staff (id) on delete cascade,
  owner_id         uuid references auth.users (id) on delete cascade,
  order_id         uuid references public.orders (id) on delete cascade,
  endpoint         text not null unique,
  p256dh           text not null,
  auth             text not null,
  created_at       timestamptz not null default now(),
  check (num_nonnulls(staff_id, owner_id, order_id) = 1)
);

create table public.admin_audit_log (
  id         bigint generated always as identity primary key,
  admin_id   uuid not null references auth.users (id),
  action     text not null,
  target     text,
  details    jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Fonctions d'accès (utilisées par les règles RLS)
-- ---------------------------------------------------------------------
create or replace function app.is_platform_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.platform_admins where user_id = auth.uid());
$$;

-- Établissement de l'employé connecté par PIN (claim du JWT)
create or replace function app.staff_establishment()
returns uuid language sql stable as $$
  select nullif(auth.jwt() ->> 'establishment_id', '')::uuid;
$$;

create or replace function app.staff_role()
returns text language sql stable as $$
  select auth.jwt() ->> 'staff_role';
$$;

-- Vrai si l'utilisateur courant est le patron de l'établissement
create or replace function app.is_owner(est uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.establishments e where e.id = est and e.owner_id = auth.uid());
$$;

-- Vrai si l'utilisateur courant travaille pour l'établissement (patron, employé ou admin)
create or replace function app.is_member(est uuid)
returns boolean language sql stable as $$
  select app.is_owner(est) or app.staff_establishment() = est or app.is_platform_admin();
$$;

create or replace function app.has_premium(est uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.subscriptions s
    where s.establishment_id = est
      and s.plan = 'premium'
      and (s.status = 'active' or (s.status = 'trial' and s.trial_ends_at > now()))
  );
$$;

-- Numéro de commande du jour, attribué sans doublon même en plein rush
create or replace function app.next_daily_number(est uuid, d date)
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  insert into public.order_counters (establishment_id, business_date, last_number)
  values (est, d, 1)
  on conflict (establishment_id, business_date)
  do update set last_number = public.order_counters.last_number + 1
  returning last_number into n;
  return n;
end;
$$;

-- Vérification d'un PIN (appelée par l'Edge Function staff-login avec la clé service_role)
create or replace function app.verify_staff_pin(p_staff_id uuid, p_pin text)
returns boolean language plpgsql security definer set search_path = public as $$
declare s public.staff;
begin
  select * into s from public.staff where id = p_staff_id and active for update;
  if not found then return false; end if;
  if s.locked_until is not null and s.locked_until > now() then return false; end if;
  if s.pin_hash = extensions.crypt(p_pin, s.pin_hash) then
    update public.staff set failed_attempts = 0, locked_until = null where id = p_staff_id;
    return true;
  end if;
  update public.staff
     set failed_attempts = failed_attempts + 1,
         locked_until = case when failed_attempts + 1 >= 5 then now() + interval '5 minutes' end
   where id = p_staff_id;
  return false;
end;
$$;
revoke all on function app.verify_staff_pin(uuid, text) from public, anon, authenticated;

-- Création d'un employé et changement de PIN par le patron : le PIN est haché côté serveur
create or replace function public.create_staff(p_establishment uuid, p_name text, p_role app.staff_role, p_pin text)
returns uuid language plpgsql security definer set search_path = public as $$
declare new_id uuid;
begin
  if not app.is_owner(p_establishment) then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_pin !~ '^[0-9]{4}$' then raise exception 'PIN must be 4 digits' using errcode = '22023'; end if;
  insert into public.staff (establishment_id, display_name, role, pin_hash)
  values (p_establishment, p_name, p_role, extensions.crypt(p_pin, extensions.gen_salt('bf')))
  returning id into new_id;
  return new_id;
end;
$$;

create or replace function public.set_staff_pin(p_staff uuid, p_pin text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.staff s where s.id = p_staff and app.is_owner(s.establishment_id)) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_pin !~ '^[0-9]{4}$' then raise exception 'PIN must be 4 digits' using errcode = '22023'; end if;
  update public.staff set pin_hash = extensions.crypt(p_pin, extensions.gen_salt('bf')), failed_attempts = 0, locked_until = null
   where id = p_staff;
end;
$$;
revoke all on function public.create_staff(uuid, text, app.staff_role, text) from public, anon;
revoke all on function public.set_staff_pin(uuid, text) from public, anon;
grant execute on function public.create_staff(uuid, text, app.staff_role, text) to authenticated;
grant execute on function public.set_staff_pin(uuid, text) to authenticated;

-- Suivi d'une commande par le client (sans compte) : seulement avec son jeton
create or replace function public.get_order_for_client(p_order_id uuid, p_token text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'daily_number', o.daily_number,
    'status', o.status,
    'estimated_ready_at', o.estimated_ready_at,
    'orders_ahead', (
      select count(*) from public.orders o2
      where o2.establishment_id = o.establishment_id
        and o2.business_date = o.business_date
        and o2.status in ('new', 'waiting', 'preparing')
        and o2.daily_number < o.daily_number),
    'queue', (
      select coalesce(jsonb_agg(jsonb_build_object('n', o3.daily_number, 'status', o3.status) order by o3.daily_number), '[]'::jsonb)
      from public.orders o3
      where o3.establishment_id = o.establishment_id
        and o3.business_date = o.business_date
        and o3.status in ('new', 'waiting', 'preparing')
        and o3.daily_number <= o.daily_number)
  )
  from public.orders o
  join public.order_client_tokens t on t.order_id = o.id
  where o.id = p_order_id and t.token = p_token;
$$;
grant execute on function public.get_order_for_client(uuid, text) to anon, authenticated;

-- ---------------------------------------------------------------------
-- Déclencheurs
-- ---------------------------------------------------------------------
-- Chaque changement de statut est historisé
create or replace function app.log_order_status()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.status is not distinct from old.status then
    return new;
  end if;
  begin
    insert into public.order_events (order_id, establishment_id, status, actor, staff_id)
    values (
      new.id, new.establishment_id, new.status,
      case
        when new.status = 'cancelled_by_client' then 'client'::app.event_actor
        when app.staff_role() = 'chef' then 'chef'::app.event_actor
        when app.staff_establishment() is not null then 'staff'::app.event_actor
        when auth.uid() is not null then 'owner'::app.event_actor
        else 'system'::app.event_actor
      end,
      nullif(auth.jwt() ->> 'staff_id', '')::uuid
    );
  end;
  return new;
end;
$$;
create trigger orders_log_status
  after insert or update of status on public.orders
  for each row execute function app.log_order_status();

-- Statistiques du client mises à jour quand la commande est servie
create or replace function app.update_customer_stats()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'served' and old.status is distinct from 'served' and new.customer_id is not null then
    update public.customers
       set visits = visits + 1,
           total_spent = total_spent + new.total,
           last_order_at = new.created_at
     where id = new.customer_id;
  end if;
  return new;
end;
$$;
create trigger orders_customer_stats
  after update of status on public.orders
  for each row execute function app.update_customer_stats();

-- Abonnement et thème créés automatiquement avec l'établissement (essai de 14 jours)
create or replace function app.init_establishment()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.subscriptions (establishment_id) values (new.id);
  insert into public.themes (establishment_id) values (new.id);
  insert into public.dining_tables (establishment_id, name, kind) values (new.id, 'À emporter', 'takeaway');
  return new;
end;
$$;
create trigger establishments_init
  after insert on public.establishments
  for each row execute function app.init_establishment();

-- Un employé ne peut changer que la disponibilité d'un produit (Épuisé / Disponible), jamais le prix
create or replace function app.guard_product_update()
returns trigger language plpgsql as $$
begin
  if app.is_owner(old.establishment_id) or app.is_platform_admin() or auth.uid() is null and app.staff_establishment() is null then
    return new;
  end if;
  if (to_jsonb(new) - 'available') is distinct from (to_jsonb(old) - 'available') then
    raise exception 'staff can only change availability' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger products_guard_update
  before update on public.products
  for each row execute function app.guard_product_update();

-- ---------------------------------------------------------------------
-- Vue : produits populaires (badge "Populaire" calculé)
-- ---------------------------------------------------------------------
create or replace view public.popular_products
with (security_invoker = true) as
select oi.establishment_id, oi.product_id, sum(oi.quantity) as sold_30d,
       rank() over (partition by oi.establishment_id order by sum(oi.quantity) desc) as rank
from public.order_items oi
join public.orders o on o.id = oi.order_id
where o.status = 'served' and o.created_at > now() - interval '30 days' and not oi.removed
group by oi.establishment_id, oi.product_id;

-- ---------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------
alter table public.platform_admins       enable row level security;
alter table public.establishments        enable row level security;
alter table public.subscriptions         enable row level security;
alter table public.subscription_payments enable row level security;
alter table public.themes                enable row level security;
alter table public.staff                 enable row level security;
alter table public.dining_tables         enable row level security;
alter table public.tv_screens            enable row level security;
alter table public.menu_schedules        enable row level security;
alter table public.categories            enable row level security;
alter table public.products              enable row level security;
alter table public.product_schedules     enable row level security;
alter table public.option_groups         enable row level security;
alter table public.options               enable row level security;
alter table public.upsell_rules          enable row level security;
alter table public.customers             enable row level security;
alter table public.order_counters        enable row level security;
alter table public.orders                enable row level security;
alter table public.order_client_tokens   enable row level security;
alter table public.order_items           enable row level security;
alter table public.order_events          enable row level security;
alter table public.order_messages        enable row level security;
alter table public.table_calls           enable row level security;
alter table public.reviews               enable row level security;
alter table public.menu_visits           enable row level security;
alter table public.push_subscriptions    enable row level security;
alter table public.admin_audit_log       enable row level security;

-- Admin de la plateforme
create policy admins_self on public.platform_admins for select using (user_id = auth.uid());
create policy audit_admin on public.admin_audit_log for all using (app.is_platform_admin()) with check (app.is_platform_admin());
create policy payments_admin on public.subscription_payments for all using (app.is_platform_admin()) with check (app.is_platform_admin());
create policy payments_owner_read on public.subscription_payments for select using (app.is_owner(establishment_id));

-- Établissement : lecture publique des infos du menu, écriture par le patron
create policy est_public_read on public.establishments for select using (true);
create policy est_owner_insert on public.establishments for insert with check (owner_id = auth.uid());
create policy est_owner_update on public.establishments for update using (app.is_owner(id) or app.is_platform_admin());
create policy est_admin_delete on public.establishments for delete using (app.is_platform_admin());

create policy sub_member_read on public.subscriptions for select using (app.is_member(establishment_id));
create policy sub_admin_write on public.subscriptions for update using (app.is_platform_admin());

create policy theme_public_read on public.themes for select using (true);
create policy theme_owner_write on public.themes for update using (app.is_owner(establishment_id));

-- Équipe : géré par le patron ; le hash du PIN n'est jamais lu côté client (voir grants plus bas)
create policy staff_member_read on public.staff for select using (app.is_member(establishment_id));
create policy staff_owner_write on public.staff for all using (app.is_owner(establishment_id)) with check (app.is_owner(establishment_id));

-- Tables : gérées par le patron, lues par l'équipe (le jeton QR n'est pas exposé en anon)
create policy tables_member_read on public.dining_tables for select using (app.is_member(establishment_id));
create policy tables_owner_write on public.dining_tables for all using (app.is_owner(establishment_id)) with check (app.is_owner(establishment_id));

create policy tv_owner_all on public.tv_screens for all using (app.is_owner(establishment_id)) with check (app.is_owner(establishment_id));

-- Menu : lecture publique (clients), écriture par le patron ; l'équipe change la disponibilité
create policy sched_public_read on public.menu_schedules for select using (true);
create policy sched_owner_write on public.menu_schedules for all using (app.is_owner(establishment_id)) with check (app.is_owner(establishment_id));
create policy cat_public_read on public.categories for select using (active);
create policy cat_member_read on public.categories for select using (app.is_member(establishment_id));
create policy cat_owner_write on public.categories for all using (app.is_owner(establishment_id)) with check (app.is_owner(establishment_id));
create policy prod_public_read on public.products for select using (true);
create policy prod_owner_write on public.products for all using (app.is_owner(establishment_id)) with check (app.is_owner(establishment_id));
create policy prod_staff_availability on public.products for update using (app.staff_establishment() = establishment_id) with check (app.staff_establishment() = establishment_id);
create policy ps_public_read on public.product_schedules for select using (true);
create policy ps_owner_write on public.product_schedules for all
  using (exists (select 1 from public.products p where p.id = product_id and app.is_owner(p.establishment_id)))
  with check (exists (select 1 from public.products p where p.id = product_id and app.is_owner(p.establishment_id)));
create policy og_public_read on public.option_groups for select using (true);
create policy og_owner_write on public.option_groups for all using (app.is_owner(establishment_id)) with check (app.is_owner(establishment_id));
create policy opt_public_read on public.options for select using (true);
create policy opt_owner_write on public.options for all using (app.is_owner(establishment_id)) with check (app.is_owner(establishment_id));
create policy upsell_public_read on public.upsell_rules for select using (true);
create policy upsell_owner_write on public.upsell_rules for all using (app.is_owner(establishment_id)) with check (app.is_owner(establishment_id));

-- Clients : visibles par l'équipe (commande en cours) et le patron ; jamais en anon
create policy cust_member_read on public.customers for select using (app.is_member(establishment_id));
create policy cust_owner_write on public.customers for update using (app.is_owner(establishment_id));
create policy cust_owner_delete on public.customers for delete using (app.is_owner(establishment_id));

-- Commandes : créées par l'Edge Function (service_role) ; lues et mises à jour par l'équipe
create policy orders_member_read on public.orders for select using (app.is_member(establishment_id));
create policy orders_member_update on public.orders for update using (app.is_member(establishment_id)) with check (app.is_member(establishment_id));
create policy items_member_read on public.order_items for select using (app.is_member(establishment_id));
create policy items_member_update on public.order_items for update using (app.is_member(establishment_id)) with check (app.is_member(establishment_id));
create policy events_member_read on public.order_events for select using (app.is_member(establishment_id));
create policy msg_member_all on public.order_messages for all using (app.is_member(establishment_id)) with check (app.is_member(establishment_id));
create policy calls_member_all on public.table_calls for all using (app.is_member(establishment_id)) with check (app.is_member(establishment_id));
create policy reviews_member_read on public.reviews for select using (app.is_member(establishment_id));
create policy reviews_member_update on public.reviews for update using (app.is_member(establishment_id));
create policy visits_member_read on public.menu_visits for select using (app.is_member(establishment_id));
create policy push_member_all on public.push_subscriptions for all using (app.is_member(establishment_id)) with check (app.is_member(establishment_id));
-- order_counters : aucune règle → accessible seulement via app.next_daily_number (security definer)

-- ---------------------------------------------------------------------
-- Droits sur les colonnes sensibles
-- ---------------------------------------------------------------------
-- Le hash du PIN n'est jamais lisible par l'app : droits colonne par colonne
revoke select on public.staff from anon, authenticated;
grant select (id, establishment_id, display_name, role, active, failed_attempts, locked_until, created_at) on public.staff to authenticated;

-- ---------------------------------------------------------------------
-- Temps réel : tables diffusées à l'équipe (le client suit via Broadcast)
-- ---------------------------------------------------------------------
alter publication supabase_realtime add table public.orders, public.order_items, public.order_messages, public.table_calls, public.reviews;
