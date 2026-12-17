import {
  createOwnershipChecker,
  createServiceClient,
  getService,
  HttpError,
  parseInput,
  requireUser,
  STATIONS,
  UUID_PATTERN,
  type Database,
  type OwnershipChecker,
  type ServiceContext,
} from "@mamenu/backend-shared";
import express, { Router, type NextFunction, type Request, type Response } from "express";
import { z } from "zod";
import { DEMO_MENU } from "../demo-menu.js";
import { createSupabasePhotoStore, detectImageType, detectPhotoType, isValidStorageUrl, PHOTO_MAX_BYTES, type PhotoStore } from "../photos.js";

/** Nom traduit : le français est obligatoire, l'arabe et l'anglais facultatifs. */
const localized = (max: number) =>
  z.object({
    fr: z.string().trim().min(1).max(max),
    ar: z.string().trim().max(max).optional(),
    en: z.string().trim().max(max).optional(),
  });
/** Retire les traductions vides (repli sur le français à l'affichage). */
const clean = (value: Record<string, string | undefined>) =>
  Object.fromEntries(Object.entries(value).filter(([, v]) => typeof v === "string" && v.trim() !== ""));

const uuid = z.string().regex(UUID_PATTERN);
/** Prix en dinars : 0 à 9999,999 avec 3 décimales au plus (millimes). */
const price = z
  .number()
  .min(0)
  .max(9999.999)
  .refine((n) => Math.abs(n * 1000 - Math.round(n * 1000)) < 1e-6, "3 décimales au plus");
export const BADGES = ["dish_of_day", "new", "spicy", "vegetarian"] as const;

const optionGroupInput = z.object({
  name: localized(40),
  minSelect: z.number().int().min(0).max(20).default(0),
  maxSelect: z.number().int().min(1).max(20).default(1),
  options: z
    .array(z.object({ name: localized(40), priceDelta: z.number().min(-999).max(999).default(0) }))
    .min(1)
    .max(30),
});

const productInput = z.object({
  categoryId: uuid,
  name: localized(80),
  description: z
    .object({
      fr: z.string().trim().max(300).optional(),
      ar: z.string().trim().max(300).optional(),
      en: z.string().trim().max(300).optional(),
    })
    .optional(),
  price,
  prepMinutes: z.number().int().min(0).max(240).optional(),
  station: z.enum(STATIONS).optional(),
  badges: z.array(z.enum(BADGES)).max(4).optional(),
  available: z.boolean().optional(),
});

type Handler = (req: Request, res: Response) => Promise<void>;
const handle = (fn: Handler) => (req: Request, res: Response, next: NextFunction) => {
  fn(req, res).catch(next);
};

/** Les montants arrivent de Postgres en texte (numeric) : on renvoie des nombres. */
const money = (value: string | number) => Number(value);

export interface MenuDependencies {
  db: Database | null;
  checkOwnership: OwnershipChecker;
  /** null tant que SUPABASE_URL et SUPABASE_SECRET_KEY ne sont pas configurées */
  photos?: PhotoStore | null;
}

export function createRouter({ db, internalToken, env, logger }: ServiceContext): Router {
  const establishments = createServiceClient({
    baseUrl: env.ESTABLISHMENT_SERVICE_URL ?? "http://localhost:4002",
    internalToken,
  });
  let photos: PhotoStore | null = null;
  const storageUrl = env.SUPABASE_URL?.trim();
  if (storageUrl && !isValidStorageUrl(storageUrl)) {
    logger.error("SUPABASE_URL invalide : attendu https://<ref>.supabase.co (pas l'adresse postgresql://). Photos désactivées.");
  } else if (storageUrl && env.SUPABASE_SECRET_KEY?.trim()) {
    photos = createSupabasePhotoStore({ supabaseUrl: storageUrl, secretKey: env.SUPABASE_SECRET_KEY });
  } else {
    logger.warn("SUPABASE_URL ou SUPABASE_SECRET_KEY absente : envoi de photos désactivé.");
  }
  return createMenuRouter({ db, checkOwnership: createOwnershipChecker(establishments), photos });
}

