import { createHash, randomBytes, randomInt } from "node:crypto";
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

export { createOwnershipChecker } from "@mamenu/backend-shared";
