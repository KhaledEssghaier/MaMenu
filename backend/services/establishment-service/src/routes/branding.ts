import { HttpError, parseInput, requireUser, UUID_PATTERN, type Database } from "@mamenu/backend-shared";
import { Router, type NextFunction, type Request, type Response } from "express";
import { z } from "zod";

type Handler = (req: Request, res: Response) => Promise<void>;
const handle = (fn: Handler) => (req: Request, res: Response, next: NextFunction) => {
  fn(req, res).catch(next);
};

/** Styles du menu client proposés au patron */
export const BASE_THEMES = ["dark_luxury", "modern_glass", "classic_paper", "retro", "editorial"] as const;
export const COVER_TYPES = ["background", "dish_of_day", "plain"] as const;

/** « @cafe.jasmins » ou une adresse instagram.com → adresse complète, sinon null */
export function normalizeSocial(kind: "instagram" | "facebook", value: string): string | null {
  const v = value.trim();
  if (!v) return null;
  const hosts = kind === "instagram" ? ["instagram.com", "www.instagram.com"] : ["facebook.com", "www.facebook.com", "m.facebook.com", "fb.com"];
  if (/^https?:\/\//i.test(v)) {
    try {
      const url = new URL(v);
      if (!hosts.includes(url.hostname.toLowerCase()) || url.pathname.length < 2) return null;
      return `https://${url.hostname.toLowerCase()}${url.pathname.replace(/\/+$/, "")}`;
    } catch {
      return null;
    }
  }
  const handle = v.replace(/^@/, "");
  const ok = kind === "instagram" ? /^[A-Za-z0-9._]{1,30}$/.test(handle) : /^[A-Za-z0-9.]{3,50}$/.test(handle);
  return ok ? `https://${kind}.com/${handle}` : null;
}

const optionalText = (max: number) => z.string().trim().max(max).optional().default("");

const brandingInput = z.object({
  theme: z.object({
    baseTheme: z.enum(BASE_THEMES),
    primaryColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
    showCover: z.boolean(),
    coverType: z.enum(COVER_TYPES),
    backgroundUrl: z.string().max(400).nullable(),
    backgroundDim: z.number().int().min(0).max(90),
  }),
  info: z.object({
    logoUrl: z.string().max(400).nullable(),
    address: optionalText(120),
    city: optionalText(80),
    phone: z
      .string()
      .trim()
      .regex(/^$|^[+0-9 ().-]{6,20}$/)
      .optional()
      .default(""),
    instagram: optionalText(120),
    facebook: optionalText(160),
    wifiName: optionalText(64),
    wifiPassword: optionalText(64),
  }),
});

const SELECT = `
  select e.id, e.name, e.slug, e.city, e.logo_url, e.address, e.phone, e.social_links,
         e.wifi_name, e.wifi_password,
         t.base_theme, t.primary_color, t.show_cover, t.cover_type, t.background_url, t.background_dim
    from public.establishments e
    left join public.themes t on t.establishment_id = e.id`;

interface Row {
  id: string;
  name: string;
  slug: string;
  city: string | null;
  logo_url: string | null;
  address: string | null;
  phone: string | null;
  social_links: { instagram?: string; facebook?: string } | null;
  wifi_name: string | null;
  wifi_password: string | null;
  base_theme: string | null;
  primary_color: string | null;
  show_cover: boolean | null;
  cover_type: string | null;
  background_url: string | null;
  background_dim: number | null;
}

/** Thème et infos tels que les voit le menu client (et l'aperçu du patron). */
export function toBranding(row: Row) {
  const theme = {
    baseTheme: BASE_THEMES.includes(row.base_theme as (typeof BASE_THEMES)[number]) ? row.base_theme! : "dark_luxury",
    primaryColor: row.primary_color ?? "#E8A33D",
    showCover: row.show_cover ?? true,
    coverType: row.cover_type ?? "background",
    backgroundUrl: row.background_url,
    backgroundDim: row.background_dim ?? 55,
  };
  const info = {
    logoUrl: row.logo_url,
    address: row.address ?? "",
    city: row.city ?? "",
    phone: row.phone ?? "",
    instagram: row.social_links?.instagram ?? "",
    facebook: row.social_links?.facebook ?? "",
    wifiName: row.wifi_name ?? "",
    wifiPassword: row.wifi_password ?? "",
  };
  return { theme, info };
}

