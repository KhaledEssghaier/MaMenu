"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { session } from "@/lib/session";
import { ProHeader } from "./pro-header";
import { useApiErrorMessage } from "./use-api-error";
import { useOwner } from "./use-owner";

type Role = "manager" | "waiter" | "chef";
interface Cafe {
  id: string;
  name: string;
}
interface Member {
  id: string;
  name: string;
  role: Role;
  active: boolean;
  lockedUntil: string | null;
}
interface Device {
  id: string;
  label: string;
  lastSeenAt: string | null;
}
interface LinkCode {
  code: string;
  expiresAt: string;
}

const ROLES: Role[] = ["waiter", "manager", "chef"];

export function TeamManager() {
  const t = useTranslations("teamPage");
  const tRoles = useTranslations("pro.team.roles");
  const tTeam = useTranslations("pro.team");
  const tCommon = useTranslations("common");
  const format = useFormatter();
  const { ready, email, call, logout } = useOwner();
  const message = useApiErrorMessage();

  const [cafes, setCafes] = useState<Cafe[]>([]);
  const [cafeId, setCafeId] = useState<string | null>(null);
  const [members, setMembers] = useState<Member[] | null>(null);
  const [loadedAt, setLoadedAt] = useState(0);
  const [devices, setDevices] = useState<Device[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Formulaire d'ajout
  const [name, setName] = useState("");
  const [role, setRole] = useState<Role>("waiter");
  const [pin, setPin] = useState("");
  // Changement de PIN
  const [pinFor, setPinFor] = useState<string | null>(null);
  const [newPin, setNewPin] = useState("");
  // Code d'association
  const [linkCode, setLinkCode] = useState<LinkCode | null>(null);
  const [now, setNow] = useState(0);
  const [linkUrl, setLinkUrl] = useState("/comptoir/lier");

  const act = useCallback(
    async (work: () => Promise<void>) => {
      setBusy(true);
      setError(null);
      setNotice(null);
      try {
        await work();
      } catch (err) {
        setError(message(err));
      } finally {
        setBusy(false);
      }
    },
    [message],
  );

  const load = useCallback(
    async (id: string) => {
      const [staff, devs] = await Promise.all([
        call<{ staff: Member[] }>(`/auth/staff?establishmentId=${id}`),
        call<{ devices: Device[] }>(`/auth/devices?establishmentId=${id}`),
      ]);
      setMembers(staff.staff);
      setDevices(devs.devices);
      setLoadedAt(Date.now());
    },
    [call],
  );

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    (async () => {
      const res = await call<{ establishments: Cafe[] }>("/establishments/mine");
      if (cancelled) return;
      setCafes(res.establishments);
      const stored = session.cafe();
      const chosen = res.establishments.find((c) => c.id === stored)?.id ?? res.establishments[0]?.id ?? null;
      setCafeId(chosen);
      if (chosen) await load(chosen);
      else setMembers([]);
    })().catch((err) => {
      if (!cancelled) setError(message(err));
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  // Compte à rebours du code d'association
  useEffect(() => {
    if (!linkCode) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [linkCode]);

  const chooseCafe = (id: string) => {
    setCafeId(id);
    session.setCafe(id);
    setLinkCode(null);
    setMembers(null);
    void act(() => load(id));
  };

  const addMember = (e: FormEvent) => {
    e.preventDefault();
    if (!cafeId) return;
    void act(async () => {
      await call("/auth/staff", { method: "POST", body: { establishmentId: cafeId, name, role, pin } });
      setNotice(t("added", { name }));
      setName("");
      setPin("");
      await load(cafeId);
    });
  };

  const savePin = (member: Member) => (e: FormEvent) => {
    e.preventDefault();
    void act(async () => {
      await call(`/auth/staff/${member.id}/pin`, { method: "PUT", body: { pin: newPin } });
      setNotice(t("pinSaved", { name: member.name }));
      setPinFor(null);
      setNewPin("");
      if (cafeId) await load(cafeId);
    });
  };

  const setActive = (member: Member, active: boolean) =>
    act(async () => {
      await call(`/auth/staff/${member.id}`, { method: "PATCH", body: { active } });
      if (cafeId) await load(cafeId);
    });

  const newLinkCode = () =>
    act(async () => {
      if (!cafeId) return;
      setLinkCode(await call<LinkCode>("/auth/devices/link-codes", { method: "POST", body: { establishmentId: cafeId } }));
      setNow(Date.now());
      setLinkUrl(`${window.location.host}/${window.location.pathname.split("/")[1] || "fr"}/comptoir/lier`);
    });

  const removeDevice = (device: Device) => {
    if (!window.confirm(t("removeConfirm", { label: device.label }))) return;
    void act(async () => {
      await call(`/auth/devices/${device.id}`, { method: "DELETE" });
      if (cafeId) await load(cafeId);
    });
  };

  const revokeAll = () => {
    if (!cafeId || !window.confirm(t("revokeAllConfirm"))) return;
    void act(async () => {
      const res = await call<{ revoked: number }>("/auth/sessions/revoke-all", {
        method: "POST",
        body: { establishmentId: cafeId },
      });
      setNotice(`${t("revokedCount", { count: res.revoked })} ${t("revokeDelay")}`);
    });
  };

  const codeMinutesLeft = linkCode ? Math.ceil((new Date(linkCode.expiresAt).getTime() - now) / 60_000) : 0;
  const codeExpired = linkCode !== null && codeMinutesLeft <= 0;

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-6">
      <ProHeader email={email} onLogout={logout} />
      <div className="flex flex-wrap items-end gap-3">
        <div className="me-auto">
          <Link href="/pro" className="text-sm text-accent underline-offset-2 hover:underline">
            ← {t("backToPro")}
          </Link>
          <h1 className="text-3xl font-bold">{t("title")}</h1>
          <p className="text-stone-600">{t("subtitle")}</p>
        </div>
        {cafes.length > 1 && cafeId && (
          <select
            aria-label={t("backToPro")}
            className="field w-auto"
            value={cafeId}
            onChange={(e) => chooseCafe(e.target.value)}
          >
            {cafes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        )}
      </div>

      <div aria-live="polite" className="flex flex-col gap-2">
        {error && (
          <p role="alert" className="alert-error">
            {error}
          </p>
        )}
        {notice && (
          <p role="status" className="alert-ok">
            {notice}
          </p>
        )}
      </div>

      {members === null && !error && <p className="text-stone-600">{tCommon("loading")}</p>}

      {members !== null && cafeId && (
        <>
          {/* Employés */}
          <section className="card-3d flex flex-col gap-4 p-5" aria-labelledby="members-title">
            <h2 id="members-title" className="text-xl font-bold">
              {t("members")}
            </h2>
            {members.length === 0 ? (
              <p className="text-stone-600">{t("none")}</p>
            ) : (
              <ul className="divide-y divide-stone-200">
                {members.map((m) => (
                  <li key={m.id} className="flex flex-col gap-3 py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold">{m.name}</span>
                      <span className="rounded-full bg-stone-100 px-2 py-0.5 text-sm text-stone-700">{tRoles(m.role)}</span>
                      {!m.active && (
                        <span className="rounded-full bg-stone-200 px-2 py-0.5 text-sm text-stone-600">{t("inactive")}</span>
                      )}
                      {m.lockedUntil && new Date(m.lockedUntil).getTime() > loadedAt && (
                        <span className="rounded-full bg-red-50 px-2 py-0.5 text-sm text-red-700">{t("locked")}</span>
                      )}
                      <span className="ms-auto flex gap-2">
                        <button
                          type="button"
                          className="btn-ghost"
                          onClick={() => {
                            setPinFor(pinFor === m.id ? null : m.id);
                            setNewPin("");
                          }}
                          aria-expanded={pinFor === m.id}
                        >
                          {tTeam("resetPin")}
                        </button>
                        <button
                          type="button"
                          className={`btn-ghost ${m.active ? "btn-danger" : ""}`}
                          disabled={busy}
                          onClick={() => void setActive(m, !m.active)}
                        >
                          {m.active ? tTeam("deactivate") : t("activate")}
                        </button>
                      </span>
                    </div>
                    {pinFor === m.id && (
                      <form onSubmit={savePin(m)} className="flex flex-wrap items-end gap-2">
                        <div>
                          <label htmlFor={`pin-${m.id}`} className="label">
                            {t("newPin")}
                          </label>
                          <input
                            id={`pin-${m.id}`}
                            className="field w-32 tracking-[0.4em]"
                            dir="ltr"
                            inputMode="numeric"
                            autoComplete="off"
                            required
                            pattern="[0-9]{4}"
                            maxLength={4}
                            value={newPin}
                            onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ""))}
                          />
                        </div>
                        <button type="submit" className="btn-primary" disabled={busy || newPin.length !== 4}>
                          {t("savePin")}
                        </button>
                      </form>
                    )}
                  </li>
                ))}
              </ul>
            )}

            <form onSubmit={addMember} className="grid gap-3 border-t border-stone-200 pt-4 sm:grid-cols-[1fr_auto_auto_auto] sm:items-end">
              <h3 className="font-semibold sm:col-span-4">{tTeam("addMember")}</h3>
              <div>
                <label htmlFor="new-name" className="label">
                  {tTeam("name")}
                </label>
                <input
                  id="new-name"
                  className="field"
                  required
                  maxLength={40}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              <div>
                <label htmlFor="new-role" className="label">
                  {tTeam("role")}
                </label>
                <select id="new-role" className="field" value={role} onChange={(e) => setRole(e.target.value as Role)}>
                  {ROLES.map((r) => (
                    <option key={r} value={r}>
                      {tRoles(r)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="new-pin" className="label">
                  {tTeam("pin")}
                </label>
                <input
                  id="new-pin"
                  className="field w-32 tracking-[0.4em]"
                  dir="ltr"
                  inputMode="numeric"
                  autoComplete="off"
                  required
                  pattern="[0-9]{4}"
                  maxLength={4}
                  value={pin}
                  onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
                />
              </div>
              <button type="submit" className="btn-primary" disabled={busy || pin.length !== 4 || !name.trim()}>
                {tCommon("add")}
              </button>
            </form>
          </section>

          {/* Appareils du comptoir */}
          <section className="card-3d flex flex-col gap-4 p-5" aria-labelledby="devices-title">
            <div>
              <h2 id="devices-title" className="text-xl font-bold">
                {t("devicesTitle")}
              </h2>
              <p className="text-stone-600">{t("devicesHelp")}</p>
            </div>
            {devices.length === 0 ? (
              <p className="text-stone-600">{t("noDevices")}</p>
            ) : (
              <ul className="divide-y divide-stone-200">
                {devices.map((d) => (
                  <li key={d.id} className="flex items-center gap-3 py-3">
                    <div className="me-auto">
                      <p className="font-semibold">{d.label}</p>
                      <p className="text-sm text-stone-500">
                        {d.lastSeenAt
                          ? t("lastSeen", { date: format.dateTime(new Date(d.lastSeenAt), { dateStyle: "short", timeStyle: "short" }) })
                          : t("never")}
                      </p>
                    </div>
                    <button type="button" className="btn-ghost btn-danger" disabled={busy} onClick={() => removeDevice(d)}>
                      {t("remove")}
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {linkCode && !codeExpired ? (
              <div className="rounded-2xl bg-[#14161B] p-5 text-white" role="status">
                <p className="text-sm text-stone-300">{t("codeTitle")}</p>
                <p className="my-2 text-5xl font-bold tracking-[0.3em]" dir="ltr">
                  {linkCode.code}
                </p>
                <p className="text-sm text-stone-300">{t("codeHelp", { url: linkUrl })}</p>
                <p className="mt-1 text-sm text-stone-400">{t("codeExpires", { minutes: codeMinutesLeft })}</p>
              </div>
            ) : (
              <>
                {codeExpired && <p className="text-sm text-stone-600">{t("codeExpired")}</p>}
                <button type="button" className="btn-primary self-start" disabled={busy} onClick={() => void newLinkCode()}>
                  {t("linkDevice")}
                </button>
              </>
            )}
          </section>

          <section className="flex flex-col gap-2">
            <button type="button" className="btn-ghost btn-danger self-start" disabled={busy} onClick={revokeAll}>
              {t("revokeAll")}
            </button>
            <p className="text-sm text-stone-500">{t("revokeDelay")}</p>
          </section>
        </>
      )}
    </main>
  );
}
