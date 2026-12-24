import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

/** Toutes les feuilles de style du site, commentaires retirés (les numéros de ligne restent justes). */
export function styles(dir = "src"): { file: string; css: string }[] {
  return readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((e) => e.isFile() && e.name.endsWith(".css"))
    .map((e) => path.join(e.parentPath, e.name))
    .map((file) => ({ file: file.replace(/\\/g, "/"), css: readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " ")) }));
}

/** Le texte entre l'accolade ouverte à `open` et celle qui la ferme. */
function bodyAt(css: string, open: number): string {
  let depth = 0;
  for (let i = open; i < css.length; i++) {
    if (css[i] === "{") depth++;
    if (css[i] === "}" && --depth === 0) return css.slice(open + 1, i);
  }
  return "";
}

/** Chaque `@keyframes` et les propriétés qu'il anime. */
export function keyframes(css: string): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const m of css.matchAll(/@keyframes\s+([\w-]+)\s*\{/g)) {
    const body = bodyAt(css, m.index + m[0].length - 1);
    out.set(m[1], [...new Set([...body.matchAll(/([\w-]+)\s*:/g)].map((x) => x[1]))]);
  }
  return out;
}

/** Les animations en boucle : leur règle et le nom de leurs `@keyframes`. */
export function loops(css: string): { selector: string; names: string[] }[] {
  return [...css.matchAll(/([^{};]+)\{([^{}]*)\}/g)].flatMap(([, selector, body]) =>
    [...body.matchAll(/animation\s*:\s*([^;]+)/g)]
      .flatMap((m) => m[1].split(/,(?![^(]*\))/))
      .filter((a) => /\binfinite\b/.test(a))
      .map((a) => ({ selector: selector.trim().replace(/\s+/g, " "), names: a.trim().split(/\s+/) })),
  );
}
