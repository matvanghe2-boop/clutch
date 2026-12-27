import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { chase, frames } from "@/lib/motion/clock";
import { watchIdle } from "@/lib/motion/idle";

/** Un navigateur réduit à son horloge : un écran à `hz` images par seconde et des minuteries. */
class Clock {
  now = 0;
  requested = 0;
  private id = 0;
  private raf = new Map<number, (t: number) => void>();
  private timers = new Map<number, { at: number; run: () => void }>();
  constructor(private readonly hz: number) {}
  install() {
    vi.stubGlobal("requestAnimationFrame", (f: (t: number) => void) => {
      this.requested++;
      this.raf.set(++this.id, f);
      return this.id;
    });
    vi.stubGlobal("cancelAnimationFrame", (id: number) => this.raf.delete(id));
    vi.stubGlobal("setTimeout", (run: () => void, ms = 0) => {
      this.timers.set(++this.id, { at: this.now + ms, run });
      return this.id;
    });
    vi.stubGlobal("clearTimeout", (id: number) => this.timers.delete(id));
  }
  run(ms: number) {
    const end = this.now + ms;
    while (this.now < end) {
      this.now += 1000 / this.hz;
      for (const [id, t] of [...this.timers]) if (t.at <= this.now && this.timers.delete(id)) t.run();
      const due = [...this.raf.values()];
      this.raf.clear();
      for (const f of due) f(this.now);
    }
  }
}

describe("l'horloge des animations", () => {
  beforeEach(() => vi.unstubAllGlobals());
  afterEach(() => vi.unstubAllGlobals());

  it.each([60, 120, 144])("écran à %i Hz : 30 images par seconde au plus", (hz) => {
    const clock = new Clock(hz);
    clock.install();
    let drawn = 0;
    const loop = frames(() => (drawn++, true), 30);
    loop.wake();
    clock.run(2000);
    expect(drawn).toBeLessThanOrEqual(61);
    expect(drawn).toBeGreaterThanOrEqual(50);
    // Entre deux dessins, la machine dort : elle ne se réveille pas à chaque image de l'écran.
    expect(clock.requested).toBeLessThanOrEqual(drawn * 2 + 2);
  });

  it("s'arrête quand il n'y a plus rien à dessiner, repart au réveil", () => {
    const clock = new Clock(60);
    clock.install();
    let left = 3;
    const loop = frames(() => --left > 0);
    loop.wake();
    loop.wake();
    clock.run(1000);
    expect(left).toBe(0);
    expect(clock.requested).toBe(3);
    left = 2;
    loop.wake();
    clock.run(1000);
    expect(left).toBe(0);
    expect(clock.requested).toBe(5);
  });

  it("arrêtée, elle ne dessine plus rien", () => {
    const clock = new Clock(60);
    clock.install();
    let drawn = 0;
    const loop = frames(() => (drawn++, true), 30);
    loop.wake();
    clock.run(100);
    loop.stop();
    const before = drawn;
    clock.run(500);
    expect(drawn).toBe(before);
  });
});

describe("le réticule", () => {
  it("rattrape sa cible, s'y pose exactement et n'a plus besoin d'images", () => {
    const now = { x: 0, y: 0, w: 34, h: 34 };
    const aim = { x: 900, y: 500, w: 220, h: 60 };
    let images = 0;
    while (chase(now, aim, 0.2)) if (++images > 200) break;
    expect(images).toBeLessThan(60);
    expect(now).toEqual(aim);
    expect(chase(now, aim, 0.2)).toBe(false);
  });
});

describe("personne ne tourne en rond", () => {
  it.each(["src/lib/motion/cursor.ts", "src/lib/motion/scenes.ts"])("%s passe par l'horloge commune", (file) => {
    const src = readFileSync(file, "utf8");
    expect(src).not.toContain("requestAnimationFrame");
    expect(src).toContain("frames(");
  });

  it("le fond est limité à 30 images par seconde", () => {
    expect(readFileSync("src/lib/motion/scenes.ts", "utf8")).toMatch(/frames\([\s\S]*,\s*30\s*\)/);
  });

  it("chaque jeu a son fichier, chargé à la demande", () => {
    const src = readFileSync("src/lib/motion/scenes.ts", "utf8");
    for (const g of ["rocketleague", "counterstrike", "callofduty", "valorant", "home"]) expect(src).toContain(`import("./scenes/${g}")`);
    expect(src).not.toMatch(/^import .*"\.\/scenes\/(?!kit)/m);
  });
});

describe("hors de l'écran, chaque boucle s'arrête", () => {
  it("surveille le bloc entier, et chaque élément qui boucle, même dans un bloc à moitié visible", () => {
    const seen: unknown[] = [];
    let notify = (_: unknown[]) => {};
    class Effect {
      constructor(readonly target: unknown, private readonly iterations: number) {}
      getTiming = () => ({ iterations: this.iterations });
    }
    vi.stubGlobal("KeyframeEffect", Effect);
    vi.stubGlobal("IntersectionObserver", class { constructor(f: typeof notify) { notify = f; } observe = (e: unknown) => seen.push(e); disconnect() {} });
    vi.stubGlobal("MutationObserver", class { observe() {} disconnect() {} });
    const [section, dot, title] = ["section", "dot", "title"].map((id) => ({ id, idle: false, toggleAttribute(_: string, on: boolean) { this.idle = on; } }));
    const root = {
      body: {},
      querySelectorAll: () => [section],
      getAnimations: () => [{ effect: new Effect(dot, Infinity) }, { effect: new Effect(title, 1) }],
    };
    watchIdle(root as unknown as Document);
    expect(seen).toEqual([section, dot]);
    notify([{ target: section, isIntersecting: true }, { target: dot, isIntersecting: false }]);
    expect([section.idle, dot.idle]).toEqual([false, true]);
    vi.unstubAllGlobals();
  });

  it("le pingouin Orbit ne rêve que lorsqu'il dort", () => {
    vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} });
    vi.stubGlobal("MutationObserver", class { observe() {} disconnect() {} });
    vi.stubGlobal("CSSStyleSheet", class { css = ""; replaceSync(css: string) { this.css = css; } });
    const shadow = { adoptedStyleSheets: [] as { css: string }[] };
    const root = { body: {}, getAnimations: () => [], querySelectorAll: (s: string) => (s === "orbit-header" ? [{ shadowRoot: shadow }] : []) } as unknown as Document;
    watchIdle(root);
    watchIdle(root);
    // Une seule règle, même quand la page change ; les noms doivent être encore ceux du script.
    expect(shadow.adoptedStyleSheets.map((r) => r.css)).toEqual([".mascot:not(.dort) .zz{animation:none}"]);
    const orbit = readFileSync("public/orbit-header.js", "utf8");
    for (const name of ["class=\"zz", ".dort .sommeil", "'mascot'"]) expect(orbit).toContain(name);
    vi.unstubAllGlobals();
  });
});
