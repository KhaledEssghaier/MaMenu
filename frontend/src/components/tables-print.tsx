"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { paginate, qrUrl, type DiningTable } from "@/lib/qr";
import { QrImage } from "./qr-image";
import { useApiErrorMessage } from "./use-api-error";
import { useOwner } from "./use-owner";

export type PrintFormat = "sheet" | "a5" | "a4";
const PAGE_SIZE: Record<PrintFormat, string> = { sheet: "A4", a5: "A5", a4: "A4" };
/** Chevalets par page */
const PER_PAGE: Record<PrintFormat, number> = { sheet: 6, a5: 1, a4: 1 };

/**
 * Page d'impression des QR codes : planche A4 de 6 chevalets, ou une affiche
 * A5 / A4 par table. « Imprimer » ouvre la fenêtre du navigateur, qui permet
 * aussi d'enregistrer en PDF.
 */
export function TablesPrint() {
  const t = useTranslations("tablesPage");
  const tCommon = useTranslations("common");
  const params = useSearchParams();
  const { ready, call } = useOwner();
  const message = useApiErrorMessage();
  const cafeId = params.get("cafe") ?? "";
  const format = (["sheet", "a5", "a4"].includes(params.get("format") ?? "") ? params.get("format") : "sheet") as PrintFormat;
  const ids = params.get("ids")?.split(",").filter(Boolean) ?? [];

  const [cafeName, setCafeName] = useState("");
  const [tables, setTables] = useState<DiningTable[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [origin, setOrigin] = useState<string | undefined>(undefined);

  useEffect(() => {
    if (!ready || !cafeId) return;
    let cancelled = false;
    (async () => {
      const [mine, list] = await Promise.all([
        call<{ establishments: { id: string; name: string }[] }>("/establishments/mine"),
        call<{ tables: DiningTable[] }>(`/establishments/${cafeId}/tables`),
      ]);
      if (cancelled) return;
      setOrigin(window.location.origin);
      setCafeName(mine.establishments.find((c) => c.id === cafeId)?.name ?? "");
      setTables(list.tables);
    })().catch((err) => {
      if (!cancelled) setError(message(err));
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, cafeId]);

  const chosen = (tables ?? []).filter((x) => (ids.length ? ids.includes(x.id) : x.active));
  const pages = paginate(chosen, PER_PAGE[format]);
  const poster = format !== "sheet";

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col items-center gap-6 px-4 py-6 print:block print:max-w-none print:p-0">
      <style>{`@page { size: ${PAGE_SIZE[format]}; margin: 8mm; }`}</style>
      <div className="no-print flex w-full flex-wrap items-center gap-3">
        <Link href="/pro/tables" className="btn-ghost">
          ← {t("title")}
        </Link>
        <p className="me-auto text-stone-600">
          {t(`formats.${format}`)} · {t("printCount", { count: chosen.length, pages: pages.length })}
        </p>
        <button type="button" className="btn-primary" disabled={!chosen.length} onClick={() => window.print()}>
          {t("printNow")}
        </button>
        <p className="w-full text-sm text-stone-500">{t("printTip")}</p>
      </div>

      {error && (
        <p role="alert" className="alert-error no-print">
          {error}
        </p>
      )}
      {tables === null && !error && <p className="no-print text-stone-600">{tCommon("loading")}</p>}
      {tables !== null && chosen.length === 0 && <p className="no-print text-stone-600">{t("printEmpty")}</p>}

      {pages.map((page, p) => (
        <section
          key={p}
          aria-label={t("printPage", { page: p + 1 })}
          className={`print-page bg-white ${
            poster ? "flex items-center justify-center" : "grid grid-cols-2 grid-rows-3 gap-[4mm]"
          }`}
          style={
            format === "a5"
              ? { width: "132mm", height: "194mm" }
              : { width: "194mm", height: "281mm" }
          }
        >
          {page.map((table) => {
            const name = table.kind === "takeaway" ? t("takeaway") : table.name;
            return (
              <article
                key={table.id}
                className={`flex flex-col items-center justify-between overflow-hidden rounded-[4mm] border-[0.4mm] border-dashed border-stone-300 text-center text-[#14161B] ${
                  poster ? "h-full w-full p-[8mm]" : "p-[4mm]"
                }`}
              >
                <p
                  className={`w-full truncate rounded-[2mm] bg-[#14161B] font-bold text-white ${
                    poster ? "px-[4mm] py-[3mm] text-[9mm]" : "px-[2mm] py-[1.5mm] text-[4.5mm]"
                  }`}
                >
                  {cafeName}
                </p>
                <QrImage
                  url={qrUrl(table.qrToken, origin)}
                  label={t("qrLabel", { name })}
                  className={poster ? (format === "a5" ? "size-[95mm]" : "size-[140mm]") : "size-[52mm]"}
                />
                <div className="flex flex-col items-center">
                  <p className={`font-extrabold text-[#C2410C] ${poster ? "text-[14mm]" : "text-[7mm]"}`}>{name}</p>
                  <p className={`font-semibold ${poster ? "text-[6mm]" : "text-[3.4mm]"}`}>{t("scanTextFr")}</p>
                  <p dir="rtl" lang="ar" className={`font-semibold ${poster ? "text-[6mm]" : "text-[3.4mm]"}`}>
                    {t("scanTextAr")}
                  </p>
                </div>
              </article>
            );
          })}
        </section>
      ))}
    </main>
  );
}
