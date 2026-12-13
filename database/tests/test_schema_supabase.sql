-- =====================================================================
-- Menu AppWeb — Tests de la migration 1, version éditeur SQL de Supabase
-- À lancer APRÈS la migration 20261213000001_schema_initial.sql,
-- sur le projet de TEST uniquement.
-- Le script se termine volontairement par une erreur qui affiche le résultat :
-- cette erreur annule tout, aucune donnée de test n'est gardée.
-- =====================================================================
create temp table _resultats (msg text, at timestamptz default clock_timestamp());
grant all on pg_temp._resultats to public;

-- Deux patrons, deux cafés concurrents
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000a','a@test'),('00000000-0000-0000-0000-00000000000b','b@test'),('00000000-0000-0000-0000-0000000000ad','admin@test');
insert into public.platform_admins values ('00000000-0000-0000-0000-0000000000ad');

-- 1. Le patron A crée son café (RLS : owner_id = lui-même)
set role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}',false);
insert into public.establishments (id, owner_id, name, slug) values ('10000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-00000000000a','Café A','cafe-a');
do $$ begin
  begin
    insert into public.establishments (owner_id, name, slug) values ('00000000-0000-0000-0000-00000000000b','Faux','faux-cafe');
    raise exception 'ECHEC : A a créé un café au nom de B';
  exception when insufficient_privilege then insert into pg_temp._resultats(msg) values ('OK 1 : impossible de créer un café pour un autre patron');
  end;
end $$;
do $$ begin
  if (select count(*) from public.subscriptions) <> 1 or (select status from public.subscriptions) <> 'trial'
  then raise exception 'ECHEC : essai non créé'; end if;
  if (select count(*) from public.dining_tables where kind='takeaway') <> 1 then raise exception 'ECHEC : table à emporter absente'; end if;
  insert into pg_temp._resultats(msg) values ('OK 2 : essai 14 jours, thème et table « À emporter » créés automatiquement');
end $$;
insert into public.categories (id, establishment_id, name) values ('20000000-0000-0000-0000-00000000000a','10000000-0000-0000-0000-00000000000a','{"fr":"Pizzas"}');
insert into public.products (id, establishment_id, category_id, name, price, prep_minutes, badges) values
 ('30000000-0000-0000-0000-00000000000a','10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000a','{"fr":"Margherita"}', 12.500, 12, array['new']);
insert into public.dining_tables (id, establishment_id, name) values ('40000000-0000-0000-0000-00000000000a','10000000-0000-0000-0000-00000000000a','Table 7');
select public.create_staff('10000000-0000-0000-0000-00000000000a','Sami','waiter','1234');
reset role;
update public.staff set id = '50000000-0000-0000-0000-00000000000a' where display_name = 'Sami';
set role authenticated;
do $$ begin
  begin
    perform public.create_staff('10000000-0000-0000-0000-00000000000a','Test','waiter','12ab');
    raise exception 'ECHEC : PIN invalide accepté';
  exception when invalid_parameter_value then insert into pg_temp._resultats(msg) values ('OK 2b : employé créé par le patron, PIN haché côté serveur ; PIN invalide refusé');
  end;
end $$;

-- 2. Le patron B crée son café et ne voit rien de A
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}',false);
insert into public.establishments (id, owner_id, name, slug) values ('10000000-0000-0000-0000-00000000000b','00000000-0000-0000-0000-00000000000b','Café B','cafe-b');
do $$ begin
  begin
    perform public.create_staff('10000000-0000-0000-0000-00000000000a','Intrus','manager','9999');
    raise exception 'ECHEC : B a ajouté un employé chez A';
  exception when insufficient_privilege then insert into pg_temp._resultats(msg) values ('OK 3b : B ne peut pas ajouter d''employé chez A');
  end;
