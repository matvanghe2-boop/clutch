import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TeamConfig } from "@/config/follow";
import { calendarData } from "@/lib/calendar";
import { recentFeed, teamsOf, trackedTournaments, upcomingFeed } from "@/lib/derive";
import { activeGroup, formatGroups, formatIds, MAX_GROUPS, offFor, parseGroups, parseIds, selected, viewOf } from "@/lib/follow-view";
import { mercato } from "@/lib/mercato";
import { awaitingPick } from "@/lib/picks";
import { eveningOf } from "@/lib/tonight";
import type { Snapshot } from "@/lib/types";
import { match, played, ref, snapshotOf, tour } from "./helpers";

const NOW = Date.parse("2027-01-12T12:00:00Z");
const now = NOW / 1000;
const H = 3600;
const VIT: TeamConfig = { id: "vitality-cs2", game: "counterstrike", page: "Team Vitality", watch: "s-tier" };
const FNC: TeamConfig = { id: "fnatic-cs2", game: "counterstrike", page: "Fnatic", watch: "s-tier" };
const M8: TeamConfig = { id: "m8-val", game: "valorant", page: "Gentle Mates", watch: "vct-emea" };
const teams = [VIT, FNC, M8];
const TOURS = { vit: "Coupe/Vitality", fnc: "Coupe/Fnatic", both: "Coupe/Commune", val: "VCT/2027/EMEA/Kickoff" };

let snapshot: Snapshot;
vi.mock("@/lib/load-snapshot", () => ({ loadSnapshot: async () => snapshot }));

function sample(): Snapshot {
  const list = (page: string, ...matches: ReturnType<typeof match>[]) => ({
    startDate: "2027-01-10",
    endDate: "2027-01-20",
    stages: [{ title: "Groupes", anchor: "Groupes", blocks: [{ kind: "matchlist" as const, list: { title: "x", matches: matches.map((m) => ({ ...m, tournament: { name: page, page } })) } }] }],
  });
  const snap = snapshotOf(teams, [
    tour("counterstrike", TOURS.vit, list(TOURS.vit, match("counterstrike", "Team Vitality", "NAVI", now + 7 * H), played("counterstrike", "Team Vitality", "MOUZ", 1, now - 20 * H))),
    tour("counterstrike", TOURS.fnc, list(TOURS.fnc, match("counterstrike", "Fnatic", "G2", now + 8 * H), played("counterstrike", "Fnatic", "Heroic", 2, now - 21 * H))),
    tour("counterstrike", TOURS.both, list(TOURS.both, match("counterstrike", "Fnatic", "Team Vitality", now + 30 * H))),
    tour("valorant", TOURS.val, list(TOURS.val, match("valorant", "Gentle Mates", "Karmine Corp", now + 9 * H))),
  ]);
  snap.tickers = { valorant: { matches: [match("valorant", "Gentle Mates", "BBL", now + 60 * H)], fetchedAt: "x" } };
  snap.news = { counterstrike: { items: [], fetchedAt: "x" }, valorant: { items: [{ title: "Actu", link: "https://x", source: "VLR.gg" }], fetchedAt: "x" } };
  snap.transfers = { valorant: { rows: [{ date: "2027-01-11", players: [{ name: "x" }], to: ref("Gentle Mates") }], fetchedAt: "x" } };
  return snap;
}

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  snapshot = sample();
});
afterEach(() => void vi.useRealTimers());

const sides = (snap: Snapshot) => upcomingFeed(snap).map((o) => o.us.name);

