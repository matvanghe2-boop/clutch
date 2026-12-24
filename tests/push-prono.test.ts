import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_TEAMS, type TeamConfig, toFollowed } from "@/config/follow";
import type { Predictions } from "@/lib/predictions";
import { pruneSent, pushEvents } from "@/lib/push/events";
import { wants } from "@/lib/push/notify";
import { DEFAULT_PREFS, type PushSent } from "@/lib/push/store";
import type { Match, RecentMatch, Snapshot } from "@/lib/types";
import { match, ref, snapshotOf, teamData } from "./helpers";

const cod = toFollowed(DEFAULT_TEAMS[2]);
const NOW = Date.parse("2026-11-12T19:00:00Z") / 1000;
const MIN = 60;

const against = (name: string, ts: number, over: Partial<Match> = {}) => match("callofduty", cod.page, name, ts, { tournament: { name: "CDL Major 1" }, ...over });
const snap = (upcoming: Match[], recent: RecentMatch[] = [], followed: TeamConfig[] = DEFAULT_TEAMS): Snapshot =>
  snapshotOf(followed, [], { teams: { [cod.id]: teamData(DEFAULT_TEAMS[2], { upcoming, recent }) } });
const pronos = (s: Snapshot, sent: PushSent = {}, picks: Predictions | undefined = {}, now = NOW) => pushEvents(s, now, sent, picks).filter((e) => e.key.startsWith("prono:"));
/** Le journal, une fois ces événements envoyés. */
const after = (events: { key: string }[], now = NOW): PushSent => Object.fromEntries(events.map((e) => [e.key, { at: new Date(now * 1000).toISOString() }]));
const pick = (opponent: string, timestamp: number): Predictions => ({
  [`callofduty:${timestamp}:x`]: { us: 3, them: 1, at: "2026-11-12T10:00:00Z", wiki: "callofduty", teamId: cod.id, opponent: ref(opponent), timestamp } as Predictions[string],
});

