import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { GATEWAY_PORT, SERVICES, SHARED_TABLES } from "../src/services.js";

const migrationsDir = join(import.meta.dirname, "../../../database/migrations");
const migrations = readdirSync(migrationsDir)
  .filter((file) => file.endsWith(".sql"))
  .sort()
  .map((file) => readFileSync(join(migrationsDir, file), "utf8"))
  .join("\n");

const tablesInDatabase = [...migrations.matchAll(/create table (?:public\.)?([a-z_]+)/g)].map((m) => m[1]);

/** Droits réellement donnés à chaque rôle par la migration 2 */
const grantsInDatabase = new Map(
  [...migrations.matchAll(/grant_service_tables\('(svc_[a-z]+)',\s*array\[([^\]]*)\]/g)].map((m) => [
    m[1],
    [...m[2].matchAll(/'([a-z_]+)'/g)].map((t) => t[1]).sort(),
  ]),
);

describe("carte des microservices", () => {
  it("donne chaque table de la base à exactement un service (ou aux tables communes)", () => {
    const owned: string[] = [...SERVICES.flatMap((s) => [...s.tables]), ...SHARED_TABLES];
    expect([...owned].sort()).toEqual([...tablesInDatabase].sort());
    expect(new Set(owned).size).toBe(owned.length);
  });

  it("correspond exactement aux droits donnés à chaque rôle dans la base", () => {
    expect(grantsInDatabase.size).toBe(SERVICES.length);
    for (const service of SERVICES) {
      expect(grantsInDatabase.get(service.dbRole), service.name).toEqual([...service.tables].sort());
    }
  });

  it("utilise des ports, routes, rôles et variables uniques", () => {
    const ports = [GATEWAY_PORT, ...SERVICES.map((s) => s.port)];
    expect(new Set(ports).size).toBe(ports.length);
    expect(new Set(SERVICES.map((s) => s.route)).size).toBe(SERVICES.length);
    expect(new Set(SERVICES.map((s) => s.urlEnv)).size).toBe(SERVICES.length);
    expect(new Set(SERVICES.map((s) => s.dbRole)).size).toBe(SERVICES.length);
  });
});
