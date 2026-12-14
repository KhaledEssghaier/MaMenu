import type { NextFunction, Request, RequestHandler, Response } from "express";
import { jwtVerify, SignJWT } from "jose";
import { HttpError } from "./errors.js";

/**
 * Jetons MaMenu.
 *
 * - Le service connexions (auth-service) les signe avec AUTH_JWT_SECRET.
 * - La gateway les vérifie à chaque requête, puis transmet au service appelé
 *   QUI appelle, dans des en-têtes que le client ne peut pas imiter (la gateway
 *   efface ceux qu'un client enverrait).
 * - Les services lisent ces en-têtes avec `readUser` / `requireUser`.
 */

export type UserKind = "owner" | "staff";

export interface OwnerClaims {
  kind: "owner";
  /** Identifiant du compte (Supabase Auth) */
  sub: string;
  email: string;
}

export interface StaffClaims {
  kind: "staff";
  /** Identifiant de l'employé */
  sub: string;
  /** Café de l'employé */
  est: string;
  /** manager, waiter ou chef */
  role: string;
  /** Session (révocable) */
  sid: string;
}

export type TokenClaims = OwnerClaims | StaffClaims;

/** Secret de développement : refusé en production. */
export const DEV_JWT_SECRET = "dev-secret-jetons-mamenu-a-changer-0123456789";

const ISSUER = "mamenu-auth";
const AUDIENCE = "mamenu";

/** Durée d'un jeton patron (secondes). Une session d'équipe a sa propre fin. */
export const OWNER_TOKEN_TTL_SECONDS = 7 * 24 * 3600;

function key(secret: string): Uint8Array {
  if (secret.length < 32) throw new Error("AUTH_JWT_SECRET doit faire au moins 32 caractères");
  return new TextEncoder().encode(secret);
}

export async function signToken(claims: TokenClaims, secret: string, expiresAt: Date): Promise<string> {
  const { sub, ...rest } = claims;
  return new SignJWT({ ...rest })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setSubject(sub)
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(Math.floor(expiresAt.getTime() / 1000))
    .sign(key(secret));
}

/** Vérifie signature, émetteur, audience et date de fin. Lève une erreur sinon. */
export async function verifyToken(token: string, secret: string): Promise<TokenClaims> {
  const { payload } = await jwtVerify(token, key(secret), {
    issuer: ISSUER,
    audience: AUDIENCE,
    algorithms: ["HS256"],
  });
  const sub = payload.sub;
  if (!sub) throw new Error("jeton sans sujet");
  if (payload.kind === "owner" && typeof payload.email === "string") {
    return { kind: "owner", sub, email: payload.email };
  }
  if (
    payload.kind === "staff" &&
    typeof payload.est === "string" &&
    typeof payload.role === "string" &&
    typeof payload.sid === "string"
  ) {
    return { kind: "staff", sub, est: payload.est, role: payload.role, sid: payload.sid };
  }
  throw new Error("jeton de forme inconnue");
}

/** En-têtes ajoutés par la gateway pour décrire l'utilisateur. */
export const USER_HEADERS = {
  id: "x-user-id",
  kind: "x-user-kind",
  email: "x-user-email",
  establishment: "x-establishment-id",
  role: "x-user-role",
  session: "x-session-id",
} as const;

export function userHeaders(claims: TokenClaims): Record<string, string> {
  if (claims.kind === "owner") {
    return { [USER_HEADERS.id]: claims.sub, [USER_HEADERS.kind]: "owner", [USER_HEADERS.email]: claims.email };
  }
  return {
    [USER_HEADERS.id]: claims.sub,
    [USER_HEADERS.kind]: "staff",
    [USER_HEADERS.establishment]: claims.est,
    [USER_HEADERS.role]: claims.role,
    [USER_HEADERS.session]: claims.sid,
  };
}

/** L'utilisateur décrit par la gateway, ou null pour un visiteur. */
export function readUser(req: Request): TokenClaims | null {
  const header = (name: string) => {
    const value = req.headers[name];
    return typeof value === "string" && value.length > 0 ? value : null;
  };
  const sub = header(USER_HEADERS.id);
  const kind = header(USER_HEADERS.kind);
  if (!sub || !kind) return null;
  if (kind === "owner") return { kind, sub, email: header(USER_HEADERS.email) ?? "" };
  if (kind === "staff") {
    const est = header(USER_HEADERS.establishment);
    const role = header(USER_HEADERS.role);
    const sid = header(USER_HEADERS.session);
    if (est && role && sid) return { kind, sub, est, role, sid };
  }
  return null;
}

declare module "express-serve-static-core" {
  interface Request {
    user?: TokenClaims;
  }
}

/** Exige un utilisateur connecté, éventuellement d'un certain type. */
export function requireUser(...kinds: UserKind[]): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction) => {
    const user = readUser(req);
    if (!user) {
      next(new HttpError(401, "unauthenticated", "Connexion requise"));
      return;
    }
    if (kinds.length > 0 && !kinds.includes(user.kind)) {
      next(new HttpError(403, "forbidden", "Accès réservé"));
      return;
    }
    req.user = user;
    next();
  };
}