export const BRANDING_SELECT = SELECT;
export type BrandingRow = Row;

/**
 * Apparence du menu client : style, couleur, couverture, logo et infos du café.
 * Les images sont envoyées par menu-service (qui a la clé du stockage) ;
 * ici on n'accepte que des adresses du stockage MaMenu, dans le dossier du café.
 */
export function createBrandingRouter(database: () => Database, supabaseUrl: string | undefined): Router {
  const router = Router();
  const storagePrefix = supabaseUrl
    ? `${supabaseUrl.trim().replace(/\/+$/, "")}/storage/v1/object/public/menu-photos/`
    : null;

  async function assertOwner(req: Request, establishmentId: string) {
    const { rows } = await database().query("select 1 from public.establishments where id = $1 and owner_id = $2", [
      establishmentId,
      req.user!.sub,
    ]);
    if (!rows[0]) throw new HttpError(404, "not_found", "Café introuvable");
  }

  const checkImage = (url: string | null, establishmentId: string) => {
    if (url === null) return null;
    if (!storagePrefix || !url.startsWith(`${storagePrefix}${establishmentId}/`) || /[\s"'<>]/.test(url)) {
      throw new HttpError(400, "invalid_input", "Image non reconnue");
    }
    return url;
  };

  router.get(
    "/:establishmentId/branding",
    requireUser("owner"),
    handle(async (req, res) => {
      const establishmentId = parseInput(z.string().regex(UUID_PATTERN), req.params.establishmentId);
      await assertOwner(req, establishmentId);
      const { rows } = await database().query<Row>(`${SELECT} where e.id = $1`, [establishmentId]);
      res.json(toBranding(rows[0]));
    }),
  );

  router.put(
    "/:establishmentId/branding",
    requireUser("owner"),
    handle(async (req, res) => {
      const establishmentId = parseInput(z.string().regex(UUID_PATTERN), req.params.establishmentId);
      const { theme, info } = parseInput(brandingInput, req.body);
      await assertOwner(req, establishmentId);
      const logoUrl = checkImage(info.logoUrl, establishmentId);
      const backgroundUrl = checkImage(theme.backgroundUrl, establishmentId);
      const social: Record<string, string> = {};
      for (const kind of ["instagram", "facebook"] as const) {
        if (!info[kind]) continue;
        const url = normalizeSocial(kind, info[kind]);
        if (!url) throw new HttpError(400, `invalid_${kind}`, `Lien ${kind} non reconnu`);
        social[kind] = url;
      }
      await database().transaction(async (tx) => {
        await tx.query(
          `update public.establishments
              set logo_url = $2, address = nullif($3, ''), city = nullif($4, ''), phone = nullif($5, ''),
                  social_links = $6::jsonb, wifi_name = nullif($7, ''), wifi_password = nullif($8, '')
            where id = $1`,
          [establishmentId, logoUrl, info.address, info.city, info.phone, JSON.stringify(social), info.wifiName, info.wifiPassword],
        );
        await tx.query(
          `insert into public.themes (establishment_id, base_theme, primary_color, show_cover, cover_type, background_url, background_dim, updated_at)
           values ($1, $2, $3, $4, $5::app.cover_type, $6, $7, now())
           on conflict (establishment_id) do update set
             base_theme = excluded.base_theme, primary_color = excluded.primary_color, show_cover = excluded.show_cover,
             cover_type = excluded.cover_type, background_url = excluded.background_url,
             background_dim = excluded.background_dim, updated_at = now()`,
          [establishmentId, theme.baseTheme, theme.primaryColor.toUpperCase(), theme.showCover, theme.coverType, backgroundUrl, theme.backgroundDim],
        );
      });
      const { rows } = await database().query<Row>(`${SELECT} where e.id = $1`, [establishmentId]);
      res.json(toBranding(rows[0]));
    }),
  );

  return router;
}
