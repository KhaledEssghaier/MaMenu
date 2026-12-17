/**
 * Éditeur de menu sur une VRAIE base Postgres, avec les rôles svc_menu et
 * svc_establishment. Lancé seulement si TEST_DB_MENU_URL, TEST_DB_ESTABLISHMENT_URL
 * et TEST_DB_ADMIN_URL sont fournis.
 */
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import {
  buildService,
  createDatabase,
  createLogger,
  createOwnershipChecker,
  createServiceClient,
  errorHandler,
  userHeaders,
  type Database,
} from "@mamenu/backend-shared";
import express from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createRouter as createEstablishmentRouter } from "../../establishment-service/src/routes/index.js";
import type { PhotoStore } from "../src/photos.js";
import { createMenuRouter } from "../src/routes/index.js";

/** Stockage de photos en mémoire, à la place de Supabase Storage */
const stored = new Map<string, string>();
const fakePhotos: PhotoStore = {
  async put(path, _bytes, type) {
    const url = `https://stockage.test/${path}`;
    stored.set(url, type);
    return url;
  },
  async removeByUrl(url) {
    stored.delete(url);
  },
  async removeOthers(folder, start, keep) {
    for (const url of [...stored.keys()]) {
      const path = url.replace("https://stockage.test/", "");
      if (path.startsWith(`${folder}/${start}`) && path !== keep) stored.delete(url);
    }
  },
};
const WEBP = Buffer.concat([Buffer.from("RIFF\x10\x00\x00\x00WEBPVP8 ", "latin1"), Buffer.alloc(20)]);

const MENU_URL = process.env.TEST_DB_MENU_URL;
const EST_URL = process.env.TEST_DB_ESTABLISHMENT_URL;
const ADMIN_URL = process.env.TEST_DB_ADMIN_URL;
const TOKEN = "jeton-interne-de-test-assez-long";
const logger = createLogger("test", "silent");

const OWNER_A = { kind: "owner" as const, sub: "0a000000-0000-4000-8000-0000000000a1", email: "menu-a@test.tn" };
const OWNER_B = { kind: "owner" as const, sub: "0b000000-0000-4000-8000-0000000000b1", email: "menu-b@test.tn" };

