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
  /** Confirme l'adresse e-mail à partir du lien reçu. Lève 400 si le lien ne vaut plus rien. */
  confirmEmail(tokenHash: string, type: "signup" | "email"): Promise<void>;
  /** Choisit un nouveau mot de passe à partir du lien « mot de passe oublié ». */
  updatePasswordWithRecovery(tokenHash: string, newPassword: string): Promise<void>;
}

const INVALID_LINK = () =>
  new HttpError(400, "invalid_link", "Ce lien n'est plus valable : demandez-en un nouveau");

export function createSupabaseOwnerAuth(options: {
  supabaseUrl: string;
  anonKey: string;
  fetchImpl?: typeof fetch;
}): OwnerAuthProvider {
  const { supabaseUrl, anonKey, fetchImpl = fetch } = options;
  const base = `${supabaseUrl.replace(/\/$/, "")}/auth/v1`;

  async function call(path: string, body: unknown, options: { method?: string; bearer?: string } = {}): Promise<Response> {
    const headers: Record<string, string> = { apikey: anonKey, "content-type": "application/json" };
    if (options.bearer) headers.authorization = `Bearer ${options.bearer}`;
    try {
      return await fetchImpl(`${base}${path}`, {
        method: options.method ?? "POST",
        headers,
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

    async confirmEmail(tokenHash, type) {
      const res = await call("/verify", { type, token_hash: tokenHash });
      if (res.ok) return;
      if (res.status >= 500) throw new HttpError(503, "auth_provider_unavailable", "Le service de comptes ne répond pas");
      throw INVALID_LINK();
    },

    async updatePasswordWithRecovery(tokenHash, newPassword) {
      const verified = await call("/verify", { type: "recovery", token_hash: tokenHash });
      if (!verified.ok) {
        if (verified.status >= 500) throw new HttpError(503, "auth_provider_unavailable", "Le service de comptes ne répond pas");
        throw INVALID_LINK();
      }
      const { access_token: accessToken } = (await verified.json()) as { access_token?: string };
      if (!accessToken) throw INVALID_LINK();
      const res = await call("/user", { password: newPassword }, { method: "PUT", bearer: accessToken });
      if (res.ok) return;
      const code = await errorCode(res);
      if (code === "weak_password") throw new HttpError(400, "weak_password", "Mot de passe trop faible");
      if (code === "same_password") throw new HttpError(400, "same_password", "Choisissez un mot de passe différent de l'ancien");
      if (res.status >= 500) throw new HttpError(503, "auth_provider_unavailable", "Le service de comptes ne répond pas");
      throw INVALID_LINK();
    },
  };
}
