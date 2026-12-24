import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { matchHas } from "next/dist/shared/lib/router/utils/prepare-destination";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import nextConfig from "../next.config";
import { COMMON_MARK, COMMON_SECONDS, COMMON_URL, HARMLESS_COOKIES, wantsCommonPage } from "@/lib/common-page";
import { config, middleware } from "@/middleware";

const HTML = "text/html,application/xhtml+xml,*/*;q=0.8";
const get = (url = "/", { cookie, ...headers }: Record<string, string> = {}, method = "GET") =>
  new NextRequest(`https://clutch.test${url}`, { method, headers: { accept: HTML, ...headers, ...(cookie ? { cookie } : {}) } });

/** Tout le code du site, pour y chercher les cookies. */
const sources = readdirSync("src", { withFileTypes: true, recursive: true })
  .filter((e) => e.isFile() && /\.tsx?$/.test(e.name))
  .map((e) => path.join(e.parentPath, e.name).replace(/\\/g, "/"))
  .map((file) => ({ file, src: readFileSync(file, "utf8") }));
const known = [...new Set(sources.flatMap((s) => [...s.src.matchAll(/"(clutch_[a-z]+)"/g)].map((m) => m[1])))].sort();
const personal = known.filter((c) => !HARMLESS_COOKIES.has(c));

describe("qui reçoit la page commune", () => {
  it("les réglages de l'appareil sont tous connus", () => {
    // Une nouvelle entrée est personnelle d'office : ne la déclarer sans effet que si l'accueil ne la lit jamais côté serveur.
    for (const c of ["clutch_admin", "clutch_equipes", "clutch_suivi", "clutch_groupes", "clutch_masquees", "clutch_accueil", "clutch_pronos"]) expect(personal).toContain(c);
    expect([...HARMLESS_COOKIES].sort()).toEqual(["clutch_revele", "clutch_visite"]);
  });

  it("celui qui n'a rien réglé", () => {
    expect(wantsCommonPage(get())).toBe(true);
    expect(wantsCommonPage(get("/", { cookie: "clutch_visite=1766600000" }))).toBe(true);
  });

  it.each(personal)("jamais celui qui porte %s", (name) => {
    expect(wantsCommonPage(get("/", { cookie: `${name}=x` }))).toBe(false);
    expect(wantsCommonPage(get("/", { cookie: `clutch_visite=1766600000; ${name}=x` }))).toBe(false);
    expect(wantsCommonPage(get("/", { cookie: `${name}=` }))).toBe(false);
  });

  it("un cookie inconnu compte comme personnel", () => {
    expect(wantsCommonPage(get("/", { cookie: "autre=1" }))).toBe(false);
  });

  it.each([
    ["un filtre", get("/?jeu=cs2")],
    ["la page commune elle-même", get(COMMON_URL)],
    ["une autre page", get("/ce-soir")],
    ["une mise à jour du direct", get("/", { accept: "*/*" })],
    ["un envoi", get("/", {}, "POST")],
    ["une requête identifiée", get("/", { authorization: "Bearer x" })],
  ])("pas pour %s", (_, req) => {
    expect(wantsCommonPage(req)).toBe(false);
  });

  it("les cookies sans effet ne sont lus par aucun code de l'accueil", () => {
    // Lus par le serveur ailleurs (feuille de match, pronostics), ou seulement par le navigateur.
    const readers = sources.filter((s) => /cookies\(\)/.test(s.src) && /VISIT_COOKIE|REVEAL_COOKIE|clutch_visite|clutch_revele/.test(s.src)).map((s) => s.file);
    expect(readers).toEqual(["src/lib/reveal-store.ts"]);
    const users = sources.filter((s) => s.src.includes("reveal-store\"")).map((s) => s.file).sort();
    expect(users).toEqual(["src/app/match/[id]/page.tsx", "src/app/pronostics/page.tsx"]);
  });
});

