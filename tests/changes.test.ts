import { describe, expect, it } from "vitest";
import { DEFAULT_TEAMS } from "@/config/follow";
import { changesOf } from "@/lib/changes";
import { only } from "@/lib/follow-view";
import { recordOpponents, slotsOf } from "@/lib/schedule";
import { showSince } from "@/lib/since";
import type { Match, RecentMatch, Snapshot, TeamNews } from "@/lib/types";
import { match, ref, snapshotOf, teamData } from "./helpers";

const [M8, VIT, CDL] = DEFAULT_TEAMS;
const NOW = Date.parse("2026-11-12T19:00:00Z") / 1000;
const H = 3600;
const vs = (them: string | null, ts?: number, over: Partial<Match> = {}) => match("callofduty", "Paris Gentle Mates", them, ts, { tournament: { name: "Major 1", page: "CDL/Major 1" }, ...over });
const snapWith = (upcoming: Match[], recent: RecentMatch[] = [], over: Partial<Snapshot> = {}) =>
  snapshotOf([M8, VIT, CDL], [], { teams: { [CDL.id]: teamData(CDL, { upcoming, recent }) }, ...over });
const result = (them: string, ts: number): RecentMatch => ({ timestamp: ts, opponent: ref(them), result: "win", score: ["3", "1"], tournament: { name: "Major 1", page: "CDL/Major 1" } });
const at = (secondsAgo: number) => new Date((NOW - secondsAgo) * 1000).toISOString();

/** Une lecture de Liquipedia : l'avant, puis l'après. */
function read(snap: Snapshot, after: Match[], now = NOW) {
  const before = slotsOf(snap);
  snap.teams[CDL.id].upcoming = after;
  recordOpponents(snap, before, now * 1000);
}

describe("adversaire connu", () => {
  it("se note quand la place « à déterminer » reçoit un nom, une seule fois", () => {
    const snap = snapWith([vs(null, NOW + 20 * H)]);
    read(snap, [vs("Toronto KOI", NOW + 21 * H)]);
    const [key] = Object.keys(snap.drawn ?? {});
    expect(key).toContain(CDL.id);
    expect(snap.drawn![key].at).toBe(at(0));
    read(snap, [vs("Toronto KOI", NOW + 21 * H)], NOW + H);
    expect(snap.drawn![key].at).toBe(at(0));
  });

  it("vaut aussi pour « TBD », et pour un match sans heure de la même compétition", () => {
    const a = snapWith([vs("TBD", NOW + 20 * H)]);
    read(a, [vs("Toronto KOI", NOW + 20 * H)]);
    expect(Object.keys(a.drawn ?? {})).toHaveLength(1);
    const b = snapWith([vs(null)]);
    read(b, [vs("Toronto KOI", NOW + 50 * H)]);
    expect(Object.keys(b.drawn ?? {})).toHaveLength(1);
  });

  it("ne se note ni pour un match déjà connu, ni pour un nouveau match sans place vide", () => {
    const snap = snapWith([vs("Toronto KOI", NOW + 20 * H)]);
    read(snap, [vs("Toronto KOI", NOW + 22 * H), vs("OpTic Texas", NOW + 70 * H)]);
    expect(snap.drawn).toBeUndefined();
  });

  it("s'oublie une fois le match passé", () => {
    const snap = snapWith([vs(null, NOW + 20 * H)]);
    read(snap, [vs("Toronto KOI", NOW + 20 * H)]);
    read(snap, [], NOW + 30 * H);
    expect(snap.drawn).toBeUndefined();
  });
});

describe("ce qui a changé", () => {
  const news = (over: Partial<TeamNews>): TeamNews => ({ key: "k", teamId: CDL.id, kind: "qualified", at: at(5 * H), tournament: { wiki: "callofduty", page: "CDL/Major 1", name: "Major 1" }, stage: "Poule A", ...over });
  const full = () => {
    const snap = snapWith([vs("Toronto KOI", NOW + 20 * H), vs("OpTic Texas", NOW + 40 * H)], [result("FaZe Vegas", NOW - 30 * H), result("Boston Breach", NOW - 6 * H)], {
      teamNews: [news({}), news({ key: "s", silent: true })],
    });
    const key = (them: string) => Object.keys(Object.fromEntries([[`${CDL.id}:${them}`, 0]]))[0];
    snap.moves = { [key("toronto koi")]: { from: NOW + 18 * H, to: NOW + 20 * H, at: at(3 * H) } };
    snap.drawn = { [key("optic texas")]: { at: at(2 * H) } };
    return snap;
  };

  it("réunit résultats, heures, adversaires et qualifications, chacun daté", () => {
    const list = changesOf(full(), NOW);
    expect(list.map((c) => c.kind)).toEqual(["result", "result", "opponent", "moved", "news"]);
    expect(list.find((c) => c.kind === "moved")!.at).toBe(NOW - 3 * H);
    expect(list.find((c) => c.kind === "opponent")!.at).toBe(NOW - 2 * H);
    // Un match est « nouveau » s'il a pu finir après le départ.
    expect(list[0]).toMatchObject({ kind: "result", at: NOW - 6 * H + 2.5 * H });
  });

  it("tait ce qui est noté en silence, et ce qui concerne une équipe décochée", () => {
    expect(changesOf(full(), NOW).filter((c) => c.kind === "news")).toHaveLength(1);
    expect(changesOf(only(full(), [M8.id]), NOW)).toEqual([]);
  });

  it("reste court : huit résultats et six changements au plus", () => {
    const snap = full();
    snap.teams[CDL.id].recent = Array.from({ length: 20 }, (_, i) => result(`Équipe ${i}`, NOW - (i + 3) * 24 * H));
    snap.teamNews = Array.from({ length: 20 }, (_, i) => news({ key: `n${i}`, at: at(i * H) }));
    const list = changesOf(snap, NOW);
    expect(list.filter((c) => c.kind === "result")).toHaveLength(8);
    expect(list.filter((c) => c.kind !== "result")).toHaveLength(6);
  });
});

