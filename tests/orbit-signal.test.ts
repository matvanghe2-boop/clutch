import { describe, expect, it } from "vitest";
import { DEFAULT_TEAMS, toFollowed } from "@/config/follow";
import { hasFreshWin, orbitSignal } from "@/lib/orbit-signal";
import type { Match, Snapshot } from "@/lib/types";
import { match, played, tour } from "./helpers";
import { emptySnapshot } from "@/lib/snapshot";

const team = toFollowed(DEFAULT_TEAMS[2]);
const NOW = Date.parse("2026-11-07T19:00:00Z") / 1000;
const H = 3600;

const snap = (upcoming: Match[], done: Match[] = []): Snapshot =>
  ({
    ...emptySnapshot(),
    updatedAt: "x",
    teams: { [team.id]: { id: team.id, name: team.page, upcoming, recent: [], roster: [], fetchedAt: "x" } },
    tournaments: done.length ? { "callofduty:T": tour("callofduty", "T", { stages: [{ title: "S", anchor: "S", blocks: [{ kind: "matchlist", list: { title: "S", matches: done } }] }] }) } : {},
  }) as unknown as Snapshot;

describe("la ligne de Clutch sur le hub Orbit", () => {
  it("annonce le prochain match, avec son heure", () => {
    const s = orbitSignal(snap([match("callofduty", team.page, "OpTic", NOW + 5 * H)]), NOW);
    expect(s).toEqual({ ton: "match", texte: `${team.page} contre OpTic`, date: "2026-11-08T00:00:00.000Z" });
  });

  it("passe au score dès que ça joue", () => {
    const s = orbitSignal(snap([match("callofduty", team.page, "OpTic", NOW - H, { scores: ["2", "1"] })]), NOW);
    expect(s).toEqual({ ton: "direct", texte: `${team.page} 2 – 1 OpTic` });
  });

  it("n'invente pas d'heure quand elle n'est pas connue", () => {
    const s = orbitSignal(snap([match("callofduty", team.page, "OpTic", NOW + 26 * H, { timeTbd: true })]), NOW);
    expect(s?.date).toBeUndefined();
    expect(s?.texte).toMatch(/, demain$/);
  });

  it("ne dit rien sans adversaire connu ni sans match", () => {
    expect(orbitSignal(snap([match("callofduty", team.page, null, NOW + H)]), NOW)).toBeNull();
    expect(orbitSignal(emptySnapshot(), NOW)).toBeNull();
  });

  it("tient dans la place prévue par le hub", () => {
    const s = orbitSignal(snap([match("callofduty", team.page, "Un nom d'équipe ".repeat(9), NOW + H)]), NOW);
    expect(s!.texte.length).toBeLessThanOrEqual(90);
  });

  it("fête une victoire pendant un jour, pas une défaite", () => {
    const win = snap([], [played("callofduty", team.page, "OpTic", 1, NOW - 3 * H)]);
    expect(hasFreshWin(win, NOW)).toBe(true);
    expect(orbitSignal(win, NOW)).toEqual({ ton: "fete", texte: `Victoire de ${team.page} contre OpTic` });
    expect(hasFreshWin(win, NOW + 24 * H)).toBe(false);
    expect(orbitSignal(win, NOW + 24 * H)).toBeNull();
    expect(hasFreshWin(snap([], [played("callofduty", team.page, "OpTic", 2, NOW - 3 * H)]), NOW)).toBe(false);
  });
});
