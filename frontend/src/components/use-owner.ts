"use client";

import { useCallback, useEffect } from "react";
import { useRouter } from "@/i18n/navigation";
import { api, ApiError, type ApiOptions } from "@/lib/api";
import { isValid, session, useStored, type StoredSession } from "@/lib/session";

/**
 * Patron connecté : renvoie un appel d'API qui ajoute son jeton, et renvoie
 * vers la page de connexion si le jeton manque ou a expiré.
 */
export function useOwner() {
  const router = useRouter();
  const stored = useStored<StoredSession>("owner");
  const owner = isValid(stored) ? stored : null;
  const token = owner?.token ?? null;

  useEffect(() => {
    // undefined = rendu serveur, on attend le navigateur
    if (stored !== undefined && !isValid(stored)) router.replace("/connexion");
  }, [stored, router]);

  const logout = useCallback(() => {
    session.setOwner(null);
    router.replace("/connexion");
  }, [router]);

  const call = useCallback(
    async <T,>(path: string, options: Omit<ApiOptions, "token"> = {}): Promise<T> => {
      try {
        return await api<T>(path, { ...options, token });
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) logout();
        throw err;
      }
    },
    [token, logout],
  );

  return { ready: token !== null, email: owner?.name ?? "", token, call, logout };
}