describe("le rappel d'un prono qui manque", () => {
  it("part une heure avant, avec le lien vers la case à remplir", () => {
    const [e, ...rest] = pronos(snap([against("Toronto KOI", NOW + 58 * MIN)]));
    expect(rest).toEqual([]);
    expect(e.payload.title).toBe("Ton prono manque : Paris Gentle Mates – Toronto KOI");
    expect(e.payload.body).toMatch(/^Début à 20:58/);
    expect(e.payload.url).toMatch(/^\/match\/.*#pronostic$/);
  });

  it("ne part ni trop tôt, ni sans heure précise, ni sans adversaire, ni pendant le match", () => {
    expect(pronos(snap([against("Toronto KOI", NOW + 80 * MIN)]))).toEqual([]);
    expect(pronos(snap([against("Toronto KOI", NOW + 50 * MIN, { timeTbd: true })]))).toEqual([]);
    expect(pronos(snap([match("callofduty", cod.page, null, NOW + 50 * MIN)]))).toEqual([]);
    expect(pronos(snap([against("Toronto KOI", NOW - 5 * MIN)]))).toEqual([]);
  });

  it("ne part pas quand le prono est fait, même donné sous un autre identifiant", () => {
    const s = snap([against("Toronto KOI", NOW + 50 * MIN)]);
    expect(pronos(s, {}, pick("Toronto KOI", NOW + 50 * MIN))).toEqual([]);
    expect(pronos(s, {}, pick("OpTic Texas", NOW + 50 * MIN))).toHaveLength(1);
  });

  it("ne part pas quand la liste des pronos n'a pas pu être lue", () => {
    const s = snap([against("Toronto KOI", NOW + 50 * MIN)]);
    expect(pushEvents(s, NOW, {}).filter((e) => e.key.startsWith("prono:"))).toEqual([]);
  });

  it("une seule fois par match, même si l'identifiant ou l'heure change", () => {
    const sent = after(pronos(snap([against("Toronto KOI", NOW + 58 * MIN)])));
    // La passe suivante, cinq minutes plus tard.
    expect(pronos(snap([against("Toronto KOI", NOW + 58 * MIN)]), sent, {}, NOW + 5 * MIN)).toEqual([]);
    // Équipes dans l'autre ordre, autre identifiant.
    expect(pronos(snap([match("callofduty", "Toronto KOI", cod.page, NOW + 58 * MIN)]), sent, {}, NOW + 5 * MIN)).toEqual([]);
    // Repoussé de trois heures, puis au lendemain.
    for (const later of [3 * 60, 24 * 60]) expect(pronos(snap([against("Toronto KOI", NOW + (58 + later) * MIN)]), sent, {}, NOW + later * MIN)).toEqual([]);
  });

  it("ne se répète pas pour un match reporté de plusieurs jours, une fois le journal allégé", () => {
    const sent = after(pronos(snap([against("Toronto KOI", NOW + 58 * MIN)])));
    for (const days of [4, 7, 21]) {
      const then = NOW + days * 86400;
      expect(pronos(snap([against("Toronto KOI", then + 58 * MIN)]), pruneSent(sent, then), {}, then), `${days} jours`).toEqual([]);
    }
    // Le journal ne grossit pas sans fin pour autant.
    expect(pruneSent(sent, NOW + 60 * 86400)).toEqual({});
  });

  it("repart pour une revanche : la même affiche, une fois la première jouée", () => {
    const sent = after(pronos(snap([against("Toronto KOI", NOW + 58 * MIN)])));
    const played: RecentMatch = { timestamp: NOW + 58 * MIN, tournament: { name: "CDL Major 1" }, score: ["3", "1"], result: "win", opponent: ref("Toronto KOI") };
    const day = 86400;
    expect(pronos(snap([against("Toronto KOI", NOW + day + 50 * MIN)], [played]), pruneSent(sent, NOW + day), {}, NOW + day)).toHaveLength(1);
  });

  it("suit « Avant le match » et « Mon suivi », sans réglage de plus", () => {
    const [e] = pronos(snap([against("Toronto KOI", NOW + 50 * MIN)]));
    expect(wants({ prefs: DEFAULT_PREFS }, e, DEFAULT_TEAMS)).toBe(true);
    expect(wants({ prefs: DEFAULT_PREFS, off: [cod.id] }, e, DEFAULT_TEAMS)).toBe(false);
    expect(wants({ prefs: { ...DEFAULT_PREFS, before: false } }, e, DEFAULT_TEAMS)).toBe(false);
    expect(Object.keys(DEFAULT_PREFS)).toEqual(["before", "score", "result", "schedule", "team"]);
  });

  it("entre deux de mes équipes, qui n'en suit qu'une est prévenu aussi", () => {
    const optic = { id: "optic-cdl", game: "callofduty" as const, page: "OpTic Texas" };
    const followed = [...DEFAULT_TEAMS, optic];
    const [e] = pronos(snap([against("OpTic Texas", NOW + 50 * MIN)], [], followed));
    expect(wants({ prefs: DEFAULT_PREFS, off: [cod.id] }, e, followed)).toBe(true);
  });
});

describe("l'envoi", () => {
  afterEach(() => {
    vi.resetModules();
    vi.doUnmock("@/lib/push/send");
    vi.doUnmock("@/lib/push/store");
    vi.doUnmock("@/lib/prediction-store");
  });

  const run = async (load: () => Promise<Predictions>) => {
    vi.resetModules();
    const sent: string[] = [];
    vi.doMock("@/lib/push/send", () => ({ pushReady: () => true, sendPush: async (_: unknown, p: { title: string }) => (sent.push(p.title), "sent") }));
    vi.doMock("@/lib/push/store", () => ({
      DEFAULT_PREFS,
      loadSubs: async () => ({ a: { prefs: DEFAULT_PREFS } }),
      loadSent: async () => ({ __init: { at: "2026-11-01T00:00:00Z" } }),
      saveSent: async () => {},
      saveSubs: async () => {},
    }));
    vi.doMock("@/lib/prediction-store", () => ({ storedPredictions: load }));
    const { notifyFromSnapshot } = await import("@/lib/push/notify");
    await notifyFromSnapshot(snap([against("Toronto KOI", NOW + 50 * MIN), against("OpTic Texas", NOW + 10 * MIN)]), NOW);
    return sent;
  };

  it("lit les pronos enregistrés, sans cookie : le rappel part de la synchro", async () => {
    expect(await run(async () => pick("Toronto KOI", NOW + 50 * MIN))).toEqual(["Dans 10 min : Paris Gentle Mates – OpTic Texas"]);
    expect(await run(async () => ({}))).toContain("Ton prono manque : Paris Gentle Mates – Toronto KOI");
  });

  it("base en panne : les autres notifications partent, pas une fausse alerte de prono", async () => {
    expect(await run(() => Promise.reject(new Error("base muette")))).toEqual(["Dans 10 min : Paris Gentle Mates – OpTic Texas"]);
  });
});
