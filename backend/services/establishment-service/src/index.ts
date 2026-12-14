import { createLogger, getService, loadEnv } from "@mamenu/backend-shared";
import { z } from "zod";
import { createApp } from "./app.js";

const service = getService("establishment-service");
const env = loadEnv({ PORT: z.coerce.number().int().positive().default(service.port) });
const logger = createLogger(service.name, env.LOG_LEVEL);

const server = createApp({ internalToken: env.INTERNAL_TOKEN, logger }).listen(env.PORT, "0.0.0.0", () => {
  logger.info(`${service.name} démarré sur le port ${env.PORT}`);
});

for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
