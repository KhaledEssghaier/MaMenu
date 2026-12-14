import {
  HttpError,
  USER_HEADERS,
  userHeaders,
  verifyToken,
  type Logger,
  type TokenClaims,
} from "@mamenu/backend-shared";
import type { NextFunction, Request, Response } from "express";

/** En-têtes qu'un client n'a jamais le droit d'envoyer lui-même aux services. */
const RESERVED_HEADERS = ["x-internal-token", ...Object.values(USER_HEADERS)];

/** Vérifie qu'une session d'équipe est toujours valable (non révoquée, non expirée). */
export type SessionChecker = (sessionId: string) => Promise<boolean>;

/**
 * Interroge auth-service, avec un petit cache : une session révoquée
 * (« Déconnecter toute l'équipe ») est refusée au plus tard après `ttlMs`.
 */
export function createSessionChecker(options: {
  authServiceUrl: string;
  internalToken: string;
  ttlMs?: number;
  logger: Logger;
}): SessionChecker {
  const { authServiceUrl, internalToken, ttlMs = 30_000, logger } = options;
  const cache = new Map<string, { valid: boolean; until: number }>();
  return async (sessionId) => {
    const hit = cache.get(sessionId);
    if (hit && hit.until > Date.now()) return hit.valid;
    try {
      const res = await fetch(`${authServiceUrl}/internal/sessions/${encodeURIComponent(sessionId)}`, {
        headers: { "x-internal-token": internalToken },
        signal: AbortSignal.timeout(3_000),
      });
      if (!res.ok) throw new Error(`auth-service a répondu ${res.status}`);
      const { valid } = (await res.json()) as { valid: boolean };
      cache.set(sessionId, { valid, until: Date.now() + ttlMs });
      if (cache.size > 10_000) cache.clear();
      return valid;
    } catch (err) {
      // Prudence : sans réponse d'auth-service, on refuse.
      logger.error({ err }, "Vérification de session impossible");
      throw new HttpError(503, "auth_unavailable", "Le service de connexion ne répond pas");
    }
  };
}

/**
 * Avant de transmettre une requête à un service :
 * 1. efface les en-têtes réservés envoyés par le client ;
 * 2. refuse les routes /internal (réservées aux échanges entre services) ;
 * 3. si un jeton est présent, le vérifie et décrit l'utilisateur au service.
 *    Un jeton invalide est refusé (401) plutôt qu'ignoré.
 */
export function authenticate(options: { secret: string; checkSession: SessionChecker }) {
  const { secret, checkSession } = options;
  return async (req: Request, _res: Response, next: NextFunction) => {
    for (const header of RESERVED_HEADERS) delete req.headers[header];

    const path = req.path.toLowerCase();
    if (path === "/internal" || path.startsWith("/internal/") || path.includes("/internal/")) {
      next(new HttpError(404, "not_found", `Adresse inconnue : ${req.method} ${req.originalUrl}`));
      return;
    }

    const authorization = req.headers.authorization;
    if (!authorization) {
      next();
      return;
    }
    const match = /^Bearer\s+(.+)$/i.exec(authorization);
    if (!match) {
      next(new HttpError(401, "invalid_token", "Jeton de connexion invalide"));
      return;
    }

    let claims: TokenClaims;
    try {
      claims = await verifyToken(match[1], secret);
    } catch {
      next(new HttpError(401, "invalid_token", "Jeton de connexion invalide ou expiré"));
      return;
    }

    try {
      if (claims.kind === "staff" && !(await checkSession(claims.sid))) {
        next(new HttpError(401, "session_revoked", "Session terminée : reconnectez-vous avec votre PIN"));
        return;
      }
    } catch (err) {
      next(err);
      return;
    }

    Object.assign(req.headers, userHeaders(claims));
    next();
  };
}
