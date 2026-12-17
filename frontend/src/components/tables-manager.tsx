"use client";

import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Download, Pencil, Plus, Printer, RefreshCw, Trash2, Wifi } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { groupByZone, pngFileName, qrCardPng, qrUrl, type DiningTable } from "@/lib/qr";
import { usePro, useAction } from "./pro/shell";
import { QrImage } from "./qr-image";
import { useConfirm } from "./ui/confirm";
import { PageHeader, Section, SkeletonRows } from "./ui/page-header";
import { Sheet } from "./ui/sheet";

type Panel = { kind: "add" } | { kind: "edit"; table: DiningTable } | null;

export function TablesManager() {
  const t = useTranslations("tablesPage");
  const tCommon = useTranslations("common");
  const { cafe, cafes, call } = usePro();
  const { busy, run } = useAction();
  const confirm = useConfirm();

  const [tables, setTables] = useState<DiningTable[] | null>(null);
  const [panel, setPanel] = useState<Panel>(null);
  const [origin, setOrigin] = useState<string | undefined>(undefined);

  const reload = useCallback(
    async (id: string) => {
      const res = await call<{ tables: DiningTable[] }>(`/establishments/${id}/tables`);
      setTables(res.tables);
    },
    [call],
  );

  useEffect(() => {
    if (!cafe) return;
    void run(async () => {
      setOrigin(window.location.origin);
      await reload(cafe.id);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cafe?.id]);

  if (cafes !== null && !cafe) return <NoCafe />;

  const activeCount = tables?.filter((x) => x.active).length ?? 0;
  const label = (table: DiningTable) => (table.kind === "takeaway" ? t("takeaway") : table.name);

  const downloadPng = (table: DiningTable) =>
    void run(async () => {
      const blob = await qrCardPng({
        url: qrUrl(table.qrToken, origin),
        cafeName: cafe?.name ?? "MaMenu",
        tableName: label(table),
        scanText: t("scanTextFr"),
        scanTextAr: t("scanTextAr"),
      });
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = pngFileName(table.name);
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
    });

  const regenerate = async (table: DiningTable) => {
    const ok = await confirm({
      title: t("regenerateTitle", { name: label(table) }),
      body: t("regenerateConfirm"),
      confirmLabel: t("regenerate"),
    });
    if (ok && cafe) {
      void run(
        async () => {
          await call(`/establishments/tables/${table.id}/regenerate`, { method: "POST" });
          await reload(cafe.id);
        },
        t("regenerated", { name: label(table) }),
      );
    }
  };

  const remove = async (table: DiningTable) => {
    const ok = await confirm({
      title: t("deleteTitle", { name: label(table) }),
      body: t("deleteConfirm"),
      confirmLabel: tCommon("delete"),
      danger: true,
    });
    if (ok && cafe) {
      void run(
        async () => {
          await call(`/establishments/tables/${table.id}`, { method: "DELETE" });
          await reload(cafe.id);
        },
        t("deleted", { name: label(table) }),
      );
    }
  };

  const toggle = (table: DiningTable) => {
    if (!cafe) return;
    // Affichage immédiat, puis enregistrement (la liste est relue dans tous les cas)
    setTables((list) => list?.map((x) => (x.id === table.id ? { ...x, active: !x.active } : x)) ?? null);
    void run(async () => {
      try {
        await call(`/establishments/tables/${table.id}`, { method: "PATCH", body: { active: !table.active } });
      } finally {
        await reload(cafe.id);
      }
    });
  };

  return (
    <>
      <PageHeader
        title={t("title")}
        description={t("subtitle")}
        actions={
          cafe && (
            <>
              <button type="button" className="btn-secondary" onClick={() => setPanel({ kind: "add" })}>
                <Plus aria-hidden className="size-4" />
                {t("addTables")}
              </button>
              <Link
                href={`/pro/tables/imprimer?cafe=${cafe.id}&format=sheet`}
                className="btn-primary"
                aria-disabled={activeCount === 0}
              >
                <Printer aria-hidden className="size-4" />
                {t("print")}
              </Link>
            </>
          )
        }
      />

      {tables === null || !cafe ? (
        <SkeletonRows rows={4} />
      ) : (
        <>
          {groupByZone(tables).map((group) => {
            const title = group.takeaway ? t("takeaway") : (group.zone ?? t("noZone"));
            return (
              <Section
                key={`${group.takeaway}-${group.zone ?? ""}`}
                title={title}
                description={group.takeaway ? t("takeawayHelp") : t("tableCount", { count: group.tables.length })}
                id={`zone-${group.takeaway ? "takeaway" : encodeURIComponent(group.zone ?? "none")}`}
              >
                <ul className="flex flex-col">
                  {group.tables.map((table) => {
                    const url = qrUrl(table.qrToken, origin);
                    return (
                      <li
                        key={table.id}
                        className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line py-3 first:border-t-0 first:pt-0"
                      >
                        <QrImage
                          url={url}
                          label={t("qrLabel", { name: label(table) })}
                          className={`size-16 shrink-0 rounded-lg bg-white p-1 ${table.active ? "" : "opacity-30"}`}
                        />
                        <div className="min-w-0 flex-1">
                          <p className={`font-medium ${table.active ? "" : "text-faint"}`}>
                            {label(table)}
                            {!table.active && <span className="badge ms-2 align-middle">{t("disabled")}</span>}
                          </p>
                          <a
                            href={url}
                            target="_blank"
                            rel="noreferrer"
                            dir="ltr"
                            className="block truncate text-sm text-faint hover:text-muted"
                          >
                            {url.replace(/^https?:\/\//, "")}
                          </a>
                        </div>
                        <input
                          type="checkbox"
                          role="switch"
                          className="switch"
                          checked={table.active}
                          disabled={busy}
                          onChange={() => toggle(table)}
                          aria-label={t("activeLabel", { name: label(table) })}
                          title={table.active ? t("active") : t("disabled")}
                        />
                        <div className="flex w-full justify-end gap-0.5 sm:w-auto">
                          <IconButton label={t("png")} onClick={() => downloadPng(table)} disabled={busy}>
                            <Download className="size-[18px]" />
                          </IconButton>
                          <Link
                            href={`/pro/tables/imprimer?cafe=${cafe.id}&format=a5&ids=${table.id}`}
                            className="btn-quiet btn-icon"
                            title={t("poster")}
                          >
                            <Printer aria-hidden className="size-[18px]" />
                            <span className="sr-only">{t("poster")}</span>
                          </Link>
                          {table.kind !== "takeaway" && (
                            <IconButton label={tCommon("edit")} onClick={() => setPanel({ kind: "edit", table })}>
                              <Pencil className="size-[18px]" />
                            </IconButton>
                          )}
                          <IconButton label={t("regenerate")} onClick={() => void regenerate(table)} disabled={busy}>
                            <RefreshCw className="size-[18px]" />
                          </IconButton>
                          {table.kind !== "takeaway" && (
                            <IconButton
                              label={tCommon("delete")}
                              onClick={() => void remove(table)}
                              disabled={busy}
                              danger
                            >
                              <Trash2 className="size-[18px]" />
                            </IconButton>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </Section>
            );
          })}

          <Section title={t("printFormats")} description={t("printHelp", { count: activeCount })} id="formats-title">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {(["sheet", "a5", "a4"] as const).map((format) => (
                <Link
                  key={format}
                  href={`/pro/tables/imprimer?cafe=${cafe.id}&format=${format}`}
                  className="flex flex-col gap-1 rounded-xl border border-line bg-raised p-4 hover:border-line-strong"
                >
                  <span className="font-medium">{t(`formats.${format}`)}</span>
                  <span className="text-sm text-muted">{t(`formatHelp.${format}`)}</span>
                </Link>
              ))}
              <Link
                href="/pro/tables/wifi"
                className="flex flex-col gap-1 rounded-xl border border-line bg-raised p-4 hover:border-line-strong"
              >
                <span className="flex items-center gap-2 font-medium">
                  <Wifi aria-hidden className="size-4 text-crema" />
                  {t("wifiPoster")}
                </span>
                <span className="text-sm text-muted">{t("wifiPosterHelp")}</span>
              </Link>
            </div>
          </Section>
        </>
      )}

      {panel?.kind === "add" && cafe && (
        <AddTablesSheet
          cafeId={cafe.id}
          onClose={() => setPanel(null)}
          onDone={async () => {
            setPanel(null);
            await reload(cafe.id);
          }}
        />
      )}
      {panel?.kind === "edit" && cafe && (
        <EditTableSheet
          table={panel.table}
          onClose={() => setPanel(null)}
          onDone={async () => {
            setPanel(null);
            await reload(cafe.id);
          }}
        />
      )}
    </>
  );
}

/** Page Pro sans café : renvoie vers la création du premier café. */
export function NoCafe() {
  const t = useTranslations("pro");
  return (
    <div className="card flex flex-col items-start gap-4 p-6">
      <p className="text-muted">{t("noCafe")}</p>
      <Link href="/pro" className="btn-primary">
        {t("createCafe")}
      </Link>
    </div>
  );
}

export function IconButton(props: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className={`btn-quiet btn-icon ${props.danger ? "hover:!bg-danger-soft hover:!text-danger" : ""}`}
      title={props.label}
      onClick={props.onClick}
      disabled={props.disabled}
    >
      <span aria-hidden>{props.children}</span>
      <span className="sr-only">{props.label}</span>
    </button>
  );
}

/** Ajout de tables : plusieurs d'un coup, ou une seule. */
function AddTablesSheet({
  cafeId,
  onClose,
  onDone,
}: {
  cafeId: string;
  onClose: () => void;
  onDone: () => Promise<void>;
}) {
  const t = useTranslations("tablesPage");
  const tCommon = useTranslations("common");
  const { call } = usePro();
  const { busy, run } = useAction();
  const [mode, setMode] = useState<"many" | "one">("many");
  const [many, setMany] = useState({ prefix: t("defaultPrefix"), from: "1", to: "10", zone: "" });
  const [one, setOne] = useState({ name: "", zone: "" });
  const count = Math.max(0, Number(many.to) - Number(many.from) + 1);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (mode === "many") {
      let done = "";
      void run(
        async () => {
          const res = await call<{ created: number; skipped: number }>(`/establishments/${cafeId}/tables/bulk`, {
            method: "POST",
            body: { prefix: many.prefix, from: Number(many.from), to: Number(many.to), zone: many.zone.trim() || null },
          });
          done = res.skipped > 0 ? t("bulkDoneSkipped", res) : t("bulkDone", res);
          await onDone();
        },
        () => done,
      );
    } else {
      void run(
        async () => {
          await call(`/establishments/${cafeId}/tables`, {
            method: "POST",
            body: { name: one.name, zone: one.zone.trim() || null },
          });
          await onDone();
        },
        t("added", { name: one.name }),
      );
    }
  };

  return (
    <Sheet
      title={t("addTables")}
      onClose={onClose}
      onSubmit={submit}
      footer={
        <>
          <button type="submit" className="btn-primary" disabled={busy || (mode === "one" && !one.name.trim())}>
            {mode === "many" ? t("addManyButton", { count }) : tCommon("add")}
          </button>
          <button type="button" className="btn-secondary" onClick={onClose}>
            {tCommon("cancel")}
          </button>
        </>
      }
    >
      <div role="radiogroup" aria-label={t("addTables")} className="grid grid-cols-2 gap-1 rounded-xl bg-raised p-1">
        {(["many", "one"] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={mode === m}
            onClick={() => setMode(m)}
            className={`min-h-10 rounded-lg text-[15px] ${mode === m ? "bg-surface font-medium text-fg" : "text-muted"}`}
          >
            {m === "many" ? t("addMany") : t("addOne")}
          </button>
        ))}
      </div>

      {mode === "many" ? (
        <div className="flex flex-col gap-5">
          <div>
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
          <div className="grid grid-cols-2 gap-3">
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
                className="field num"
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
                className="field num"
                value={many.to}
                onChange={(e) => setMany({ ...many, to: e.target.value })}
              />
            </div>
          </div>
          <div>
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
            <p className="help">{t("zoneHelp")}</p>
          </div>
          <p className="alert-info">
            {t("bulkPreview", { first: `${many.prefix} ${many.from}`, last: `${many.prefix} ${many.to}` })}
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          <div>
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
          <div>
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
        </div>
      )}
    </Sheet>
  );
}

function EditTableSheet({
  table,
  onClose,
  onDone,
}: {
  table: DiningTable;
  onClose: () => void;
  onDone: () => Promise<void>;
}) {
  const t = useTranslations("tablesPage");
  const tCommon = useTranslations("common");
  const { call } = usePro();
  const { busy, run } = useAction();
  const [name, setName] = useState(table.name);
  const [zone, setZone] = useState(table.zone ?? "");

  return (
    <Sheet
      title={t("editTitle", { name: table.name })}
      onClose={onClose}
      onSubmit={(e) => {
        e.preventDefault();
        void run(async () => {
          await call(`/establishments/tables/${table.id}`, {
            method: "PATCH",
            body: { name, zone: zone.trim() || null },
          });
          await onDone();
        }, t("saved"));
      }}
      footer={
        <>
          <button type="submit" className="btn-primary" disabled={busy || !name.trim()}>
            {tCommon("save")}
          </button>
          <button type="button" className="btn-secondary" onClick={onClose}>
            {tCommon("cancel")}
          </button>
        </>
      }
    >
      <div>
        <label className="label" htmlFor="e-name">
          {t("name")}
        </label>
        <input
          id="e-name"
          className="field"
          required
          maxLength={40}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </div>
      <div>
        <label className="label" htmlFor="e-zone">
          {t("zone")}
        </label>
        <input
          id="e-zone"
          className="field"
          maxLength={40}
          placeholder={t("zonePlaceholder")}
          value={zone}
          onChange={(e) => setZone(e.target.value)}
        />
      </div>
    </Sheet>
  );
}
