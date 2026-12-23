import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type TeamConfig, toFollowed } from "@/config/follow";
import { discover, isDue, type Profile, teamPaces, teamTtl } from "@/lib/sync/engine";
import { match, ref, snapshotOf, tour } from "./helpers";

const NOW = Date.parse("2027-01-12T12:00:00Z");
const H = 3600;
const now = NOW / 1000;
beforeEach(() => void vi.useFakeTimers({ now: NOW, toFake: ["Date"] }));
afterEach(() => void vi.useRealTimers());

const sixteen: TeamConfig[] = Array.from({ length: 16 }, (_, i) => ({ id: `equipe-${i}`, game: "counterstrike", page: `Equipe ${i}`, watch: "s-tier" }));
const MIN = 60_000;

describe("rythme des pages d'équipe", () => {
  it("seize équipes sans match : seize lectures par heure au plus, contre 32 avant", () => {
    const paces = teamPaces(snapshotOf(sixteen), sixteen.map(toFollowed));
    expect([...paces.values()].every((p) => p === "quiet")).toBe(true);
    for (const profile of ["visit", "cron", "local", "ci"] as Profile[]) expect(teamTtl(profile, "quiet")).toBe(60 * MIN);
    // Le cron sans base suit des créneaux de 5 minutes : une heure entière, équipe par équipe.
    let reads = 0;
    for (let slot = 0; slot < 12; slot++)
      for (const t of sixteen) if (isDue("cron", `team:${t.id}`, 1, teamTtl("cron", paces.get(t.id)!), NOW + slot * 5 * MIN)) reads++;
    expect(reads).toBe(16);
  });

  it("garde 28 à 30 minutes avec un match à moins d'une journée, passé ou à venir, et le rythme du direct", () => {
    const [a, b, c, d, e] = sixteen;
    const snap = snapshotOf(sixteen);
    snap.teams[a.id].upcoming = [match("counterstrike", a.page, "Autre", now + 23 * H)];
    snap.teams[b.id].recent = [{ timestamp: now - 20 * H, tournament: { name: "x" }, score: ["2", "0"], result: "win", opponent: ref("Autre") }];
    snap.teams[c.id].upcoming = [match("counterstrike", c.page, "Autre", now + H)];
    snap.teams[d.id].upcoming = [match("counterstrike", d.page, "Autre", now + 30 * H)];
    // Le match d'une compétition, que la page d'équipe ne montre pas encore, compte aussi.
    snap.tickers = { counterstrike: { matches: [match("counterstrike", "Autre", e.page, now + 10 * H)], fetchedAt: "x" } };
    const paces = teamPaces(snap, sixteen.map(toFollowed));
    expect([a, b, c, d, e].map((t) => paces.get(t.id))).toEqual(["soon", "soon", "live", "quiet", "soon"]);
    expect(teamTtl("local", "soon")).toBe(30 * MIN);
    expect(teamTtl("cron", "soon")).toBe(28 * MIN);
    expect(teamTtl("cron", "live")).toBe(4 * MIN);
  });

  it("un match entre deux de mes équipes accélère les deux", () => {
    const [a, b] = sixteen;
    const snap = snapshotOf(sixteen);
    snap.teams[a.id].upcoming = [match("counterstrike", a.page, b.page, now + 10 * H)];
    const paces = teamPaces(snap, sixteen.map(toFollowed));
    expect([paces.get(a.id), paces.get(b.id)]).toEqual(["soon", "soon"]);
  });
});

