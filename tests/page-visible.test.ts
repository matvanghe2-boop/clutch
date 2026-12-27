import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { currentPage, pageReady } from "@/lib/motion/page";

const block = (shown: boolean) => ({ checkVisibility: () => shown });
/** Une page de la liste que garde Next : cachée ou à l'écran, avec ses attentes en cours, visibles ou non. */
const page = (name: string, shown: boolean, ...waits: boolean[]) => ({ name, ...block(shown), querySelectorAll: (s: string) => (s === "[data-attente]" ? waits.map(block) : []) });

describe("Next 16 garde dans la page, cachées, celles qu'on vient de quitter", () => {
  let dom: ReturnType<typeof page>[] = [];
  beforeEach(() => vi.stubGlobal("document", { querySelectorAll: (s: string) => (s === "main > .page-enter" ? dom : []) }));
  afterEach(() => vi.unstubAllGlobals());

  it("la page courante est celle qu'on voit, où qu'elle soit dans la liste", () => {
    dom = [page("quittée", false), page("vue", true), page("plus ancienne", false)];
    expect(currentPage()).toBe(dom[1]);
    dom = [];
    expect(currentPage()).toBeNull();
  });

  it("elle est prête quand son contenu a remplacé l'attente", () => {
    dom = [page("quittée", false), page("vue", true, true)];
    expect(pageReady()).toBe(false);
    dom = [page("quittée", false, true), page("vue", true)];
    expect(pageReady()).toBe(true);
    // D'un match à l'autre, la page reste et sa feuille change : l'attente d'une feuille cachée ne compte pas.
    dom = [page("vue", true, false)];
    expect(pageReady()).toBe(true);
    dom = [page("quittée", false)];
    expect(pageReady()).toBe(false);
  });

  it("aucune animation ne cherche sa page dans tout le document", () => {
    const files = [...readdirSync("src/lib/motion", { recursive: true, encoding: "utf8" }).map((f) => path.join("src/lib/motion", f)), ...readdirSync("src/components").map((f) => path.join("src/components", f))].filter((f) => /\.tsx?$/.test(f) && !f.endsWith(`motion${path.sep}page.ts`));
    const bad = files.flatMap((f) => [...readFileSync(f, "utf8").matchAll(/document\s*\.\s*(?:querySelector(?:All)?(?:<[^>]*>)?\(\s*["'`][^"'`]*(?:\.page-enter|main [[.a-z])|getElementById\(id\))/g)].map((m) => `${path.basename(f)} : ${m[0]}`));
    expect(bad).toEqual([]);
  });

  it("le décor suit la page qu'on voit, pas une page cachée", () => {
    const css = readFileSync("src/app/globals.css", "utf8") + readFileSync("src/app/fx.css", "utf8");
    const rules = css.match(/:has\([^{]*\.page-enter[^{]*\{/g) ?? [];
    expect(rules.length).toBeGreaterThan(3);
    for (const r of rules) expect(r).toContain('.page-enter:not([style*="display: none"])');
  });
});
