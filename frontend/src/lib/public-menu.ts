import { cacheLife, cacheTag } from "next/cache";
import type { CafeInfo, MenuTheme } from "./menu-theme";

/**
 * Menu public d'un café, préparé côté serveur et gardé en cache par Next.js
 * (Vercel) : le client qui scanne reçoit la page tout de suite, sans attendre
 * le réveil des services. Le patron rafraîchit ce cache à chaque modification.
 */
export type Localized = { fr: string; ar?: string; en?: string };
export interface PublicOption {
  id: string;
  name: Localized;
  priceDelta: number;
}
export interface PublicOptionGroup {
  id: string;
  name: Localized;
  minSelect: number;
  maxSelect: number;
  options: PublicOption[];
}
export interface PublicProduct {
  id: string;
  name: Localized;
  description: Partial<Localized>;
  photoUrl: string | null;
  price: number;
  available: boolean;
  prepMinutes: number;
  badges: string[];
  optionGroups: PublicOptionGroup[];
}
export interface PublicCategory {
  id: string;
  name: Localized;
  products: PublicProduct[];
}
export interface PublicCafe {
  id: string;
  name: string;
  slug: string;
  theme: MenuTheme;
  info: CafeInfo;
}
export type PublicMenuResult =
  | { status: "ok"; cafe: PublicCafe; categories: PublicCategory[] }
  | { status: "not_found" }
  | { status: "unavailable" };

export const SLUG_PATTERN = /^[a-z0-9-]{3,60}$/;
export const menuTag = (slug: string) => `menu:${slug}`;
const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000").replace(/\/$/, "");

export async function getPublicMenu(slug: string): Promise<PublicMenuResult> {
  "use cache";
  cacheTag(menuTag(slug));
  if (!SLUG_PATTERN.test(slug)) {
    cacheLife("max");
    return { status: "not_found" };
  }
  try {
    // Les services gratuits peuvent mettre jusqu'à une minute à se réveiller
    const signal = AbortSignal.timeout(50_000);
    const cafeRes = await fetch(`${API_URL}/api/establishments/public/${slug}`, { signal });
    if (cafeRes.status === 404) {
      cacheLife("minutes");
      return { status: "not_found" };
    }
    if (!cafeRes.ok) throw new Error(`café ${cafeRes.status}`);
    const cafe = (await cafeRes.json()) as PublicCafe;
    const menuRes = await fetch(`${API_URL}/api/menu/public/${cafe.id}`, { signal });
    if (!menuRes.ok) throw new Error(`menu ${menuRes.status}`);
    const { categories } = (await menuRes.json()) as { categories: PublicCategory[] };
    // Rafraîchi chaque minute au plus tard, et tout de suite quand le patron modifie le menu
    cacheLife("minutes");
    return {
      status: "ok",
      cafe: { id: cafe.id, name: cafe.name, slug: cafe.slug, theme: cafe.theme, info: cafe.info },
      categories,
    };
  } catch {
    // Panne passagère : on ne la garde pas en cache
    cacheLife("seconds");
    return { status: "unavailable" };
  }
}
