import { HttpError } from "./errors.js";
import type { ServiceClient } from "./service-client.js";

/**
 * Vérifie auprès d'establishment-service que l'utilisateur est bien le patron
 * du café. Petit cache : un café ne change pas de patron.
 * Lève 404 (et non 403) pour ne pas révéler l'existence d'un café qui n'est pas le sien.
 */
export function createOwnershipChecker(establishments: ServiceClient, ttlMs = 60_000) {
  const cache = new Map<string, { ownerId: string; until: number }>();
  return async (establishmentId: string, userId: string): Promise<void> => {
    let entry = cache.get(establishmentId);
    if (!entry || entry.until < Date.now()) {
      const { ownerId } = await establishments.get<{ ownerId: string }>(
        `/internal/${encodeURIComponent(establishmentId)}/owner`,
      );
      entry = { ownerId, until: Date.now() + ttlMs };
      cache.set(establishmentId, entry);
    }
    if (entry.ownerId !== userId) throw new HttpError(404, "not_found", "Café introuvable");
  };
}

export type OwnershipChecker = ReturnType<typeof createOwnershipChecker>;
