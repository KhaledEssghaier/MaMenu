import { buildService, type Database, type Logger } from "@mamenu/backend-shared";
import { createRouter } from "./routes/index.js";

export function createApp(options: { internalToken: string; logger: Logger; db?: Database | null }) {
  return buildService({ ...options, name: "notification-service", createRouter, db: options.db ?? null });
}