describe.skipIf(!MENU_URL || !EST_URL || !ADMIN_URL)("éditeur de menu (base réelle)", () => {
  let menuDb: Database;
  let estDb: Database;
  let adminDb: Database;
  let estServer: Server;
  let menu: express.Express;
  let cafeA = "";
  let cafeB = "";

  const asA = userHeaders(OWNER_A);
  const asB = userHeaders(OWNER_B);

  beforeAll(async () => {
    menuDb = createDatabase({ url: MENU_URL!, expectedRole: "svc_menu", logger });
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
    const a = await adminDb.query<{ id: string }>(
      "insert into public.establishments (owner_id, name, slug) values ($1, 'Menu A', 'menu-a-test') returning id",
      [OWNER_A.sub],
    );
    const b = await adminDb.query<{ id: string }>(
      "insert into public.establishments (owner_id, name, slug) values ($1, 'Menu B', 'menu-b-test') returning id",
      [OWNER_B.sub],
    );
    cafeA = a.rows[0].id;
    cafeB = b.rows[0].id;

    const est = buildService({ name: "establishment-service", createRouter: createEstablishmentRouter, internalToken: TOKEN, logger, db: estDb });
    estServer = est.listen(0);
    await new Promise((r) => estServer.once("listening", r));
    const estBase = `http://127.0.0.1:${(estServer.address() as AddressInfo).port}`;

    menu = express();
    menu.use(express.json());
    menu.use(
      createMenuRouter({
        db: menuDb,
        checkOwnership: createOwnershipChecker(createServiceClient({ baseUrl: estBase, internalToken: TOKEN })),
        photos: fakePhotos,
      }),
    );
    menu.use(errorHandler(logger));
  });

  afterAll(async () => {
    estServer?.close();
    await adminDb?.query("delete from public.establishments where owner_id = any($1)", [[OWNER_A.sub, OWNER_B.sub]]);
    await adminDb?.query("delete from auth.users where id = any($1)", [[OWNER_A.sub, OWNER_B.sub]]);
    await Promise.all([menuDb?.close(), estDb?.close(), adminDb?.close()]);
  });

  it("1. remplit un café vide avec le menu de démonstration, une seule fois", async () => {
    const res = await request(menu).post("/demo").set(asA).send({ establishmentId: cafeA }).expect(201);
    expect(res.body).toEqual({ categories: 5, products: 15 });
    await request(menu).post("/demo").set(asA).send({ establishmentId: cafeA }).expect(409);
  });

  it("2. renvoie le menu rangé, avec des prix en nombres et les options", async () => {
    const res = await request(menu).get(`/pro?establishmentId=${cafeA}`).set(asA).expect(200);
    const [cafes] = res.body.categories;
    expect(cafes.name).toEqual({ fr: "Cafés", ar: "القهوة", en: "Coffee" });
    const capucin = cafes.products.find((p: { name: { fr: string } }) => p.name.fr === "Capucin");
    expect(capucin.price).toBe(2.2);
    expect(capucin.optionGroups[0].options.map((o: { priceDelta: number }) => o.priceDelta)).toEqual([0, 1]);
    const smoothie = res.body.categories[2].products[2];
    expect(smoothie.badges).toEqual(["new"]);
    expect(smoothie.newUntil).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("3. un autre patron ne voit ni ne modifie le menu", async () => {
    await request(menu).get(`/pro?establishmentId=${cafeA}`).set(asB).expect(404);
    const res = await request(menu).get(`/pro?establishmentId=${cafeA}`).set(asA).expect(200);
    const productId = res.body.categories[0].products[0].id;
    const categoryId = res.body.categories[0].id;
    await request(menu).patch(`/products/${productId}`).set(asB).send({ price: 0 }).expect(404);
    await request(menu).delete(`/categories/${categoryId}`).set(asB).expect(404);
    await request(menu).post("/categories").set(asB).send({ establishmentId: cafeA, name: { fr: "Intrus" } }).expect(404);
    await request(menu).get(`/pro?establishmentId=${cafeA}`).expect(401);
  });

  let catId = "";
  let prodId = "";

  it("4. crée une catégorie et un produit ; les traductions vides reprennent le français", async () => {
    const cat = await request(menu)
      .post("/categories")
      .set(asA)
      .send({ establishmentId: cafeA, name: { fr: "Pizzas", ar: "", en: "Pizzas" } })
      .expect(201);
    catId = cat.body.id;
    expect(cat.body.name).toEqual({ fr: "Pizzas", en: "Pizzas" });
    expect(cat.body.sort).toBe(5);
    const prod = await request(menu)
      .post("/products")
      .set(asA)
      .send({ establishmentId: cafeA, categoryId: catId, name: { fr: "Margherita" }, price: 12.5, badges: ["vegetarian"] })
      .expect(201);
    prodId = prod.body.id;
  });

  it("5. refuse un prix à plus de 3 décimales, négatif, ou un badge inconnu", async () => {
    const base = { establishmentId: cafeA, categoryId: catId, name: { fr: "X" } };
    await request(menu).post("/products").set(asA).send({ ...base, price: 1.2345 }).expect(400);
    await request(menu).post("/products").set(asA).send({ ...base, price: -1 }).expect(400);
    await request(menu).post("/products").set(asA).send({ ...base, price: 1, badges: ["popular"] }).expect(400);
    await request(menu).post("/products").set(asA).send({ ...base, price: 0.125 }).expect(201);
  });

  it("6. ne range pas un produit dans la catégorie d'un autre café", async () => {
    const other = await request(menu).post("/categories").set(asB).send({ establishmentId: cafeB, name: { fr: "B" } }).expect(201);
    await request(menu).patch(`/products/${prodId}`).set(asA).send({ categoryId: other.body.id }).expect(404);
    await request(menu)
      .post("/products")
      .set(asA)
      .send({ establishmentId: cafeA, categoryId: other.body.id, name: { fr: "Y" }, price: 1 })
      .expect(404);
  });

  it("7. remplace les options d'un produit et vérifie les nombres de choix", async () => {
    const groups = [
      {
        name: { fr: "Taille" },
        minSelect: 1,
        maxSelect: 1,
        options: [
          { name: { fr: "Moyenne" }, priceDelta: 0 },
          { name: { fr: "Grande" }, priceDelta: 4 },
        ],
      },
    ];
    await request(menu).put(`/products/${prodId}/options`).set(asA).send({ groups }).expect(204);
    await request(menu)
      .put(`/products/${prodId}/options`)
      .set(asA)
      .send({ groups: [{ ...groups[0], minSelect: 2 }] })
      .expect(400);
    const res = await request(menu).get(`/pro?establishmentId=${cafeA}`).set(asA).expect(200);
    const pizza = res.body.categories.find((c: { id: string }) => c.id === catId).products[0];
    expect(pizza.optionGroups[0].options.map((o: { name: { fr: string } }) => o.name.fr)).toEqual(["Moyenne", "Grande"]);
  });

  it("8. « Épuisé » : un employé du café peut le faire, pas celui d'un autre café", async () => {
    const staffA = userHeaders({ kind: "staff", sub: OWNER_A.sub, est: cafeA, role: "waiter", sid: OWNER_A.sub });
    const staffB = userHeaders({ kind: "staff", sub: OWNER_B.sub, est: cafeB, role: "manager", sid: OWNER_B.sub });
    await request(menu).patch(`/products/${prodId}/availability`).set(staffA).send({ available: false }).expect(204);
    await request(menu).patch(`/products/${prodId}/availability`).set(staffB).send({ available: true }).expect(404);
    // Un employé ne peut pas changer le prix
    await request(menu).patch(`/products/${prodId}`).set(staffA).send({ price: 0 }).expect(403);
    const { rows } = await adminDb.query<{ available: boolean; price: string }>(
      "select available, price from public.products where id = $1",
      [prodId],
    );
    expect(rows[0]).toEqual({ available: false, price: "12.500" });
  });

  it("10. photo : envoi, remplacement (l'ancienne est supprimée), refus d'un faux fichier ou d'un autre patron", async () => {
    const send = (as: Record<string, string>, body: Buffer) =>
      request(menu).put(`/products/${prodId}/photo`).set(as).set("content-type", "image/webp").send(body);
    const first = await send(asA, WEBP).expect(200);
    expect(first.body.photoUrl).toMatch(new RegExp(`^https://stockage.test/${cafeA}/${prodId}-.+\\.webp$`));
    await new Promise((r) => setTimeout(r, 5));
    const second = await send(asA, Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])).expect(200);
    expect(second.body.photoUrl).toMatch(/\.jpg$/);
    expect([...stored.keys()]).toEqual([second.body.photoUrl]);
    // Un PNG, un texte ou un autre patron : refusés
    expect((await send(asA, Buffer.from("<svg onload=alert(1)>")).expect(400)).body.error.code).toBe("invalid_photo");
    await send(asB, WEBP).expect(404);
    // Trop gros (plus de 1 Mo)
    await send(asA, Buffer.concat([WEBP, Buffer.alloc(1024 * 1024)])).expect(413);
    const menuA = await request(menu).get(`/pro?establishmentId=${cafeA}`).set(asA).expect(200);
    const product = menuA.body.categories.flatMap((c: { products: { id: string }[] }) => c.products).find(
      (p: { id: string }) => p.id === prodId,
    );
    expect(product.photoUrl).toBe(second.body.photoUrl);
    // Retirer la photo
    await request(menu).delete(`/products/${prodId}/photo`).set(asA).expect(204);
    expect(stored.size).toBe(0);
    const { rows } = await adminDb.query("select photo_url from public.products where id = $1", [prodId]);
    expect(rows[0].photo_url).toBeNull();
  });

  it("11. menu public : sans connexion, catégories masquées et vides exclues, rien d'interne", async () => {
    await request(menu).patch(`/categories/${catId}`).set(asA).send({ active: false }).expect(204);
    const res = await request(menu).get(`/public/${cafeA}`).expect(200);
    expect(res.headers["cache-control"]).toContain("max-age=30");
    const ids = res.body.categories.map((c: { id: string }) => c.id);
    expect(ids).not.toContain(catId);
    expect(res.body.categories.length).toBeGreaterThan(0);
    const product = res.body.categories[0].products[0];
    expect(Object.keys(product).sort()).toEqual(
      ["available", "badges", "description", "id", "name", "optionGroups", "photoUrl", "prepMinutes", "price"].sort(),
    );
    expect(typeof product.price).toBe("number");
    await request(menu).patch(`/categories/${catId}`).set(asA).send({ active: true }).expect(204);
    await request(menu).get("/public/pas-un-uuid").expect(400);
  });

  it("12. logo et couverture : PNG accepté, l'ancien logo retiré, autre patron refusé", async () => {
    const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    const send = (as: Record<string, string>, kind: string, body: Buffer) =>
      request(menu).put(`/media/${cafeA}/${kind}`).set(as).set("content-type", "image/png").send(body);
    const first = await send(asA, "logo", PNG).expect(200);
    expect(first.body.url).toMatch(new RegExp(`^https://stockage.test/${cafeA}/brand/logo-.+\\.png$`));
    await new Promise((r) => setTimeout(r, 5));
    const second = await send(asA, "logo", PNG).expect(200);
    const cover = await send(asA, "cover", WEBP).expect(200);
    const brand = [...stored.keys()].filter((u) => u.includes("/brand/"));
    expect(brand.sort()).toEqual([second.body.url, cover.body.url].sort());
    await send(asB, "logo", PNG).expect(404);
    await send(asA, "autre", PNG).expect(400);
    await send(asA, "logo", Buffer.from("GIF89a")).expect(400);
  });

  it("9. change l'ordre des catégories, masque une catégorie, supprime avec ses produits", async () => {
    const res = await request(menu).get(`/pro?establishmentId=${cafeA}`).set(asA).expect(200);
    const ids = res.body.categories.map((c: { id: string }) => c.id).reverse();
    await request(menu).put("/categories/order").set(asA).send({ establishmentId: cafeA, ids }).expect(204);
    await request(menu).patch(`/categories/${catId}`).set(asA).send({ active: false }).expect(204);
    const after = await request(menu).get(`/pro?establishmentId=${cafeA}`).set(asA).expect(200);
    expect(after.body.categories[0].id).toBe(catId);
    expect(after.body.categories[0].active).toBe(false);
    await request(menu).delete(`/categories/${catId}`).set(asA).expect(204);
    const { rows } = await adminDb.query("select 1 from public.products where id = $1", [prodId]);
    expect(rows).toHaveLength(0);
  });
});