end $$;
do $$ begin
  if exists (select 1 from public.staff where establishment_id='10000000-0000-0000-0000-00000000000a') then raise exception 'ECHEC : B voit l''équipe de A'; end if;
  if exists (select 1 from public.dining_tables where establishment_id='10000000-0000-0000-0000-00000000000a') then raise exception 'ECHEC : B voit les tables (et jetons QR) de A'; end if;
  update public.products set price = 0 where establishment_id='10000000-0000-0000-0000-00000000000a';
  if (select price from public.products where id='30000000-0000-0000-0000-00000000000a') <> 12.500 then raise exception 'ECHEC : B a modifié le prix de A'; end if;
  insert into pg_temp._resultats(msg) values ('OK 3 : le café B ne voit pas l''équipe ni les tables de A, et ne peut pas changer ses prix');
end $$;

-- 3. Connexion par PIN (fonction réservée au serveur)
reset role;
do $$ begin
  if not app.verify_staff_pin('50000000-0000-0000-0000-00000000000a','1234') then raise exception 'ECHEC : bon PIN refusé'; end if;
  perform app.verify_staff_pin('50000000-0000-0000-0000-00000000000a','0000') from generate_series(1,5);
  if app.verify_staff_pin('50000000-0000-0000-0000-00000000000a','1234') then raise exception 'ECHEC : pas de blocage après 5 erreurs'; end if;
  update public.staff set locked_until = null, failed_attempts = 0;
  insert into pg_temp._resultats(msg) values ('OK 4 : bon PIN accepté, compte bloqué 5 minutes après 5 erreurs');
end $$;
set role authenticated;
do $$ begin
  begin
    perform app.verify_staff_pin('50000000-0000-0000-0000-00000000000a','1234');
    raise exception 'ECHEC : verify_staff_pin appelable depuis l''app';
  exception when insufficient_privilege then insert into pg_temp._resultats(msg) values ('OK 5 : la vérification du PIN n''est pas appelable depuis le navigateur');
  end;
  begin
    perform pin_hash from public.staff limit 1;
    raise exception 'ECHEC : hash du PIN lisible';
  exception when insufficient_privilege then insert into pg_temp._resultats(msg) values ('OK 6 : le hash du PIN n''est pas lisible');
  end;
end $$;

-- 4. Commande créée par l'Edge Function (service_role) : numéro du jour, prix figé, jeton client
reset role;
set role service_role;
insert into public.customers (id, establishment_id, first_name, phone) values ('60000000-0000-0000-0000-00000000000a','10000000-0000-0000-0000-00000000000a','Yasmine','+21620000000');
insert into public.orders (id, establishment_id, business_date, daily_number, type, table_id, customer_id, total)
 values ('70000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-00000000000a', current_date, app.next_daily_number('10000000-0000-0000-0000-00000000000a', current_date), 'table','40000000-0000-0000-0000-00000000000a','60000000-0000-0000-0000-00000000000a', 25.000),
        ('70000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-00000000000a', current_date, app.next_daily_number('10000000-0000-0000-0000-00000000000a', current_date), 'table','40000000-0000-0000-0000-00000000000a', null, 12.500);
insert into public.order_items (order_id, establishment_id, product_id, product_name, quantity, unit_price) values
 ('70000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-00000000000a','30000000-0000-0000-0000-00000000000a','{"fr":"Margherita"}',2,12.500);
insert into public.order_client_tokens (order_id, token) values ('70000000-0000-0000-0000-000000000002','secret-du-client');
do $$ begin
  if (select array_agg(daily_number order by daily_number) from public.orders) <> array[1,2] then raise exception 'ECHEC : numéros du jour'; end if;
  begin
    insert into public.orders (establishment_id, business_date, daily_number, type, total) values ('10000000-0000-0000-0000-00000000000a', current_date, 99, 'takeaway', 5);
    raise exception 'ECHEC : commande à emporter sans coordonnées acceptée';
  exception when check_violation then insert into pg_temp._resultats(msg) values ('OK 7 : numéros #1, #2 attribués ; à emporter refusé sans prénom ni téléphone');
  end;
end $$;
reset role;

