import { Suspense } from "react";
import { TablesPrint } from "@/components/tables-print";

export default function PrintTablesPage() {
  // Café, format et tables sont lus dans l'adresse, dans le navigateur
  return (
    <Suspense fallback={null}>
      <TablesPrint />
    </Suspense>
  );
}