describe("la carte, triée par le navigateur", () => {
  /** Une page réduite aux attributs que le tri touche. */
  function page(rows: { at: number; kind: string; result?: string }[], cookie: string) {
    const items = rows.map((r) => {
      const item = { hidden: true, rest: false, dataset: { at: String(r.at), kind: r.kind, result: r.result ?? "" }, toggleAttribute: (_: string, on: boolean) => void (item.rest = on) };
      return item;
    });
    const list = { hidden: true, dataset: { max: "3" }, querySelectorAll: () => items.filter((i) => !i.hidden) };
    const text = { textContent: "" };
    const count = { textContent: "" };
    const more = { hidden: true, textContent: "" };
    const title = { textContent: "" };
    const card = {
      hidden: true,
      querySelectorAll: (s: string) => (s.includes("data-at") ? items : [list]),
      querySelector: (s: string) => (s.includes("title") ? title : s.includes("count") ? count : s.includes("more") ? more : text),
    };
    // Le script part dans la page sous forme de texte : il ne doit rien emprunter au fichier.
    const run = new Function("document", "Date", `return (${showSince.toString()})("clutch_visite", 1200, "Europe/Paris")`);
    const Clock = Object.assign(function (ms: number) { return new Date(ms); } as unknown as DateConstructor, { now: () => NOW * 1000 });
    run({ cookie, querySelector: () => card }, Clock);
    return { card, items, list, more, text: text.textContent + count.textContent, title: title.textContent };
  }
  const rows = [
    { at: NOW - 2 * H, kind: "result", result: "win" },
    { at: NOW - 30 * H, kind: "result", result: "loss" },
    { at: NOW - 3 * H, kind: "moved" },
    { at: NOW - 50 * H, kind: "opponent" },
  ];

  it("ne montre que ce qui est arrivé depuis la dernière visite", () => {
    const p = page(rows, `autre=1; clutch_visite=${NOW - 22 * H}`);
    expect(p.card.hidden).toBe(false);
    expect(p.items.map((i) => i.hidden)).toEqual([false, true, false, true]);
    expect(p.title).toBe("Ce qui a changé depuis hier");
    expect(p.text).toBe("Dernière visite à 22:00 · 1 match · 1 victoire · 1 heure changée");
  });

  it("au téléphone, garde le reste pour un appui, et compte ce qui reste", () => {
    const five = Array.from({ length: 5 }, (_, i) => ({ at: NOW - (i + 1) * H, kind: "moved" }));
    const p = page(five, `clutch_visite=${NOW - 22 * H}`);
    expect(p.items.map((i) => i.rest)).toEqual([false, false, false, true, true]);
    expect(p.more).toEqual({ hidden: false, textContent: "Voir 2 de plus" });
    // Une seule de plus : elle se montre, le bouton prendrait sa place.
    const four = page(five.slice(1), `clutch_visite=${NOW - 22 * H}`);
    expect(four.items.map((i) => i.rest)).toEqual([false, false, false, false]);
    expect(four.more.hidden).toBe(true);
  });

  it("reste cachée à la première visite, juste après une visite, ou quand rien n'a changé", () => {
    expect(page(rows, "").card.hidden).toBe(true);
    expect(page(rows, `clutch_visite=${NOW - 600}`).card.hidden).toBe(true);
    expect(page(rows, `clutch_visite=${NOW - 1.5 * H}`).card.hidden).toBe(true);
  });

  it("dit depuis quand", () => {
    expect(page(rows, `clutch_visite=${NOW - 5 * H}`).title).toBe("Ce qui a changé depuis 15:00");
    expect(page(rows, `clutch_visite=${NOW - 72 * H}`).title).toBe("Ce qui a changé depuis lundi");
    expect(page(rows, `clutch_visite=${NOW - 40 * 24 * H}`).title).toBe("Ce qui a changé depuis le 3 octobre");
  });
});
