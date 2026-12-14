import { createLogger } from "@mamenu/backend-shared";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";

const TOKEN = "jeton-interne-de-test-assez-long";
const app = createApp({ internalToken: TOKEN, logger: createLogger("establishment-service", "silent") });

describe("establishment-service", () => {
  it("répond sur /health", async () => {
    const res = await request(app).get("/health").expect(200);
    expect(res.body).toMatchObject({ service: "establishment-service", status: "ok" });
  });

  it("refuse les appels qui ne passent pas par la gateway", async () => {
    await request(app).get("/").expect(401);
  });

  it("se présente quand la gateway l'appelle", async () => {
    const res = await request(app).get("/").set("x-internal-token", TOKEN).expect(200);
    expect(res.body).toMatchObject({ service: "establishment-service", step: 1 });
  });
});