describe("Mon suivi", () => {
  it("sans équipe décochée, c'est le même instantané", () => {
    expect(viewOf(snapshot, [])).toBe(snapshot);
    expect(viewOf(snapshot, ["equipe-retiree"])).toBe(snapshot);
  });

  it("une équipe décochée disparaît de tous les fils, les autres restent", () => {
    const view = viewOf(snapshot, ["fnatic-cs2", "m8-val"]);
    expect(teamsOf(view).map((t) => t.id)).toEqual(["vitality-cs2"]);
    expect(new Set(sides(view))).toEqual(new Set(["Team Vitality"]));
    expect(upcomingFeed(view)).toHaveLength(2); // dont le match contre Fnatic, vu du côté de Vitality
    expect(recentFeed(view).every((r) => r.team.id === "vitality-cs2")).toBe(true);
    expect(trackedTournaments(view, now).map((t) => t.tournament.page).sort()).toEqual([TOURS.both, TOURS.vit].sort());
    expect(eveningOf(view, now).matches.map((o) => o.team.id)).toEqual(["vitality-cs2"]);
    expect(awaitingPick(view, {}, now, 7 * 86400).every((o) => o.team.id === "vitality-cs2")).toBe(true);
    expect(view.news?.valorant).toBeUndefined();
    expect(mercato(view)).toEqual([]);
  });

  it("le calendrier perd ses matchs, et sa compétition devient une compétition du circuit", () => {
    const view = viewOf(snapshot, ["fnatic-cs2", "m8-val"]);
    const mine = calendarData(view, now, "mes");
    expect(mine.matches.length).toBeGreaterThan(0);
    expect(mine.matches.every((m) => m.teams.some((t) => t?.name === "Team Vitality"))).toBe(true);
    expect(mine.competitions.map((c) => c.page)).not.toContain(TOURS.fnc);
    const all = calendarData(view, now, "tout").competitions.map((c) => c.page);
    expect(all).toContain(TOURS.fnc);
    expect(all).not.toContain(TOURS.val); // plus aucune équipe suivie dans ce jeu
  });

  it("ne change pas l'instantané partagé", () => {
    const before = JSON.stringify(snapshot);
    viewOf(snapshot, ["fnatic-cs2"]);
    expect(JSON.stringify(snapshot)).toBe(before);
  });

  it("une équipe enregistrée ensuite arrive cochée, et il en reste toujours au moins une", () => {
    const off = ["fnatic-cs2"];
    const more = [...teams, { id: "nouvelle", game: "valorant" as const, page: "Karmine Corp" }];
    expect(selected(more, off).map((t) => t.id)).toEqual(["vitality-cs2", "m8-val", "nouvelle"]);
    expect(selected(teams, teams.map((t) => t.id))).toEqual(teams);
    expect(viewOf(snapshot, teams.map((t) => t.id))).toBe(snapshot);
  });

  it("seule une équipe pas encore synchronisée est cochée : rien à montrer, pas toutes les autres", () => {
    const fresh = { id: "nouvelle", game: "valorant" as const, page: "Karmine Corp" };
    const view = viewOf(snapshot, teams.map((t) => t.id), [...teams, fresh]);
    expect(teamsOf(view)).toEqual([]);
    expect([...upcomingFeed(view), ...recentFeed(view), ...trackedTournaments(view, now)]).toEqual([]);
    expect(calendarData(view, now, "mes").matches).toEqual([]);
    // Une équipe retirée du site, encore dans l'instantané, ne revient pas non plus.
    expect(teamsOf(viewOf(snapshot, ["m8-val"], [VIT, M8])).map((t) => t.id)).toEqual(["vitality-cs2"]);
  });

  it("le cookie se relit à l'identique, et ignore ce qui n'est pas un identifiant", () => {
    expect(parseIds(formatIds(["m8-val", "vitality-cs2", "m8-val"]))).toEqual(["m8-val", "vitality-cs2"]);
    expect(parseIds("m8-val.<script>..A B.ok")).toEqual(["m8-val", "ok"]);
    expect(parseIds(undefined)).toEqual([]);
  });
});

describe("groupes d'équipes", () => {
  it("se relisent à l'identique, même avec un nom piégé", () => {
    const groups = [
      { name: "Soirée CS2 d'équipe", ids: ["vitality-cs2", "fnatic-cs2"] },
      { name: "Gentle Mates 🔥", ids: ["m8-val"] },
    ];
    expect(parseGroups(formatGroups(groups))).toEqual(groups);
    expect(parseGroups(formatGroups([{ name: "a|b~c;d", ids: ["m8-val"] }]))).toEqual([{ name: "a b c;d", ids: ["m8-val"] }]);
    expect(parseGroups("sans équipe|~|m8-val")).toEqual([]);
    expect(parseGroups(formatGroups(Array.from({ length: 9 }, (_, i) => ({ name: `g${i}`, ids: ["m8-val"] }))))).toHaveLength(MAX_GROUPS);
  });

  it("le groupe actif est celui des équipes cochées, sans compter une équipe retirée depuis", () => {
    const groups = [{ name: "CS", ids: ["vitality-cs2", "fnatic-cs2", "equipe-retiree"] }];
    expect(activeGroup(groups, teams, offFor(teams, groups[0].ids))?.name).toBe("CS");
    expect(activeGroup(groups, teams, [])).toBeUndefined();
  });
});

describe("agenda .ics", () => {
  const get = async (query = "") => {
    const { GET } = await import("@/app/calendrier.ics/route");
    return (await GET(new Request(`https://clutch.test/calendrier.ics${query}`))).text();
  };

  it("sans sélection, toutes les équipes ; avec `?equipes=`, seulement celles-là", async () => {
    const all = await get();
    expect(all).toContain("Fnatic vs G2");
    expect(all).toContain("Gentle Mates vs Karmine Corp");
    expect(await get("?equipes=")).toBe(all);
    expect(await get(`?equipes=${teams.map((t) => t.id).join(".")}`)).toBe(all);
    const some = await get("?equipes=vitality-cs2");
    expect(some).toContain("Team Vitality vs NAVI");
    expect(some).toContain("Team Vitality vs Fnatic");
    expect(some).not.toContain("Fnatic vs G2");
    expect(some).not.toContain("Karmine Corp");
    // Une équipe ajoutée depuis la dernière synchro n'ouvre pas l'agenda à toutes les autres.
    expect(await get("?equipes=nouvelle")).not.toContain("BEGIN:VEVENT");
  });
});
