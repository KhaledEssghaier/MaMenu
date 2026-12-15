"use client";

import { useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Link, useRouter } from "@/i18n/navigation";
import { api } from "@/lib/api";
import { session } from "@/lib/session";
import { useApiErrorMessage } from "./use-api-error";

interface LoginResponse {
  token: string;
  expiresAt: string;
  user: { id: string; email: string };
}

function useSubmit() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const message = useApiErrorMessage();
  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, run };
}

function EmailField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const t = useTranslations("auth");
  return (
    <div>
      <label htmlFor="email" className="label">
        {t("email")}
      </label>
      <input
        id="email"
        type="email"
        dir="ltr"
        autoComplete="email"
        required
        className="field"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

function PasswordField({
  value,
  onChange,
  autoComplete,
  help,
}: {
  value: string;
  onChange: (v: string) => void;
  autoComplete: "current-password" | "new-password";
  help?: string;
}) {
  const t = useTranslations("auth");
  return (
    <div>
      <label htmlFor="password" className="label">
        {t("password")}
      </label>
      <input
        id="password"
        type="password"
        dir="ltr"
        autoComplete={autoComplete}
        required
        minLength={autoComplete === "new-password" ? 8 : 1}
        className="field"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-describedby={help ? "password-help" : undefined}
      />
      {help && (
        <p id="password-help" className="mt-1 text-sm text-stone-500">
          {help}
        </p>
      )}
    </div>
  );
}

export function OwnerLoginForm() {
  const t = useTranslations("auth");
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const { busy, error, run } = useSubmit();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const res = await api<LoginResponse>("/auth/owner/login", { method: "POST", body: { email, password } });
      session.setOwner({ token: res.token, expiresAt: res.expiresAt, name: res.user.email });
      router.push("/pro");
    });
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate={false}>
      <EmailField value={email} onChange={setEmail} />
      <PasswordField value={password} onChange={setPassword} autoComplete="current-password" />
      {error && (
        <p role="alert" className="alert-error">
          {error}
        </p>
      )}
      <button type="submit" className="btn-primary w-full" disabled={busy}>
        {t("login")}
      </button>
      <div className="flex flex-col gap-2 text-sm">
        <Link href="/mot-de-passe" className="text-accent underline-offset-2 hover:underline">
          {t("forgot")}
        </Link>
        <p className="text-stone-600">
          {t("noAccount")}{" "}
          <Link href="/inscription" className="font-semibold text-accent underline-offset-2 hover:underline">
            {t("createAccount")}
          </Link>
        </p>
        <p className="text-stone-500">{t("staffAccess")}</p>
      </div>
    </form>
  );
}

export function OwnerSignupForm() {
  const t = useTranslations("auth");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const { busy, error, run } = useSubmit();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      await api("/auth/owner/signup", { method: "POST", body: { email, password } });
      setSentTo(email);
    });
  };

  if (sentTo) {
    return (
      <div className="flex flex-col gap-4">
        <p role="status" className="alert-ok">
          {t("signupSent", { email: sentTo })}
        </p>
        <Link href="/connexion" className="btn-primary w-full">
          {t("backToLogin")}
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <EmailField value={email} onChange={setEmail} />
      <PasswordField value={password} onChange={setPassword} autoComplete="new-password" help={t("passwordHelp")} />
      {error && (
        <p role="alert" className="alert-error">
          {error}
        </p>
      )}
      <button type="submit" className="btn-primary w-full" disabled={busy}>
        {t("signup")}
      </button>
      <p className="text-sm text-stone-600">
        {t("haveAccount")}{" "}
        <Link href="/connexion" className="font-semibold text-accent underline-offset-2 hover:underline">
          {t("login")}
        </Link>
      </p>
    </form>
  );
}

