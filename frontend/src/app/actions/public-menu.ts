"use server";

import { updateTag } from "next/cache";
import { menuTag, SLUG_PATTERN } from "@/lib/public-menu";

const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000").replace(/\/$/, "");

/**
 * Après une modification du menu : le menu public du café est préparé à
 * nouveau pour le prochain client. Seul le patron du café peut le demander.
 */
export async function refreshPublicMenu(slug: string, token: string): Promise<boolean> {
  if (typeof slug !== "string" || !SLUG_PATTERN.test(slug)) return false;
  if (typeof token !== "string" || token.length < 20 || token.length > 4000) return false;
  try {
    const res = await fetch(`${API_URL}/api/establishments/mine`, {
      headers: { authorization: `Bearer ${token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) return false;
    const { establishments } = (await res.json()) as { establishments: { slug: string }[] };
    if (!establishments.some((e) => e.slug === slug)) return false;
  } catch {
    return false;
  }
  updateTag(menuTag(slug));
  return true;
}
