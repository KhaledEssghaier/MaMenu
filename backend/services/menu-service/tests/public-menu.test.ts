import { describe, expect, it } from "vitest";
import { publicMenu, type MenuCategory } from "../src/routes/index.js";

const product = (badges: string[], newUntil: string | null) => ({
  id: "p",
  categoryId: "c",
  name: { fr: "Capucin" },
  description: {},
  photoUrl: null,
  price: 2.2,
  available: true,
  prepMinutes: 3,
  station: "bar",
  badges,
  newUntil,
  sort: 0,
  optionGroups: [],
});

describe("menu public", () => {
  it("retire « Nouveau » après sa date, garde les autres badges", () => {
    const cats = [{ id: "c", name: { fr: "Cafés" }, sort: 0, active: true, products: [product(["new", "spicy"], "2026-12-01")] }];
    expect(publicMenu(cats as unknown as MenuCategory[], "2026-12-17")[0].products[0].badges).toEqual(["spicy"]);
    expect(publicMenu(cats as unknown as MenuCategory[], "2026-11-20")[0].products[0].badges).toEqual(["new", "spicy"]);
  });

  it("n'envoie ni catégorie vide ni données internes (poste, ordre)", () => {
    const cats = [
      { id: "vide", name: { fr: "Vide" }, sort: 0, active: true, products: [] },
      { id: "c", name: { fr: "Cafés" }, sort: 1, active: true, products: [product([], null)] },
    ];
    const out = publicMenu(cats as unknown as MenuCategory[]);
    expect(out.map((c) => c.id)).toEqual(["c"]);
    expect(out[0].products[0]).not.toHaveProperty("station");
    expect(out[0].products[0]).not.toHaveProperty("sort");
  });
});
