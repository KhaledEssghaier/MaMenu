import { Router } from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { HttpError } from "../src/errors.js";
import { loadEnv } from "../src/env.js";
import { createLogger } from "../src/logger.js";
import { createServiceApp } from "../src/service-app.js";

const TOKEN = "jeton-de-test-suffisamment-long";

function buildApp(healthy = true) {
  const router = Router();
  router.get("/hello", (_req, res) => {
    res.json({ ok: true });
  });
  router.get("/boom", () => {
    throw new Error("détail interne secret");
  });
  router.get("/teapot", () => {
    throw new HttpError(418, "teapot", "Je suis une théière");
  });
  return createServiceApp({
    name: "test-service",
    logger: createLogger("test-service", "silent"),
    internalToken: TOKEN,
    router,
    healthChecks: { database: async () => healthy },
  });
}

describe("application standard d'un microservice", () => {
  it("expose /health sans jeton", async () => {
    const res = await request(buildApp()).get("/health").expect(200);
    expect(res.body).toEqual({ service: "test-service", status: "ok", checks: { database: "ok" } });
  });

  it("signale un service dégradé avec le code 503", async () => {
    const res = await request(buildApp(false)).get("/health").expect(503);
    expect(res.body.status).toBe("degraded");
  });

  it("refuse un appel direct sans jeton interne", async () => {
    const res = await request(buildApp()).get("/hello").expect(401);
    expect(res.body.error.code).toBe("unauthorized");
  });

  it("refuse un faux jeton interne", async () => {
    await request(buildApp()).get("/hello").set("x-internal-token", "faux").expect(401);
  });

  it("accepte un appel venant de la gateway", async () => {
    const res = await request(buildApp()).get("/hello").set("x-internal-token", TOKEN).expect(200);
    expect(res.headers["x-request-id"]).toBeTruthy();
  });

  it("garde l'identifiant de requête transmis par la gateway", async () => {
    const res = await request(buildApp())
      .get("/hello")
      .set("x-internal-token", TOKEN)
      .set("x-request-id", "req-123")
      .expect(200);
    expect(res.headers["x-request-id"]).toBe("req-123");
  });

  it("renvoie les erreurs prévues avec leur code", async () => {
    const res = await request(buildApp()).get("/teapot").set("x-internal-token", TOKEN).expect(418);
    expect(res.body.error).toMatchObject({ code: "teapot", message: "Je suis une théière" });
  });

  it("cache le détail des erreurs imprévues", async () => {
    const res = await request(buildApp()).get("/boom").set("x-internal-token", TOKEN).expect(500);
    expect(JSON.stringify(res.body)).not.toContain("secret");
  });

  it("répond 404 en JSON pour une adresse inconnue", async () => {
    const res = await request(buildApp()).get("/nulle-part").set("x-internal-token", TOKEN).expect(404);
    expect(res.body.error.code).toBe("not_found");
  });
});

describe("configuration", () => {
  it("refuse le jeton de développement en production", () => {
    expect(() => loadEnv({}, { NODE_ENV: "production" })).toThrow(/INTERNAL_TOKEN/);
  });

  it("accepte un vrai secret en production", () => {
    const env = loadEnv({}, { NODE_ENV: "production", INTERNAL_TOKEN: "x".repeat(40) });
    expect(env.NODE_ENV).toBe("production");
  });
});
