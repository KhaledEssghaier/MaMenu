import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  canTransition,
  ORDER_STATUSES,
  ORDER_TYPES,
  PIN_PATTERN,
  PLANS,
  STAFF_ROLES,
  STATIONS,
  SUBSCRIPTION_STATUSES,
} from "../src/domain.js";

const migration = readFileSync(
  join(import.meta.dirname, "../../../database/migrations/20261213000001_schema_initial.sql"),
  "utf8",
);

function enumValues(name: string): string[] {
  const match = migration.match(new RegExp(`create type app\\.${name}\\s+as enum \\(([^)]*)\\)`));
  if (!match) throw new Error(`Type app.${name} introuvable dans la migration`);
  return match[1].split(",").map((v) => v.trim().replace(/'/g, ""));
}

describe("constantes alignées sur la base", () => {
  it.each([
    ["staff_role", STAFF_ROLES],
    ["plan", PLANS],
    ["subscription_status", SUBSCRIPTION_STATUSES],
    ["order_type", ORDER_TYPES],
    ["order_status", ORDER_STATUSES],
    ["station", STATIONS],
  ] as const)("app.%s", (name, values) => {
    expect([...values]).toEqual(enumValues(name));
  });
});

describe("statuts de commande", () => {
  it("suit la chaîne normale", () => {
    expect(canTransition("new", "waiting")).toBe(true);
    expect(canTransition("waiting", "preparing")).toBe(true);
    expect(canTransition("preparing", "ready")).toBe(true);
    expect(canTransition("ready", "served")).toBe(true);
  });

  it("n'autorise l'annulation client qu'avant acceptation", () => {
    expect(canTransition("new", "cancelled_by_client")).toBe(true);
    expect(canTransition("waiting", "cancelled_by_client")).toBe(false);
  });

  it("ne revient jamais en arrière", () => {
    expect(canTransition("ready", "preparing")).toBe(false);
    expect(canTransition("served", "new")).toBe(false);
  });
});

describe("PIN", () => {
  it("accepte exactement 4 chiffres", () => {
    expect(PIN_PATTERN.test("0427")).toBe(true);
    expect(PIN_PATTERN.test("123")).toBe(false);
    expect(PIN_PATTERN.test("12a4")).toBe(false);
  });
});
