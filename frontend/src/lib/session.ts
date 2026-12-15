"use client";

import { useMemo, useSyncExternalStore } from "react";

// Mémoire du navigateur pour les connexions.
// En attendant le nom de domaine commun (mamenu.tn / api.mamenu.tn), les jetons
// sont gardés ici ; ils passeront ensuite dans des cookies sécurisés.

const KEYS = {
  owner: "mamenu.owner",
  device: "mamenu.device",
  staff: "mamenu.staff",
  cafe: "mamenu.cafe",
} as const;

export interface StoredSession {
  token: string;
  expiresAt: string;
  name?: string;
}

function read<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

const CHANGE_EVENT = "mamenu:session";

function write(key: string, value: unknown): void {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // navigation privée : la connexion ne survit pas au rechargement
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onChange); // autres onglets
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

function rawValue(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

/**
 * Valeur gardée dans le navigateur, mise à jour à chaque changement.
 * `undefined` pendant le rendu serveur (on ne sait pas encore).
 */
export function useStored<T>(name: keyof typeof KEYS): T | null | undefined {
  const raw = useSyncExternalStore(
    subscribe,
    () => rawValue(KEYS[name]),
    () => undefined,
  );
  return useMemo(() => {
    if (raw === undefined) return undefined;
    if (raw === null) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }, [raw]);
}

/** Session encore valable (non expirée), ou null. */
export function isValid(s: StoredSession | null | undefined): s is StoredSession {
  return !!s && new Date(s.expiresAt).getTime() > Date.now();
}

function valid(session: StoredSession | null): StoredSession | null {
  return isValid(session) ? session : null;
}

export const session = {
  owner: () => valid(read<StoredSession>(KEYS.owner)),
  setOwner: (s: StoredSession | null) => write(KEYS.owner, s),

  staff: () => valid(read<StoredSession>(KEYS.staff)),
  setStaff: (s: StoredSession | null) => write(KEYS.staff, s),

  device: () => read<{ token: string; establishmentId: string; label: string }>(KEYS.device),
  setDevice: (d: { token: string; establishmentId: string; label: string } | null) => write(KEYS.device, d),

  cafe: () => read<string>(KEYS.cafe),
  setCafe: (id: string | null) => write(KEYS.cafe, id),
};
