import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import nextConfig from "../next.config";
import { FIRST_PAINT } from "@/components/PageWait";

const files = readdirSync("src", { withFileTypes: true, recursive: true })
  .filter((e) => e.isFile() && /\.tsx?$/.test(e.name))
  .map((e) => path.join(e.parentPath, e.name).replace(/\\/g, "/"));
const read = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const pages = files.filter((f) => f.endsWith("/page.tsx"));
const routes = files.filter((f) => f.endsWith("/route.ts"));

describe("Next 16, une partie de chaque page prête d'avance", () => {
  it("les pages se préparent au build, et l'intergiciel porte son nouveau nom", () => {
    const { dependencies } = JSON.parse(readFileSync("package.json", "utf8")) as { dependencies: Record<string, string> };
    expect(dependencies.next).toMatch(/^16\./);
    expect(nextConfig.cacheComponents).toBe(true);
    expect(files).toContain("src/proxy.ts");
    expect(files).not.toContain("src/middleware.ts");
  });

  it("plus aucune page ne se refuse à cette préparation", () => {
    expect(files.filter((f) => /export const (dynamic|revalidate|fetchCache|dynamicParams)\b/.test(read(f)))).toEqual([]);
  });

  it.each(pages)("%s montre sa forme tout de suite, et son contenu ensuite", (file) => {
    const main = /export default (?:async )?function [\s\S]*?\n}\n/.exec(read(file))![0];
    expect(main).not.toMatch(/export default async/);
    expect(main).toMatch(/<PageWait\b/);
  });

  it.each(pages)("%s ne lit l'heure qu'une fois la demande arrivée", (file) => {
    // Lue plus tôt, elle serait figée dans la partie préparée, et Next abandonne alors la préparation de la page.
    const content = read(file).slice(read(file).search(/async function \w+Content\b/));
    const clock = content.search(/Date\.now\(\)|new Date\(\)/);
    if (clock >= 0) expect(content.slice(0, clock)).toMatch(/await (?:io\(\)|loadView\(\)|loadSnapshot\(\)|Promise\.all\(\[load(?:View|Snapshot)\(\))/);
  });

  it("l'en-tête, qui lit les réglages de l'appareil, n'attend pas la page et ne la retient pas", () => {
    expect(read("src/app/layout.tsx")).toMatch(/<Suspense fallback=\{<HeaderShell \/>\}>\s*<SiteHeader \/>\s*<\/Suspense>/);
  });

  it("le premier affichage attend le contenu, un peu, et jamais pour rien", async () => {
    // Le morceau de React qui décide du délai, et celui qui note l'heure, joués avec notre script de départ.
    const react = readFileSync("node_modules/next/dist/compiled/react-dom/cjs/react-dom-server.node.production.js", "utf8");
    const rule = /"number"!==typeof \$RT\?requestAnimationFrame[^;]*?\$RT\+300-a\)\)/.exec(react)?.[0];
    expect(rule, "React ne décide plus du délai de cette façon : revoir FIRST_PAINT").toBeDefined();
    expect(react, "React n'écrit plus $RT en montrant le contenu : revoir FIRST_PAINT").toContain("$RV=function(a){$RT=performance.now()");

    const open = (received: boolean) => {
      const timers: { at: number; run: () => void }[] = [];
      const s = { now: 0, held: false, waiting: true, delay: undefined as number | "image" | undefined };
      const link = { setAttribute: () => undefined, remove: () => (s.held = false) };
      const document = { createElement: () => link, head: { appendChild: () => (s.held = true) }, querySelector: (q: string) => (q === "main" || s.waiting ? {} : null) };
      const performance = { now: () => s.now, getEntriesByType: () => [{ responseEnd: received ? 80 : 0 }] };
      const window = {};
      const later = (run: () => void, ms: number) => timers.push({ at: s.now + ms, run });
      new Function("window", "document", "performance", "setTimeout", FIRST_PAINT)(window, document, performance, later);
      const react = new Function("window", "performance", "requestAnimationFrame", "setTimeout", "$RV", "$RB", `with(window){var a;${rule}}`);
      return {
        get held() {
          return s.held;
        },
        to(now: number) {
          s.now = now;
          for (const t of timers) if (t.at <= now) t.run();
        },
        arrive(now: number) {
          s.now = now;
          react(window, performance, () => (s.delay = "image"), (_: unknown, ms: number) => (s.delay = Math.max(0, ms)), () => undefined, []);
          return s.delay;
        },
        async reveal(waiting: boolean) {
          s.waiting = waiting;
          (window as { $RT?: number }).$RT = s.now;
          await Promise.resolve();
          await Promise.resolve();
        },
      };
    };

    for (const now of [120, 900, 1999, 2301, 6000]) expect(open(true).arrive(now), `à ${now} ms`).toBe(0);
    expect(open(true).arrive(2100)).toBe("image");

    const quick = open(true);
    quick.to(300);
    expect(quick.held).toBe(true);
    await quick.reveal(true); // L'en-tête seul : la page n'est pas encore là.
    expect(quick.held).toBe(true);
    await quick.reveal(false);
    expect(quick.held).toBe(false);

    const slowServer = open(false);
    expect(slowServer.held).toBe(true);
    slowServer.to(250);
    expect(slowServer.held).toBe(false);

    const stuck = open(true);
    stuck.to(2000);
    expect(stuck.held).toBe(false);
    expect(read("src/app/layout.tsx")).toMatch(/<head>\s*<script dangerouslySetInnerHTML=\{\{ __html: FIRST_PAINT \}\} \/>/);
  });

  it.each(routes)("%s ne répond jamais avec les données du jour de la mise en ligne", (file) => {
    // Sans cette ligne, Next préparerait au build la réponse d'un GET qui ne lit rien de la requête.
    const get = /export async function GET[\s\S]*?\n}\n/.exec(read(file))?.[0];
    if (get) expect(get).toMatch(/\{\s*await io\(\);/);
  });
});
