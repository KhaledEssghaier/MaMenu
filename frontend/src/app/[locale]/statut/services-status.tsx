"use client";

import { useCallback, useEffect, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { fetchServicesHealth, type ServicesHealth, type ServiceState } from "@/lib/api";

const DOT: Record<ServiceState, string> = {
  ok: "bg-emerald-500",
  degraded: "bg-amber-500",
  down: "bg-red-500",
};

export function ServicesStatus() {
  const t = useTranslations("systemStatus");
  const format = useFormatter();
  const [health, setHealth] = useState<ServicesHealth | null>(null);
  const [failed, setFailed] = useState(false);
  const [checkedAt, setCheckedAt] = useState<Date | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setHealth(await fetchServicesHealth(AbortSignal.timeout(5000)));
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      setCheckedAt(new Date());
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Premier chargement : l'état « chargement » est déjà vrai au départ
    let cancelled = false;
    fetchServicesHealth(AbortSignal.timeout(5000))
      .then((h) => {
        if (!cancelled) {
          setHealth(h);
          setFailed(false);
        }
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      })
      .finally(() => {
        if (!cancelled) {
          setCheckedAt(new Date());
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <section className="flex flex-col gap-4" aria-live="polite">
      {failed && (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">
          {t("unreachable")}
        </p>
      )}

      {health && (
        <ul className="divide-y rounded-2xl border bg-white">
          <Row name={t("gateway")} state="ok" label={t("ok")} />
          {health.services.map((s) => (
            <Row key={s.name} name={s.name} state={s.status} label={t(s.status)} />
          ))}
        </ul>
      )}

      <div className="flex items-center justify-between gap-4 text-sm text-stone-500">
        <span>{checkedAt && t("checkedAt", { time: format.dateTime(checkedAt, { timeStyle: "medium" }) })}</span>
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          className="min-h-11 rounded-lg border px-4 font-medium text-stone-800 disabled:opacity-50"
        >
          {t("refresh")}
        </button>
      </div>
    </section>
  );
}

function Row({ name, state, label }: { name: string; state: ServiceState; label: string }) {
  return (
    <li className="flex items-center justify-between gap-4 px-4 py-3">
      <span className="font-mono text-sm" dir="ltr">
        {name}
      </span>
      <span className="flex items-center gap-2 text-sm">
        <span className={`size-2.5 rounded-full ${DOT[state]}`} aria-hidden />
        {label}
      </span>
    </li>
  );
}
