import express from "express";
import { SignJWT } from "jose";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { readUser, requireUser, signToken, userHeaders, verifyToken, type StaffClaims } from "../src/auth.js";
import { errorHandler } from "../src/errors.js";
import { createLogger } from "../src/logger.js";

const SECRET = "un-secret-de-test-tres-long-pour-hs256-0123456789";
const inOneHour = () => new Date(Date.now() + 3600_000);
const staff: StaffClaims = { kind: "staff", sub: "s1", est: "e1", role: "waiter", sid: "sess1" };

describe("jetons MaMenu", () => {
  it("signe puis vérifie un jeton patron et un jeton employé", async () => {
    const owner = await verifyToken(
      await signToken({ kind: "owner", sub: "u1", email: "a@b.tn" }, SECRET, inOneHour()),
      SECRET,
    );
    expect(owner).toEqual({ kind: "owner", sub: "u1", email: "a@b.tn" });
    expect(await verifyToken(await signToken(staff, SECRET, inOneHour()), SECRET)).toEqual(staff);
  });

  it("refuse un jeton signé avec un autre secret", async () => {
    const token = await signToken(staff, "un-autre-secret-tout-aussi-long-0123456789abcdef", inOneHour());
    await expect(verifyToken(token, SECRET)).rejects.toThrow();
  });

  it("refuse un jeton modifié (rôle changé en patron)", async () => {
    const token = await signToken(staff, SECRET, inOneHour());
    const [h, p, s] = token.split(".");
    const payload = JSON.parse(atob(p.replace(/-/g, "+").replace(/_/g, "/")));
    payload.role = "manager";
    const forged = btoa(JSON.stringify(payload)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
    await expect(verifyToken(`${h}.${forged}.${s}`, SECRET)).rejects.toThrow();
  });

  it("refuse un jeton expiré", async () => {
    const token = await signToken(staff, SECRET, new Date(Date.now() - 1000));
    await expect(verifyToken(token, SECRET)).rejects.toThrow();
  });

  it("refuse un jeton sans signature (alg none)", async () => {
    const header = btoa(JSON.stringify({ alg: "none", typ: "JWT" })).replace(/=+$/, "");
    const body = btoa(JSON.stringify({ ...staff, iss: "mamenu-auth", aud: "mamenu", exp: 9e9 })).replace(/=+$/, "");
    await expect(verifyToken(`${header}.${body}.`, SECRET)).rejects.toThrow();
  });

  it("refuse un jeton d'un autre émetteur", async () => {
    const token = await new SignJWT({ kind: "owner", email: "x@y.tn" })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject("u1")
      .setIssuer("pirate")
      .setAudience("mamenu")
      .setExpirationTime("1h")
      .sign(new TextEncoder().encode(SECRET));
    await expect(verifyToken(token, SECRET)).rejects.toThrow();
  });

  it("refuse un secret trop court", async () => {
    await expect(signToken(staff, "court", inOneHour())).rejects.toThrow(/32/);
  });
});

describe("utilisateur transmis par la gateway", () => {
  const app = express();
  app.get("/public", (req, res) => {
    res.json({ user: readUser(req) });
  });
  app.get("/owner", requireUser("owner"), (req, res) => {
    res.json({ user: req.user });
  });
  app.use(errorHandler(createLogger("t", "silent")));

  it("lit l'employé décrit par les en-têtes", async () => {
    const res = await request(app).get("/public").set(userHeaders(staff)).expect(200);
    expect(res.body.user).toEqual(staff);
  });

  it("refuse une route patron à un visiteur (401) et à un employé (403)", async () => {
    await request(app).get("/owner").expect(401);
    await request(app).get("/owner").set(userHeaders(staff)).expect(403);
    const res = await request(app)
      .get("/owner")
      .set(userHeaders({ kind: "owner", sub: "u1", email: "a@b.tn" }))
      .expect(200);
    expect(res.body.user.sub).toBe("u1");
  });
});
