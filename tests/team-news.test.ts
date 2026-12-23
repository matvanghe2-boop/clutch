import { describe, expect, it } from "vitest";
import { type TeamConfig, toFollowed } from "@/config/follow";
import { pushEvents } from "@/lib/push/events";
import { fateIn, recordTeamNews, rostersOf } from "@/lib/team-news";
import { parseTournamentPage } from "@/lib/liquipedia/tournament-page";
import { tournamentMatches } from "@/lib/tournament";
import type { Snapshot, Stage, Tournament } from "@/lib/types";
import { fixture } from "./fixtures";
import { bracket, group, match, played, players, ref, snapshotOf, teamData, tour } from "./helpers";

const NOW = Date.parse("2027-01-12T12:00:00Z");
const now = NOW / 1000;
const H = 3600;
const VIT: TeamConfig = { id: "vitality-cs2", game: "counterstrike", page: "Team Vitality" };
const team = toFollowed(VIT);
const CS = "counterstrike" as const;
/** Une équipe observée depuis longtemps : ses nouvelles s'annoncent. */
const SINCE = { teamNewsSince: { [VIT.id]: "2026-11-01T00:00:00Z" } };

const cup = (stages: Stage[], over: Partial<Tournament> = {}) => tour(CS, "PGL/2027/Bucharest", { name: "PGL Bucharest", startDate: "2027-01-10", endDate: "2027-01-24", stages, ...over });
const record = (snap: Snapshot, at = NOW, before = rostersOf(snap)) => {
  recordTeamNews(snap, before, at);
  return (snap.teamNews ?? []).filter((n) => !n.silent);
};
const win = (rival: string, hoursAgo: number, round?: string) => played(CS, VIT.page, rival, 1, now - hoursAgo * H, { round });
const loss = (rival: string, hoursAgo: number, round?: string) => played(CS, VIT.page, rival, 2, now - hoursAgo * H, { round });

describe("effectif", () => {
  const roster = (...ids: string[]) => snapshotOf([VIT], [], { ...SINCE, teams: { [VIT.id]: teamData(VIT, { roster: players(...ids) }) } });

  it("annonce une arrivée et un départ, une seule fois", () => {
    const snap = roster("ApEX", "ropz");
    const before = rostersOf(snap);
    snap.teams[VIT.id].roster = players("ApEX", "ZywOo");
    expect(record(snap, NOW, before)).toMatchObject([{ kind: "roster", joined: ["ZywOo"], left: ["ropz"] }]);
    expect(record(snap)).toHaveLength(1);
  });

  it("ne dit rien d'une page illisible, d'une première lecture ou d'un simple changement d'ordre", () => {
    for (const [a, b] of [[["ApEX"], []], [[], ["ApEX"]], [["ApEX", "ropz"], ["ropz", "apex"]]]) {
      const snap = roster(...a);
      const before = rostersOf(snap);
      snap.teams[VIT.id].roster = players(...b);
      expect(record(snap, NOW, before)).toEqual([]);
    }
  });
});

describe("inscription", () => {
  const upcoming = (participants: string[]) => cup([], { startDate: "2027-02-01", endDate: "2027-02-10", participants: participants.map(ref) });

  it("s'annonce quand l'équipe apparaît parmi les inscrits, une seule fois", () => {
    const t = upcoming(["NAVI"]);
    const snap = snapshotOf([VIT], [t], SINCE);
    expect(record(snap)).toEqual([]);
    t.participants = [ref("NAVI"), ref(VIT.page)];
    expect(record(snap)).toMatchObject([{ kind: "registered", tournament: { name: "PGL Bucharest" } }]);
    expect(record(snap, NOW + H * 1000)).toHaveLength(1);
  });

  it("reste muette pour une équipe tout juste ajoutée, une compétition commencée ou une de ses phases", () => {
    const fresh = snapshotOf([VIT], [upcoming([VIT.page])]);
    expect(record(fresh)).toEqual([]);
    expect(fresh.teamNews).toMatchObject([{ kind: "registered", silent: true }]);
    expect(record(snapshotOf([VIT], [cup([], { participants: [ref(VIT.page)] })], SINCE))).toEqual([]);
    const major = cup([], { startDate: "2027-02-01", subpages: ["PGL/2027/Bucharest/Stage 1"], participants: [ref("NAVI")] });
    const stage = tour(CS, "PGL/2027/Bucharest/Stage 1", { startDate: "2027-02-01", participants: [ref(VIT.page)] });
    expect(record(snapshotOf([VIT], [major, stage], SINCE))).toEqual([]);
  });
});

