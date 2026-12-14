import type { Router } from "express";
import { z } from "zod";
import { createDatabase, type Database } from "./database.js";
import { loadEnv } from "./env.js";
import { createLogger, type Logger } from "./logger.js";
import { createServiceApp } from "./service-app.js";
import { getService, type ServiceName } from "./services.js";

export interface ServiceContext {
  /** null tant que DATABASE_URL n'est pas configurée */
  db: Database | null;
  logger: Logger;
  /** Jeton interne, pour appeler les routes /internal d'un autre service */
  internalToken: string;
  /** Variables d'environnement brutes (chaque service vérifie les siennes) */
  env: Record<string, string | undefined>;
}

export interface ServiceDefinitionOptions {
  name: ServiceName;
  createRouter: (context: ServiceContext) => Router;
}

/** Construit l'application Express d'un service (utilisé aussi par les tests). */
export function buildService(
  options: ServiceDefinitionOptions & {
    internalToken: string;
    logger: Logger;
    db: Database | null;
    env?: Record<string, string | undefined>;
  },
) {
  const { name, createRouter, internalToken, logger, db, env = process.env } = options;
  return createServiceApp({
    name,
    logger,
    internalToken,
    router: createRouter({ db, logger, internalToken, env }),
    healthChecks: db ? { database: () => db.ping() } : {},
  });
}

/**
 * Démarre un microservice : lit la configuration, ouvre la base avec le rôle
 * du service, lance le serveur et l'arrête proprement.
 */
export function runService(options: ServiceDefinitionOptions): void {
  const service = getService(options.name);
  const env = loadEnv({
    PORT: z.coerce.number().int().positive().default(service.port),
    DATABASE_URL: z.string().url().optional(),
    DATABASE_CA_CERT: z.string().optional(),
  });
  const logger = createLogger(service.name, env.LOG_LEVEL);

  const db = env.DATABASE_URL
    ? createDatabase({
        url: env.DATABASE_URL,
        expectedRole: service.dbRole,
        logger,
        caCert: env.DATABASE_CA_CERT?.replace(/\\n/g, "\n"),
      })
    : null;
  if (!db) logger.warn("DATABASE_URL absente : le service démarre sans base de données.");

  const app = buildService({ ...options, internalToken: env.INTERNAL_TOKEN, logger, db });
  const server = app.listen(env.PORT, "0.0.0.0", () => {
    logger.info(`${service.name} démarré sur le port ${env.PORT}`);
  });

  if (db) {
    void db.ping().then((ok) => {
      if (ok) logger.info(`Base connectée avec le rôle ${service.dbRole}`);
    });
  }

  for (const signal of ["SIGTERM", "SIGINT"] as const) {
    process.on(signal, () => {
      server.close(() => {
        void (db?.close() ?? Promise.resolve()).finally(() => process.exit(0));
      });
    });
  }
}
