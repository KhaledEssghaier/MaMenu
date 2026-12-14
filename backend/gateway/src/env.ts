import { GATEWAY_PORT, loadEnv, SERVICES } from "@mamenu/backend-shared";
import { z } from "zod";

// Une adresse par microservice, par défaut celle du service lancé en local.
const serviceUrls = Object.fromEntries(
  SERVICES.map((service) => [service.urlEnv, z.string().url().default(`http://localhost:${service.port}`)]),
);

export const gatewayEnvShape = {
  PORT: z.coerce.number().int().positive().default(GATEWAY_PORT),
  /** Adresses du frontend autorisées, séparées par des virgules */
  WEB_ORIGINS: z
    .string()
    .default("http://localhost:3000")
    .transform((value) =>
      value
        .split(",")
        .map((origin) => origin.trim())
        .filter(Boolean),
    ),
  /** Nombre maximum de requêtes par minute et par adresse IP */
  RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(300),
  ...serviceUrls,
};

export type GatewayEnv = ReturnType<typeof loadGatewayEnv>;

export function loadGatewayEnv(raw: Record<string, string | undefined> = process.env) {
  return loadEnv(gatewayEnvShape, raw) as ReturnType<typeof loadEnv<typeof gatewayEnvShape>> &
    Record<string, string>;
}