describe("compétitions à lire", () => {
  const portal = (n: number) =>
    Array.from({ length: n }, (_, i) => ({ wiki: "counterstrike" as const, page: `Circuit/${i}`, name: `Circuit ${i}`, status: "upcoming" as const, startDate: "2027-01-20" }));

  it("ne coupe jamais une compétition de mes équipes ni ses phases, même avec un circuit chargé", () => {
    const major = tour("counterstrike", "PGL/2027/Bucharest", {
      startDate: "2027-01-10",
      endDate: "2027-01-24",
      participants: [ref(sixteen[0].page)],
      subpages: ["PGL/2027/Bucharest/Stage 1", "PGL/2027/Bucharest/Stage 2", "PGL/2027/Bucharest/Playoffs"],
    });
    const snap = snapshotOf(sixteen, [major], { portals: { counterstrike: { entries: portal(80), fetchedAt: "x" } } });
    // Trois compétitions par équipe : 48, plus que le plafond commun d'avant (36).
    for (const t of sixteen)
      snap.teams[t.id].upcoming = [0, 1, 2].map((n) => match("counterstrike", t.page, "Autre", now + (30 + n) * H, { tournament: { name: "x", page: `Coupe ${t.id}/${n}` } }));
    snap.teams[sixteen[0].id].upcoming.push(match("counterstrike", sixteen[0].page, "Autre", now + 50 * H, { tournament: { name: "PGL", page: major.page } }));
    const pages = [...discover(snap, sixteen.map(toFollowed)).values()].map((d) => d.page);
    for (const t of sixteen) for (const n of [0, 1, 2]) expect(pages).toContain(`Coupe ${t.id}/${n}`);
    expect(pages).toEqual(expect.arrayContaining(major.subpages!));
    // Le circuit garde quelques places, mais pas ses 80 entrées.
    const listed = pages.filter((p) => p.startsWith("Circuit/")).length;
    expect(listed).toBeGreaterThanOrEqual(10);
    expect(listed).toBeLessThanOrEqual(20);
  });

  it("garde un Major où mon équipe est inscrite sans match à l'heure connue, même avec des listes déjà pleines", () => {
    const [us] = sixteen;
    const stages = ["Major/2027/Stage 1", "Major/2027/Stage 2"];
    const major = tour("counterstrike", "Major/2027", { startDate: "2027-01-10", endDate: "2027-01-24", participants: [ref(us.page)], subpages: stages });
    const over = tour("counterstrike", "Fini/2026", { startDate: "2026-12-01", endDate: "2026-12-10", participants: [ref(us.page)] });
    const others = tour("counterstrike", "Sans moi/2027", { startDate: "2027-01-10", endDate: "2027-01-24", participants: [ref("Autre")] });
    const entry = (page: string) => ({ wiki: "counterstrike" as const, page, name: page, status: "upcoming" as const, startDate: "2027-01-28", tier: "S-Tier" });
    const snap = snapshotOf(sixteen, [major, over, others, tour("counterstrike", stages[0], { startDate: "2027-01-10", endDate: "2027-01-14", participants: [ref(us.page)] })], {
      listings: { "counterstrike:S-Tier Tournaments": { fetchedAt: "x", entries: [...Array.from({ length: 14 }, (_, i) => entry(`Grand/${i}`)), entry(major.page)] } },
    });
    for (let i = 0; i < 22; i++)
      snap.teams[sixteen[i % 16].id].upcoming.push(match("counterstrike", sixteen[i % 16].page, "Autre", now + 30 * H + i, { tournament: { name: "x", page: `Coupe/${i}` } }));
    const found = discover(snap, sixteen.map(toFollowed));
    const pages = [...found.values()].map((d) => d.page);
    expect(pages).toEqual(expect.arrayContaining([major.page, ...stages]));
    // Une phase déjà lue garde le lien avec sa compétition.
    expect(found.get(`counterstrike:${stages[0]}`)?.parent).toBe(major.key);
    expect(pages).not.toContain(over.page);
    expect(pages).not.toContain(others.page);
  });

  it("les compétitions que mes équipes disputent d'habitude passent avant le reste du circuit", () => {
    const one = sixteen.slice(0, 1);
    const snap = snapshotOf(one, [], {
      portals: { counterstrike: { entries: portal(80), fetchedAt: "x" } },
      listings: { "counterstrike:S-Tier Tournaments": { fetchedAt: "x", entries: [{ wiki: "counterstrike", page: "IEM/2027/Krakow", name: "IEM", status: "upcoming", startDate: "2027-01-28", tier: "S-Tier" }] } },
    });
    const pages = [...discover(snap, one.map(toFollowed)).values()].map((d) => d.page);
    expect(pages).toContain("IEM/2027/Krakow");
    expect(pages.length).toBeLessThanOrEqual(36);
  });
});
