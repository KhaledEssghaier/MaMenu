import { Suspense } from "react";
import { WifiPrint } from "@/components/wifi-print";

export default function WifiPrintPage() {
  return (
    <Suspense fallback={null}>
      <WifiPrint />
    </Suspense>
  );
}