export function createMenuRouter({ db, checkOwnership, photos = null }: MenuDependencies): Router {
  const router = Router();
  const service = getService("menu-service");

  router.get("/", (_req, res) => {
    res.json({ service: service.name, description: service.description, step: service.step });
  });

  const database = (): Database => {
    if (!db) throw new HttpError(503, "database_unavailable", "Base de données non configurée");
    return db;
  };
  const ownerOf = (req: Request, establishmentId: string) => checkOwnership(establishmentId, req.user!.sub);

  /** Café auquel appartient une ligne (catégorie ou produit), ou 404. */
  async function establishmentOf(table: "categories" | "products", id: string): Promise<string> {
    const { rows } = await database().query<{ establishment_id: string }>(
      `select establishment_id from public.${table} where id = $1`,
      [id],
    );
    if (!rows[0]) throw new HttpError(404, "not_found", "Introuvable");
    return rows[0].establishment_id;
  }

  async function nextSort(client: Database, table: string, column: string, value: string) {
    const { rows } = await client.query<{ n: number }>(
      `select coalesce(max(sort), -1) + 1 as n from public.${table} where ${column} = $1`,
      [value],
    );
    return rows[0].n;
  }

  // -------------------------------------------------------------------
  // Lecture du menu complet pour l'éditeur du patron
  // -------------------------------------------------------------------
  router.get(
    "/pro",
    requireUser("owner"),
    handle(async (req, res) => {
      const { establishmentId } = parseInput(z.object({ establishmentId: uuid }), req.query);
      await ownerOf(req, establishmentId);
      res.json({ categories: await loadMenu(database(), establishmentId, { includeInactive: true }) });
    }),
  );

  // -------------------------------------------------------------------
  // Menu public, lu par les clients (sans connexion) : catégories visibles,
  // produits avec photo et options ; « Nouveau » disparaît après 30 jours.
  // -------------------------------------------------------------------
  router.get(
    "/public/:establishmentId",
    handle(async (req, res) => {
      const establishmentId = parseInput(uuid, req.params.establishmentId);
      res.set("cache-control", "public, max-age=30").json({
        categories: publicMenu(await loadMenu(database(), establishmentId, { includeInactive: false })),
      });
    }),
  );

  // -------------------------------------------------------------------
  // Catégories
  // -------------------------------------------------------------------
  router.post(
    "/categories",
    requireUser("owner"),
    handle(async (req, res) => {
      const body = parseInput(z.object({ establishmentId: uuid, name: localized(60) }), req.body);
      await ownerOf(req, body.establishmentId);
      const sort = await nextSort(database(), "categories", "establishment_id", body.establishmentId);
      const { rows } = await database().query(
        `insert into public.categories (establishment_id, name, sort) values ($1, $2, $3)
         returning id, name, sort, active`,
        [body.establishmentId, clean(body.name), sort],
      );
      res.status(201).json({ ...rows[0], products: [] });
    }),
  );

  router.patch(
    "/categories/:id",
    requireUser("owner"),
    handle(async (req, res) => {
      const id = parseInput(uuid, req.params.id);
      const body = parseInput(z.object({ name: localized(60).optional(), active: z.boolean().optional() }), req.body);
      await ownerOf(req, await establishmentOf("categories", id));
      await database().query(
        `update public.categories set name = coalesce($2::jsonb, name), active = coalesce($3::boolean, active) where id = $1`,
        [id, body.name ? clean(body.name) : null, body.active ?? null],
      );
      res.status(204).end();
    }),
  );

  router.delete(
    "/categories/:id",
    requireUser("owner"),
    handle(async (req, res) => {
      const id = parseInput(uuid, req.params.id);
      await ownerOf(req, await establishmentOf("categories", id));
      // Les produits de la catégorie sont supprimés avec elle (cascade)
      await database().query("delete from public.categories where id = $1", [id]);
      res.status(204).end();
    }),
  );

  router.put(
    "/categories/order",
    requireUser("owner"),
    handle(async (req, res) => {
      const body = parseInput(z.object({ establishmentId: uuid, ids: z.array(uuid).max(200) }), req.body);
      await ownerOf(req, body.establishmentId);
      await database().query(
        `update public.categories c set sort = o.pos
           from unnest($2::uuid[]) with ordinality as o(id, pos)
          where c.id = o.id and c.establishment_id = $1`,
        [body.establishmentId, body.ids],
      );
      res.status(204).end();
    }),
  );

  // -------------------------------------------------------------------
  // Produits
  // -------------------------------------------------------------------
  /** Vérifie qu'une catégorie appartient bien au café (on ne range pas un produit chez un autre). */
  async function categoryIn(establishmentId: string, categoryId: string) {
    const { rows } = await database().query("select 1 from public.categories where id = $1 and establishment_id = $2", [
      categoryId,
      establishmentId,
    ]);
    if (!rows[0]) throw new HttpError(404, "not_found", "Catégorie introuvable");
  }

  router.post(
    "/products",
    requireUser("owner"),
    handle(async (req, res) => {
      const body = parseInput(productInput.extend({ establishmentId: uuid }), req.body);
      await ownerOf(req, body.establishmentId);
      await categoryIn(body.establishmentId, body.categoryId);
      const sort = await nextSort(database(), "products", "category_id", body.categoryId);
      const { rows } = await database().query<{ id: string }>(
        `insert into public.products
           (establishment_id, category_id, name, description, price, prep_minutes, station, badges, available, sort,
            new_until)
         values ($1, $2, $3, $4, $5, coalesce($6::smallint, 5), coalesce($7::app.station, 'kitchen'),
                 coalesce($8::text[], '{}'), coalesce($9::boolean, true), $10,
                 case when 'new' = any(coalesce($8::text[], '{}')) then current_date + 30 end)
         returning id`,
        [
          body.establishmentId,
          body.categoryId,
          clean(body.name),
          clean(body.description ?? { fr: "" }),
          body.price,
          body.prepMinutes ?? null,
          body.station ?? null,
          body.badges ?? null,
          body.available ?? null,
          sort,
        ],
      );
      res.status(201).json({ id: rows[0].id });
    }),
  );

  router.patch(
    "/products/:id",
    requireUser("owner"),
    handle(async (req, res) => {
      const id = parseInput(uuid, req.params.id);
      const body = parseInput(productInput.partial(), req.body);
      const establishmentId = await establishmentOf("products", id);
      await ownerOf(req, establishmentId);
      if (body.categoryId) await categoryIn(establishmentId, body.categoryId);
      await database().query(
        `update public.products set
            category_id  = coalesce($2::uuid, category_id),
            name         = coalesce($3::jsonb, name),
            description  = coalesce($4::jsonb, description),
            price        = coalesce($5::numeric, price),
            prep_minutes = coalesce($6::smallint, prep_minutes),
            station      = coalesce($7::app.station, station),
            badges       = coalesce($8::text[], badges),
            available    = coalesce($9::boolean, available),
            new_until    = case when $8::text[] is null then new_until
                                when 'new' = any($8::text[]) then coalesce(new_until, current_date + 30)
                                else null end
          where id = $1`,
        [
          id,
          body.categoryId ?? null,
          body.name ? clean(body.name) : null,
          body.description ? clean({ fr: "", ...body.description }) : null,
          body.price ?? null,
          body.prepMinutes ?? null,
          body.station ?? null,
          body.badges ?? null,
          body.available ?? null,
        ],
      );
      res.status(204).end();
    }),
  );

  /** « Épuisé » / « Disponible » : le patron, ou un employé du même café. */
  router.patch(
    "/products/:id/availability",
    requireUser("owner", "staff"),
    handle(async (req, res) => {
      const id = parseInput(uuid, req.params.id);
      const { available } = parseInput(z.object({ available: z.boolean() }), req.body);
      const establishmentId = await establishmentOf("products", id);
      const user = req.user!;
      if (user.kind === "staff") {
        if (user.est !== establishmentId) throw new HttpError(404, "not_found", "Introuvable");
      } else {
        await ownerOf(req, establishmentId);
      }
      await database().query("update public.products set available = $2 where id = $1", [id, available]);
      res.status(204).end();
    }),
  );

  router.delete(
    "/products/:id",
    requireUser("owner"),
    handle(async (req, res) => {
      const id = parseInput(uuid, req.params.id);
      await ownerOf(req, await establishmentOf("products", id));
      const { rows } = await database().query<{ photo_url: string | null }>(
        "delete from public.products where id = $1 returning photo_url",
        [id],
      );
      if (rows[0]?.photo_url && photos) await photos.removeByUrl(rows[0].photo_url).catch(() => undefined);
      res.status(204).end();
    }),
  );

  // -------------------------------------------------------------------
  // Photo d'un produit (déjà réduite et compressée par le navigateur)
  // -------------------------------------------------------------------
  const photoStore = (): PhotoStore => {
    if (!photos) throw new HttpError(503, "photos_unavailable", "Le stockage des photos n'est pas configuré");
    return photos;
  };

  router.put(
    "/products/:id/photo",
    requireUser("owner"),
    express.raw({ type: () => true, limit: PHOTO_MAX_BYTES }),
    handle(async (req, res) => {
      const id = parseInput(uuid, req.params.id);
      const establishmentId = await establishmentOf("products", id);
      await ownerOf(req, establishmentId);
      const bytes = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      const type = detectPhotoType(bytes);
      if (!type) throw new HttpError(400, "invalid_photo", "Envoyez une photo WebP ou JPEG");
      const ext = type === "image/webp" ? "webp" : "jpg";
      // Nom unique à chaque envoi : la nouvelle photo s'affiche tout de suite malgré les caches
      const path = `${establishmentId}/${id}-${Date.now().toString(36)}.${ext}`;
      const url = await photoStore().put(path, bytes, type);
      const { rows } = await database().query<{ old: string | null }>(
        `update public.products p set photo_url = $2
           from (select photo_url as old from public.products where id = $1) o
          where p.id = $1 returning o.old`,
        [id, url],
      );
      if (rows[0]?.old) await photoStore().removeByUrl(rows[0].old).catch(() => undefined);
      res.json({ photoUrl: url });
    }),
  );

  // Logo et photo de couverture du café (l'adresse est ensuite enregistrée par establishment-service)
  router.put(
    "/media/:establishmentId/:kind",
    requireUser("owner"),
    express.raw({ type: () => true, limit: PHOTO_MAX_BYTES }),
    handle(async (req, res) => {
      const establishmentId = parseInput(uuid, req.params.establishmentId);
      const kind = parseInput(z.enum(["logo", "cover"]), req.params.kind);
      await ownerOf(req, establishmentId);
      const bytes = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      const type = detectImageType(bytes);
      if (!type) throw new HttpError(400, "invalid_photo", "Envoyez une image WebP, JPEG ou PNG");
      const ext = type === "image/webp" ? "webp" : type === "image/png" ? "png" : "jpg";
      const folder = `${establishmentId}/brand`;
      const path = `${folder}/${kind}-${Date.now().toString(36)}.${ext}`;
      const url = await photoStore().put(path, bytes, type);
      // Les anciens fichiers de ce type sont retirés (la page publique n'en a plus besoin)
      await photoStore()
        .removeOthers(folder, `${kind}-`, path)
        .catch(() => undefined);
      res.json({ url });
    }),
  );

  router.delete(
    "/products/:id/photo",
    requireUser("owner"),
    handle(async (req, res) => {
      const id = parseInput(uuid, req.params.id);
      await ownerOf(req, await establishmentOf("products", id));
      const { rows } = await database().query<{ old: string | null }>(
        `update public.products p set photo_url = null
           from (select photo_url as old from public.products where id = $1) o
          where p.id = $1 returning o.old`,
        [id],
      );
      if (rows[0]?.old && photos) await photos.removeByUrl(rows[0].old).catch(() => undefined);
      res.status(204).end();
    }),
  );

  router.put(
    "/products/order",
    requireUser("owner"),
    handle(async (req, res) => {
      const body = parseInput(z.object({ categoryId: uuid, ids: z.array(uuid).max(500) }), req.body);
      const establishmentId = await establishmentOf("categories", body.categoryId);
      await ownerOf(req, establishmentId);
      await database().query(
        `update public.products p set sort = o.pos
           from unnest($2::uuid[]) with ordinality as o(id, pos)
          where p.id = o.id and p.category_id = $1`,
        [body.categoryId, body.ids],
      );
      res.status(204).end();
    }),
  );

  /** Remplace toutes les options d'un produit (Taille, Suppléments…) en une fois. */
  router.put(
    "/products/:id/options",
    requireUser("owner"),
    handle(async (req, res) => {
      const id = parseInput(uuid, req.params.id);
      const body = parseInput(z.object({ groups: z.array(optionGroupInput).max(10) }), req.body);
      for (const group of body.groups) {
        if (group.minSelect > group.maxSelect || group.maxSelect > group.options.length) {
          throw new HttpError(400, "invalid_input", "Champ invalide : nombre de choix");
        }
      }
      const establishmentId = await establishmentOf("products", id);
      await ownerOf(req, establishmentId);
      await database().transaction(async (client) => {
        await client.query("delete from public.option_groups where product_id = $1", [id]);
        for (const [g, group] of body.groups.entries()) {
          const { rows } = await client.query<{ id: string }>(
            `insert into public.option_groups (establishment_id, product_id, name, min_select, max_select, sort)
             values ($1, $2, $3, $4, $5, $6) returning id`,
            [establishmentId, id, clean(group.name), group.minSelect, group.maxSelect, g],
          );
          for (const [o, option] of group.options.entries()) {
            await client.query(
              `insert into public.options (establishment_id, group_id, name, price_delta, sort)
               values ($1, $2, $3, $4, $5)`,
              [establishmentId, rows[0].id, clean(option.name), option.priceDelta, o],
            );
          }
        }
      });
      res.status(204).end();
    }),
  );

  // -------------------------------------------------------------------
  // Menu de démonstration (café vide uniquement)
  // -------------------------------------------------------------------
  router.post(
    "/demo",
    requireUser("owner"),
    handle(async (req, res) => {
      const { establishmentId } = parseInput(z.object({ establishmentId: uuid }), req.body);
      await ownerOf(req, establishmentId);
      const created = await database().transaction(async (client) => {
        const existing = await client.query("select 1 from public.categories where establishment_id = $1 limit 1", [
          establishmentId,
        ]);
        if (existing.rows[0]) throw new HttpError(409, "menu_not_empty", "Le menu contient déjà des catégories");
        let products = 0;
        for (const [c, category] of DEMO_MENU.entries()) {
          const cat = await client.query<{ id: string }>(
            "insert into public.categories (establishment_id, name, sort) values ($1, $2, $3) returning id",
            [establishmentId, category.name, c],
          );
          for (const [p, product] of category.products.entries()) {
            const prod = await client.query<{ id: string }>(
              `insert into public.products
                 (establishment_id, category_id, name, description, price, prep_minutes, station, badges, sort, new_until)
               values ($1, $2, $3, $4, $5, $6, $7::app.station, $8, $9,
                       case when 'new' = any($8::text[]) then current_date + 30 end)
               returning id`,
              [
                establishmentId,
                cat.rows[0].id,
                product.name,
                product.description ?? {},
                product.price,
                product.prepMinutes,
                product.station,
                product.badges ?? [],
                p,
              ],
            );
            products++;
            for (const [g, group] of (product.options ?? []).entries()) {
              const grp = await client.query<{ id: string }>(
                `insert into public.option_groups (establishment_id, product_id, name, min_select, max_select, sort)
                 values ($1, $2, $3, $4, $5, $6) returning id`,
                [establishmentId, prod.rows[0].id, group.name, group.minSelect, group.maxSelect, g],
              );
              for (const [o, option] of group.options.entries()) {
                await client.query(
                  `insert into public.options (establishment_id, group_id, name, price_delta, sort)
                   values ($1, $2, $3, $4, $5)`,
                  [establishmentId, grp.rows[0].id, option.name, option.priceDelta, o],
                );
              }
            }
          }
        }
        return { categories: DEMO_MENU.length, products };
      });
      res.status(201).json(created);
    }),
  );

  return router;
}

