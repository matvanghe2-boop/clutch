import { describe, expect, it } from "vitest";
import { toFollowed } from "@/config/follow";
import { forReading, formOf, headToHead, historyOf, opponentsRecord } from "@/lib/derive";
import type { RecentMatch, Snapshot } from "@/lib/types";
import { played, ref, snapshotOf, teamData, tour, group } from "./helpers";

const VIT = { id: "vitality-cs2", game: "counterstrike" as const, page: "Team Vitality" };
const M8 = { id: "m8-rl", game: "rocketleague" as const, page: "Gentle Mates" };
const team = toFollowed(VIT);
const T0 = 1_766_000_000;
const past = (them: string, days: number, result: RecentMatch["result"]): RecentMatch =>
  ({ timestamp: T0 - days * 86400, opponent: ref(them), result, score: ["2", "1"], tournament: { name: "Coupe", page: "Coupe" } });

/** Un instantané qui compte combien de fois on relit l'historique de chaque équipe. */
function counted(): { snap: Snapshot; reads: () => number } {
  let reads = 0;
  const list = [past("FaZe", 3, "win"), past("G2", 9, "loss"), past("FaZe", 40, "win"), past("MOUZ", 60, "draw")];
  const history = {};
  Object.defineProperty(history, VIT.id, { enumerable: true, get: () => (reads++, list) });
  const major = tour("counterstrike", "Major", { stages: [group("Poule", [], [played("counterstrike", "Team Vitality", "NAVI", 1, T0 - 86400), played("counterstrike", "G2", "Team Vitality", 1, T0 - 2 * 86400)])] });
  return { snap: snapshotOf([VIT, M8], [major], { teams: { [VIT.id]: teamData(VIT, { recent: [past("FaZe", 3, "win")] }) }, history }), reads: () => reads };
}

describe("l'historique d'une équipe", () => {
  it("n'est calculé qu'une fois par page, quel que soit le nombre de matchs", () => {
    const { snap, reads } = counted();
    const page = forReading(snap);
    for (const them of ["FaZe", "G2", "MOUZ", "NAVI", "Spirit", "Falcons"]) {
      headToHead(page, team, ref(them));
      formOf(historyOf(page, team));
    }
    expect(reads()).toBe(1);
    // La page suivante relit : un nouvel instantané ne montre jamais l'ancien historique.
    historyOf(forReading(snap), team);
    expect(reads()).toBe(2);
  });

  it("donne exactement les mêmes résultats", () => {
    const { snap } = counted();
    const page = forReading(snap);
    expect(historyOf(page, team)).toEqual(historyOf(snap, team));
    for (const them of ["FaZe", "G2", "MOUZ", "NAVI", "Inconnue"]) expect(headToHead(page, team, ref(them))).toEqual(headToHead(snap, team, ref(them)));
    expect(opponentsRecord(page, team)).toEqual(opponentsRecord(snap, team));
    expect(historyOf(page, team).length).toBeGreaterThan(4);
  });

  it("chacun reçoit sa copie : en retoucher une ne change pas les autres", () => {
    const page = forReading(counted().snap);
    const n = historyOf(page, team).length;
    historyOf(page, team).splice(0);
    expect(historyOf(page, team)).toHaveLength(n);
  });

  it("la synchro, qui modifie son instantané sur place, n'est pas concernée", () => {
    const { snap, reads } = counted();
    historyOf(snap, team);
    historyOf(snap, team);
    expect(reads()).toBe(2);
  });
});
