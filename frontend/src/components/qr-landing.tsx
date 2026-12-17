"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { api, ApiError } from "@/lib/api";

export interface QrTarget {
  establishmentName: string;
  slug: string;
  tableId: string;
  tableName: string;
  kind: "table" | "takeaway";
}

/** Table scannée, gardée pour la commande (onglet du navigateur seulement). */
export const SCANNED_TABLE_KEY = "mamenu.table";

/**
 * Le client vient de scanner le QR d'une table. On vérifie le QR, on retient
 * la table, puis (étape 2d) on ouvre le menu du café.
 */
export function QrLanding() {
  const t = useTranslations("qrLanding");
  const params = useParams<{ token: string }>();
  const token = params.token;
  const [state, setState] = useState<{ target?: QrTarget; error?: "invalid" | "network" }>({});

  useEffect(() => {
    let cancelled = false;
    api<QrTarget>(`/establishments/qr/${encodeURIComponent(token)}`)
      .then((target) => {
        if (cancelled) return;
        try {
          sessionStorage.setItem(SCANNED_TABLE_KEY, JSON.stringify({ ...target, token, at: Date.now() }));
        } catch {
          // navigation privée : la table sera redemandée
        }
        setState({ target });
      })
      .catch((err) => {
        if (!cancelled) setState({ error: err instanceof ApiError && err.status === 404 ? "invalid" : "network" });
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const { target, error } = state;
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-10">
      <div className="card-3d w-full max-w-md p-6 text-center sm:p-8">
        <p className="mb-6 text-lg font-bold tracking-tight">
          Ma<span className="text-accent">Menu</span>
        </p>
        {!target && !error && <p className="text-stone-600">{t("checking")}</p>}
        {error && (
          <div className="flex flex-col gap-3">
            <h1 className="text-2xl font-bold">{error === "invalid" ? t("invalidTitle") : t("networkTitle")}</h1>
            <p className="text-stone-600">{error === "invalid" ? t("invalidText") : t("networkText")}</p>
            {error === "network" && (
              <button type="button" className="btn-primary" onClick={() => window.location.reload()}>
                {t("retry")}
              </button>
            )}
          </div>
        )}
        {target && (
          <div className="flex flex-col gap-3">
            <p className="text-stone-600">{t("welcome")}</p>
            <h1 className="text-3xl font-bold">{target.establishmentName}</h1>
            <p className="text-xl font-semibold text-accent">
              {target.kind === "takeaway" ? t("takeaway") : target.tableName}
            </p>
            <p role="status" className="alert-ok mt-2">
              {t("menuSoon")}
            </p>
          </div>
        )}
      </div>
    </main>
  );
}
