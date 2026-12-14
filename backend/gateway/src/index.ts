import { createLogger, SERVICES } from "@mamenu/backend-shared";
import { createGatewayApp } from "./app.js";
import { loadGatewayEnv } from "./env.js";

const env = loadGatewayEnv();
const logger = createLogger("gateway", env.LOG_LEVEL);

const app = createGatewayApp({
  internalToken: env.INTERNAL_TOKEN,
  authJwtSecret: env.AUTH_JWT_SECRET,
  webOrigins: env.WEB_ORIGINS,
  rateLimitPerMinute: env.RATE_LIMIT_PER_MINUTE,
  serviceUrls: Object.fromEntries(SERVICES.map((s) => [s.name, env[s.urlEnv]])),
  logger,
});

const server = app.listen(env.PORT, "0.0.0.0", () => {
  logger.info(`Gateway MaMenu démarrée sur le port ${env.PORT}`);
});

for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
