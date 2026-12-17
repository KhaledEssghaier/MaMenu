/**
 * Réduit et compresse une photo dans le navigateur avant l'envoi :
 * 1200 px au plus sur le grand côté, WebP (ou JPEG si le navigateur ne sait
 * pas écrire le WebP, comme Safari), sous 1 Mo. Une photo de téléphone de
 * 4–8 Mo devient ainsi ~100–250 Ko : envoi rapide, menu léger pour les clients.
 */
export const PHOTO_MAX_SIDE = 1200;
export const PHOTO_MAX_BYTES = 1024 * 1024;

export class PhotoError extends Error {
  constructor(readonly code: "photo_unreadable" | "photo_too_large") {
    super(code);
    this.name = "PhotoError";
  }
}

/** Dimensions réduites en gardant les proportions. */
export function fitWithin(width: number, height: number, max = PHOTO_MAX_SIDE) {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

export async function compressPhoto(
  file: File,
  { maxSide = PHOTO_MAX_SIDE, keepAlpha = false }: { maxSide?: number; keepAlpha?: boolean } = {},
): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    // « from-image » : respecte l'orientation des photos prises au téléphone
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new PhotoError("photo_unreadable");
  }
  const size = fitWithin(bitmap.width, bitmap.height, maxSide);
  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new PhotoError("photo_unreadable");
  if (!keepAlpha) {
    ctx.fillStyle = "#fff"; // fond blanc pour les images transparentes (JPEG)
    ctx.fillRect(0, 0, size.width, size.height);
  }
  ctx.drawImage(bitmap, 0, 0, size.width, size.height);
  bitmap.close();

  for (const quality of [0.8, 0.65, 0.5]) {
    let blob = await toBlob(canvas, "image/webp", quality);
    if (!blob || blob.type !== "image/webp") {
      // Sans WebP (Safari) : PNG pour garder la transparence d'un logo, sinon JPEG
      blob = keepAlpha ? await toBlob(canvas, "image/png", 1) : await toBlob(canvas, "image/jpeg", quality + 0.02);
    }
    if (blob && blob.size <= PHOTO_MAX_BYTES) return blob;
  }
  throw new PhotoError("photo_too_large");
}
