import { afterAll, describe, expect, it } from "vitest";
import { createDatabase, redactDatabaseUrl, roleFromDatabaseUrl } from "../src/database.js";
import { createLogger } from "../src/logger.js";

const logger = createLogger("test", "silent");

describe("adresse de connexion", () => {
  it("lit le rôle, y compris au format du pooler Supabase (rôle.référence)", () => {
    expect(roleFromDatabaseUrl("postgresql://svc_menu.abcd:pw@aws-0.pooler.supabase.com:6543/postgres")).toBe("svc_menu");
    expect(roleFromDatabaseUrl("postgresql://svc_order:pw@localhost:5432/db")).toBe("svc_order");
  });

  it("masque le mot de passe dans les journaux", () => {
    expect(redactDatabaseUrl("postgresql://svc_menu:secret@host:5432/db")).not.toContain("secret");
  });

  it("refuse de démarrer un service avec le compte postgres", () => {
    expect(() =>
      createDatabase({ url: "postgresql://postgres:pw@host:5432/db", expectedRole: "svc_menu", logger }),
    ).toThrow(/svc_menu/);
  });
});

// Tests sur une vraie base : lancés seulement si TEST_DB_MENU_URL est fourni
// (Postgres local avec les migrations et le rôle svc_menu activé).
const menuUrl = process.env.TEST_DB_MENU_URL;

describe.skipIf(!menuUrl)("connexion réelle avec le rôle svc_menu", () => {
  const db = menuUrl ? createDatabase({ url: menuUrl, expectedRole: "svc_menu", logger }) : null!;

  afterAll(async () => {
    await db?.close();
  });

  it("se connecte avec le bon rôle", async () => {
    expect(await db.ping()).toBe(true);
  });

  it("lit les tables du menu", async () => {
    const { rows } = await db.query<{ n: string }>("select count(*) as n from public.products");
    expect(Number(rows[0].n)).toBeGreaterThanOrEqual(0);
  });

  it("se voit refuser les commandes et l'équipe par la base", async () => {
    await expect(db.query("select 1 from public.orders limit 1")).rejects.toThrow(/permission denied/);
    await expect(db.query("select 1 from public.staff limit 1")).rejects.toThrow(/permission denied/);
  });

  it("annule toute la transaction en cas d'erreur", async () => {
    await expect(
      db.transaction(async (client) => {
        await client.query("select 1");
        throw new Error("échec volontaire");
      }),
    ).rejects.toThrow("échec volontaire");
    expect(await db.ping()).toBe(true);
  });
});
