import pg from "pg";
import type { Logger } from "pino";

/**
 * Accès à la base PostgreSQL (Supabase) d'un microservice.
 *
 * Chaque service se connecte avec SON rôle (svc_menu, svc_order…) : la base
 * lui refuse alors toute table qui n'est pas la sienne. Au démarrage et sur
 * /health, on vérifie que l'adresse utilise bien ce rôle — une adresse avec
 * le super-utilisateur « postgres » ferait sauter cette protection.
 */
export interface DatabaseOptions {
  /** postgresql://svc_menu.REF:MOT_DE_PASSE@…pooler.supabase.com:6543/postgres */
  url: string;
  /** Rôle attendu, ex. "svc_menu" */
  expectedRole: string;
  logger: Logger;
  /** Certificat de Supabase (Database settings → SSL) pour vérifier le serveur */
  caCert?: string;
  /** Nombre maximum de connexions ouvertes par ce service */
  maxConnections?: number;
}

export interface Database {
  query<R extends pg.QueryResultRow = pg.QueryResultRow>(text: string, params?: unknown[]): Promise<pg.QueryResult<R>>;
  /** Exécute plusieurs requêtes dans une transaction : tout ou rien. */
  transaction<T>(work: (client: pg.PoolClient) => Promise<T>): Promise<T>;
  /** true si la base répond ET si le rôle connecté est le bon */
  ping(): Promise<boolean>;
  close(): Promise<void>;
}

/** Retire le mot de passe d'une adresse de connexion avant de l'écrire dans un journal. */
export function redactDatabaseUrl(url: string): string {
  try {
    const parsed = new URL(url);
    if (parsed.password) parsed.password = "****";
    return parsed.toString();
  } catch {
    return "(adresse invalide)";
  }
}

/** Le pooler Supabase écrit l'utilisateur « rôle.référence-du-projet » : on garde le rôle. */
export function roleFromDatabaseUrl(url: string): string | null {
  try {
    const user = decodeURIComponent(new URL(url).username);
    return user ? user.split(".")[0] : null;
  } catch {
    return null;
  }
}

export function createDatabase(options: DatabaseOptions): Database {
  const { url, expectedRole, logger, caCert, maxConnections = 5 } = options;

  const declaredRole = roleFromDatabaseUrl(url);
  if (declaredRole !== expectedRole) {
    throw new Error(
      `DATABASE_URL doit utiliser le rôle « ${expectedRole} » (trouvé : « ${declaredRole ?? "aucun"} »). ` +
        "Ne jamais utiliser le compte postgres pour un service.",
    );
  }

  const isLocal = /@(localhost|127\.0\.0\.1)[:/]/.test(url);
  const connectionString = url.replace(/([?&])sslmode=[^&]*&?/, "$1").replace(/[?&]$/, "");
  const pool = new pg.Pool({
    connectionString,
    max: maxConnections,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    // Chiffré vers Supabase ; vérifié quand le certificat est fourni.
    ssl: isLocal ? false : caCert ? { ca: caCert, rejectUnauthorized: true } : { rejectUnauthorized: false },
  });

  if (!isLocal && !caCert) {
    logger.warn("DATABASE_CA_CERT absent : connexion chiffrée, mais certificat du serveur non vérifié.");
  }

  pool.on("error", (err) => {
    logger.error({ err }, "Erreur d'une connexion inactive à la base");
  });

  return {
    query: (text, params) => pool.query(text, params as unknown[]),

    async transaction(work) {
      const client = await pool.connect();
      try {
        await client.query("begin");
        const result = await work(client);
        await client.query("commit");
        return result;
      } catch (err) {
        await client.query("rollback").catch(() => undefined);
        throw err;
      } finally {
        client.release();
      }
    },

    async ping() {
      try {
        const { rows } = await pool.query<{ role: string }>("select current_user as role");
        if (rows[0]?.role !== expectedRole) {
          logger.error({ role: rows[0]?.role, expectedRole }, "Connecté à la base avec un mauvais rôle");
          return false;
        }
        return true;
      } catch (err) {
        logger.error({ err, url: redactDatabaseUrl(url) }, "Base injoignable");
        return false;
      }
    },

    close: () => pool.end(),
  };
}
