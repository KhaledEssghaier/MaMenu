import { randomUUID, timingSafeEqual } from "node:crypto";
import express, { type Express, type RequestHandler, type Router } from "express";
import { pinoHttp } from "pino-http";
import type { Logger } from "pino";
import { errorHandler, HttpError, notFoundHandler } from "./errors.js";

/** Donne à chaque requête un identifiant, repris d'une requête précédente s'il existe. */
export const requestId: RequestHandler = (req, res, next) => {
  const incoming = req.headers["x-request-id"];
  const id = typeof incoming === "string" && incoming.length <= 100 ? incoming : randomUUID();
  req.headers["x-request-id"] = id;
  res.setHeader("x-request-id", id);
  next();
};

function sameSecret(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

/** Refuse toute requête qui ne vient pas de la gateway (jeton interne absent ou faux). */
export function requireInternalToken(token: string): RequestHandler {
  return (req, _res, next) => {
    const received = req.headers["x-internal-token"];
    if (typeof received !== "string" || !sameSecret(received, token)) {
      next(new HttpError(401, "unauthorized", "Accès direct interdit : passer par la gateway"));
      return;
    }
    next();
  };
}

export interface ServiceAppOptions {
  /** Nom du service, ex. "menu-service" */
  name: string;
  logger: Logger;
  internalToken: string;
  /** Routes métier du service, protégées par le jeton interne */
  router: Router;
  /** Vérifications supplémentaires pour /health (ex. base de données) */
  healthChecks?: Record<string, () => Promise<boolean>>;
}

/**
 * Construit l'application Express standard d'un microservice :
 * identifiant de requête, journaux, /health public, routes protégées,
 * réponses d'erreur uniformes.
 */
export function createServiceApp(options: ServiceAppOptions): Express {
  const { name, logger, internalToken, router, healthChecks = {} } = options;
  const app = express();
  app.disable("x-powered-by");
  app.use(requestId);
  app.use(pinoHttp({ logger, autoLogging: { ignore: (req) => req.url === "/health" } }));
  app.use(express.json({ limit: "100kb" }));

  app.get("/health", async (_req, res) => {
    const checks: Record<string, "ok" | "ko"> = {};
    for (const [check, run] of Object.entries(healthChecks)) {
      checks[check] = await run().then(
        (ok) => (ok ? "ok" : "ko"),
        () => "ko",
      );
    }
    const healthy = Object.values(checks).every((value) => value === "ok");
    res.status(healthy ? 200 : 503).json({ service: name, status: healthy ? "ok" : "degraded", checks });
  });

  app.use(requireInternalToken(internalToken), router);
  app.use(notFoundHandler);
  app.use(errorHandler(logger));
  return app;
}
