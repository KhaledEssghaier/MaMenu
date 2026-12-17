import { describe, expect, it } from "vitest";
import { groupByZone, paginate, pngFileName, qrSvg, qrUrl, type DiningTable } from "../src/lib/qr";

const table = (name: string, zone: string | null, kind: "table" | "takeaway" = "table"): DiningTable => ({
  id: name,
  name,
  zone,
  kind,
  qrToken: "Xk3_q9LmZ2aB",
  active: true,
});

describe("QR des tables", () => {
  it("adresse courte et sans langue", () => {
    expect(qrUrl("Xk3_q9LmZ2aB", "https://mamenutn.vercel.app/")).toBe("https://mamenutn.vercel.app/t/Xk3_q9LmZ2aB");
  });

  it("dessine un QR en SVG", async () => {
    const svg = await qrSvg(qrUrl("Xk3_q9LmZ2aB", "https://mamenutn.vercel.app"));
    expect(svg).toMatch(/^<svg[\s\S]*<\/svg>\s*$/);
  });

  it("nom de fichier sûr", () => {
    expect(pngFileName("Table 7")).toBe("mamenu-table-7.png");
    expect(pngFileName("Terrasse été / 2")).toBe("mamenu-terrasse-ete-2.png");
    expect(pngFileName("طاولة 3")).toBe("mamenu-طاولة-3.png");
  });

  it("range « À emporter » d'abord, puis sans zone, puis chaque zone", () => {
    const groups = groupByZone([
      table("Table 1", "Terrasse"),
      table("Table 2", null),
      table("À emporter", null, "takeaway"),
      table("Table 3", "Salle"),
      table("Table 4", "Terrasse"),
    ]);
    expect(groups.map((g) => [g.takeaway, g.zone, g.tables.length])).toEqual([
      [true, null, 1],
      [false, null, 1],
      [false, "Salle", 1],
      [false, "Terrasse", 2],
    ]);
  });

  it("découpe en pages de 6", () => {
    expect(paginate([1, 2, 3, 4, 5, 6, 7], 6)).toEqual([[1, 2, 3, 4, 5, 6], [7]]);
    expect(paginate([], 6)).toEqual([]);
  });
});

import { wifiPayload } from "../src/lib/qr";
describe("QR Wi-Fi", () => {
  it("format reconnu par les téléphones, caractères spéciaux échappés", () => {
    expect(wifiPayload("Jasmins", "cafe2026")).toBe("WIFI:T:WPA;S:Jasmins;P:cafe2026;;");
    expect(wifiPayload('Café;Bar', 'a:b,c"d\\e')).toBe('WIFI:T:WPA;S:Café\\;Bar;P:a\\:b\\,c\\"d\\\\e;;');
    expect(wifiPayload("Libre", "")).toBe("WIFI:T:nopass;S:Libre;;");
  });
});
