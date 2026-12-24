import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ALIVE } from "@/lib/motion/idle";
import { keyframes, loops, styles } from "./css";

/** Ce qui oblige à repeindre ou à remettre en page à chaque image. Une boucle n'y touche pas : elle joue sur l'opacité et la position. */
const COSTLY = /^(box-shadow|text-shadow|filter|backdrop-filter|width|height|top|left|right|bottom|margin|padding|inset|border(-.+)?|font-size)$/;

const sheets = styles();
const frames = new Map(sheets.flatMap((s) => [...keyframes(s.css)]));
const looping = sheets.flatMap((s) => loops(s.css));

describe("animations en boucle", () => {
  it("il y en a, et chacune est retrouvée", () => {
    expect(looping.length).toBeGreaterThan(20);
    for (const l of looping) expect(l.names.some((n) => frames.has(n)), l.selector).toBe(true);
  });

  it("aucune n'anime une ombre, un filtre ou une taille", () => {
    const bad = looping.flatMap((l) => l.names.flatMap((n) => (frames.get(n) ?? []).filter((p) => COSTLY.test(p)).map((p) => `${l.selector} → ${n} (${p})`)));
    expect(bad).toEqual([]);
  });

  it("hors de l'écran, tout ce qui boucle dans la page est suspendu", () => {
    const css = sheets.map((s) => s.css).join("\n");
    expect(css).toMatch(/\[data-idle\][^{]*\{\s*animation-play-state:\s*paused\s*!important/);
    // Le décor de la page tient dans ces blocs : ce sont eux qu'on surveille.
    for (const s of ["main section", ".live-ring", ".bk-card[data-heat]", ".ticker"]) expect(ALIVE).toContain(s);
  });
});

/** Luminance relative et contraste, selon WCAG 2. */
const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

describe("le texte discret se lit", () => {
  const theme = sheets.find((s) => s.file.endsWith("globals.css"))!.css;
  const color = (name: string) => new RegExp(`--color-${name}:\\s*(#[0-9a-f]{6})`).exec(theme)![1];

  it.each(["bg", "panel", "panel-2"])("4,5:1 au moins sur --color-%s", (bg) => {
    expect(contrast(color("faint"), color(bg))).toBeGreaterThanOrEqual(4.5);
  });

  it("reste plus discret que le texte secondaire", () => {
    expect(luminance(color("faint"))).toBeLessThan(luminance(color("dim")) * 0.85);
  });

  it("n'est jamais affaibli par une transparence", () => {
    // `text-faint/60` repasserait sous le seuil.
    const files = readdirSync("src", { withFileTypes: true, recursive: true }).filter((e) => e.isFile() && e.name.endsWith(".tsx"));
    expect(files.filter((e) => /text-faint\/\d/.test(readFileSync(path.join(e.parentPath, e.name), "utf8"))).map((e) => e.name)).toEqual([]);
  });
});

describe("le style propre à une page ne part qu'avec elle", () => {
  const sheets = readdirSync("src/styles").filter((f) => f.endsWith(".css"));
  const code = readdirSync("src", { withFileTypes: true, recursive: true }).filter((e) => e.isFile() && e.name.endsWith(".tsx"));
  const text = (e: (typeof code)[number]) => readFileSync(path.join(e.parentPath, e.name), "utf8");

  it("chaque feuille est demandée par un composant, jamais par la feuille commune", () => {
    expect(sheets.length).toBeGreaterThan(15);
    for (const f of sheets) expect(code.some((e) => text(e).includes(`"@/styles/${f}"`)), f).toBe(true);
    expect(readFileSync("src/app/globals.css", "utf8") + readFileSync("src/app/fx.css", "utf8")).not.toContain("styles/");
  });

  it("une page reçoit la feuille de chaque classe qu'elle emploie", () => {
    const read = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/classList\.contains\([^)]*\)/g, "");
    const resolve = (from: string, to: string) => {
      const base = to.startsWith("@/") ? path.join("src", to.slice(2)) : path.join(path.dirname(from), to);
      return ["", ".tsx", ".ts", "/index.ts"].map((x) => base + x).find((f) => existsSync(f) && statSync(f).isFile());
    };
    /** Chaque fichier n'est lu qu'une fois : ce qu'il importe, et les mots qui peuvent être des classes. */
    const known = new Map<string, { imports: string[]; words: string[] }>();
    const about = (file: string) => {
      const seen = known.get(file);
      if (seen) return seen;
      const code = file.endsWith(".css") ? "" : read(file);
      const imports = [...code.matchAll(/(?:from|import)\s*\(?\s*"((?:@\/|\.)[^"]+)"/g)].flatMap((m) => resolve(file, m[1]) ?? []);
      const info = { imports, words: [...new Set(code.match(/(?<![\w.-])[a-z]\w*-[\w-]+/g) ?? [])] };
      known.set(file, info);
      return info;
    };
    /** Tout ce qu'une page importe, de proche en proche. */
    const reach = (file: string, seen = new Set<string>()) => {
      if (seen.has(file)) return seen;
      seen.add(file);
      for (const f of about(file).imports) reach(f, seen);
      return seen;
    };
    const classes = (css: string) => new Set([...css.matchAll(/\.([a-z][\w]*-[\w-]+)/g)].map((m) => m[1]));
    const common = classes(read("src/app/globals.css") + read("src/app/fx.css"));
    // Le cadre des cartes de joueurs n'existe que si la page donne ces cartes, qui apportent leur feuille.
    common.add("arena-lineup");
    const own = sheets.map((f) => ({ file: path.join("src/styles", f), names: [...classes(read(path.join("src/styles", f)))].filter((c) => !common.has(c)) }));
    const pages = readdirSync("src/app", { withFileTypes: true, recursive: true }).filter((e) => e.name === "page.tsx").map((e) => path.join(e.parentPath, e.name));
    expect(pages.length).toBeGreaterThan(8);
    const missing: string[] = [];
    for (const page of pages) {
      const files = reach(page, reach(path.join("src/app", "layout.tsx")));
      const words = new Set([...files].flatMap((f) => about(f).words));
      for (const { file, names } of own) if (!files.has(file)) for (const c of names) if (words.has(c)) missing.push(`${page} : .${c} (${file})`);
    }
    expect(missing).toEqual([]);
  });

  it("la feuille commune des effets reste sous 55 Ko (113 au départ)", () => {
    expect(readFileSync("src/app/fx.css", "utf8").length).toBeLessThan(55 * 1024);
  });
});