describe("qualification", () => {
  const rows = [{ name: VIT.page, status: "up" as const }, { name: "NAVI", status: "up" as const }, { name: "MOUZ", status: "down" as const }];

  it("ne vient pas des couleurs d'une poule pas encore jouée, ni en cours", () => {
    expect(fateIn(group("Groupe A", rows, [match(CS, VIT.page, "NAVI", now + H)]), team)).toBeUndefined();
    expect(fateIn(group("Groupe A", rows, [win("MOUZ", 5), match(CS, "NAVI", "MOUZ", now + H)]), team)).toBeUndefined();
    expect(fateIn(group("Groupe A", rows, [win("MOUZ", 5), win("NAVI", 2)]), team)?.kind).toBe("qualified");
  });

  it("en ronde suisse, trois victoires suffisent avant la fin de la phase", () => {
    const swiss = (wins: number) =>
      group("Suisse", [{ name: VIT.page, status: "up", rounds: Array.from({ length: wins }, () => ({ result: "win" as const })) }], [win("MOUZ", 5), match(CS, "NAVI", "G2", now + H)]);
    expect(fateIn(swiss(2), team)).toBeUndefined();
    expect(fateIn(swiss(3), team)?.kind).toBe("qualified");
  });

  it("sur une vraie ronde suisse, à trois victoires ou trois défaites, même sans couleur", () => {
    const t = parseTournamentPage(fixture("tournament-cs-pgl-masters.html"), CS, "PGL/2026/Masters");
    const swiss = t.stages.find((s) => s.title === "Group Stage")!;
    const rows = swiss.blocks.flatMap((b) => (b.kind === "group" ? b.table.rows : []));
    expect(rows).toHaveLength(16);
    expect(tournamentMatches({ stages: [swiss] }).length).toBeGreaterThan(0);
    for (const r of rows) {
      const count = (x: string) => r.rounds!.filter((y) => y.result === x).length;
      const expected = count("win") >= 3 ? "qualified" : count("loss") >= 3 ? "eliminated" : undefined;
      expect(fateIn(swiss, toFollowed({ id: "x", game: CS, page: r.team!.page! }))?.kind, r.team!.name).toBe(expected);
    }
  });

  it("s'annonce une seule fois, avec sa phase", () => {
    const snap = snapshotOf([VIT], [cup([group("Groupe A", rows, [win("MOUZ", 5)])])], SINCE);
    expect(record(snap)).toMatchObject([{ kind: "qualified", stage: "Groupe A" }]);
    expect(record(snap, NOW + H * 1000)).toHaveLength(1);
  });

  it("se lit dans la colonne « Qualifié » d'un arbre", () => {
    expect(fateIn(bracket("Qualification", ["Finals", "Qualified"], [win("MOUZ", 3, "Finals")], [VIT.page]), team)?.kind).toBe("qualified");
  });
});

