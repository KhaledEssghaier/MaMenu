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

export type PhotoType = "image/webp" | "image/jpeg" | "image/png";

export interface PhotoStore {
  /** Envoie la photo et renvoie son adresse publique */
  put(path: string, bytes: Buffer, type: PhotoType): Promise<string>;
  /** Supprime une photo à partir de son adresse publique (ignore les adresses étrangères) */
  removeByUrl(url: string): Promise<void>;
  /** Supprime les fichiers d'un dossier dont le nom commence par `start`, sauf `keep` */
  removeOthers(folder: string, start: string, keep: string): Promise<void>;
}

/** Reconnaît le format par ses premiers octets, sans faire confiance à l'en-tête. */
export function detectPhotoType(bytes: Buffer): PhotoType | null {
  if (bytes.length >= 12 && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP") {
    return "image/webp";
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  return null;
}

/** Comme detectPhotoType, en acceptant aussi le PNG (logos avec transparence). */
export function detectImageType(bytes: Buffer): PhotoType | null {
  const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length >= 8 && PNG.every((b, i) => bytes[i] === b)) return "image/png";
  return detectPhotoType(bytes);
}

/**
 * Vérifie SUPABASE_URL : une adresse https sans identifiants, comme
 * https://abcd.supabase.co (et pas l'adresse postgresql:// de la base).
 */
export function isValidStorageUrl(value: string | undefined): value is string {
  if (!value) return false;
  try {
    const url = new URL(value);
    return (url.protocol === "https:" || url.hostname === "127.0.0.1" || url.hostname === "localhost") &&
      url.protocol.startsWith("http") && !url.username && !url.password;
  } catch {
    return false;
  }
}

export function createSupabasePhotoStore(options: {
  supabaseUrl: string;
  secretKey: string;
  bucket?: string;
  fetch?: typeof fetch;
}): PhotoStore {
  const base = options.supabaseUrl.trim().replace(/\/+$/, "");
  const bucket = options.bucket ?? PHOTO_BUCKET;
  const doFetch = options.fetch ?? fetch;
  const publicPrefix = `${base}/storage/v1/object/public/${bucket}/`;
  // Les nouvelles clés (sb_secret_…) et l'ancienne clé service_role passent toutes deux ainsi.
  // Un copier-coller peut couper la clé sur deux lignes : on retire tout blanc
  const secretKey = options.secretKey.replace(/\s+/g, "");
  const headers = { apikey: secretKey, authorization: `Bearer ${secretKey}` };

  /** Appel au stockage ; l'erreur ne recopie jamais l'adresse (elle pourrait contenir un secret). */
  const send = async (url: string, init: RequestInit): Promise<Response> => {
    try {
      return await doFetch(url, init);
    } catch (err) {
      const reason = err instanceof Error ? err.name : "Error";
      throw new Error(`Stockage des photos injoignable (${reason})`);
    }
  };

  return {
    async put(path, bytes, type) {
      const res = await send(`${base}/storage/v1/object/${bucket}/${path}`, {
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
      const res = await send(`${base}/storage/v1/object/${bucket}`, {
        method: "DELETE",
        headers: { ...headers, "content-type": "application/json" },
        body: JSON.stringify({ prefixes: [path] }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) throw new Error(`Stockage des photos : suppression HTTP ${res.status}`);
    },
    async removeOthers(folder, start, keep) {
      const res = await send(`${base}/storage/v1/object/list/${bucket}`, {
        method: "POST",
        headers: { ...headers, "content-type": "application/json" },
        body: JSON.stringify({ prefix: folder, search: start, limit: 100 }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) throw new Error(`Stockage des photos : liste HTTP ${res.status}`);
      const files = (await res.json()) as { name: string }[];
      const old = files.map((f) => `${folder}/${f.name}`).filter((p) => p !== keep && p.startsWith(`${folder}/${start}`));
      if (old.length === 0) return;
      const del = await send(`${base}/storage/v1/object/${bucket}`, {
        method: "DELETE",
        headers: { ...headers, "content-type": "application/json" },
        body: JSON.stringify({ prefixes: old }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!del.ok) throw new Error(`Stockage des photos : suppression HTTP ${del.status}`);
    },
  };
}
