"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { paginate, qrUrl, type DiningTable } from "@/lib/qr";
import { QrImage } from "./qr-image";
import { Printer } from "lucide-react";
import { printedKey } from "./pro-home";
import { usePro } from "./pro/shell";
import { useApiErrorMessage } from "./use-api-error";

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
  const { call } = usePro();
  const message = useApiErrorMessage();
  const cafeId = params.get("cafe") ?? "";
  const format = (
    ["sheet", "a5", "a4"].includes(params.get("format") ?? "") ? params.get("format") : "sheet"
  ) as PrintFormat;
  const ids = params.get("ids")?.split(",").filter(Boolean) ?? [];

  const [cafeName, setCafeName] = useState("");
  const [tables, setTables] = useState<DiningTable[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [origin, setOrigin] = useState<string | undefined>(undefined);

  useEffect(() => {
    if (!cafeId) return;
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
  }, [cafeId]);

  const chosen = (tables ?? []).filter((x) => (ids.length ? ids.includes(x.id) : x.active));
  const pages = paginate(chosen, PER_PAGE[format]);
  const poster = format !== "sheet";

  return (
    <div className="flex w-full flex-col items-center gap-6 print:block">
      <style>{`@page { size: ${PAGE_SIZE[format]}; margin: 8mm; }`}</style>
      <div className="no-print flex w-full flex-wrap items-center gap-3 self-stretch">
        <Link href="/pro/tables" className="btn-quiet">
          <span aria-hidden className="rtl:-scale-x-100">
            ←
          </span>{" "}
          {t("title")}
        </Link>
        <p className="me-auto text-muted">
          {t(`formats.${format}`)} · {t("printCount", { count: chosen.length, pages: pages.length })}
        </p>
        <button
          type="button"
          className="btn-primary"
          disabled={!chosen.length}
          onClick={() => {
            try {
              localStorage.setItem(printedKey(cafeId), "1");
            } catch {
              // stockage indisponible
            }
            window.print();
          }}
        >
          <Printer aria-hidden className="size-4" />
          {t("printNow")}
        </button>
        <p className="w-full text-sm text-faint">{t("printTip")}</p>
      </div>

      {error && (
        <p role="alert" className="alert-error no-print">
          {error}
        </p>
      )}
      {tables === null && !error && <p className="no-print text-muted">{tCommon("loading")}</p>}
      {tables !== null && chosen.length === 0 && <p className="no-print text-muted">{t("printEmpty")}</p>}

      <div className="w-full overflow-x-auto pb-2 print:overflow-visible print:pb-0">
        <div className="mx-auto flex w-max flex-col gap-6 print:block print:w-auto">
          {pages.map((page, p) => (
            <section
              key={p}
              aria-label={t("printPage", { page: p + 1 })}
              className={`print-page shrink-0 bg-white ${
                poster ? "flex items-center justify-center" : "grid grid-cols-2 grid-rows-3 gap-[4mm]"
              }`}
              style={format === "a5" ? { width: "132mm", height: "194mm" } : { width: "194mm", height: "281mm" }}
            >
              {page.map((table) => {
                const name = table.kind === "takeaway" ? t("takeaway") : table.name;
                return (
                  <article
                    key={table.id}
                    className={`flex flex-col items-center justify-between overflow-hidden rounded-[4mm] border-[0.4mm] border-dashed border-[#d6d3ce] text-center text-[#14161B] ${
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
        </div>
      </div>
    </div>
  );
}