export function PasswordResetForm() {
  const t = useTranslations("auth");
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const { busy, error, run } = useSubmit();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      await api("/auth/owner/password-reset", { method: "POST", body: { email } });
      setSent(true);
    });
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <EmailField value={email} onChange={setEmail} />
      {error && (
        <p role="alert" className="alert-error">
          {error}
        </p>
      )}
      {sent && (
        <p role="status" className="alert-ok">
          {t("resetSent")}
        </p>
      )}
      <button type="submit" className="btn-primary w-full" disabled={busy}>
        {t("sendLink")}
      </button>
      <Link href="/connexion" className="text-sm text-accent underline-offset-2 hover:underline">
        {t("backToLogin")}
      </Link>
    </form>
  );
}

/** Lit un paramètre de l'adresse (lien reçu par e-mail), côté navigateur. */
function useLinkParam(name: string): string | null | undefined {
  const params = useSearchParams();
  return params.get(name);
}

/**
 * Page ouverte depuis l'e-mail de confirmation. La confirmation n'a lieu
 * qu'au clic : les antivirus de messagerie qui « ouvrent » les liens ne
 * consomment donc pas le lien à la place du patron.
 */
export function ConfirmEmail() {
  const t = useTranslations("auth");
  const tokenHash = useLinkParam("token_hash");
  const type = useLinkParam("type") === "signup" ? "signup" : "email";
  const [done, setDone] = useState(false);
  const { busy, error, run } = useSubmit();

  if (!tokenHash) {
    return (
      <p role="alert" className="alert-error">
        {t("missingLink")}
      </p>
    );
  }
  if (done) {
    return (
      <div className="flex flex-col gap-4">
        <p role="status" className="alert-ok">
          {t("confirmed")}
        </p>
        <Link href="/connexion" className="btn-primary w-full">
          {t("login")}
        </Link>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      {error && (
        <p role="alert" className="alert-error">
          {error}
        </p>
      )}
      <button
        type="button"
        className="btn-primary w-full"
        disabled={busy}
        onClick={() =>
          void run(async () => {
            await api("/auth/owner/confirm", { method: "POST", body: { tokenHash, type } });
            setDone(true);
          })
        }
      >
        {t("confirmButton")}
      </button>
      {error && (
        <Link href="/connexion" className="text-sm text-accent underline-offset-2 hover:underline">
          {t("backToLogin")}
        </Link>
      )}
    </div>
  );
}

/** Page ouverte depuis l'e-mail « mot de passe oublié ». */
export function NewPasswordForm() {
  const t = useTranslations("auth");
  const tokenHash = useLinkParam("token_hash");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [mismatch, setMismatch] = useState(false);
  const [done, setDone] = useState(false);
  const { busy, error, run } = useSubmit();

  if (!tokenHash) {
    return (
      <p role="alert" className="alert-error">
        {t("missingLink")}
      </p>
    );
  }
  if (done) {
    return (
      <div className="flex flex-col gap-4">
        <p role="status" className="alert-ok">
          {t("passwordUpdated")}
        </p>
        <Link href="/connexion" className="btn-primary w-full">
          {t("login")}
        </Link>
      </div>
    );
  }

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (password !== confirm) {
      setMismatch(true);
      return;
    }
    setMismatch(false);
    void run(async () => {
      await api("/auth/owner/password-update", { method: "POST", body: { tokenHash, password } });
      setDone(true);
    });
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <div>
        <label htmlFor="new-password" className="label">
          {t("newPassword")}
        </label>
        <input
          id="new-password"
          type="password"
          dir="ltr"
          autoComplete="new-password"
          required
          minLength={8}
          className="field"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </div>
      <div>
        <label htmlFor="confirm-password" className="label">
          {t("confirmPassword")}
        </label>
        <input
          id="confirm-password"
          type="password"
          dir="ltr"
          autoComplete="new-password"
          required
          minLength={8}
          className="field"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          aria-invalid={mismatch}
        />
      </div>
      {(mismatch || error) && (
        <p role="alert" className="alert-error">
          {mismatch ? t("passwordsDiffer") : error}
        </p>
      )}
      <button type="submit" className="btn-primary w-full" disabled={busy}>
        {t("savePassword")}
      </button>
    </form>
  );
}
