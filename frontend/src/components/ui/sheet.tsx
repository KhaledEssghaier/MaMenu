"use client";

import { useEffect, useRef, type FormEventHandler, type ReactNode } from "react";
import { X } from "lucide-react";
import { useTranslations } from "next-intl";

/**
 * Panneau latéral (plein écran sur téléphone) pour un formulaire long.
 * Ouvert dès qu'il est affiché ; Échap ou la croix appellent onClose.
 */
export function Sheet(props: {
  title: string;
  onClose: () => void;
  onSubmit?: FormEventHandler<HTMLFormElement>;
  footer?: ReactNode;
  children: ReactNode;
}) {
  const t = useTranslations("common");
  const dialog = useRef<HTMLDialogElement>(null);
  const { onClose } = props;

  useEffect(() => {
    const el = dialog.current;
    if (el && !el.open) el.showModal();
    return () => el?.close();
  }, []);

  const body = (
    <>
      <header className="flex items-center gap-3 border-b border-line px-5 py-4">
        <h2 id="sheet-title" className="me-auto text-lg font-semibold">
          {props.title}
        </h2>
        <button type="button" className="btn-quiet btn-icon" onClick={onClose}>
          <X aria-hidden className="size-5" />
          <span className="sr-only">{t("close")}</span>
        </button>
      </header>
      <div className="flex flex-1 flex-col gap-6 overflow-y-auto px-5 py-5">{props.children}</div>
      {props.footer && (
        <footer className="flex flex-wrap items-center gap-2 border-t border-line bg-surface px-5 py-4 pb-[calc(env(safe-area-inset-bottom)+1rem)]">
          {props.footer}
        </footer>
      )}
    </>
  );

  return (
    <dialog
      ref={dialog}
      className="sheet"
      aria-labelledby="sheet-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      {/* Formulaire seulement si le panneau enregistre quelque chose (pas de formulaire imbriqué) */}
      {props.onSubmit ? (
        <form onSubmit={props.onSubmit} className="flex h-full flex-col">
          {body}
        </form>
      ) : (
        <div className="flex h-full flex-col">{body}</div>
      )}
    </dialog>
  );
}
