"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Link, useRouter } from "@/i18n/navigation";
import { api, ApiError } from "@/lib/api";
import { isValid, session, useStored, type StoredSession } from "@/lib/session";
import { useApiErrorMessage } from "./use-api-error";

interface StaffMember {
  id: string;
  name: string;
  role: string;
}

/** Fond sombre du comptoir (maquettes Comptoir-PIN / Mobile-PIN). */
function CounterShell({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex flex-1 flex-col bg-[#0F1115] px-4 py-6 text-[#FAFAF9]">
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col gap-5">{children}</div>
    </main>
  );
}

// ---------------------------------------------------------------------------
// Liaison de la tablette avec le code à 6 chiffres
// ---------------------------------------------------------------------------
export function DeviceLinkForm() {
  const t = useTranslations("device");
  const router = useRouter();
  const message = useApiErrorMessage();
  const [code, setCode] = useState("");
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ deviceToken: string; establishmentId: string }>("/auth/devices/link", {
        method: "POST",
        body: { code, label: label.trim() || t("labelPlaceholder") },
      });
      session.setDevice({ token: res.deviceToken, establishmentId: res.establishmentId, label: label.trim() });
      session.setStaff(null);
      router.replace("/comptoir");
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <CounterShell>
      <h1 className="text-2xl font-bold">{t("linkTitle")}</h1>
      <p className="text-stone-400">{t("linkSubtitle")}</p>
      <form onSubmit={submit} className="flex flex-col gap-4 rounded-[28px] bg-[#16181D] p-5 shadow-[inset_0_1px_0_rgba(255,255,255,.06)]">
        <div>
          <label htmlFor="link-code" className="mb-1.5 block text-sm font-medium text-stone-300">
            {t("code")}
          </label>
          <input
            id="link-code"
            dir="ltr"
            inputMode="numeric"
            autoComplete="one-time-code"
            required
            pattern="[0-9]{6}"
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
            className="h-16 w-full rounded-2xl bg-[#1C1F26] text-center text-3xl font-bold tracking-[0.4em] text-white outline-none focus-visible:ring-4 focus-visible:ring-orange-700/50"
          />
        </div>
        <div>
          <label htmlFor="link-label" className="mb-1.5 block text-sm font-medium text-stone-300">
            {t("label")}
          </label>
          <input
            id="link-label"
            maxLength={60}
            placeholder={t("labelPlaceholder")}
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            className="h-12 w-full rounded-xl bg-[#1C1F26] px-3 text-white placeholder:text-stone-500 outline-none focus-visible:ring-4 focus-visible:ring-orange-700/50"
          />
        </div>
        {error && (
          <p role="alert" className="rounded-xl bg-red-950/60 p-3 text-red-200">
            {error}
          </p>
        )}
        <button type="submit" className="btn-primary" disabled={busy || code.length !== 6}>
          {t("link")}
        </button>
      </form>
    </CounterShell>
  );
}

