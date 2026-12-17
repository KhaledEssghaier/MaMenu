"use client";

import { useEffect, useState } from "react";
import { qrSvg } from "@/lib/qr";

/** QR code dessiné dans le navigateur (SVG net à toute taille, aussi à l'impression). */
export function QrImage({ url, label, className }: { url: string; label: string; className?: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    void qrSvg(url).then((svg) => {
      if (!cancelled) setSrc(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
    });
    return () => {
      cancelled = true;
    };
  }, [url]);
  if (!src) return <span aria-hidden className={`block bg-stone-100 ${className ?? ""}`} />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={label} className={className} />;
}
