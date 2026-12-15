import { describe, expect, it } from "vitest";
import { createSupabaseOwnerAuth } from "../src/owner-auth.js";

/** Faux Supabase : répond selon le chemin appelé et garde la trace des appels. */
function fakeSupabase(routes: Record<string, { status: number; body?: unknown }>) {
  const calls: { path: string; method: string; body: unknown; auth: string | null }[] = [];
  const fetchImpl = (async (url: string | URL, init?: RequestInit) => {
    const path = new URL(String(url)).pathname.replace("/auth/v1", "");
    const headers = init?.headers as Record<string, string>;
    calls.push({ path, method: init?.method ?? "GET", body: JSON.parse(String(init?.body ?? "null")), auth: headers.authorization ?? null });
    const route = routes[`${init?.method} ${path}`] ?? { status: 404 };
    return new Response(JSON.stringify(route.body ?? {}), { status: route.status });
  }) as typeof fetch;
  return { calls, auth: createSupabaseOwnerAuth({ supabaseUrl: "https://x.supabase.co", anonKey: "cle-publique", fetchImpl }) };
}

describe("comptes patrons (Supabase Auth)", () => {
  it("confirme l'e-mail avec le jeton du lien", async () => {
    const { calls, auth } = fakeSupabase({ "POST /verify": { status: 200, body: { access_token: "a" } } });
    await auth.confirmEmail("jeton-du-lien-123", "email");
    expect(calls[0]).toMatchObject({ path: "/verify", body: { type: "email", token_hash: "jeton-du-lien-123" } });
  });

  it("refuse un lien de confirmation déjà utilisé ou expiré", async () => {
    const { auth } = fakeSupabase({ "POST /verify": { status: 403, body: { error_code: "otp_expired" } } });
    await expect(auth.confirmEmail("vieux-jeton-123", "email")).rejects.toMatchObject({ status: 400, code: "invalid_link" });
  });

  it("change le mot de passe : vérifie le lien puis met à jour avec la session obtenue", async () => {
    const { calls, auth } = fakeSupabase({
      "POST /verify": { status: 200, body: { access_token: "session-de-recuperation" } },
      "PUT /user": { status: 200, body: {} },
    });
    await auth.updatePasswordWithRecovery("jeton-recuperation", "NouveauMotDePasse9");
    expect(calls[0].body).toEqual({ type: "recovery", token_hash: "jeton-recuperation" });
    expect(calls[1]).toMatchObject({ path: "/user", method: "PUT", auth: "Bearer session-de-recuperation" });
  });

  it("signale un mot de passe trop faible ou identique", async () => {
    const weak = fakeSupabase({
      "POST /verify": { status: 200, body: { access_token: "s" } },
      "PUT /user": { status: 422, body: { error_code: "weak_password" } },
    });
    await expect(weak.auth.updatePasswordWithRecovery("jeton-recuperation", "12345678")).rejects.toMatchObject({ code: "weak_password" });
    const same = fakeSupabase({
      "POST /verify": { status: 200, body: { access_token: "s" } },
      "PUT /user": { status: 422, body: { error_code: "same_password" } },
    });
    await expect(same.auth.updatePasswordWithRecovery("jeton-recuperation", "Ancien12345")).rejects.toMatchObject({ code: "same_password" });
  });

  it("ne change rien si le lien de récupération ne vaut plus rien", async () => {
    const { calls, auth } = fakeSupabase({ "POST /verify": { status: 403 } });
    await expect(auth.updatePasswordWithRecovery("jeton-perime-12", "NouveauMotDePasse9")).rejects.toMatchObject({ code: "invalid_link" });
    expect(calls).toHaveLength(1);
  });

  it("connexion : e-mail non confirmé et identifiants faux", async () => {
    const notConfirmed = fakeSupabase({ "POST /token": { status: 400, body: { error_code: "email_not_confirmed" } } });
    await expect(notConfirmed.auth.signIn("a@b.tn", "x")).rejects.toMatchObject({ code: "email_not_confirmed" });
    const wrong = fakeSupabase({ "POST /token": { status: 400, body: { error_code: "invalid_credentials" } } });
    expect(await wrong.auth.signIn("a@b.tn", "x")).toBeNull();
  });
});
