import { Suspense } from "react";
import { QrLanding } from "@/components/qr-landing";

/** Adresse inscrite dans les QR des tables : /t/<jeton> */
export default function QrPage() {
  return (
    <Suspense fallback={null}>
      <QrLanding />
    </Suspense>
  );
}
