/**
 * Tables et QR codes sur une VRAIE base Postgres (rôle svc_establishment).
 * Lancé seulement si TEST_DB_ESTABLISHMENT_URL et TEST_DB_ADMIN_URL sont fournis.
 */
import { createDatabase, createLogger, errorHandler, userHeaders, type Database } from "@mamenu/backend-shared";
import express from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createRouter } from "../src/routes/index.js";

const EST_URL = process.env.TEST_DB_ESTABLISHMENT_URL;
const ADMIN_URL = process.env.TEST_DB_ADMIN_URL;
const logger = createLogger("test", process.env.DEBUG_LOG ? "error" : "silent");
const OWNER_A = { kind: "owner" as const, sub: "0c000000-0000-4000-8000-0000000000a1", email: "tables-a@test.tn" };
const OWNER_B = { kind: "owner" as const, sub: "0d000000-0000-4000-8000-0000000000b1", email: "tables-b@test.tn" };

describe.skipIf(!EST_URL || !ADMIN_URL)("tables et QR (base réelle)", () => {
  let estDb: Database;
  let adminDb: Database;
  let app: express.Express;
  let cafe = "";
  const asA = userHeaders(OWNER_A);
  const asB = userHeaders(OWNER_B);

  beforeAll(async () => {
    estDb = createDatabase({ url: EST_URL!, expectedRole: "svc_establishment", logger });
    adminDb = createDatabase({ url: ADMIN_URL!, expectedRole: "postgres", logger });
    await adminDb.query("delete from public.establishments where owner_id = any($1)", [[OWNER_A.sub, OWNER_B.sub]]);
    await adminDb.query("delete from auth.users where id = any($1)", [[OWNER_A.sub, OWNER_B.sub]]);
    await adminDb.query("insert into auth.users (id, email) values ($1, $2), ($3, $4)", [
      OWNER_A.sub,
      OWNER_A.email,
      OWNER_B.sub,
      OWNER_B.email,
    ]);
    app = express();
    app.use(express.json());
    app.use(createRouter({ db: estDb, logger, internalToken: "x".repeat(32), env: { SUPABASE_URL: "https://x.supabase.co" } }));
    app.use(errorHandler(logger));
    const res = await request(app).post("/").set(asA).send({ name: "Café Tables Test", slug: "cafe-tables-test" }).expect(201);
    cafe = res.body.id;
  });

  afterAll(async () => {
    await adminDb.query("delete from public.establishments where owner_id = any($1)", [[OWNER_A.sub, OWNER_B.sub]]);
    await adminDb.query("delete from auth.users where id = any($1)", [[OWNER_A.sub, OWNER_B.sub]]);
    await Promise.all([estDb.close(), adminDb.close()]);
  });

  it("1. un nouveau café a déjà sa table « À emporter » avec un QR court", async () => {
    const res = await request(app).get(`/${cafe}/tables`).set(asA).expect(200);
    expect(res.body.tables).toHaveLength(1);
    expect(res.body.tables[0]).toMatchObject({ name: "À emporter", kind: "takeaway", active: true });
    expect(res.body.tables[0].qrToken).toMatch(/^[A-Za-z0-9_-]{12}$/);
  });

  it("2. ajoute 10 tables d'un coup, saute les noms déjà pris, range Table 2 avant Table 10", async () => {
    await request(app).post(`/${cafe}/tables`).set(asA).send({ name: "Table 3", zone: "Salle" }).expect(201);
    const bulk = await request(app)
      .post(`/${cafe}/tables/bulk`)
      .set(asA)
      .send({ prefix: "Table", from: 1, to: 10, zone: "Salle" })
      .expect(201);
    expect(bulk.body).toMatchObject({ created: 9, skipped: 1 });
    const list = await request(app).get(`/${cafe}/tables`).set(asA).expect(200);
    const names = list.body.tables.map((t: { name: string }) => t.name);
    expect(names.slice(0, 4)).toEqual(["À emporter", "Table 1", "Table 2", "Table 3"]);
    expect(names.at(-1)).toBe("Table 10");
    expect(new Set(list.body.tables.map((t: { qrToken: string }) => t.qrToken)).size).toBe(11);
    await request(app).post(`/${cafe}/tables/bulk`).set(asA).send({ prefix: "T", from: 1, to: 60 }).expect(400);
    await request(app).post(`/${cafe}/tables`).set(asA).send({ name: "Table 1" }).expect(409);
  });

  it("3. un QR mène au café et à la table ; un QR régénéré ou une table désactivée ne marche plus", async () => {
    const list = await request(app).get(`/${cafe}/tables`).set(asA).expect(200);
    const t1 = list.body.tables.find((t: { name: string }) => t.name === "Table 1");
    const scan = await request(app).get(`/qr/${t1.qrToken}`).expect(200);
    expect(scan.body).toEqual({
      establishmentName: "Café Tables Test",
      slug: "cafe-tables-test",
      tableId: t1.id,
      tableName: "Table 1",
      kind: "table",
    });
    const fresh = await request(app).post(`/tables/${t1.id}/regenerate`).set(asA).expect(200);
    expect(fresh.body.qrToken).not.toBe(t1.qrToken);
    await request(app).get(`/qr/${t1.qrToken}`).expect(404);
    await request(app).get(`/qr/${fresh.body.qrToken}`).expect(200);
    await request(app).patch(`/tables/${t1.id}`).set(asA).send({ active: false, zone: "Terrasse" }).expect(200);
    expect((await request(app).get(`/qr/${fresh.body.qrToken}`).expect(404)).body.error.code).toBe("qr_not_found");
    await request(app).get("/qr/'%20or%201=1--").expect(404);
  });

  it("4. un autre patron ne voit, ne modifie ni ne supprime rien", async () => {
    const list = await request(app).get(`/${cafe}/tables`).set(asA).expect(200);
    const t2 = list.body.tables.find((t: { name: string }) => t.name === "Table 2");
    await request(app).get(`/${cafe}/tables`).set(asB).expect(404);
    await request(app).post(`/${cafe}/tables`).set(asB).send({ name: "Pirate" }).expect(404);
    await request(app).patch(`/tables/${t2.id}`).set(asB).send({ name: "Pirate" }).expect(404);
    await request(app).post(`/tables/${t2.id}/regenerate`).set(asB).expect(404);
    await request(app).delete(`/tables/${t2.id}`).set(asB).expect(404);
    await request(app).get(`/${cafe}/tables`).expect(401);
  });

  it("6. fiche publique d'un café par son adresse, sans connexion", async () => {
    const res = await request(app).get("/public/cafe-tables-test").expect(200);
    expect(res.body).toMatchObject({ id: cafe, name: "Café Tables Test", slug: "cafe-tables-test" });
    expect(res.body.theme).toMatchObject({ baseTheme: "dark_luxury", primaryColor: "#E8A33D", showCover: true });
    expect(res.body).not.toHaveProperty("owner_id");
    await request(app).get("/public/inconnu-xyz").expect(404);
    await request(app).get("/public/'%20or%201=1").expect(404);
  });

  it("7. apparence : enregistre le style, la couleur, les images du café et les infos", async () => {
    const img = (name: string) => `https://x.supabase.co/storage/v1/object/public/menu-photos/${cafe}/brand/${name}`;
    const body = {
      theme: {
        baseTheme: "classic_paper",
        primaryColor: "#1f6f5c",
        showCover: true,
        coverType: "background",
        backgroundUrl: img("cover-a.webp"),
        backgroundDim: 40,
      },
      info: {
        logoUrl: img("logo-a.png"),
        address: "12 rue de Marseille",
        city: "Tunis",
        phone: "+216 71 000 000",
        instagram: "@cafe.jasmins",
        facebook: "https://www.facebook.com/cafejasmins/",
        wifiName: "Jasmins",
        wifiPassword: "cafe2026",
      },
    };
    const saved = await request(app).put(`/${cafe}/branding`).set(asA).send(body).expect(200);
    expect(saved.body.theme).toMatchObject({ baseTheme: "classic_paper", primaryColor: "#1F6F5C", backgroundDim: 40 });
    expect(saved.body.info).toMatchObject({
      instagram: "https://instagram.com/cafe.jasmins",
      facebook: "https://www.facebook.com/cafejasmins",
      wifiName: "Jasmins",
    });
    const pub = await request(app).get("/public/cafe-tables-test").expect(200);
    expect(pub.body.info).toMatchObject({ city: "Tunis", phone: "+216 71 000 000", logoUrl: img("logo-a.png") });
    expect(pub.body.theme.baseTheme).toBe("classic_paper");
    expect((await request(app).get(`/${cafe}/branding`).set(asA).expect(200)).body).toEqual(saved.body);
  });

  it("8. apparence : refuse une image d'un autre café ou d'ailleurs, un lien inconnu, un autre patron", async () => {
    const base = (await request(app).get(`/${cafe}/branding`).set(asA).expect(200)).body;
    const put = (as: Record<string, string>, patch: Record<string, unknown>) =>
      request(app).put(`/${cafe}/branding`).set(as).send({ ...base, ...patch });
    await put(asA, { info: { ...base.info, logoUrl: "https://evil.example/logo.png" } }).expect(400);
    await put(asA, {
      info: { ...base.info, logoUrl: "https://x.supabase.co/storage/v1/object/public/menu-photos/00000000-0000-4000-8000-000000000000/brand/logo.png" },
    }).expect(400);
    expect((await put(asA, { info: { ...base.info, instagram: "https://evil.example/x" } }).expect(400)).body.error.code).toBe(
      "invalid_instagram",
    );
    await put(asA, { theme: { ...base.theme, baseTheme: "generated" } }).expect(400);
    await put(asA, { theme: { ...base.theme, primaryColor: "red" } }).expect(400);
    await put(asB, {}).expect(404);
    await request(app).get(`/${cafe}/branding`).set(asB).expect(404);
    await request(app).get(`/${cafe}/branding`).expect(401);
  });

  it("5. supprime une table, mais jamais « À emporter »", async () => {
    const list = await request(app).get(`/${cafe}/tables`).set(asA).expect(200);
    const takeaway = list.body.tables.find((t: { kind: string }) => t.kind === "takeaway");
    const t10 = list.body.tables.find((t: { name: string }) => t.name === "Table 10");
    expect((await request(app).delete(`/tables/${takeaway.id}`).set(asA).expect(400)).body.error.code).toBe(
      "takeaway_required",
    );
    await request(app).delete(`/tables/${t10.id}`).set(asA).expect(204);
    const after = await request(app).get(`/${cafe}/tables`).set(asA).expect(200);
    expect(after.body.tables).toHaveLength(10);
  });
});