type Localized = Record<string, string>;
export interface MenuCategory {
  id: string;
  name: Localized;
  sort: number;
  active: boolean;
  products: MenuProduct[];
}
export interface MenuProduct {
  id: string;
  categoryId: string;
  name: Localized;
  description: Localized;
  photoUrl: string | null;
  price: number;
  available: boolean;
  prepMinutes: number;
  station: string;
  badges: string[];
  newUntil: string | null;
  sort: number;
  optionGroups: {
    id: string;
    name: Localized;
    minSelect: number;
    maxSelect: number;
    options: { id: string; name: Localized; priceDelta: number }[];
  }[];
}

/** Le menu d'un café, rangé : catégories → produits → options. */
export async function loadMenu(
  db: Database,
  establishmentId: string,
  { includeInactive }: { includeInactive: boolean },
): Promise<MenuCategory[]> {
  const [cats, prods, groups, opts] = await Promise.all([
    db.query(
      `select id, name, sort, active from public.categories
        where establishment_id = $1 ${includeInactive ? "" : "and active"} order by sort, id`,
      [establishmentId],
    ),
    db.query(
      `select id, category_id, name, description, photo_url, price, available, prep_minutes, station, badges,
              to_char(new_until, 'YYYY-MM-DD') as new_until, sort
         from public.products where establishment_id = $1 order by sort, id`,
      [establishmentId],
    ),
    db.query(
      `select id, product_id, name, min_select, max_select from public.option_groups
        where establishment_id = $1 order by sort, id`,
      [establishmentId],
    ),
    db.query(
      `select id, group_id, name, price_delta from public.options where establishment_id = $1 order by sort, id`,
      [establishmentId],
    ),
  ]);

  const optionsByGroup = new Map<string, MenuProduct["optionGroups"][number]["options"]>();
  for (const o of opts.rows) {
    const list = optionsByGroup.get(o.group_id) ?? [];
    list.push({ id: o.id, name: o.name, priceDelta: money(o.price_delta) });
    optionsByGroup.set(o.group_id, list);
  }
  const groupsByProduct = new Map<string, MenuProduct["optionGroups"]>();
  for (const g of groups.rows) {
    const list = groupsByProduct.get(g.product_id) ?? [];
    list.push({
      id: g.id,
      name: g.name,
      minSelect: g.min_select,
      maxSelect: g.max_select,
      options: optionsByGroup.get(g.id) ?? [],
    });
    groupsByProduct.set(g.product_id, list);
  }
  const productsByCategory = new Map<string, MenuProduct[]>();
  for (const p of prods.rows) {
    const list = productsByCategory.get(p.category_id) ?? [];
    list.push({
      id: p.id,
      categoryId: p.category_id,
      name: p.name,
      description: p.description,
      photoUrl: p.photo_url,
      price: money(p.price),
      available: p.available,
      prepMinutes: p.prep_minutes,
      station: p.station,
      badges: p.badges,
      newUntil: p.new_until,
      sort: p.sort,
      optionGroups: groupsByProduct.get(p.id) ?? [],
    });
    productsByCategory.set(p.category_id, list);
  }
  return cats.rows.map((c) => ({
    id: c.id,
    name: c.name,
    sort: c.sort,
    active: c.active,
    products: productsByCategory.get(c.id) ?? [],
  }));
}

/** Ce que voit le client : rien d'interne (poste, ordre), pas de catégorie vide. */
export function publicMenu(categories: MenuCategory[], today = new Date().toISOString().slice(0, 10)) {
  return categories
    .filter((c) => c.products.length > 0)
    .map((c) => ({
      id: c.id,
      name: c.name,
      products: c.products.map((p) => ({
        id: p.id,
        name: p.name,
        description: p.description,
        photoUrl: p.photoUrl,
        price: p.price,
        available: p.available,
        prepMinutes: p.prepMinutes,
        badges: p.badges.filter((b) => b !== "new" || !p.newUntil || p.newUntil >= today),
        optionGroups: p.optionGroups,
      })),
    }));
}
