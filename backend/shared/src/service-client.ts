import { HttpError } from "./errors.js";

/**
 * Appel d'un microservice par un autre, sur ses routes /internal/…,
 * avec le jeton interne. Ces routes ne sont jamais accessibles depuis
 * internet : la gateway les bloque.
 */
export interface ServiceClient {
  get<T>(path: string): Promise<T>;
}

export function createServiceClient(options: {
  baseUrl: string;
  internalToken: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}): ServiceClient {
  const { baseUrl, internalToken, timeoutMs = 4_000, fetchImpl = fetch } = options;
  return {
    async get<T>(path: string): Promise<T> {
      let res: Response;
      try {
        res = await fetchImpl(`${baseUrl.replace(/\/$/, "")}${path}`, {
          headers: { "x-internal-token": internalToken },
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch {
        throw new HttpError(503, "dependency_unavailable", "Un service nécessaire ne répond pas");
      }
      if (res.status === 404) throw new HttpError(404, "not_found", "Introuvable");
      if (!res.ok) throw new HttpError(502, "dependency_error", "Un service nécessaire a répondu une erreur");
      return (await res.json()) as T;
    },
  };
}
