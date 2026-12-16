import { describe, expect, it } from "vitest";
import { fitWithin } from "../src/lib/photo";

describe("fitWithin", () => {
  it("réduit le grand côté à 1200 px en gardant les proportions", () => {
    expect(fitWithin(4000, 3000)).toEqual({ width: 1200, height: 900 });
    expect(fitWithin(3024, 4032)).toEqual({ width: 900, height: 1200 });
  });
  it("n'agrandit jamais une petite photo", () => {
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 });
  });
});
