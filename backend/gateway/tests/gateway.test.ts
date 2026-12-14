import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { createLogger, SERVICES } from "@mamenu/backend-shared";
import express from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createGatewayApp } from "../src/app.js";
import { loadGatewayEnv } from "../src/env.js";

const TOKEN = "jeton-interne-de-test-assez-long";

/** Faux service menu : renvoie ce qu'il a reçu, pour vérifier la gateway. */
let fakeMenu: Server;
let fakeMenuUrl = "";

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.get("/health", (_req, res) => {
    res.json({ status: "ok" });
  });
  app.all("/{*rest}", (req, res) => {
    res.json({
      path: req.path,
      method: req.method,
      body: req.body,
      internalToken: req.headers["x-internal-token"],
      userId: req.headers["x-user-id"] ?? null,
      requestId: req.headers["x-request-id"],
    });
  });
  fakeMenu = app.listen(0);
  await new Promise((resolve) => fakeMenu.once("listening", resolve));
  fakeMenuUrl = `http://127.0.0.1:${(fakeMenu.address() as AddressInfo).port}`;
});

afterAll(() => {
  fakeMenu.close();
});

function gateway(rateLimitPerMinute = 300) {
  const serviceUrls = Object.fromEntries(SERVICES.map((s) => [s.name, "http://127.0.0.1:9"]));
  serviceUrls["menu-service"] = fakeMenuUrl;
  return createGatewayApp({
    internalToken: TOKEN,
    webOrigins: ["https://mamenu.example"],
    rateLimitPerMinute,
    serviceUrls,
    logger: createLogger("gateway", "silent"),
  });
}

describe("API Gateway", () => {
  it("répond sur /health", async () => {
    await request(gateway()).get("/health").expect(200, { service: "gateway", status: "ok" });
  });

  it("transmet /api/menu/... au service menu sans le préfixe, avec le jeton interne", async () => {
    const res = await request(gateway()).get("/api/menu/categories?x=1").expect(200);
    expect(res.body).toMatchObject({ path: "/categories", method: "GET", internalToken: TOKEN });
    expect(res.body.requestId).toBeTruthy();
  });

  it("transmet le corps JSON des requêtes POST", async () => {
    const res = await request(gateway()).post("/api/menu/products").send({ name: "Café crème" }).expect(200);
    expect(res.body.body).toEqual({ name: "Café crème" });
  });

  it("empêche un client de se faire passer pour la gateway ou pour un utilisateur", async () => {
    const res = await request(gateway())
      .get("/api/menu/x")
      .set("x-internal-token", "jeton-pirate")
      .set("x-user-id", "admin")
      .expect(200);
    expect(res.body.internalToken).toBe(TOKEN);
    expect(res.body.userId).toBeNull();
  });

  it("répond 502 en JSON quand un service est arrêté", async () => {
    const res = await request(gateway()).get("/api/orders/123").expect(502);
    expect(res.body.error.code).toBe("service_unavailable");
  });

  it("donne l'état de chaque service", async () => {
    const res = await request(gateway()).get("/health/services").expect(503);
    const menu = res.body.services.find((s: { name: string }) => s.name === "menu-service");
    const orders = res.body.services.find((s: { name: string }) => s.name === "order-service");
    expect(menu.status).toBe("ok");
    expect(orders.status).toBe("down");
    expect(res.body.services).toHaveLength(SERVICES.length);
  });

  it("autorise uniquement le frontend MaMenu (CORS)", async () => {
    const ok = await request(gateway()).get("/health").set("Origin", "https://mamenu.example");
    expect(ok.headers["access-control-allow-origin"]).toBe("https://mamenu.example");
    const other = await request(gateway()).get("/health").set("Origin", "https://pirate.example");
    expect(other.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("limite le nombre de requêtes par minute", async () => {
    const app = gateway(2);
    await request(app).get("/api/menu/a").expect(200);
    await request(app).get("/api/menu/a").expect(200);
    const res = await request(app).get("/api/menu/a").expect(429);
    expect(res.body.error.code).toBe("too_many_requests");
  });

  it("répond 404 en JSON pour une adresse inconnue", async () => {
    const res = await request(gateway()).get("/inconnu").expect(404);
    expect(res.body.error.code).toBe("not_found");
  });
});

describe("configuration de la gateway", () => {
  it("donne par défaut l'adresse locale de chaque service", () => {
    const env = loadGatewayEnv({});
    expect(env.PORT).toBe(4000);
    expect(env.MENU_SERVICE_URL).toBe("http://localhost:4003");
  });
});
