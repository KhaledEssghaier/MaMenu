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

export interface GatewayConfig {
  internalToken: string;
  webOrigins: string[];
  rateLimitPerMinute: number;
  /** Adresse de chaque service, par nom */
  serviceUrls: Record<string, string>;
  logger: Logger;
}

/** En-têtes qu'un client n'a jamais le droit d'envoyer lui-même aux services. */
const RESERVED_HEADERS = ["x-internal-token", "x-user-id", "x-user-role", "x-establishment-id"];

/**
 * Seule porte d'entrée du backend. Elle :
 * - protège (en-têtes de sécurité, CORS limité au frontend, limite de requêtes) ;
 * - transmet /api/<service>/... au bon microservice, avec le jeton interne ;
 * - donne l'état de tous les services sur /health/services.
 */
export function createGatewayApp(config: GatewayConfig): Express {
  const { internalToken, webOrigins, rateLimitPerMinute, serviceUrls, logger } = config;
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1); // derrière l'hébergeur (Render), pour la vraie IP du client

  app.use(requestId);
  app.use(pinoHttp({ logger, autoLogging: { ignore: (req) => req.url?.startsWith("/health") ?? false } }));
  app.use(helmet());
  app.use(cors({ origin: webOrigins, credentials: true }));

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
    app.use(`/api/${service.route}`, stripReservedHeaders, proxyTo(service, serviceUrls[service.name], internalToken, logger));
  }

  app.use(notFoundHandler);
  app.use(errorHandler(logger));
  return app;
}

function stripReservedHeaders(req: Request, _res: Response, next: () => void) {
  for (const header of RESERVED_HEADERS) delete req.headers[header];
  next();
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
