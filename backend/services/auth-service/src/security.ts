import { createHash, randomBytes, randomInt } from "node:crypto";
import { HttpError, type ServiceClient } from "@mamenu/backend-shared";
import type { Request } from "express";
import { rateLimit } from "express-rate-limit";

/** Empreinte SHA-256 : la base ne garde jamais un code ou un jeton en clair. */
export function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

/** Code d'association à 6 chiffres, tiré au hasard de façon sûre. */
export function newLinkCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

/** Jeton d'un appareil lié : 256 bits aléatoires. */
export function newDeviceToken(): string {
  return randomBytes(32).toString("base64url");
}

/** Vraie adresse IP du client : la gateway l'ajoute dans x-forwarded-for. */
function clientIp(req: Request): string {
  const forwarded = req.headers["x-forwarded-for"];
  const first = (Array.isArray(forwarded) ? forwarded[0] : forwarded)?.split(",")[0]?.trim();
  return first || req.ip || "inconnue";
}

/** Limite les essais (connexion, code d'appareil, PIN) par adresse IP. */
export function attemptsLimiter(perMinute: number) {
  return rateLimit({
    windowMs: 60_000,
    limit: perMinute,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    keyGenerator: (req) => clientIp(req),
    validate: { keyGeneratorIpFallback: false },
    message: { error: { code: "too_many_requests", message: "Trop d'essais, réessayez dans une minute" } },
  });
}

/**
 * Vérifie auprès d'establishment-service que l'utilisateur est bien le patron
 * du café. Petit cache : un café ne change pas de patron.
 */
export function createOwnershipChecker(establishments: ServiceClient) {
  const cache = new Map<string, { ownerId: string; until: number }>();
  return async (establishmentId: string, userId: string): Promise<void> => {
    let entry = cache.get(establishmentId);
    if (!entry || entry.until < Date.now()) {
      const { ownerId } = await establishments.get<{ ownerId: string }>(
        `/internal/${encodeURIComponent(establishmentId)}/owner`,
      );
      entry = { ownerId, until: Date.now() + 60_000 };
      cache.set(establishmentId, entry);
    }
    if (entry.ownerId !== userId) {
      // 404 et non 403 : ne pas révéler l'existence d'un café qui n'est pas le sien
      throw new HttpError(404, "not_found", "Café introuvable");
    }
  };
}
