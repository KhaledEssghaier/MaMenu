import { z } from "zod";

/**
 * Variables communes à tous les services du backend.
 * Chaque service ajoute les siennes avec `loadEnv(schéma, ...)`.
 */
export const baseEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
  /**
   * Secret partagé entre la gateway et les services. La gateway l'ajoute à
   * chaque requête transmise ; un service refuse toute requête sans lui.
   * Ainsi, personne ne peut appeler un service directement en contournant la gateway.
   */
  INTERNAL_TOKEN: z.string().min(16).default("dev-internal-token-change-me"),
});

export type BaseEnv = z.infer<typeof baseEnvSchema>;

const DEV_TOKEN = "dev-internal-token-change-me";

/**
 * Lit et vérifie les variables d'environnement. Arrête le service avec un
 * message clair si une valeur manque ou est invalide.
 */
export function loadEnv<T extends z.ZodRawShape>(
  extra: T,
  raw: Record<string, string | undefined> = process.env,
): BaseEnv & z.infer<z.ZodObject<T>> {
  const schema = baseEnvSchema.extend(extra);
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `  - ${issue.path.join(".")} : ${issue.message}`)
      .join("\n");
    throw new Error(`Configuration invalide :\n${details}`);
  }
  const env = parsed.data as BaseEnv & z.infer<z.ZodObject<T>>;
  if (env.NODE_ENV === "production" && (env.INTERNAL_TOKEN === DEV_TOKEN || env.INTERNAL_TOKEN.length < 32)) {
    throw new Error(
      "Configuration invalide : INTERNAL_TOKEN doit être un secret d'au moins 32 caractères en production.",
    );
  }
  return env;
}
