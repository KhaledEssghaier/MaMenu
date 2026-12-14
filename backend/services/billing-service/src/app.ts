import { createServiceApp, type Logger } from "@mamenu/backend-shared";
import { createRouter } from "./routes/index.js";

export function createApp(options: { internalToken: string; logger: Logger }) {
  return createServiceApp({
    name: "billing-service",
    logger: options.logger,
    internalToken: options.internalToken,
    router: createRouter(),
  });
}
