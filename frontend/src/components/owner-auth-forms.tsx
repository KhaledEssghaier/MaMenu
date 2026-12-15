"use client";

import { useState, type FormEvent } from "react";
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
