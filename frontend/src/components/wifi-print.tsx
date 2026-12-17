"use client";

import { useEffect, useState } from "react";
import { Printer } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import type { CafeInfo } from "@/lib/menu-theme";
import { wifiPayload } from "@/lib/qr";
import { usePro } from "./pro/shell";
import { QrImage } from "./qr-image";
import { useApiErrorMessage } from "./use-api-error";

/**
 * Affiche Wi-Fi à imprimer : le client scanne le QR avec l'appareil photo et
 * son téléphone se connecte au Wi-Fi du café, sans taper le mot de passe.
 */
export function WifiPrint() {
  const t = useTranslations("wifiPrint");
  const tCommon = useTranslations("common");
  const params = useSearchParams();
  const { cafe, call } = usePro();
  const message = useApiErrorMessage();
  const format = params.get("format") === "a4" ? "a4" : "a5";
  const [info, setInfo] = useState<CafeInfo | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!cafe) return;
    call<{ info: CafeInfo }>(`/establishments/${cafe.id}/branding`)
      .then((b) => setInfo(b.info))
      .catch((err) => setError(message(err)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cafe?.id]);

  const big = format === "a4";
  return (
    <div className="flex w-full flex-col items-center gap-6 print:block">
      <style>{`@page { size: ${format.toUpperCase()}; margin: 8mm; }`}</style>
      <div className="no-print flex w-full flex-wrap items-center gap-3 self-stretch">
        <Link href="/pro/tables" className="btn-quiet">
          <span aria-hidden className="rtl:-scale-x-100">
            ←
          </span>{" "}
          {t("back")}
        </Link>
        <div className="me-auto flex gap-1">
          {(["a5", "a4"] as const).map((f) => (
            <Link
              key={f}
              href={`/pro/tables/wifi?format=${f}`}
              aria-current={f === format ? "true" : undefined}
              className={f === format ? "btn-secondary btn-sm" : "btn-quiet btn-sm"}
            >
              {f.toUpperCase()}
            </Link>
          ))}
        </div>
        <button type="button" className="btn-primary" disabled={!info?.wifiName} onClick={() => window.print()}>
          <Printer aria-hidden className="size-4" />
          {t("print")}
        </button>
      </div>

      {error && (
        <p role="alert" className="alert-error no-print">
          {error}
        </p>
      )}
      {!info && !error && <p className="no-print text-muted">{tCommon("loading")}</p>}
      {info && !info.wifiName && (
        <div className="card no-print flex flex-col items-start gap-3 p-6">
          <p className="text-muted">{t("noWifi")}</p>
          <Link href="/pro/apparence" className="btn-primary">
            {t("addWifi")}
          </Link>
        </div>
      )}

      {info?.wifiName && (
        <div className="w-full overflow-x-auto pb-2 print:overflow-visible print:pb-0">
          <section
            aria-label={t("poster")}
            className="print-page mx-auto flex shrink-0 flex-col items-center justify-between bg-white text-center text-[#14161B]"
            style={big ? { width: "194mm", height: "281mm", padding: "16mm" } : { width: "132mm", height: "194mm", padding: "10mm" }}
          >
            <p className={`w-full rounded-[3mm] bg-[#14161B] font-bold text-white ${big ? "py-[4mm] text-[10mm]" : "py-[3mm] text-[7mm]"}`}>
              {cafe?.name}
            </p>
            <div className="flex flex-col items-center gap-[2mm]">
              <p className={`font-extrabold ${big ? "text-[16mm]" : "text-[11mm]"}`}>Wi-Fi</p>
              <p className={`font-semibold ${big ? "text-[6mm]" : "text-[4.2mm]"}`}>{t("scanFr")}</p>
              <p dir="rtl" lang="ar" className={`font-semibold ${big ? "text-[6mm]" : "text-[4.2mm]"}`}>
                {t("scanAr")}
              </p>
            </div>
            <QrImage
              url={wifiPayload(info.wifiName, info.wifiPassword)}
              label={t("qrLabel", { name: info.wifiName })}
              className={big ? "size-[130mm]" : "size-[85mm]"}
            />
            <dl className={`grid grid-cols-[auto_1fr] gap-x-[4mm] text-start ${big ? "text-[6mm]" : "text-[4.2mm]"}`} dir="ltr">
              <dt className="text-[#6B665F]">{t("network")}</dt>
              <dd className="font-semibold">{info.wifiName}</dd>
              {info.wifiPassword && (
                <>
                  <dt className="text-[#6B665F]">{t("password")}</dt>
                  <dd className="font-semibold">{info.wifiPassword}</dd>
                </>
              )}
            </dl>
          </section>
        </div>
      )}
    </div>
  );
}
