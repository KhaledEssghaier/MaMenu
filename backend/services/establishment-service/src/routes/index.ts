import {
  getService,
  HttpError,
  parseInput,
  requireUser,
  UUID_PATTERN,
  type Database,
  type ServiceContext,
} from "@mamenu/backend-shared";
import { Router, type NextFunction, type Request, type Response } from "express";
import { z } from "zod";
import { BRANDING_SELECT, createBrandingRouter, toBranding, type BrandingRow } from "./branding.js";
import { createTablesRouter } from "./tables.js";

/** « Café de la Plage » → « cafe-de-la-plage » (adresse du menu : /m/cafe-de-la-plage) */
export function slugify(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

type Handler = (req: Request, res: Response) => Promise<void>;
const handle = (fn: Handler) => (req: Request, res: Response, next: NextFunction) => {
  fn(req, res).catch(next);
};

/**
 * Cafés et restaurants. Pour l'instant : un patron crée et liste ses cafés,
 * et les autres services demandent qui est le patron d'un café.
 */
export function createRouter({ db, env }: ServiceContext): Router {
  const router = Router();

  router.get("/", (_req, res) => {
    const service = getService("establishment-service");
    res.json({ service: service.name, description: service.description, step: service.step });
  });

  const database = (): Database => {
    if (!db) throw new HttpError(503, "database_unavailable", "Base de données non configurée");
    return db;
  };

  router.post(
    "/",
    requireUser("owner"),
    handle(async (req, res) => {
      const body = parseInput(
        z.object({
          name: z.string().trim().min(2).max(80),
          slug: z
            .string()
            .regex(/^[a-z0-9-]{3,60}$/)
            .optional(),
          city: z.string().trim().max(80).optional(),
        }),
        req.body,
      );
      const slug = body.slug ?? slugify(body.name);
      if (!/^[a-z0-9-]{3,60}$/.test(slug)) {
        throw new HttpError(400, "invalid_input", "Choisissez une adresse de menu (3 caractères ou plus)");
      }
      try {
        // Le déclencheur de la base crée aussi l'essai de 14 jours, le thème et la table « À emporter »
        const { rows } = await database().query(
          `insert into public.establishments (owner_id, name, slug, city)
           values ($1, $2, $3, $4)
           returning id, name, slug, city, created_at as "createdAt"`,
          [req.user!.sub, body.name, slug, body.city ?? null],
        );
        res.status(201).json(rows[0]);
      } catch (err) {
        if ((err as { code?: string }).code === "23505") {
          throw new HttpError(409, "slug_taken", "Cette adresse de menu est déjà prise");
        }
        throw err;
      }
    }),
  );

  router.get(
    "/mine",
    requireUser("owner"),
    handle(async (req, res) => {
      const { rows } = await database().query(
        `select id, name, slug, city, created_at as "createdAt"
           from public.establishments where owner_id = $1 order by created_at`,
        [req.user!.sub],
      );
      res.json({ establishments: rows });
    }),
  );

  // Fiche publique d'un café, lue par le menu client (/m/<adresse>)
  router.get(
    "/public/:slug",
    handle(async (req, res) => {
      const slug = req.params.slug;
      if (typeof slug !== "string" || !/^[a-z0-9-]{3,60}$/.test(slug)) {
        throw new HttpError(404, "not_found", "Café introuvable");
      }
      const { rows } = await database().query<BrandingRow>(`${BRANDING_SELECT} where e.slug = $1`, [slug]);
      if (!rows[0]) throw new HttpError(404, "not_found", "Café introuvable");
      const { id, name, slug: cafeSlug } = rows[0];
      res.set("cache-control", "public, max-age=60").json({ id, name, slug: cafeSlug, ...toBranding(rows[0]) });
    }),
  );

  // Tables et QR codes
  router.use(createTablesRouter(database));
  // Apparence du menu client
  router.use(createBrandingRouter(database, env.SUPABASE_URL));

  // Réservé aux autres services (bloqué par la gateway)
  router.get(
    "/internal/:id/owner",
    handle(async (req, res) => {
      const id = req.params.id;
      if (typeof id !== "string" || !UUID_PATTERN.test(id)) throw new HttpError(404, "not_found", "Café introuvable");
      const { rows } = await database().query<{ owner_id: string }>(
        "select owner_id from public.establishments where id = $1",
        [id],
      );
      if (!rows[0]) throw new HttpError(404, "not_found", "Café introuvable");
      res.json({ ownerId: rows[0].owner_id });
    }),
  );

  return router;
}
