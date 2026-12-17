"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { KeyRound, MonitorSmartphone, Plus, Trash2 } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { usePro, useAction } from "./pro/shell";
import { IconButton, NoCafe } from "./tables-manager";
import { useConfirm } from "./ui/confirm";
import { PageHeader, Section, SkeletonRows } from "./ui/page-header";
import { Sheet } from "./ui/sheet";

type Role = "manager" | "waiter" | "chef";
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
  const { cafe, cafes, call } = usePro();
  const { busy, run } = useAction();
  const confirm = useConfirm();
  const cafeId = cafe?.id ?? null;

  const [members, setMembers] = useState<Member[] | null>(null);
  const [loadedAt, setLoadedAt] = useState(0);
  const [devices, setDevices] = useState<Device[]>([]);
  const [adding, setAdding] = useState(false);

  // Formulaire d'ajout
  const [name, setName] = useState("");
  const [role, setRole] = useState<Role>("waiter");
  const [pin, setPin] = useState("");
  // Changement de PIN
  const [pinFor, setPinFor] = useState<Member | null>(null);
  const [newPin, setNewPin] = useState("");
  // Code d'association
  const [linkCode, setLinkCode] = useState<LinkCode | null>(null);
  const [now, setNow] = useState(0);
  const [linkUrl, setLinkUrl] = useState("/comptoir/lier");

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
    if (!cafeId) return;
    void run(() => load(cafeId));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cafeId]);

  // Compte à rebours du code d'association
  useEffect(() => {
    if (!linkCode) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [linkCode]);

  const addMember = (e: FormEvent) => {
    e.preventDefault();
    if (!cafeId) return;
    const added = name;
    void run(
      async () => {
        await call("/auth/staff", { method: "POST", body: { establishmentId: cafeId, name, role, pin } });
        setName("");
        setPin("");
        setAdding(false);
        await load(cafeId);
      },
      t("added", { name: added }),
    );
  };

  const savePin = (member: Member) => (e: FormEvent) => {
    e.preventDefault();
    void run(
      async () => {
        await call(`/auth/staff/${member.id}/pin`, { method: "PUT", body: { pin: newPin } });
        setPinFor(null);
        setNewPin("");
        if (cafeId) await load(cafeId);
      },
      t("pinSaved", { name: member.name }),
    );
  };

  const setActive = (member: Member, active: boolean) =>
    run(async () => {
      await call(`/auth/staff/${member.id}`, { method: "PATCH", body: { active } });
      if (cafeId) await load(cafeId);
    });

  const newLinkCode = () =>
    run(async () => {
      if (!cafeId) return;
      setLinkCode(
        await call<LinkCode>("/auth/devices/link-codes", { method: "POST", body: { establishmentId: cafeId } }),
      );
      setNow(Date.now());
      setLinkUrl(`${window.location.host}/${window.location.pathname.split("/")[1] || "fr"}/comptoir/lier`);
    });

  const removeDevice = async (device: Device) => {
    const ok = await confirm({
      title: t("removeTitle", { label: device.label }),
      body: t("removeConfirm", { label: device.label }),
      confirmLabel: t("remove"),
      danger: true,
    });
    if (!ok) return;
    void run(
      async () => {
        await call(`/auth/devices/${device.id}`, { method: "DELETE" });
        if (cafeId) await load(cafeId);
      },
      t("removed", { label: device.label }),
    );
  };

  const revokeAll = async () => {
    if (!cafeId) return;
    const ok = await confirm({
      title: t("revokeAll"),
      body: t("revokeAllConfirm"),
      confirmLabel: t("revokeAll"),
      danger: true,
    });
    if (!ok) return;
    let done = "";
    void run(
      async () => {
        const res = await call<{ revoked: number }>("/auth/sessions/revoke-all", {
          method: "POST",
          body: { establishmentId: cafeId },
        });
        done = `${t("revokedCount", { count: res.revoked })} ${t("revokeDelay")}`;
      },
      () => done,
    );
  };

  const codeMinutesLeft = linkCode ? Math.ceil((new Date(linkCode.expiresAt).getTime() - now) / 60_000) : 0;
  const codeExpired = linkCode !== null && codeMinutesLeft <= 0;

  if (cafes !== null && !cafe) return <NoCafe />;

  return (
    <>
      <PageHeader
        title={t("title")}
        description={t("subtitle")}
        actions={
          cafeId && (
            <button type="button" className="btn-primary" onClick={() => setAdding(true)}>
              <Plus aria-hidden className="size-4" />
              {tTeam("addMember")}
            </button>
          )
        }
      />

      {members === null || !cafeId ? (
        <SkeletonRows rows={3} />
      ) : (
        <>
          {/* Employés */}
          <Section title={t("members")} description={t("membersHelp")} id="members-title">
            {members.length === 0 ? (
              <div className="flex flex-col items-start gap-3">
                <p className="text-muted">{t("none")}</p>
                <button type="button" className="btn-secondary" onClick={() => setAdding(true)}>
                  <Plus aria-hidden className="size-4" />
                  {tTeam("addMember")}
                </button>
              </div>
            ) : (
              <ul className="flex flex-col">
                {members.map((m) => (
                  <li
                    key={m.id}
                    className="flex flex-wrap items-center gap-3 border-t border-line py-3 first:border-t-0 first:pt-0"
                  >
                    <span
                      aria-hidden
                      className={`grid size-10 shrink-0 place-items-center rounded-full text-[15px] font-semibold ${
                        m.active ? "bg-crema-soft text-crema" : "bg-raised text-faint"
                      }`}
                    >
                      {m.name.trim().charAt(0).toUpperCase()}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className={`font-medium ${m.active ? "" : "text-faint"}`}>{m.name}</p>
                      <p className="flex flex-wrap items-center gap-1.5 text-sm text-muted">
                        {tRoles(m.role)}
                        {!m.active && <span className="badge">{t("inactive")}</span>}
                        {m.lockedUntil && new Date(m.lockedUntil).getTime() > loadedAt && (
                          <span className="badge badge-danger">{t("locked")}</span>
                        )}
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        className="btn-quiet"
                        onClick={() => {
                          setPinFor(m);
                          setNewPin("");
                        }}
                      >
                        <KeyRound aria-hidden className="size-4" />
                        {tTeam("resetPin")}
                      </button>
                      <input
                        type="checkbox"
                        role="switch"
                        className="switch"
                        checked={m.active}
                        disabled={busy}
                        aria-label={t("activeLabel", { name: m.name })}
                        title={m.active ? tTeam("deactivate") : t("activate")}
                        onChange={() => void setActive(m, !m.active)}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          {/* Appareils du comptoir */}
          <Section title={t("devicesTitle")} description={t("devicesHelp")} id="devices-title">
            {devices.length === 0 ? (
              <p className="text-muted">{t("noDevices")}</p>
            ) : (
              <ul className="flex flex-col">
                {devices.map((d) => (
                  <li
                    key={d.id}
                    className="flex items-center gap-3 border-t border-line py-3 first:border-t-0 first:pt-0"
                  >
                    <MonitorSmartphone aria-hidden className="size-5 shrink-0 text-faint" />
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">{d.label}</p>
                      <p className="text-sm text-muted">
                        {d.lastSeenAt
                          ? t("lastSeen", {
                              date: format.dateTime(new Date(d.lastSeenAt), { dateStyle: "short", timeStyle: "short" }),
                            })
                          : t("never")}
                      </p>
                    </div>
                    <IconButton label={t("remove")} danger disabled={busy} onClick={() => void removeDevice(d)}>
                      <Trash2 className="size-[18px]" />
                    </IconButton>
                  </li>
                ))}
              </ul>
            )}

            {linkCode && !codeExpired ? (
              <div className="rounded-xl border border-crema/40 bg-crema-soft p-5" role="status">
                <p className="text-sm text-muted">{t("codeTitle")}</p>
                <p className="num my-2 text-5xl font-semibold tracking-[0.3em] text-crema" dir="ltr">
                  {linkCode.code}
                </p>
                <p className="text-sm text-muted">{t("codeHelp", { url: linkUrl })}</p>
                <p className="mt-1 text-sm text-faint">{t("codeExpires", { minutes: codeMinutesLeft })}</p>
              </div>
            ) : (
              <div className="flex flex-col items-start gap-2">
                {codeExpired && <p className="text-sm text-muted">{t("codeExpired")}</p>}
                <button type="button" className="btn-secondary" disabled={busy} onClick={() => void newLinkCode()}>
                  <MonitorSmartphone aria-hidden className="size-4" />
                  {t("linkDevice")}
                </button>
              </div>
            )}
          </Section>

          <Section title={t("revokeAll")} description={t("revokeDelay")} id="revoke-title">
            <button type="button" className="btn-danger self-start" disabled={busy} onClick={() => void revokeAll()}>
              {t("revokeAll")}
            </button>
          </Section>
        </>
      )}

      {adding && (
        <Sheet
          title={tTeam("addMember")}
          onClose={() => setAdding(false)}
          onSubmit={addMember}
          footer={
            <>
              <button type="submit" className="btn-primary" disabled={busy || pin.length !== 4 || !name.trim()}>
                {tCommon("add")}
              </button>
              <button type="button" className="btn-secondary" onClick={() => setAdding(false)}>
                {tCommon("cancel")}
              </button>
            </>
          }
        >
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
          <fieldset>
            <legend className="label">{tTeam("role")}</legend>
            <div className="grid gap-2 sm:grid-cols-3">
              {ROLES.map((r) => (
                <label
                  key={r}
                  className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-3 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-crema ${
                    role === r ? "border-crema bg-crema-soft text-crema" : "border-line text-muted"
                  }`}
                >
                  <input
                    type="radio"
                    name="new-role"
                    className="sr-only"
                    checked={role === r}
                    onChange={() => setRole(r)}
                  />
                  {tRoles(r)}
                </label>
              ))}
            </div>
          </fieldset>
          <div>
            <label htmlFor="new-pin" className="label">
              {tTeam("pin")}
            </label>
            <input
              id="new-pin"
              className="field num w-40 text-xl tracking-[0.5em]"
              dir="ltr"
              inputMode="numeric"
              autoComplete="off"
              required
              pattern="[0-9]{4}"
              maxLength={4}
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
            />
            <p className="help">{t("pinHelp")}</p>
          </div>
        </Sheet>
      )}

      {pinFor && (
        <Sheet
          title={t("newPinFor", { name: pinFor.name })}
          onClose={() => setPinFor(null)}
          onSubmit={savePin(pinFor)}
          footer={
            <>
              <button type="submit" className="btn-primary" disabled={busy || newPin.length !== 4}>
                {t("savePin")}
              </button>
              <button type="button" className="btn-secondary" onClick={() => setPinFor(null)}>
                {tCommon("cancel")}
              </button>
            </>
          }
        >
          <div>
            <label htmlFor={`pin-${pinFor.id}`} className="label">
              {t("newPin")}
            </label>
            <input
              id={`pin-${pinFor.id}`}
              className="field num w-40 text-xl tracking-[0.5em]"
              dir="ltr"
              inputMode="numeric"
              autoComplete="off"
              required
              pattern="[0-9]{4}"
              maxLength={4}
              value={newPin}
              onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ""))}
            />
            <p className="help">{t("pinHelp")}</p>
          </div>
        </Sheet>
      )}
    </>
  );
}
