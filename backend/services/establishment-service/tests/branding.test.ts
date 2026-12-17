import { describe, expect, it } from "vitest";
import { normalizeSocial } from "../src/routes/branding.js";

describe("liens des réseaux sociaux", () => {
  it("accepte un nom ou une adresse du bon site", () => {
    expect(normalizeSocial("instagram", "@cafe.jasmins")).toBe("https://instagram.com/cafe.jasmins");
    expect(normalizeSocial("instagram", "https://www.instagram.com/cafe.jasmins/")).toBe("https://www.instagram.com/cafe.jasmins");
    expect(normalizeSocial("facebook", "cafejasmins")).toBe("https://facebook.com/cafejasmins");
    expect(normalizeSocial("instagram", "")).toBeNull();
  });
  it("refuse les autres sites et les noms impossibles", () => {
    expect(normalizeSocial("instagram", "https://instagram.com.evil.tn/x")).toBeNull();
    expect(normalizeSocial("facebook", "javascript:alert(1)")).toBeNull();
    expect(normalizeSocial("instagram", "un nom avec espaces")).toBeNull();
    expect(normalizeSocial("instagram", "https://instagram.com/")).toBeNull();
  });
});