describe("élimination", () => {
  it("une défaite dans un arbre simple élimine", () => {
    const snap = snapshotOf([VIT], [cup([bracket("Playoffs", ["Quarterfinals", "Semifinals", "Grand Final"], [loss("NAVI", 3, "Quarterfinals")])])], SINCE);
    expect(record(snap)).toMatchObject([{ kind: "eliminated", stage: "Quarterfinals", tournament: { name: "PGL Bucharest" } }]);
    expect(record(snap, NOW + H * 1000)).toHaveLength(1);
  });

  it("une défaite dans le haut du tableau n'élimine pas, dans le bas si", () => {
    const headers = ["Upper Bracket Semifinals", "Upper Bracket Final", "Lower Bracket Round 1", "Lower Bracket Final", "Grand Final"];
    expect(fateIn(bracket("Playoffs", headers, [loss("NAVI", 3, "Upper Bracket Semifinals")]), team)).toBeUndefined();
    expect(fateIn(bracket("Playoffs", headers, [loss("NAVI", 5, "Upper Bracket Semifinals"), loss("G2", 2, "Lower Bracket Round 1")]), team)?.kind).toBe("eliminated");
  });

  it("n'est pas annoncée s'il reste un match dans la compétition, ou une petite finale", () => {
    const out = bracket("Playoffs", ["Semifinals", "Grand Final"], [loss("NAVI", 3, "Semifinals")]);
    const next = tour(CS, "PGL/2027/Bucharest/Barrage", { stages: [group("Barrage", [], [match(CS, VIT.page, "G2", now + 20 * H)])] });
    const snap = snapshotOf([VIT], [cup([out], { subpages: [next.page] }), next], SINCE);
    expect(record(snap)).toEqual([]);
    expect(fateIn(bracket("Playoffs", ["Semifinals", "Third Place Match", "Grand Final"], [loss("NAVI", 3, "Semifinals")]), team)).toBeUndefined();
  });

  it("une simple défaite de poule n'est pas une élimination", () => {
    expect(fateIn(group("Groupe A", [{ name: VIT.page }], [loss("NAVI", 3)]), team)).toBeUndefined();
  });
});

describe("premier passage et vieilles nouvelles", () => {
  const eliminated = (hoursAgo: number) => cup([bracket("Playoffs", ["Semifinals", "Grand Final"], [loss("NAVI", hoursAgo, "Semifinals")])]);

  it("note en silence ce qu'on découvre en ajoutant l'équipe, et n'y revient pas", () => {
    const snap = snapshotOf([VIT], [eliminated(3)]);
    expect(record(snap)).toEqual([]);
    expect(snap.teamNews).toHaveLength(1);
    expect(record(snap, NOW + 5 * H * 1000)).toEqual([]);
  });

  it("ne réveille pas un résultat de plus de deux jours", () => {
    expect(record(snapshotOf([VIT], [eliminated(60)], SINCE))).toEqual([]);
  });

  it("oublie une équipe retirée", () => {
    const snap = snapshotOf([VIT], [eliminated(3)], SINCE);
    record(snap);
    snap.followed = [{ id: "autre", game: CS, page: "Autre" }];
    recordTeamNews(snap, new Map(), NOW);
    expect(snap.teamNews).toBeUndefined();
    expect(Object.keys(snap.teamNewsSince!)).toEqual(["autre"]);
  });
});

describe("notifications d'équipe", () => {
  it("chaque nouvelle part une fois, avec son texte et sa page", () => {
    const snap = snapshotOf([VIT], [cup([bracket("Playoffs", ["Semifinals", "Grand Final"], [loss("NAVI", 3, "Grand Final")])])], SINCE);
    const before = rostersOf(snap);
    record(snap, NOW, before);
    snap.teamNews!.push({ key: "effectif:x", teamId: VIT.id, kind: "roster", at: new Date(NOW).toISOString(), joined: ["ZywOo", "flameZ"], left: ["ropz"] });
    snap.teamNews!.push({ key: "silence", teamId: VIT.id, kind: "registered", at: new Date(NOW).toISOString(), silent: true });
    const events = pushEvents(snap, now, {}).filter((e) => e.kind === "team");
    expect(events.map((e) => e.payload)).toMatchObject([
      { title: "Team Vitality s'incline en finale", body: "PGL Bucharest", url: "/competition/counterstrike/PGL/2027/Bucharest" },
      { title: "Team Vitality : l'effectif change", body: "Arrivées : ZywOo et flameZ · Départ : ropz", url: "/equipe/vitality-cs2" },
    ]);
    const sent = Object.fromEntries(events.map((e) => [e.key, { at: "x" }]));
    expect(pushEvents(snap, now, sent).filter((e) => e.kind === "team")).toEqual([]);
    expect(pushEvents(snap, now + 7 * H, {}).filter((e) => e.kind === "team")).toEqual([]);
  });
});
