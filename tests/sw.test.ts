import { readFileSync } from "node:fs";
import vm from "node:vm";
import { beforeEach, describe, expect, it } from "vitest";

/** Le vrai service worker, dans un navigateur réduit à ses caches et à ses événements. */
class FakeCache {
  entries = new Map<string, unknown>();
  key = (r: unknown) => new URL(typeof r === "string" ? r : (r as { url: string }).url, "https://clutch.test").href;
  async put(r: unknown, v: unknown) {
    this.entries.delete(this.key(r));
    this.entries.set(this.key(r), v);
  }
  async match(r: unknown) {
    return this.entries.get(this.key(r));
  }
  async keys() {
    return [...this.entries.keys()].map((url) => ({ url }));
  }
  async delete(r: unknown) {
    return this.entries.delete(this.key(r));
  }
  async add() {}
  async addAll() {}
}

const page = (path: string) => ({ url: `https://clutch.test${path}`, method: "GET", mode: "navigate", destination: "document", headers: new Headers() });

describe("service worker", () => {
  let store: Map<string, FakeCache>;
  let listeners: Record<string, (e: unknown) => void>;
  const open = async (path: string) => {
    const waits: Promise<unknown>[] = [];
    listeners.fetch({ request: page(path), respondWith: (p: Promise<unknown>) => waits.push(p), waitUntil: (p: Promise<unknown>) => waits.push(p) });
    await Promise.all(waits);
    await new Promise((r) => setTimeout(r, 0));
  };

  beforeEach(() => {
    store = new Map();
    listeners = {};
    const caches = {
      open: async (n: string) => store.get(n) ?? store.set(n, new FakeCache()).get(n)!,
      keys: async () => [...store.keys()],
      delete: async (n: string) => store.delete(n),
      match: async () => undefined,
    };
    const self = {
      addEventListener: (n: string, f: (e: unknown) => void) => (listeners[n] = f),
      location: new URL("https://clutch.test/sw.js"),
      registration: {},
      clients: { claim: async () => undefined },
      skipWaiting: async () => undefined,
    };
    const fetch = async () => ({ ok: true, type: "basic", clone: () => ({ copy: true }) });
    vm.runInNewContext(readFileSync("public/sw.js", "utf8"), { self, caches, fetch, URL, Request, Response, Headers, setTimeout, clearTimeout, Promise, console });
  });
  const pages = () => [...store].find(([n]) => /pages/.test(n))![1];

  it("ne garde que les 30 dernières pages, et toujours l'accueil", async () => {
    await open("/");
    for (let i = 0; i < 45; i++) await open(`/match/${i}`);
    const kept = (await pages().keys()).map((k) => new URL(k.url).pathname);
    expect(kept).toHaveLength(30);
    expect(kept).toContain("/");
    expect(kept).toContain("/match/44");
    expect(kept).toContain("/match/16");
    expect(kept).not.toContain("/match/0");
  });

  it("une page rouverte redevient récente", async () => {
    await open("/");
    await open("/calendrier");
    for (let i = 0; i < 28; i++) await open(`/match/${i}`);
    await open("/calendrier");
    await open("/news");
    const kept = (await pages().keys()).map((k) => new URL(k.url).pathname);
    expect(kept).toContain("/calendrier");
    expect(kept).not.toContain("/match/0");
  });

  it("la version a monté : l'ancien cache est retiré", () => {
    const v = /VERSION = "v(\d+)"/.exec(readFileSync("public/sw.js", "utf8"))![1];
    expect(Number(v)).toBeGreaterThan(6);
  });
});