// ---------------------------------------------------------------------------
// Connexion de l'équipe : choisir son nom, taper son PIN
// ---------------------------------------------------------------------------
export function CounterLogin() {
  const t = useTranslations("counter");
  const tDevice = useTranslations("device");
  const tCommon = useTranslations("common");
  const format = useFormatter();
  const message = useApiErrorMessage();

  const device = useStored<{ token: string; establishmentId: string; label: string }>("device");
  const storedStaff = useStored<StoredSession>("staff");
  const onDuty = device && isValid(storedStaff) ? storedStaff : null;
  const [roster, setRoster] = useState<StaffMember[] | null>(null);
  const [selected, setSelected] = useState<StaffMember | null>(null);
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const unlinked = useCallback(() => {
    session.setDevice(null);
    session.setStaff(null);
  }, []);

  const loadRoster = useCallback(
    async (deviceToken: string) => {
      try {
        const res = await api<{ staff: StaffMember[] }>("/auth/staff/roster", { deviceToken });
        setRoster(res.staff);
        if (res.staff.length === 1) setSelected(res.staff[0]);
      } catch (err) {
        if (err instanceof ApiError && err.code === "device_not_linked") unlinked();
        else setError(message(err));
      }
    },
    [message, unlinked],
  );

  const deviceToken = device?.token;
  useEffect(() => {
    if (!deviceToken || onDuty) return;
    let cancelled = false;
    api<{ staff: StaffMember[] }>("/auth/staff/roster", { deviceToken })
      .then((res) => {
        if (cancelled) return;
        setRoster(res.staff);
        if (res.staff.length === 1) setSelected(res.staff[0]);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof ApiError && err.code === "device_not_linked") unlinked();
        else setError(message(err));
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deviceToken]);

  const login = useCallback(
    async (fullPin: string) => {
      if (!device || !selected) return;
      setBusy(true);
      setError(null);
      try {
        const res = await api<{ token: string; expiresAt: string }>("/auth/staff/login", {
          method: "POST",
          deviceToken: device.token,
          body: { staffId: selected.id, pin: fullPin },
        });
        session.setStaff({ token: res.token, expiresAt: res.expiresAt, name: selected.name });
      } catch (err) {
        if (err instanceof ApiError && err.code === "device_not_linked") unlinked();
        else setError(err instanceof ApiError && err.code === "invalid_pin" ? t("wrongPin") : message(err));
      } finally {
        setPin("");
        setBusy(false);
      }
    },
    [device, selected, message, t, unlinked],
  );

  const press = (digit: string) => {
    if (busy || pin.length >= 4) return;
    const next = pin + digit;
    setPin(next);
    setError(null);
    if (next.length === 4) void login(next);
  };

  // Clavier physique (tablette avec clavier, ordinateur)
  useEffect(() => {
    if (!selected || onDuty) return;
    const onKey = (e: KeyboardEvent) => {
      if (/^[0-9]$/.test(e.key)) press(e.key);
      else if (e.key === "Backspace") setPin((p) => p.slice(0, -1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const lock = async () => {
    const token = onDuty?.token;
    session.setStaff(null);
    setSelected(null);
    if (token) await api("/auth/staff/logout", { method: "POST", token }).catch(() => undefined);
    if (device) void loadRoster(device.token);
  };

  if (device === undefined) return <CounterShell>{null}</CounterShell>;

  if (device === null) {
    return (
      <CounterShell>
        <h1 className="text-2xl font-bold">{t("title")}</h1>
        <p className="text-stone-300">{tDevice("notLinked")}</p>
        <Link href="/comptoir/lier" className="btn-primary">
          {tDevice("goLink")}
        </Link>
      </CounterShell>
    );
  }

  if (onDuty) {
    return (
      <CounterShell>
        <div className="flex items-center gap-3">
          <div className="me-auto">
            <p className="text-sm text-stone-400">{t("online")}</p>
            <h1 className="text-2xl font-bold">{t("hello", { name: onDuty.name ?? "" })}</h1>
          </div>
          <button type="button" onClick={() => void lock()} className="h-12 rounded-2xl bg-[#1C1F26] px-4 font-semibold">
            {t("lock")}
          </button>
        </div>
        <section className="flex flex-1 flex-col items-center justify-center gap-2 rounded-[28px] bg-[#16181D] p-6 text-center">
          <h2 className="text-xl font-bold">{tDevice("serviceTitle")}</h2>
          <p className="text-stone-400">{tDevice("serviceText")}</p>
          <p className="text-sm text-stone-500">
            {tDevice("sessionEnds", { time: format.dateTime(new Date(onDuty.expiresAt), { timeStyle: "short" }) })}
          </p>
        </section>
      </CounterShell>
    );
  }

  return (
    <CounterShell>
      <div>
        <p className="text-sm text-stone-400">
          {t("title")} · {device.label}
        </p>
        <h1 className="text-2xl font-bold">{t("whoIsOnDuty")}</h1>
      </div>

      {roster === null && !error && <p className="text-stone-400">{tCommon("loading")}</p>}
      {roster && roster.length === 0 && <p className="text-stone-300">{tDevice("noStaff")}</p>}

      {roster && roster.length > 0 && (
        <div className="flex gap-2.5 overflow-x-auto pb-1" role="radiogroup" aria-label={t("whoIsOnDuty")}>
          {roster.map((m) => {
            const active = selected?.id === m.id;
            return (
              <button
                key={m.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => {
                  setSelected(m);
                  setPin("");
                  setError(null);
                }}
                className={`flex h-16 shrink-0 items-center gap-2.5 rounded-2xl bg-[#1C1F26] px-3.5 font-semibold ${
                  active ? "border-2 border-[var(--accent)]" : "border border-[#2A2E36]"
                }`}
              >
                <span
                  className={`flex size-9 items-center justify-center rounded-full ${active ? "bg-[var(--accent)]" : "bg-stone-700"}`}
                  aria-hidden
                >
                  {m.name.slice(0, 1).toUpperCase()}
                </span>
                {m.name}
              </button>
            );
          })}
        </div>
      )}

      {selected && (
        <section className="flex flex-1 flex-col items-center gap-5 rounded-[28px] bg-[#16181D] p-5 shadow-[inset_0_1px_0_rgba(255,255,255,.06),0_30px_60px_-30px_rgba(0,0,0,.9)]">
          <div className="text-center">
            <h2 className="text-xl font-bold">{t("hello", { name: selected.name })}</h2>
            <p className="text-sm text-stone-400">{t("enterPin")}</p>
          </div>
          <div className="flex gap-4" role="img" aria-label={t("pinDigits", { count: pin.length })} dir="ltr">
            {[0, 1, 2, 3].map((i) => (
              <span
                key={i}
                className={`size-3.5 rounded-full ${i < pin.length ? "bg-[#FAFAF9]" : "border-2 border-stone-500"}`}
              />
            ))}
          </div>
          <p aria-live="assertive" className="min-h-6 text-center text-red-300">
            {error}
          </p>
          <div className="grid w-full grid-cols-3 gap-3" dir="ltr">
            {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
              <button key={d} type="button" className="key" disabled={busy} onClick={() => press(d)}>
                {d}
              </button>
            ))}
            <button
              type="button"
              className="h-[68px] text-sm font-medium text-stone-400"
              onClick={() => {
                setSelected(null);
                setPin("");
              }}
            >
              {t("changeUser")}
            </button>
            <button type="button" className="key" disabled={busy} onClick={() => press("0")}>
              0
            </button>
            <button
              type="button"
              aria-label={t("erase")}
              className="h-[68px] text-2xl"
              onClick={() => setPin((p) => p.slice(0, -1))}
            >
              ⌫
            </button>
          </div>
        </section>
      )}
      {!selected && error && (
        <p role="alert" className="rounded-xl bg-red-950/60 p-3 text-red-200">
          {error}
        </p>
      )}
    </CounterShell>
  );
}
