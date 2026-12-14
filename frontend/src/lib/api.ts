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
