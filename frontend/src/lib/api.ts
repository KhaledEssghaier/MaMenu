// Le frontend ne parle qu'à la gateway, jamais directement aux microservices.
export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000").replace(/\/$/, "");

export type ServiceState = "ok" | "degraded" | "down";

export interface ServicesHealth {
  gateway: "ok";
  status: "ok" | "degraded";
  services: { name: string; status: ServiceState }[];
}

export async function fetchServicesHealth(signal?: AbortSignal): Promise<ServicesHealth> {
  const res = await fetch(`${API_URL}/health/services`, { signal, cache: "no-store" });
  // 503 = au moins un service arrêté : la réponse reste lisible
  if (!res.ok && res.status !== 503) throw new Error(`Gateway : ${res.status}`);
  return res.json();
}

// ---------------------------------------------------------------------------
// Appels à l'API MaMenu (à travers la gateway)
// ---------------------------------------------------------------------------

/** Erreur renvoyée par l'API : `code` sert à choisir le message traduit. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export interface ApiOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  /** Objet envoyé en JSON, ou fichier (Blob) envoyé tel quel */
  body?: unknown;
  /** Jeton de connexion (patron ou employé) */
  token?: string | null;
  /** Jeton de la tablette liée */
  deviceToken?: string | null;
  signal?: AbortSignal;
}

export async function api<T = unknown>(path: string, options: ApiOptions = {}): Promise<T> {
  const headers: Record<string, string> = {};
  const isFile = typeof Blob !== "undefined" && options.body instanceof Blob;
  if (options.body !== undefined) headers["content-type"] = isFile ? (options.body as Blob).type : "application/json";
  if (options.token) headers.authorization = `Bearer ${options.token}`;
  if (options.deviceToken) headers["x-device-token"] = options.deviceToken;

  let res: Response;
  try {
    res = await fetch(`${API_URL}/api${path}`, {
      method: options.method ?? "GET",
      headers,
      body: options.body === undefined ? undefined : isFile ? (options.body as Blob) : JSON.stringify(options.body),
      signal: options.signal ?? AbortSignal.timeout(65_000), // les services gratuits peuvent se réveiller lentement
      cache: "no-store",
    });
  } catch {
    throw new ApiError(0, "network", "Pas de connexion");
  }
  if (res.status === 204) return undefined as T;
  const data = (await res.json().catch(() => ({}))) as { error?: { code?: string; message?: string } };
  if (!res.ok) {
    throw new ApiError(res.status, data.error?.code ?? "generic", data.error?.message ?? `Erreur ${res.status}`);
  }
  return data as T;
}
