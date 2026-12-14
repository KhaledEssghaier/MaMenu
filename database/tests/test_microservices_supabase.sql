-- =====================================================================
-- MaMenu — Tests de la migration 2 (microservices), éditeur SQL de Supabase
-- À lancer APRÈS les migrations 1 et 2, sur le projet de TEST uniquement.
-- Le script se termine volontairement par une erreur qui affiche le résultat :
-- cette erreur annule tout, aucune donnée de test n'est gardée.
-- =====================================================================
create temp table _resultats (msg text, at timestamptz default clock_timestamp());
grant all on pg_temp._resultats to public;

-- Permet à l'éditeur SQL de « devenir » chaque service le temps du test (annulé à la fin)
grant svc_auth, svc_establishment, svc_menu, svc_order, svc_notification, svc_review, svc_billing to current_user;

-- Un café de test, créé par son patron
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000c1', 'patron@test');
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c1","role":"authenticated"}', false);
insert into public.establishments (id, owner_id, name, slug)
values ('10000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000c1', 'Café Test', 'cafe-test-ms');
insert into public.categories (id, establishment_id, name)
values ('20000000-0000-0000-0000-0000000000c1', '10000000-0000-0000-0000-0000000000c1', '{"fr":"Boissons"}');
insert into public.products (id, establishment_id, category_id, name, price)
values ('30000000-0000-0000-0000-0000000000c1', '10000000-0000-0000-0000-0000000000c1',
        '20000000-0000-0000-0000-0000000000c1', '{"fr":"Café crème"}', 3.500);
reset role;
select set_config('request.jwt.claims', '', false);

-- 1. Chaque service voit ses tables, et seulement elles
set role svc_menu;
do $$ begin
  if (select count(*) from public.products where id = '30000000-0000-0000-0000-0000000000c1') <> 1 then
    raise exception 'ECHEC : menu-service ne voit pas ses produits';
  end if;
  begin
    perform 1 from public.orders limit 1;
    raise exception 'ECHEC : menu-service lit les commandes';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.staff limit 1;
    raise exception 'ECHEC : menu-service lit l''équipe (et les PIN)';
  exception when insufficient_privilege then null;
  end;
  insert into pg_temp._resultats(msg) values ('OK 1 : menu-service lit ses produits, mais ni les commandes ni l''équipe');
end $$;
reset role;

set role svc_billing;
do $$ begin
  begin
    update public.products set price = 0;
    raise exception 'ECHEC : billing-service a changé un prix';
  exception when insufficient_privilege then null;
  end;
  if (select count(*) from public.subscriptions where establishment_id = '10000000-0000-0000-0000-0000000000c1') <> 1 then
    raise exception 'ECHEC : billing-service ne voit pas l''abonnement';
  end if;
  insert into pg_temp._resultats(msg) values ('OK 2 : billing-service gère les abonnements mais ne peut pas toucher aux prix');
end $$;
reset role;

-- 2. auth-service : employé, PIN haché par la base, vérification
set role svc_auth;
insert into public.staff (id, establishment_id, display_name, role, pin_hash)
values ('50000000-0000-0000-0000-0000000000c1', '10000000-0000-0000-0000-0000000000c1', 'Sami', 'waiter',
        extensions.crypt('1234', extensions.gen_salt('bf')));
do $$ begin
  if not app.verify_staff_pin('50000000-0000-0000-0000-0000000000c1', '1234') then raise exception 'ECHEC : bon PIN refusé'; end if;
  if app.verify_staff_pin('50000000-0000-0000-0000-0000000000c1', '9999') then raise exception 'ECHEC : mauvais PIN accepté'; end if;
  insert into pg_temp._resultats(msg) values ('OK 3 : auth-service crée un employé et vérifie son PIN');
end $$;

-- 3. Appareils liés et sessions de 12 heures
insert into public.staff_devices (id, establishment_id, label, token_hash)
values ('60000000-0000-0000-0000-0000000000c1', '10000000-0000-0000-0000-0000000000c1', 'Tablette comptoir', 'hash-appareil-test');
insert into public.staff_sessions (id, staff_id, establishment_id, device_id)
values ('70000000-0000-0000-0000-0000000000c1', '50000000-0000-0000-0000-0000000000c1',
        '10000000-0000-0000-0000-0000000000c1', '60000000-0000-0000-0000-0000000000c1');
