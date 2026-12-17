import QRCode from "qrcode";

/** Une table telle que la renvoie l'API */
export interface DiningTable {
  id: string;
  name: string;
  zone: string | null;
  kind: "table" | "takeaway";
  qrToken: string;
  active: boolean;
}

/**
 * Adresse inscrite dans le QR : courte et sans langue (/t/<jeton>) ;
 * le site choisit ensuite la langue du téléphone du client.
 */
export function qrUrl(token: string, origin?: string): string {
  const base = (process.env.NEXT_PUBLIC_SITE_URL ?? origin ?? "https://mamenutn.vercel.app").replace(/\/+$/, "");
  return `${base}/t/${token}`;
}

/** Marge « M » : reste lisible avec un coin abîmé ou un reflet sur la table. */
const QR_OPTIONS = { errorCorrectionLevel: "M" as const, margin: 1 };

/** QR en SVG (net à toute taille, pour l'écran et l'impression). */
export function qrSvg(url: string): Promise<string> {
  return QRCode.toString(url, { ...QR_OPTIONS, type: "svg", color: { dark: "#14161B", light: "#FFFFFF" } });
}

/** Nom de fichier sûr : « Table 7 » → « mamenu-table-7.png » */
export function pngFileName(tableName: string): string {
  const slug = tableName
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\u0600-\u06ff]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `mamenu-${slug || "table"}.png`;
}

/**
 * Carte PNG prête à imprimer (1200 × 1500 px) : nom du café, QR, nom de la
 * table et invitation en français et en arabe.
 */
export async function qrCardPng(options: {
  url: string;
  cafeName: string;
  tableName: string;
  scanText: string;
  scanTextAr: string;
}): Promise<Blob> {
  const W = 1200;
  const H = 1500;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#14161B";
  ctx.fillRect(0, 0, W, 190);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const font = (size: number, weight = 700) =>
    `${weight} ${size}px system-ui, -apple-system, "Segoe UI", "Noto Sans Arabic", sans-serif`;
  const fit = (text: string, size: number, maxWidth: number, weight = 700) => {
    let s = size;
    do {
      ctx.font = font(s, weight);
      s -= 4;
    } while (ctx.measureText(text).width > maxWidth && s > 24);
  };

  ctx.fillStyle = "#FFFFFF";
  fit(options.cafeName, 78, W - 120);
  ctx.fillText(options.cafeName, W / 2, 95);

  const qrCanvas = document.createElement("canvas");
  await QRCode.toCanvas(qrCanvas, options.url, { ...QR_OPTIONS, width: 860 });
  ctx.drawImage(qrCanvas, (W - 860) / 2, 250, 860, 860);

  ctx.fillStyle = "#C2410C";
  fit(options.tableName, 96, W - 120, 800);
  ctx.fillText(options.tableName, W / 2, 1210);
  ctx.fillStyle = "#14161B";
  fit(options.scanText, 50, W - 120, 600);
  ctx.fillText(options.scanText, W / 2, 1320);
  ctx.direction = "rtl";
  fit(options.scanTextAr, 50, W - 120, 600);
  ctx.fillText(options.scanTextAr, W / 2, 1400);

  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("png"))), "image/png"),
  );
}

/** Tables rangées par zone : « À emporter » d'abord, puis les tables sans zone, puis chaque zone. */
export function groupByZone(tables: DiningTable[]): { zone: string | null; takeaway: boolean; tables: DiningTable[] }[] {
  const groups: { zone: string | null; takeaway: boolean; tables: DiningTable[] }[] = [];
  for (const table of tables) {
    const takeaway = table.kind === "takeaway";
    const zone = takeaway ? null : table.zone;
    let group = groups.find((g) => g.takeaway === takeaway && g.zone === zone);
    if (!group) {
      group = { zone, takeaway, tables: [] };
      groups.push(group);
    }
    group.tables.push(table);
  }
  return groups.sort((a, b) =>
    a.takeaway !== b.takeaway ? (a.takeaway ? -1 : 1) : (a.zone ?? "").localeCompare(b.zone ?? "", "fr"),
  );
}

/** Découpe la liste en pages. */
export function paginate<T>(items: T[], perPage: number): T[][] {
  const pages: T[][] = [];
  for (let i = 0; i < items.length; i += perPage) pages.push(items.slice(i, i + perPage));
  return pages;
}

/**
 * Contenu d'un QR Wi-Fi (format reconnu par l'appareil photo d'Android et
 * d'iPhone) : en le scannant, le téléphone propose de rejoindre le réseau.
 */
export function wifiPayload(name: string, password: string): string {
  const esc = (v: string) => v.replace(/([\\;,:"])/g, "\\$1");
  return password ? `WIFI:T:WPA;S:${esc(name)};P:${esc(password)};;` : `WIFI:T:nopass;S:${esc(name)};;`;
}
