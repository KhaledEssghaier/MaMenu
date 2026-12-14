import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { GATEWAY_PORT, SERVICES } from "../src/services.js";

const migration = readFileSync(
  join(import.meta.dirname, "../../database/migrations/20261213000001_schema_initial.sql"),
  "utf8",
);
const tablesInDatabase = [...migration.matchAll(/create table (?:public\.)?([a-z_]+)/g)].map((m) => m[1]);

describe("carte des microservices", () => {
  it("donne chaque table de la base à exactement un service", () => {
    const owned = SERVICES.flatMap((s) => s.tables);
    expect([...owned].sort()).toEqual([...tablesInDatabase].sort());
    expect(new Set(owned).size).toBe(owned.length);
  });

  it("utilise des ports, routes et variables uniques", () => {
    const ports = [GATEWAY_PORT, ...SERVICES.map((s) => s.port)];
    expect(new Set(ports).size).toBe(ports.length);
    expect(new Set(SERVICES.map((s) => s.route)).size).toBe(SERVICES.length);
    expect(new Set(SERVICES.map((s) => s.urlEnv)).size).toBe(SERVICES.length);
  });
});
