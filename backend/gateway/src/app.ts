import type { ClientRequest } from "node:http";
import {
  errorHandler,
  notFoundHandler,
  requestId,
  SERVICES,
  type Logger,
  type ServiceDefinition,
} from "@mamenu/backend-shared";
import cors from "cors";
import express, { type Express, type Request, type Response } from "express";
import { rateLimit } from "express-rate-limit";
import helmet from "helmet";
import { createProxyMiddleware } from "http-proxy-middleware";
import { pinoHttp } from "pino-http";
import { authenticate, createSessionChecker, type SessionChecker } from "./authenticate.js";

export interface GatewayConfig {
  internalToken: string;
  /** Secret des jetons MaMenu (partagé avec auth-service) */
  authJwtSecret: string;
  /** Vérification des sessions d'équipe (remplaçable dans les tests) */
  checkSession?: SessionChecker;
  webOrigins: string[];
  rateLimitPerMinute: number;
  /** Adresse de chaque service, par nom */
  serviceUrls: Record<string, string>;
  logger: Logger;
}

/**
 * Seule porte d'entrée du backend. Elle :
 * - protège (en-têtes de sécurité, CORS limité au frontend, limite de requêtes) ;
 * - transmet /api/<service>/... au bon microservice, avec le jeton interne ;
 * - donne l'état de tous les services sur /health/services.
 */
export function createGatewayApp(config: GatewayConfig): Express {
  const { internalToken, webOrigins, rateLimitPerMinute, serviceUrls, logger, authJwtSecret } = config;
  const checkSession =
    config.checkSession ??
    createSessionChecker({ authServiceUrl: serviceUrls["auth-service"], internalToken, logger });
  const authenticateRequest = authenticate({ secret: authJwtSecret, checkSession });
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1); // derrière l'hébergeur (Render), pour la vraie IP du client

  app.use(requestId);
  app.use(pinoHttp({ logger, autoLogging: { ignore: (req) => req.url?.startsWith("/health") ?? false } }));
  app.use(helmet());
  app.use(
    cors({
      origin: webOrigins,
      credentials: true,
      allowedHeaders: ["content-type", "authorization", "x-device-token", "x-request-id"],
    }),
  );

  app.get("/health", (_req, res) => {
    res.json({ service: "gateway", status: "ok" });
  });

  app.get("/health/services", async (_req, res) => {
    const results = await Promise.all(
      SERVICES.map(async (service) => ({
        name: service.name,
        status: await ping(serviceUrls[service.name]),
      })),
    );
    const allOk = results.every((r) => r.status === "ok");
    res.status(allOk ? 200 : 503).json({ gateway: "ok", status: allOk ? "ok" : "degraded", services: results });
  });

  app.use(
    "/api",
    rateLimit({
      windowMs: 60_000,
      limit: rateLimitPerMinute,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      message: { error: { code: "too_many_requests", message: "Trop de requêtes, réessayez dans une minute" } },
    }),
  );

  for (const service of SERVICES) {
    app.use(`/api/${service.route}`, authenticateRequest, proxyTo(service, serviceUrls[service.name], internalToken, logger));
  }

  app.use(notFoundHandler);
  app.use(errorHandler(logger));
  return app;
}

function proxyTo(service: ServiceDefinition, target: string, internalToken: string, logger: Logger) {
  return createProxyMiddleware<Request, Response>({
    target,
    changeOrigin: true,
    xfwd: true,
    proxyTimeout: 15_000,
    on: {
      proxyReq: (proxyReq: ClientRequest, req: Request) => {
        proxyReq.setHeader("x-internal-token", internalToken);
        proxyReq.setHeader("x-request-id", String(req.headers["x-request-id"]));
      },
      error: (err, req, res) => {
        logger.error({ err, service: service.name, requestId: req.headers["x-request-id"] }, "Service injoignable");
        const response = res as Response;
        if (!response.headersSent && typeof response.status === "function") {
          response.status(502).json({
            error: {
              code: "service_unavailable",
              message: `Le service ${service.name} ne répond pas`,
              requestId: req.headers["x-request-id"],
            },
          });
        }
      },
    },
  });
}

async function ping(baseUrl: string | undefined): Promise<"ok" | "degraded" | "down"> {
  if (!baseUrl) return "down";
  try {
    const res = await fetch(`${baseUrl}/health`, { signal: AbortSignal.timeout(2_000) });
    return res.ok ? "ok" : "degraded";
  } catch {
    return "down";
  }
}
