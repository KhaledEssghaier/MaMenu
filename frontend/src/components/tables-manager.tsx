"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { groupByZone, pngFileName, qrCardPng, qrUrl, type DiningTable } from "@/lib/qr";
import { session } from "@/lib/session";
import { ProHeader } from "./pro-header";
import { QrImage } from "./qr-image";
import { useApiErrorMessage } from "./use-api-error";
import { useOwner } from "./use-owner";

interface Cafe {
  id: string;
  name: string;
}

export function TablesManager() {
  const t = useTranslations("tablesPage");
  const tCommon = useTranslations("common");
  const { ready, email, call, logout } = useOwner();
  const message = useApiErrorMessage();

  const [cafes, setCafes] = useState<Cafe[]>([]);
  const [cafeId, setCafeId] = useState<string | null>(null);
  const [tables, setTables] = useState<DiningTable[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [one, setOne] = useState({ name: "", zone: "" });
  const [many, setMany] = useState({ prefix: t("defaultPrefix"), from: "1", to: "10", zone: "" });
  const [editing, setEditing] = useState<{ id: string; name: string; zone: string } | null>(null);
  const [origin, setOrigin] = useState<string | undefined>(undefined);

  const reload = useCallback(
    async (id: string) => {
      const res = await call<{ tables: DiningTable[] }>(`/establishments/${id}/tables`);
      setTables(res.tables);
    },
    [call],
  );

  const act = useCallback(
    async (work: () => Promise<void>, done?: string) => {
      setBusy(true);
      setError(null);
      setNotice(null);
      try {
        await work();
        if (done) setNotice(done);
      } catch (err) {
        setError(message(err));
      } finally {
        setBusy(false);
      }
    },
    [message],
  );

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    (async () => {
      const res = await call<{ establishments: Cafe[] }>("/establishments/mine");
      if (cancelled) return;
      setOrigin(window.location.origin);
      setCafes(res.establishments);
      const stored = session.cafe();
      const chosen = res.establishments.find((c) => c.id === stored)?.id ?? res.establishments[0]?.id ?? null;
      setCafeId(chosen);
      if (chosen) await reload(chosen);
      else setTables([]);
    })().catch((err) => {
      if (!cancelled) setError(message(err));
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  const cafe = cafes.find((c) => c.id === cafeId);
  const activeCount = tables?.filter((x) => x.active).length ?? 0;

  const downloadPng = (table: DiningTable) =>
    void act(async () => {
      const blob = await qrCardPng({
        url: qrUrl(table.qrToken, origin),
        cafeName: cafe?.name ?? "MaMenu",
        tableName: table.kind === "takeaway" ? t("takeaway") : table.name,
        scanText: t("scanTextFr"),
        scanTextAr: t("scanTextAr"),
      });
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = pngFileName(table.name);
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
    });

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-6">
      <ProHeader email={email} onLogout={logout} />

      <div className="flex flex-wrap items-end gap-3">
        <div className="me-auto">
          <h1 className="text-3xl font-bold">{t("title")}</h1>
          <p className="text-stone-600">{t("subtitle")}</p>
        </div>
        {cafes.length > 1 && cafeId && (
          <select
            aria-label={t("title")}
            className="field w-auto"
            value={cafeId}
            onChange={(e) => {
              setCafeId(e.target.value);
              session.setCafe(e.target.value);
              setTables(null);
              void act(() => reload(e.target.value));
            }}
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

      {tables === null && !error && <p className="text-stone-600">{tCommon("loading")}</p>}

      {tables !== null && cafeId && (
        <>
          {/* Impression */}
          <section className="card-3d flex flex-col gap-3 p-5" aria-labelledby="print-title">
            <h2 id="print-title" className="text-xl font-bold">
              {t("print")}
            </h2>
            <p className="text-stone-600">{t("printHelp", { count: activeCount })}</p>
            <div className="flex flex-wrap gap-2">
              {(["sheet", "a5", "a4"] as const).map((format, i) => (
                <Link
                  key={format}
                  href={`/pro/tables/imprimer?cafe=${cafeId}&format=${format}`}
                  className={i === 0 ? "btn-primary" : "btn-ghost"}
                  aria-disabled={activeCount === 0}
                >
                  {t(`formats.${format}`)}
                </Link>
              ))}
            </div>
          </section>

          {/* Liste par zone */}
          {groupByZone(tables).map((group) => (
            <section
              key={`${group.takeaway}-${group.zone ?? ""}`}
              className="card-3d flex flex-col gap-3 p-5"
              aria-label={group.takeaway ? t("takeaway") : (group.zone ?? t("noZone"))}
            >
              <h2 className="text-xl font-bold">
                {group.takeaway ? t("takeaway") : (group.zone ?? t("noZone"))}{" "}
                <span className="text-base font-medium text-stone-500">· {group.tables.length}</span>
              </h2>
              {group.takeaway && <p className="text-sm text-stone-600">{t("takeawayHelp")}</p>}
              <ul className="divide-y divide-stone-200">
                {group.tables.map((table) => {
                  const url = qrUrl(table.qrToken, origin);
                  const label = table.kind === "takeaway" ? t("takeaway") : table.name;
                  return (
                    <li key={table.id} className="flex flex-col gap-3 py-3">
                      <div className="flex items-center gap-3">
                        <QrImage
                          url={url}
                          label={t("qrLabel", { name: label })}
                          className={`size-20 shrink-0 rounded-lg border border-stone-200 ${table.active ? "" : "opacity-30"}`}
                        />
                        {editing?.id === table.id ? (
                          <form
                            className="flex flex-1 flex-wrap items-end gap-2"
                            onSubmit={(e) => {
                              e.preventDefault();
                              void act(async () => {
                                await call(`/establishments/tables/${table.id}`, {
                                  method: "PATCH",
                                  body: { name: editing.name, zone: editing.zone.trim() || null },
                                });
                                setEditing(null);
                                await reload(cafeId);
                              }, t("saved"));
                            }}
                          >
                            <div className="min-w-32 flex-1">
                              <label className="label" htmlFor={`tn-${table.id}`}>
                                {t("name")}
                              </label>
                              <input
                                id={`tn-${table.id}`}
                                className="field"
                                required
                                maxLength={40}
                                value={editing.name}
                                onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                              />
                            </div>
                            <div className="min-w-32 flex-1">
                              <label className="label" htmlFor={`tz-${table.id}`}>
                                {t("zone")}
                              </label>
                              <input
                                id={`tz-${table.id}`}
                                className="field"
                                maxLength={40}
                                placeholder={t("zonePlaceholder")}
                                value={editing.zone}
                                onChange={(e) => setEditing({ ...editing, zone: e.target.value })}
                              />
                            </div>
                            <button type="submit" className="btn-primary" disabled={busy}>
                              {tCommon("save")}
                            </button>
                            <button type="button" className="btn-ghost" onClick={() => setEditing(null)}>
                              {tCommon("cancel")}
                            </button>
                          </form>
                        ) : (
                          <div className="min-w-0 flex-1">
                            <p className={`font-semibold ${table.active ? "" : "text-stone-400"}`}>{label}</p>
                            {!table.active && (
                              <span className="rounded-full bg-stone-100 px-2 py-0.5 text-xs">{t("disabled")}</span>
                            )}
                            <a
                              href={url}
                              target="_blank"
                              rel="noreferrer"
                              dir="ltr"
                              className="block truncate text-sm text-stone-500 underline-offset-2 hover:underline"
                            >
                              {url.replace(/^https?:\/\//, "")}
                            </a>
                          </div>
                        )}
                      </div>
                      {editing?.id !== table.id && (
                        <div className="flex flex-wrap gap-1">
                          <button type="button" className="btn-ghost" disabled={busy} onClick={() => downloadPng(table)}>
                            {t("png")}
                          </button>
                          <Link
                            href={`/pro/tables/imprimer?cafe=${cafeId}&format=a5&ids=${table.id}`}
                            className="btn-ghost"
                          >
                            {t("poster")}
                          </Link>
                          {table.kind !== "takeaway" && (
                            <button
                              type="button"
                              className="btn-ghost"
                              onClick={() => setEditing({ id: table.id, name: table.name, zone: table.zone ?? "" })}
                            >
                              {tCommon("edit")}
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn-ghost"
                            disabled={busy}
                            onClick={() =>
                              void act(async () => {
                                await call(`/establishments/tables/${table.id}`, {
                                  method: "PATCH",
                                  body: { active: !table.active },
                                });
                                await reload(cafeId);
                              })
                            }
                          >
                            {table.active ? t("disable") : t("enable")}
                          </button>
                          <button
                            type="button"
                            className="btn-ghost"
                            disabled={busy}
                            onClick={() => {
                              if (!window.confirm(t("regenerateConfirm", { name: label }))) return;
                              void act(async () => {
                                await call(`/establishments/tables/${table.id}/regenerate`, { method: "POST" });
                                await reload(cafeId);
                              }, t("regenerated", { name: label }));
                            }}
                          >
                            {t("regenerate")}
                          </button>
                          {table.kind !== "takeaway" && (
                            <button
                              type="button"
                              className="btn-ghost text-red-700"
                              disabled={busy}
                              onClick={() => {
                                if (!window.confirm(t("deleteConfirm", { name: label }))) return;
                                void act(async () => {
                                  await call(`/establishments/tables/${table.id}`, { method: "DELETE" });
                                  await reload(cafeId);
                                });
                              }}
                            >
                              {tCommon("delete")}
                            </button>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}

          {/* Ajout de plusieurs tables */}
          <form
            className="card-3d flex flex-col gap-3 p-5"
            aria-labelledby="add-many-title"
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              void act(async () => {
                const res = await call<{ created: number; skipped: number }>(`/establishments/${cafeId}/tables/bulk`, {
                  method: "POST",
                  body: {
                    prefix: many.prefix,
                    from: Number(many.from),
                    to: Number(many.to),
                    zone: many.zone.trim() || null,
                  },
                });
                await reload(cafeId);
                setNotice(res.skipped > 0 ? t("bulkDoneSkipped", res) : t("bulkDone", res));
              });
            }}
          >
            <h2 id="add-many-title" className="text-xl font-bold">
              {t("addMany")}
            </h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="col-span-2 sm:col-span-1">
                <label className="label" htmlFor="m-prefix">
                  {t("prefix")}
                </label>
                <input
                  id="m-prefix"
                  className="field"
                  required
                  maxLength={30}
                  value={many.prefix}
                  onChange={(e) => setMany({ ...many, prefix: e.target.value })}
                />
              </div>
              <div>
                <label className="label" htmlFor="m-from">
                  {t("from")}
                </label>
                <input
                  id="m-from"
                  dir="ltr"
                  type="number"
                  min={0}
                  max={9999}
                  required
                  className="field"
                  value={many.from}
                  onChange={(e) => setMany({ ...many, from: e.target.value })}
                />
              </div>
              <div>
                <label className="label" htmlFor="m-to">
                  {t("to")}
                </label>
                <input
                  id="m-to"
                  dir="ltr"
                  type="number"
                  min={Number(many.from) || 0}
                  max={(Number(many.from) || 0) + 49}
                  required
                  className="field"
                  value={many.to}
                  onChange={(e) => setMany({ ...many, to: e.target.value })}
                />
              </div>
              <div className="col-span-2 sm:col-span-1">
                <label className="label" htmlFor="m-zone">
                  {t("zone")}
                </label>
                <input
                  id="m-zone"
                  className="field"
                  maxLength={40}
                  placeholder={t("zonePlaceholder")}
                  value={many.zone}
                  onChange={(e) => setMany({ ...many, zone: e.target.value })}
                />
              </div>
            </div>
            <p className="text-sm text-stone-500">
              {t("bulkPreview", {
                first: `${many.prefix} ${many.from}`,
                last: `${many.prefix} ${many.to}`,
              })}
            </p>
            <button type="submit" className="btn-primary self-start" disabled={busy}>
              {t("addManyButton", { count: Math.max(0, Number(many.to) - Number(many.from) + 1) })}
            </button>
          </form>

          {/* Ajout d'une table */}
          <form
            className="card-3d flex flex-wrap items-end gap-3 p-5"
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              void act(async () => {
                await call(`/establishments/${cafeId}/tables`, {
                  method: "POST",
                  body: { name: one.name, zone: one.zone.trim() || null },
                });
                setOne({ name: "", zone: one.zone });
                await reload(cafeId);
              }, t("saved"));
            }}
          >
            <h2 className="w-full text-xl font-bold">{t("addOne")}</h2>
            <div className="min-w-36 flex-1">
              <label className="label" htmlFor="o-name">
                {t("name")}
              </label>
              <input
                id="o-name"
                className="field"
                required
                maxLength={40}
                placeholder={t("namePlaceholder")}
                value={one.name}
                onChange={(e) => setOne({ ...one, name: e.target.value })}
              />
            </div>
            <div className="min-w-36 flex-1">
              <label className="label" htmlFor="o-zone">
                {t("zone")}
              </label>
              <input
                id="o-zone"
                className="field"
                maxLength={40}
                placeholder={t("zonePlaceholder")}
                value={one.zone}
                onChange={(e) => setOne({ ...one, zone: e.target.value })}
              />
            </div>
            <button type="submit" className="btn-primary" disabled={busy || !one.name.trim()}>
              {tCommon("add")}
            </button>
          </form>
        </>
      )}
    </main>
  );
}