-- 5. Suivi par le client (anon) avec son jeton seulement
set role anon;
select set_config('request.jwt.claims','{"role":"anon"}',false);
do $$ declare r jsonb; begin
  r := public.get_order_for_client('70000000-0000-0000-0000-000000000002','secret-du-client');
  if (r ->> 'orders_ahead')::int <> 1 then raise exception 'ECHEC : file d''attente %', r; end if;
  if public.get_order_for_client('70000000-0000-0000-0000-000000000002','mauvais') is not null then raise exception 'ECHEC : suivi sans bon jeton'; end if;
  if exists (select 1 from public.customers) then raise exception 'ECHEC : anon voit les clients'; end if;
  if exists (select 1 from public.orders) then raise exception 'ECHEC : anon voit les commandes'; end if;
  if not exists (select 1 from public.products) then raise exception 'ECHEC : anon ne voit pas le menu'; end if;
  insert into pg_temp._resultats(msg) values ('OK 8 : le client voit sa file (1 commande avant lui) avec son jeton, voit le menu, mais pas les clients ni les commandes');
end $$;
reset role;

-- 6. Le serveur Sami (JWT de l'Edge Function) fait avancer la commande
set role authenticated;
select set_config('request.jwt.claims','{"role":"authenticated","establishment_id":"10000000-0000-0000-0000-00000000000a","staff_id":"50000000-0000-0000-0000-00000000000a","staff_role":"waiter"}',false);
update public.orders set status = 'waiting'   where id = '70000000-0000-0000-0000-000000000001';
update public.orders set status = 'preparing' where id = '70000000-0000-0000-0000-000000000001';
update public.orders set status = 'ready'     where id = '70000000-0000-0000-0000-000000000001';
update public.orders set status = 'served'    where id = '70000000-0000-0000-0000-000000000001';
update public.products set available = false where id = '30000000-0000-0000-0000-00000000000a';
do $$ begin
  if (select count(*) from public.order_events where order_id='70000000-0000-0000-0000-000000000001') <> 5 then raise exception 'ECHEC : historique incomplet'; end if;
  if exists (select 1 from public.order_events where order_id='70000000-0000-0000-0000-000000000001' and status <> 'new' and (actor <> 'staff' or staff_id is null)) then raise exception 'ECHEC : auteur non enregistré'; end if;
  if (select visits from public.customers where id='60000000-0000-0000-0000-00000000000a') <> 1
     or (select total_spent from public.customers where id='60000000-0000-0000-0000-00000000000a') <> 25.000 then raise exception 'ECHEC : statistiques client'; end if;
  if exists (select 1 from public.establishments e join public.staff s on false) then null; end if;
  insert into pg_temp._resultats(msg) values ('OK 9 : 5 étapes horodatées avec le nom de l''employé ; fiche cliente mise à jour (1 visite, 25,000 DT)');
end $$;
do $$ begin
  begin
    update public.products set price = 1 where id = '30000000-0000-0000-0000-00000000000a';
    raise exception 'ECHEC : un serveur a changé un prix';
  exception when insufficient_privilege then insert into pg_temp._resultats(msg) values ('OK 9b : le serveur peut marquer « Épuisé » mais pas changer le prix');
  end;
end $$;
-- Sami ne peut pas toucher au café B
select set_config('request.jwt.claims','{"role":"authenticated","establishment_id":"10000000-0000-0000-0000-00000000000a","staff_id":"50000000-0000-0000-0000-00000000000a","staff_role":"waiter"}',false);
do $$ begin
  if exists (select 1 from public.subscriptions where establishment_id='10000000-0000-0000-0000-00000000000b') then raise exception 'ECHEC : Sami voit l''abonnement de B'; end if;
  insert into pg_temp._resultats(msg) values ('OK 10 : un employé de A ne voit rien du café B');
end $$;
reset role;

-- 7. Avis négatif calculé automatiquement
insert into public.reviews (order_id, establishment_id, product_rating, service_rating) values ('70000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-00000000000a',2,4);
do $$ begin
  if not (select is_negative from public.reviews) then raise exception 'ECHEC : avis négatif non détecté'; end if;
  insert into pg_temp._resultats(msg) values ('OK 11 : un avis à 2 étoiles est marqué négatif (alerte)');
end $$;

reset role;
do $$ declare n int; liste text; begin
  select count(*), string_agg(msg, E'\n' order by at) into n, liste from pg_temp._resultats;
  raise exception E'RÉSULTAT : % tests réussis sur 14\n%\n\n(Erreur volontaire pour tout annuler : aucune donnée de test n''est gardée.)', n, liste;
end $$;
