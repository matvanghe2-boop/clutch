import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("les polices choisies s'affichent", () => {
  it("leurs variables sont posées sur <html>, là où --font-sans et --font-display se calculent", () => {
    const layout = readFileSync("src/app/layout.tsx", "utf8");
    const html = /<html lang[^>]*>/.exec(layout)![0];
    expect(html).toContain("geist.variable");
    expect(html).toContain("barlow.variable");
  });

  it("un score de manche à trois chiffres tient sur une ligne", () => {
    const page = readFileSync("src/app/match/[id]/page.tsx", "utf8");
    expect(/className=\{?[^>]*score[^>]*text-right[^>]*text-2xl[^>]*>/.exec(page)![0]).toContain("whitespace-nowrap");
  });
});
