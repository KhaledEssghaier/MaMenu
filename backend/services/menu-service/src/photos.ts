/**
 * Photos des produits, rangées dans Supabase Storage (bucket public « menu-photos »).
 *
 * Le navigateur réduit et compresse la photo AVANT l'envoi (WebP ou JPEG,
 * ~100–250 Ko) ; le service vérifie qu'il s'agit bien d'une image, l'envoie
 * au stockage avec la clé secrète Supabase (jamais transmise au navigateur)
 * et garde son adresse publique dans products.photo_url.
 */

export const PHOTO_BUCKET = "menu-photos";
/** Taille maximale acceptée après compression dans le navigateur */
export const PHOTO_MAX_BYTES = 1024 * 1024;

export type PhotoType = "image/webp" | "image/jpeg";

export interface PhotoStore {
  /** Envoie la photo et renvoie son adresse publique */
  put(path: string, bytes: Buffer, type: PhotoType): Promise<string>;
  /** Supprime une photo à partir de son adresse publique (ignore les adresses étrangères) */
  removeByUrl(url: string): Promise<void>;
}

/** Reconnaît le format par ses premiers octets, sans faire confiance à l'en-tête. */
export function detectPhotoType(bytes: Buffer): PhotoType | null {
  if (bytes.length >= 12 && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP") {
    return "image/webp";
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  return null;
}

export function createSupabasePhotoStore(options: {
  supabaseUrl: string;
  secretKey: string;
  bucket?: string;
  fetch?: typeof fetch;
}): PhotoStore {
  const base = options.supabaseUrl.replace(/\/+$/, "");
  const bucket = options.bucket ?? PHOTO_BUCKET;
  const doFetch = options.fetch ?? fetch;
  const publicPrefix = `${base}/storage/v1/object/public/${bucket}/`;
  // Les nouvelles clés (sb_secret_…) et l'ancienne clé service_role passent toutes deux ainsi.
  const headers = { apikey: options.secretKey, authorization: `Bearer ${options.secretKey}` };

  return {
    async put(path, bytes, type) {
      const res = await doFetch(`${base}/storage/v1/object/${bucket}/${path}`, {
        method: "POST",
        headers: { ...headers, "content-type": type, "cache-control": "31536000", "x-upsert": "true" },
        body: new Uint8Array(bytes),
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) {
        throw new Error(`Stockage des photos : HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
      }
      return publicPrefix + path;
    },
    async removeByUrl(url) {
      if (!url.startsWith(publicPrefix)) return;
      const path = url.slice(publicPrefix.length);
      const res = await doFetch(`${base}/storage/v1/object/${bucket}`, {
        method: "DELETE",
        headers: { ...headers, "content-type": "application/json" },
        body: JSON.stringify({ prefixes: [path] }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) throw new Error(`Stockage des photos : suppression HTTP ${res.status}`);
    },
  };
}
