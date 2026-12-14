import { HttpError } from "@mamenu/backend-shared";

/**
 * Comptes des patrons : e-mail et mot de passe gérés par Supabase Auth
 * (confirmation de l'e-mail, mot de passe oublié). Le navigateur ne parle
 * jamais directement à Supabase : seul ce service le fait.
 *
 * L'interface permet de remplacer Supabase dans les tests.
 */
export interface OwnerAuthProvider {
  signUp(email: string, password: string, redirectTo?: string): Promise<void>;
  /** null si l'e-mail ou le mot de passe est faux */
  signIn(email: string, password: string): Promise<{ userId: string; email: string } | null>;
  sendPasswordReset(email: string, redirectTo?: string): Promise<void>;
}

export function createSupabaseOwnerAuth(options: {
  supabaseUrl: string;
  anonKey: string;
  fetchImpl?: typeof fetch;
}): OwnerAuthProvider {
  const { supabaseUrl, anonKey, fetchImpl = fetch } = options;
  const base = `${supabaseUrl.replace(/\/$/, "")}/auth/v1`;

  async function call(path: string, body: unknown): Promise<Response> {
    try {
      return await fetchImpl(`${base}${path}`, {
        method: "POST",
        headers: { apikey: anonKey, "content-type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(8_000),
      });
    } catch {
      throw new HttpError(503, "auth_provider_unavailable", "Le service de comptes ne répond pas");
    }
  }

  async function errorCode(res: Response): Promise<string> {
    const data = (await res.json().catch(() => ({}))) as { error_code?: string; code?: string; msg?: string };
    return String(data.error_code ?? data.code ?? data.msg ?? res.status);
  }

  return {
    async signUp(email, password, redirectTo) {
      const res = await call(redirectTo ? `/signup?redirect_to=${encodeURIComponent(redirectTo)}` : "/signup", {
        email,
        password,
      });
      if (res.ok) return;
      const code = await errorCode(res);
      if (code === "weak_password") throw new HttpError(400, "weak_password", "Mot de passe trop faible");
      if (code === "over_email_send_rate_limit" || res.status === 429) {
        throw new HttpError(429, "too_many_requests", "Trop d'essais, réessayez plus tard");
      }
      // « déjà inscrit » et autres cas : même réponse, pour ne pas révéler les comptes existants
      if (res.status >= 500) throw new HttpError(503, "auth_provider_unavailable", "Le service de comptes ne répond pas");
    },

    async signIn(email, password) {
      const res = await call("/token?grant_type=password", { email, password });
      if (res.ok) {
        const data = (await res.json()) as { user?: { id?: string; email?: string } };
        if (!data.user?.id) throw new HttpError(502, "auth_provider_error", "Réponse inattendue du service de comptes");
        return { userId: data.user.id, email: data.user.email ?? email };
      }
      const code = await errorCode(res);
      if (code === "email_not_confirmed") {
        throw new HttpError(403, "email_not_confirmed", "Confirmez d'abord votre e-mail (lien reçu par e-mail)");
      }
      if (res.status === 429) throw new HttpError(429, "too_many_requests", "Trop d'essais, réessayez plus tard");
      if (res.status >= 500) throw new HttpError(503, "auth_provider_unavailable", "Le service de comptes ne répond pas");
      return null;
    },

    async sendPasswordReset(email, redirectTo) {
      const res = await call(redirectTo ? `/recover?redirect_to=${encodeURIComponent(redirectTo)}` : "/recover", {
        email,
      });
      if (res.status >= 500) throw new HttpError(503, "auth_provider_unavailable", "Le service de comptes ne répond pas");
    },
  };
}
