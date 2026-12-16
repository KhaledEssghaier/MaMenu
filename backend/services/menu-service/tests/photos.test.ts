import { describe, expect, it } from "vitest";
import { createSupabasePhotoStore, detectPhotoType, isValidStorageUrl } from "../src/photos.js";

describe("photos", () => {
  it("reconnaît WebP et JPEG par leurs octets, refuse le reste", () => {
    expect(detectPhotoType(Buffer.from("RIFF\0\0\0\0WEBPVP8 ", "latin1"))).toBe("image/webp");
    expect(detectPhotoType(Buffer.from([0xff, 0xd8, 0xff, 0xdb]))).toBe("image/jpeg");
    expect(detectPhotoType(Buffer.from([0x89, 0x50, 0x4e, 0x47]))).toBeNull();
    expect(detectPhotoType(Buffer.from("<svg/>"))).toBeNull();
    expect(detectPhotoType(Buffer.alloc(0))).toBeNull();
  });

  it("envoie au bucket avec la clé secrète et supprime seulement ses propres adresses", async () => {
    const calls: { url: string; method: string; headers: Record<string, string>; body: unknown }[] = [];
    const fakeFetch = (async (url: string, init: RequestInit) => {
      calls.push({ url, method: init.method!, headers: init.headers as Record<string, string>, body: init.body });
      return new Response("{}", { status: 200 });
    }) as unknown as typeof fetch;
    const store = createSupabasePhotoStore({ supabaseUrl: "https://x.supabase.co/", secretKey: "sb_secret_test", fetch: fakeFetch });

    const url = await store.put("cafe/prod-1.webp", Buffer.from("abc"), "image/webp");
    expect(url).toBe("https://x.supabase.co/storage/v1/object/public/menu-photos/cafe/prod-1.webp");
    expect(calls[0].url).toBe("https://x.supabase.co/storage/v1/object/menu-photos/cafe/prod-1.webp");
    expect(calls[0].headers).toMatchObject({ apikey: "sb_secret_test", "content-type": "image/webp", "x-upsert": "true" });

    await store.removeByUrl("https://ailleurs.test/photo.webp");
    expect(calls).toHaveLength(1);
    await store.removeByUrl(url);
    expect(calls[1]).toMatchObject({ method: "DELETE", url: "https://x.supabase.co/storage/v1/object/menu-photos" });
    expect(JSON.parse(String(calls[1].body))).toEqual({ prefixes: ["cafe/prod-1.webp"] });
  });

  it("signale une erreur du stockage", async () => {
    const fakeFetch = (async () => new Response("Bucket not found", { status: 404 })) as unknown as typeof fetch;
    const store = createSupabasePhotoStore({ supabaseUrl: "https://x.supabase.co", secretKey: "k", fetch: fakeFetch });
    await expect(store.put("a.webp", Buffer.from("x"), "image/webp")).rejects.toThrow(/404/);
  });

  it("refuse une SUPABASE_URL qui n'est pas https ou qui contient des identifiants", () => {
    expect(isValidStorageUrl("https://abcd.supabase.co")).toBe(true);
    expect(isValidStorageUrl("postgresql://svc_menu.x:secret@pooler.supabase.com:6543/postgres")).toBe(false);
    expect(isValidStorageUrl("https://user:pw@abcd.supabase.co")).toBe(false);
    expect(isValidStorageUrl("http://abcd.supabase.co")).toBe(false);
    expect(isValidStorageUrl("pas une adresse")).toBe(false);
  });

  it("n'affiche jamais l'adresse (et ses secrets) quand l'appel échoue", async () => {
    const fakeFetch = (async (url: string) => {
      throw new TypeError(`Request cannot be constructed from a URL that includes credentials: ${url}`);
    }) as unknown as typeof fetch;
    const store = createSupabasePhotoStore({ supabaseUrl: "https://u:secret@x.co", secretKey: "k", fetch: fakeFetch });
    const err = await store.put("a.webp", Buffer.from("x"), "image/webp").catch((e: Error) => e);
    expect(String(err)).toContain("injoignable");
    expect(String(err)).not.toContain("secret");
  });
});
