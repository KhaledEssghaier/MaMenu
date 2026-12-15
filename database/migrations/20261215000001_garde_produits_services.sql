-- =====================================================================
-- MaMenu — Migration 3 : la garde des produits accepte les microservices
-- À lancer APRÈS les migrations 1 et 2.
--
-- La migration 1 empêche un employé connecté directement à la base de
-- changer autre chose que « disponible » sur un produit. Cette garde lisait
-- le jeton Supabase (schéma auth), auquel les rôles des services n'ont pas
-- accès : toute modification d'un produit par menu-service échouait.
-- Désormais, quand c'est un microservice qui écrit (rôle svc_…), la garde
-- le laisse passer : c'est le service qui vérifie qui a le droit de faire quoi.
-- =====================================================================

create or replace function app.guard_product_update()
returns trigger language plpgsql as $$
begin
  -- Écriture par un microservice : contrôlée par le service lui-même
  if app.current_service() is not null then
    return new;
  end if;
  if app.is_owner(old.establishment_id) or app.is_platform_admin() or auth.uid() is null and app.staff_establishment() is null then
    return new;
  end if;
  if (to_jsonb(new) - 'available') is distinct from (to_jsonb(old) - 'available') then
    raise exception 'staff can only change availability' using errcode = '42501';
  end if;
  return new;
end;
$$;
