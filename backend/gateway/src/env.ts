import { DEV_JWT_SECRET, GATEWAY_PORT, loadEnv, SERVICES } from "@mamenu/backend-shared";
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
  /** Secret partagé avec auth-service pour vérifier les jetons MaMenu */
  AUTH_JWT_SECRET: z.string().min(32).default(DEV_JWT_SECRET),
  ...serviceUrls,
};

export type GatewayEnv = ReturnType<typeof loadGatewayEnv>;

export function loadGatewayEnv(raw: Record<string, string | undefined> = process.env) {
  const env = loadEnv(gatewayEnvShape, raw) as ReturnType<typeof loadEnv<typeof gatewayEnvShape>> &
    Record<string, string>;
  if (env.NODE_ENV === "production" && env.AUTH_JWT_SECRET === DEV_JWT_SECRET) {
    throw new Error("Configuration invalide : AUTH_JWT_SECRET doit être un vrai secret en production.");
  }
  return env;
}
