import type { ReactNode } from "react";

/** Écran centré des pages de connexion (style des maquettes). */
export function AuthShell({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-10">
      <div className="card-3d w-full max-w-md p-6 sm:p-8">
        <p className="mb-6 text-lg font-bold tracking-tight">
          Ma<span className="text-accent">Menu</span>
        </p>
        <h1 className="text-2xl font-bold">{title}</h1>
        {subtitle && <p className="mt-1 text-stone-600">{subtitle}</p>}
        <div className="mt-6">{children}</div>
      </div>
    </main>
  );
}
