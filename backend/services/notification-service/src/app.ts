import { createServiceApp, type Logger } from "@mamenu/backend-shared";
import { createRouter } from "./routes/index.js";

export function createApp(options: { internalToken: string; logger: Logger }) {
  return createServiceApp({
    name: "notification-service",
    logger: options.logger,
    internalToken: options.internalToken,
    router: createRouter(),
  });
}
