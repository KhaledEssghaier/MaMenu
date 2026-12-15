/**
 * Parcours complet des connexions sur une VRAIE base Postgres, avec les vrais
 * rôles svc_auth et svc_establishment (migrations 1 et 2).
 * Lancé seulement si TEST_DB_AUTH_URL et TEST_DB_ESTABLISHMENT_URL sont fournis.
 */
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import {
  buildService,
  createDatabase,
  createLogger,
  createServiceClient,
  userHeaders,
  verifyToken,
  type Database,
} from "@mamenu/backend-shared";
import express from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createRouter as createEstablishmentRouter } from "../../establishment-service/src/routes/index.js";
import type { OwnerAuthProvider } from "../src/owner-auth.js";
import { createAuthRouter } from "../src/routes/index.js";
import { createOwnershipChecker } from "../src/security.js";

const AUTH_URL = process.env.TEST_DB_AUTH_URL;
const EST_URL = process.env.TEST_DB_ESTABLISHMENT_URL;
const ADMIN_URL = process.env.TEST_DB_ADMIN_URL; // pour créer les comptes de test dans auth.users

const TOKEN = "jeton-interne-de-test-assez-long";
const SECRET = "secret-des-jetons-pour-les-tests-0123456789";
const logger = createLogger("test", "silent");

// Deux patrons (comptes Supabase simulés)
const OWNER_A = { id: "0a000000-0000-4000-8000-00000000000a", email: "patron-a@test.tn", password: "MotDePasseA1" };
const OWNER_B = { id: "0b000000-0000-4000-8000-00000000000b", email: "patron-b@test.tn", password: "MotDePasseB1" };

const fakeOwnerAuth: OwnerAuthProvider = {
  async signUp() {},
  async signIn(email, password) {
    const owner = [OWNER_A, OWNER_B].find((o) => o.email === email && o.password === password);
    return owner ? { userId: owner.id, email: owner.email } : null;
  },
  async sendPasswordReset() {},
  async confirmEmail() {},
  async updatePasswordWithRecovery() {},
};