do $$ begin
  if (select expires_at - created_at from public.staff_sessions where id = '70000000-0000-0000-0000-0000000000c1') <> interval '12 hours' then
    raise exception 'ECHEC : la session ne dure pas 12 heures';
  end if;
  if not app.staff_session_valid('70000000-0000-0000-0000-0000000000c1') then raise exception 'ECHEC : session neuve refusée'; end if;
  begin
    insert into public.staff_sessions (staff_id, establishment_id, expires_at)
    values ('50000000-0000-0000-0000-0000000000c1', '10000000-0000-0000-0000-0000000000c1', now() + interval '3 days');
    raise exception 'ECHEC : session de 3 jours acceptée';
  exception when check_violation then null;
  end;
  insert into pg_temp._resultats(msg) values ('OK 4 : une session dure 12 heures au maximum');
end $$;
do $$ begin
  update public.staff_devices set revoked_at = now() where id = '60000000-0000-0000-0000-0000000000c1';
  if app.staff_session_valid('70000000-0000-0000-0000-0000000000c1') then raise exception 'ECHEC : session valide sur un appareil retiré'; end if;
  update public.staff_devices set revoked_at = null where id = '60000000-0000-0000-0000-0000000000c1';
  if app.revoke_all_staff_sessions('10000000-0000-0000-0000-0000000000c1') <> 1 then raise exception 'ECHEC : déconnexion générale'; end if;
  if app.staff_session_valid('70000000-0000-0000-0000-0000000000c1') then raise exception 'ECHEC : session encore valide après déconnexion'; end if;
  insert into pg_temp._resultats(msg) values ('OK 5 : retirer un appareil ou « Déconnecter toute l''équipe » coupe les sessions');
end $$;
reset role;

-- 4. Le navigateur ne voit rien des appareils ni des sessions
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c1","role":"authenticated"}', false);
do $$ begin
  if exists (select 1 from public.staff_sessions) or exists (select 1 from public.staff_devices) then
    raise exception 'ECHEC : sessions ou appareils visibles depuis le navigateur';
  end if;
  insert into pg_temp._resultats(msg) values ('OK 6 : sessions et appareils invisibles depuis le navigateur');
end $$;
reset role;
select set_config('request.jwt.claims', '', false);

-- 5. order-service : numéro du jour
set role svc_order;
do $$ begin
  if app.next_daily_number('10000000-0000-0000-0000-0000000000c1', current_date) <> 1
     or app.next_daily_number('10000000-0000-0000-0000-0000000000c1', current_date) <> 2 then
    raise exception 'ECHEC : numéros du jour';
  end if;
  insert into pg_temp._resultats(msg) values ('OK 7 : order-service attribue les numéros du jour (1, 2…)');
end $$;

-- 6. Évènements entre services
insert into public.service_events (type, producer, establishment_id, payload)
values ('order.ready', 'order-service', '10000000-0000-0000-0000-0000000000c1', '{"order_number": 2}');
do $$ begin
  begin
    insert into public.service_events (type, producer) values ('review.negative', 'review-service');
    raise exception 'ECHEC : order-service publie au nom d''un autre service';
  exception when insufficient_privilege then null;
  end;
  insert into pg_temp._resultats(msg) values ('OK 8 : un service publie un évènement en son nom, jamais au nom d''un autre');
end $$;
reset role;

set role svc_notification;
do $$ declare last_id bigint; begin
  select id into last_id from public.service_events where type = 'order.ready' order by id desc limit 1;
  if last_id is null then raise exception 'ECHEC : notification-service ne reçoit pas « commande prête »'; end if;
  insert into public.service_event_cursors (consumer, last_event_id) values ('notification-service', last_id);
  begin
    insert into public.service_event_cursors (consumer, last_event_id) values ('order-service', 0);
    raise exception 'ECHEC : notification-service a modifié le curseur d''un autre service';
  exception when insufficient_privilege then null;
  end;
  insert into pg_temp._resultats(msg) values ('OK 9 : notification-service lit « commande prête » et note où il en est');
end $$;
reset role;

-- Résultat
do $$ declare n int; liste text; begin
  select count(*), string_agg(msg, E'\n' order by at) into n, liste from pg_temp._resultats;
  raise exception E'RÉSULTAT : % tests réussis sur 9\n%\n\n(Erreur volontaire pour tout annuler : aucune donnée de test n''est gardée.)', n, liste;
end $$;
