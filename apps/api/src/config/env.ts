import { z } from 'zod';

// Variables d'environnement du backend, vérifiées au démarrage.
// Une variable manquante ou mal écrite arrête le serveur avec un message clair,
// au lieu de provoquer une erreur plus tard pendant un service.
const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),

  // Adresses du frontend autorisées à appeler l'API (séparées par des virgules).
  WEB_ORIGINS: z
    .string()
    .default('http://localhost:3000')
    .transform((value) =>
      value
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean),
    ),

  // Base de données Supabase. La clé service_role reste uniquement côté serveur :
  // elle ne doit jamais apparaître dans le frontend ni dans Git.
  SUPABASE_URL: z.string().url().optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(20).optional(),
});

export type Env = z.infer<typeof envSchema>;

export function validateEnv(raw: Record<string, unknown>): Env {
  const parsed = envSchema.safeParse(raw);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `  - ${issue.path.join('.')} : ${issue.message}`)
      .join('\n');
    throw new Error(`Configuration invalide :\n${details}`);
  }

  const env = parsed.data;
  if (env.NODE_ENV === 'production' && (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY)) {
    throw new Error(
      'Configuration invalide : SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY sont obligatoires en production.',
    );
  }
  return env;
}
