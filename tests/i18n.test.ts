import { describe, expect, it } from "vitest";
import fr from "../messages/fr.json";
import ar from "../messages/ar.json";
import en from "../messages/en.json";

type Tree = { [key: string]: string | Tree };

function flatten(tree: Tree, prefix = ""): Record<string, string> {
  return Object.entries(tree).reduce<Record<string, string>>((acc, [k, v]) => {
    const key = prefix ? `${prefix}.${k}` : k;
    if (typeof v === "string") acc[key] = v;
    else Object.assign(acc, flatten(v, key));
    return acc;
  }, {});
}

// Variables {nom} d'un texte, en ignorant le contenu des pluriels ICU
function placeholders(text: string): string[] {
  const names = new Set<string>();
  for (const m of text.matchAll(/\{\s*([a-zA-Z_]+)\s*(?:,|\})/g)) names.add(m[1]);
  return [...names].sort();
}

const reference = flatten(fr as Tree);
const others = { ar: flatten(ar as Tree), en: flatten(en as Tree) };

describe("traductions", () => {
  it("le français contient des textes", () => {
    expect(Object.keys(reference).length).toBeGreaterThan(300);
  });

  for (const [lang, messages] of Object.entries(others)) {
    it(`${lang} a exactement les mêmes clés que le français`, () => {
      expect(Object.keys(messages).sort()).toEqual(Object.keys(reference).sort());
    });

    it(`${lang} n'a aucun texte vide`, () => {
      const empty = Object.entries(messages).filter(([, v]) => v.trim() === "");
      expect(empty).toEqual([]);
    });

    it(`${lang} garde les mêmes variables {…} que le français`, () => {
      const mismatches = Object.keys(reference).filter(
        (key) => JSON.stringify(placeholders(reference[key])) !== JSON.stringify(placeholders(messages[key])),
      );
      expect(mismatches).toEqual([]);
    });
  }
});