describe.skipIf(!AUTH_URL || !EST_URL || !ADMIN_URL)("parcours des connexions (base réelle)", () => {
  let authDb: Database;
  let estDb: Database;
  let adminDb: Database;
  let estServer: Server;
  let auth: express.Express;
  let est: express.Express;

  const asOwner = (owner: typeof OWNER_A) => userHeaders({ kind: "owner", sub: owner.id, email: owner.email });
  const internal = { "x-internal-token": TOKEN };

  let cafeA = "";
  let cafeB = "";
  let samiId = "";
  let deviceToken = "";

  beforeAll(async () => {
    authDb = createDatabase({ url: AUTH_URL!, expectedRole: "svc_auth", logger });
    estDb = createDatabase({ url: EST_URL!, expectedRole: "svc_establishment", logger });
    adminDb = createDatabase({ url: ADMIN_URL!, expectedRole: "postgres", logger });
    await adminDb.query("delete from public.establishments where slug in ('cafe-a-test', 'cafe-b-test')");
    await adminDb.query("delete from auth.users where id = any($1)", [[OWNER_A.id, OWNER_B.id]]);
    await adminDb.query("insert into auth.users (id, email) values ($1, $2), ($3, $4)", [
      OWNER_A.id,
      OWNER_A.email,
      OWNER_B.id,
      OWNER_B.email,
    ]);

    est = buildService({
      name: "establishment-service",
      createRouter: createEstablishmentRouter,
      internalToken: TOKEN,
      logger,
      db: estDb,
    });
    estServer = est.listen(0);
    await new Promise((r) => estServer.once("listening", r));
    const estBase = `http://127.0.0.1:${(estServer.address() as AddressInfo).port}`;

    auth = express();
    auth.use(express.json());
    auth.use(
      createAuthRouter({
        db: authDb,
        logger,
        jwtSecret: SECRET,
        ownerAuth: fakeOwnerAuth,
        checkOwnership: createOwnershipChecker(createServiceClient({ baseUrl: estBase, internalToken: TOKEN })),
        limits: { login: 100, link: 100, pin: 100 },
      }),
    );
    const { errorHandler } = await import("@mamenu/backend-shared");
    auth.use(errorHandler(logger));
  });

  afterAll(async () => {
    estServer?.close();
    await adminDb?.query("delete from public.establishments where slug in ('cafe-a-test', 'cafe-b-test')");
    await adminDb?.query("delete from auth.users where id = any($1)", [[OWNER_A.id, OWNER_B.id]]);
    await Promise.all([authDb?.close(), estDb?.close(), adminDb?.close()]);
  });

  it("1. le patron se connecte et reçoit un jeton MaMenu valable 7 jours", async () => {
    await request(auth).post("/owner/login").send({ email: OWNER_A.email, password: "mauvais" }).expect(401);
    const res = await request(auth).post("/owner/login").send({ email: OWNER_A.email, password: OWNER_A.password }).expect(200);
    const claims = await verifyToken(res.body.token, SECRET);
    expect(claims).toMatchObject({ kind: "owner", sub: OWNER_A.id });
    const days = (new Date(res.body.expiresAt).getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(6.9);
  });

  it("2. chaque patron crée son café (essai de 14 jours créé par la base)", async () => {
    const a = await request(est)
      .post("/")
      .set(internal)
      .set(asOwner(OWNER_A))
      .send({ name: "Café A Test" })
      .expect(201);
    expect(a.body.slug).toBe("cafe-a-test");
    cafeA = a.body.id;
    const b = await request(est).post("/").set(internal).set(asOwner(OWNER_B)).send({ name: "Café B Test" }).expect(201);
    cafeB = b.body.id;
    await request(est).post("/").set(internal).set(asOwner(OWNER_B)).send({ name: "Café A Test" }).expect(409);
    const mine = await request(est).get("/mine").set(internal).set(asOwner(OWNER_A)).expect(200);
    expect(mine.body.establishments.map((e: { id: string }) => e.id)).toEqual([cafeA]);
  });

  it("3. le patron ajoute un employé ; le PIN est haché, jamais renvoyé", async () => {
    const res = await request(auth)
      .post("/staff")
      .set(asOwner(OWNER_A))
      .send({ establishmentId: cafeA, name: "Sami", role: "waiter", pin: "1234" })
      .expect(201);
    samiId = res.body.id;
    await request(auth)
      .post("/staff")
      .set(asOwner(OWNER_A))
      .send({ establishmentId: cafeA, name: "Sami", role: "chef", pin: "5555" })
      .expect(409);
    await request(auth)
      .post("/staff")
      .set(asOwner(OWNER_A))
      .send({ establishmentId: cafeA, name: "Lina", role: "waiter", pin: "12a4" })
      .expect(400);
    const list = await request(auth).get(`/staff?establishmentId=${cafeA}`).set(asOwner(OWNER_A)).expect(200);
    expect(JSON.stringify(list.body)).not.toContain("pin");
    const { rows } = await adminDb.query<{ pin_hash: string }>("select pin_hash from public.staff where id = $1", [samiId]);
    expect(rows[0].pin_hash).not.toContain("1234");
  });

  it("4. un autre patron ne peut ni voir ni gérer l'équipe du café A", async () => {
    await request(auth).get(`/staff?establishmentId=${cafeA}`).set(asOwner(OWNER_B)).expect(404);
    await request(auth)
      .post("/staff")
      .set(asOwner(OWNER_B))
      .send({ establishmentId: cafeA, name: "Intrus", role: "manager", pin: "9999" })
      .expect(404);
    await request(auth).put(`/staff/${samiId}/pin`).set(asOwner(OWNER_B)).send({ pin: "0000" }).expect(404);
    await request(auth).post("/devices/link-codes").set(asOwner(OWNER_B)).send({ establishmentId: cafeA }).expect(404);
    await request(auth).post("/sessions/revoke-all").set(asOwner(OWNER_B)).send({ establishmentId: cafeA }).expect(404);
  });

  it("5. sans jeton ou avec un jeton d'employé, la gestion est refusée", async () => {
    await request(auth).post("/staff").send({ establishmentId: cafeA, name: "X", role: "waiter", pin: "1111" }).expect(401);
    const staffHeaders = userHeaders({ kind: "staff", sub: samiId, est: cafeA, role: "manager", sid: OWNER_A.id });
    await request(auth).post("/devices/link-codes").set(staffHeaders).send({ establishmentId: cafeA }).expect(403);
  });

  it("6. la tablette du comptoir est liée avec un code à usage unique", async () => {
    const code = await request(auth).post("/devices/link-codes").set(asOwner(OWNER_A)).send({ establishmentId: cafeA }).expect(201);
    expect(code.body.code).toMatch(/^[0-9]{6}$/);
    await request(auth).post("/devices/link").send({ code: "000000".replace(/0$/, "9"), label: "Pirate" }).expect(400);
    const linked = await request(auth).post("/devices/link").send({ code: code.body.code, label: "Tablette comptoir" }).expect(201);
    expect(linked.body.establishmentId).toBe(cafeA);
    deviceToken = linked.body.deviceToken;
    // Le même code ne sert qu'une fois
    await request(auth).post("/devices/link").send({ code: code.body.code, label: "Deuxième" }).expect(400);
    // Le jeton de l'appareil n'est pas gardé en clair
    const { rows } = await adminDb.query<{ token_hash: string }>("select token_hash from public.staff_devices where establishment_id = $1", [cafeA]);
    expect(rows[0].token_hash).not.toBe(deviceToken);
  });

  it("7. un code expiré est refusé", async () => {
    const code = await request(auth).post("/devices/link-codes").set(asOwner(OWNER_A)).send({ establishmentId: cafeA }).expect(201);
    await adminDb.query("update public.device_link_codes set expires_at = now() - interval '1 second' where used_at is null");
    await request(auth).post("/devices/link").send({ code: code.body.code, label: "Trop tard" }).expect(400);
  });

  it("8. la tablette liée affiche l'équipe ; un appareil inconnu ne voit rien", async () => {
    await request(auth).get("/staff/roster").expect(401);
    await request(auth).get("/staff/roster").set("x-device-token", "x".repeat(43)).expect(401);
    const res = await request(auth).get("/staff/roster").set("x-device-token", deviceToken).expect(200);
    expect(res.body.staff.map((s: { name: string }) => s.name)).toEqual(["Sami"]);
  });

  it("9. le PIN faux est refusé, et 5 erreurs bloquent le compte 5 minutes", async () => {
    for (let i = 0; i < 5; i++) {
      await request(auth).post("/staff/login").set("x-device-token", deviceToken).send({ staffId: samiId, pin: "0000" }).expect(401);
    }
    const locked = await request(auth)
      .post("/staff/login")
      .set("x-device-token", deviceToken)
      .send({ staffId: samiId, pin: "1234" })
      .expect(423);
    expect(locked.body.error.code).toBe("pin_locked");
    // Le patron débloque en redonnant un PIN
    await request(auth).put(`/staff/${samiId}/pin`).set(asOwner(OWNER_A)).send({ pin: "4321" }).expect(204);
  });

  let staffToken = "";
  let sessionId = "";

  it("10. l'employé se connecte par PIN : session de 12 heures", async () => {
    const res = await request(auth)
      .post("/staff/login")
      .set("x-device-token", deviceToken)
      .send({ staffId: samiId, pin: "4321" })
      .expect(200);
    staffToken = res.body.token;
    const claims = await verifyToken(staffToken, SECRET);
    expect(claims).toMatchObject({ kind: "staff", sub: samiId, est: cafeA, role: "waiter" });
    if (claims.kind === "staff") sessionId = claims.sid;
    const hours = (new Date(res.body.expiresAt).getTime() - Date.now()) / 3_600_000;
    expect(hours).toBeGreaterThan(11.9);
    expect(hours).toBeLessThanOrEqual(12);
    const valid = await request(auth).get(`/internal/sessions/${sessionId}`).expect(200);
    expect(valid.body.valid).toBe(true);
  });

  it("11. un appareil du café A ne peut pas connecter un employé d'un autre café", async () => {
    const other = await request(auth)
      .post("/staff")
      .set(asOwner(OWNER_B))
      .send({ establishmentId: cafeB, name: "Mehdi", role: "chef", pin: "7777" })
      .expect(201);
    await request(auth)
      .post("/staff/login")
      .set("x-device-token", deviceToken)
      .send({ staffId: other.body.id, pin: "7777" })
      .expect(401);
  });

  it("12. « Déconnecter toute l'équipe » coupe la session", async () => {
    const res = await request(auth).post("/sessions/revoke-all").set(asOwner(OWNER_A)).send({ establishmentId: cafeA }).expect(200);
    expect(res.body.revoked).toBe(1);
    const valid = await request(auth).get(`/internal/sessions/${sessionId}`).expect(200);
    expect(valid.body.valid).toBe(false);
  });

  it("13. retirer la tablette coupe ses sessions et la bloque", async () => {
    const login = await request(auth)
      .post("/staff/login")
      .set("x-device-token", deviceToken)
      .send({ staffId: samiId, pin: "4321" })
      .expect(200);
    const claims = await verifyToken(login.body.token, SECRET);
    const sid = claims.kind === "staff" ? claims.sid : "";
    const devices = await request(auth).get(`/devices?establishmentId=${cafeA}`).set(asOwner(OWNER_A)).expect(200);
    await request(auth).delete(`/devices/${devices.body.devices[0].id}`).set(asOwner(OWNER_B)).expect(404);
    await request(auth).delete(`/devices/${devices.body.devices[0].id}`).set(asOwner(OWNER_A)).expect(204);
    expect((await request(auth).get(`/internal/sessions/${sid}`)).body.valid).toBe(false);
    await request(auth).get("/staff/roster").set("x-device-token", deviceToken).expect(401);
  });

  it("14. un employé désactivé ne peut plus se connecter", async () => {
    const code = await request(auth).post("/devices/link-codes").set(asOwner(OWNER_A)).send({ establishmentId: cafeA }).expect(201);
    const linked = await request(auth).post("/devices/link").send({ code: code.body.code, label: "Téléphone" }).expect(201);
    await request(auth).patch(`/staff/${samiId}`).set(asOwner(OWNER_A)).send({ active: false }).expect(204);
    await request(auth)
      .post("/staff/login")
      .set("x-device-token", linked.body.deviceToken)
      .send({ staffId: samiId, pin: "4321" })
      .expect(401);
  });
});