describe("l'intergiciel", () => {
  const page = (over: { status?: number; headers?: Record<string, string> } = {}) =>
    new Response("<html>commune</html>", {
      status: over.status ?? 200,
      headers: { "content-type": "text/html; charset=utf-8", [COMMON_MARK]: "1", "x-vercel-cache": "HIT", "set-cookie": "clutch_admin=volé", link: "</a.woff2>; rel=preload", ...over.headers },
    });
  const fetched = vi.fn();
  beforeEach(() => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubGlobal("fetch", fetched);
    fetched.mockReset().mockImplementation(async () => page());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });
  const passed = (r: Response) => r.headers.get("x-middleware-next") === "1";

  it("rend la page commune, sans la laisser garder par personne d'autre", async () => {
    const r = await middleware(get("/", { cookie: "clutch_visite=1766600000" }));
    expect(await r.text()).toBe("<html>commune</html>");
    expect(r.headers.get("cache-control")).toMatch(/private.*no-store/);
    expect(r.headers.get("link")).toContain("a.woff2");
    // Rien de ce qui a servi à fabriquer la page ne passe au visiteur.
    expect(r.headers.get("set-cookie")).toBeNull();
    expect(r.headers.get("vercel-cdn-cache-control")).toBeNull();
  });

  it("la demande sans aucun cookie ni identité", async () => {
    await middleware(get("/", { cookie: "clutch_visite=1766600000", "x-forwarded-for": "1.2.3.4", "user-agent": "Moi" }));
    const [url, init] = fetched.mock.calls[0];
    expect(String(url)).toBe(`https://clutch.test${COMMON_URL}`);
    const sent = [...new Headers(init.headers).keys()];
    expect(sent).toEqual(["accept"]);
    expect(init.redirect).toBe("manual");
  });

  it.each(personal)("ne touche pas à la page commune avec %s", async (name) => {
    expect(passed(await middleware(get("/", { cookie: `${name}=x` })))).toBe(true);
    expect(fetched).not.toHaveBeenCalled();
  });

  it.each([
    ["une erreur", async () => page({ status: 500 })],
    ["une redirection", async () => page({ status: 307 })],
    ["autre chose qu'une page", async () => page({ headers: { "content-type": "application/json" } })],
    ["une page sans la marque", async () => new Response("<html>", { headers: { "content-type": "text/html" } })],
    ["une panne", async () => Promise.reject(new Error("réseau"))],
  ])("au moindre doute, la page habituelle : %s", async (_, answer) => {
    fetched.mockImplementation(answer);
    expect(passed(await middleware(get()))).toBe(true);
  });

  it("n'est même pas appelé pour les réglages personnels et les mises à jour", () => {
    const rule = config.matcher[0];
    expect(rule.source).toBe("/");
    const missing = rule.missing.map((m) => `${m.type}:${m.key}`);
    for (const c of personal) expect(missing).toContain(`cookie:${c}`);
    for (const h of ["header:rsc", "header:next-action", "query:vue", "query:jeu"]) expect(missing).toContain(h);
  });
});

describe("ce que le CDN a le droit de garder", () => {
  const rules = async () => (await nextConfig.headers!()).filter((r) => r.headers.some((h) => /cdn-cache-control/i.test(h.key)));
  type Req = Parameters<typeof matchHas>[0];
  const allowed = async (url: string, headers: Record<string, string>) => {
    const u = new URL(url, "https://clutch.test");
    const req = { headers, cookies: {} } as unknown as Req;
    return (await rules()).some((r) => r.source === u.pathname && matchHas(req, Object.fromEntries(u.searchParams), r.has, r.missing));
  };

  it("la page commune, 30 secondes et pas une de plus", async () => {
    const all = await rules();
    expect(all).toHaveLength(1);
    expect(COMMON_SECONDS).toBe(30);
    expect(all[0].headers).toContainEqual({ key: "Vercel-CDN-Cache-Control", value: "s-maxage=30" });
    expect(all[0].headers).toContainEqual({ key: COMMON_MARK, value: "1" });
    expect(await allowed(COMMON_URL, {})).toBe(true);
  });

  it("jamais une page demandée avec un cookie, quel qu'il soit", async () => {
    for (const c of [...known, "autre"]) expect(await allowed(COMMON_URL, { cookie: `${c}=x` })).toBe(false);
  });

  it("jamais l'adresse habituelle", async () => {
    expect(await allowed("/", {})).toBe(false);
    expect(await allowed("/?jeu=cs2", {})).toBe(false);
    expect(await allowed("/?vue=autre", {})).toBe(false);
  });
});
