"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { CircleAlert, CircleCheck, X } from "lucide-react";

type ToastKind = "ok" | "error";
interface Toast {
  id: number;
  kind: ToastKind;
  message: string;
}

const ToastContext = createContext<(message: string, kind?: ToastKind) => void>(() => {});

/** Messages en bas de l'écran, qui disparaissent seuls (6 s, 9 s pour une erreur). */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const next = useRef(1);
  const dismiss = useCallback((id: number) => setToasts((list) => list.filter((t) => t.id !== id)), []);
  const show = useCallback(
    (message: string, kind: ToastKind = "ok") => {
      const id = next.current++;
      setToasts((list) => [...list.slice(-2), { id, kind, message }]);
      setTimeout(() => dismiss(id), kind === "error" ? 9000 : 6000);
    },
    [dismiss],
  );

  // Les messages passent au premier plan (au-dessus d'une fenêtre ou d'un panneau ouvert)
  const region = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = region.current;
    if (!el || typeof el.showPopover !== "function") return;
    if (el.matches(":popover-open")) el.hidePopover();
    if (toasts.length > 0) el.showPopover();
  }, [toasts]);

  return (
    <ToastContext.Provider value={show}>
      {children}
      <div
        ref={region}
        popover="manual"
        className="toasts no-print pointer-events-none flex-col items-center gap-2 p-4 pb-[calc(env(safe-area-inset-bottom)+5rem)] lg:items-end lg:pb-6"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            role={t.kind === "error" ? "alert" : "status"}
            className={`toast pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-xl border px-4 py-3 text-[15px] shadow-[0_12px_40px_rgba(0,0,0,.5)] ${
              t.kind === "error" ? "border-danger/40 bg-[#2a1d1c] text-[#ffc2b8]" : "border-line bg-raised text-fg"
            }`}
          >
            {t.kind === "error" ? (
              <CircleAlert aria-hidden className="mt-0.5 size-5 shrink-0 text-danger" />
            ) : (
              <CircleCheck aria-hidden className="mt-0.5 size-5 shrink-0 text-ok" />
            )}
            <p className="flex-1">{t.message}</p>
            <button type="button" className="-m-1 rounded p-1 text-muted hover:text-fg" onClick={() => dismiss(t.id)}>
              <X aria-hidden className="size-4" />
              <span className="sr-only">OK</span>
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);
