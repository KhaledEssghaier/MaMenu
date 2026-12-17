"use client";

import type { ReactNode } from "react";
import { ConfirmProvider } from "./confirm";
import { ToastProvider } from "./toast";

export function UiProviders({ children }: { children: ReactNode }) {
  return (
    <ToastProvider>
      <ConfirmProvider>{children}</ConfirmProvider>
    </ToastProvider>
  );
}
