import { describe, expect, it } from "vitest";
import { findMatch, headToHead, longOver, recentFeed, trackedTournaments, undatedId, upcomingFeed } from "@/lib/derive";
import { emptySnapshot } from "@/lib/snapshot";
import type { Match, RecentMatch, Snapshot, TeamRef, Tournament } from "@/lib/types";
import { bracket, played, snapshotOf, tour } from "./helpers";

const M8: TeamRef = { name: "Gentle Mates", page: "Gentle Mates", short: "M8" };
const DUM: TeamRef = { name: "DUMORNAY GOAT", page: "DUMORNAY GOAT", short: "DUM" };
const VIT: TeamRef = { name: "Team Vitality", page: "Team Vitality", short: "VIT" };
const CDF = { name: "Coupe de France Slash 2026", page: "NEO/Coupe de France Slash/2026" };
const T0 = Date.parse("2026-11-04T19:15:00Z") / 1000;

const match = (id: string, timestamp: number, b: TeamRef, done?: { scores: [string, string]; winner: 1 | 2 }): Match => ({
  id,
  wiki: "rocketleague",
  timestamp,
  finished: Boolean(done),
  opponents: [M8, b],
  scores: done?.scores ?? [null, null],
  winner: done?.winner,
  tournament: CDF,
  streams: [],
  games: [],
});

const earlier: RecentMatch = { timestamp: T0 - 86400, tournament: CDF, score: ["3", "1"], result: "win", opponent: VIT };

/**
 * Le soir du match : la page de compétition a le score (3-0), la page de
 * l'équipe annonce encore le match « à venir » et n'a pas le résultat.
 */
function snapshot(teamPageHasResult = false): Snapshot {
  const snap = emptySnapshot();
  snap.teams["m8-rl"] = {
    id: "m8-rl",
    name: "Gentle Mates",
    upcoming: teamPageHasResult ? [match("next", T0 + 5 * 86400, VIT)] : [match("team-page", T0, DUM), match("next", T0 + 5 * 86400, VIT)],
    recent: teamPageHasResult ? [{ timestamp: T0, tournament: CDF, score: ["3", "0"], result: "win", opponent: DUM }, earlier] : [earlier],
    fetchedAt: "2026-11-04T20:45:00Z",
  };
  snap.tournaments[`rocketleague:${CDF.page}`] = {
    key: `rocketleague:${CDF.page}`,
    wiki: "rocketleague",
    page: CDF.page,
    name: CDF.name,
    info: {},
    participating: true,
    fetchedAt: "2026-11-04T20:46:00Z",
    stages: [
      {
        title: "League Play",
        anchor: "League_Play",
        // L'ordre des équipes peut être inversé sur la page de compétition.
        blocks: [{ kind: "matchlist", list: { title: "Day 3", matches: [{ ...match("tournament", T0, DUM, { scores: ["0", "3"], winner: 2 }), opponents: [DUM, M8] }] } }],
      },
    ],
  };
  return snap;
}

describe("un match terminé que la page d'équipe annonce encore", () => {
  it("quitte les matchs à venir", () => {
    const feed = upcomingFeed(snapshot());
    expect(feed.map((o) => o.them?.name)).toEqual(["Team Vitality"]);
  });

  it("apparaît tout de suite dans les derniers résultats, vu de l'équipe suivie", () => {
    const [first, second] = recentFeed(snapshot());
    expect(first).toMatchObject({ opponent: DUM, usScore: "3", themScore: "0", result: "win", timestamp: T0 });
    expect(second.opponent).toEqual(VIT);
  });

  it("n'est pas compté deux fois une fois la page d'équipe à jour", () => {
    const feed = recentFeed(snapshot(true));
    expect(feed.filter((r) => r.opponent?.name === "DUMORNAY GOAT")).toHaveLength(1);
    expect(feed).toHaveLength(2);
  });

  it("compte dans le face-à-face", () => {
    const h2h = headToHead(snapshot(), recentFeed(snapshot())[0].team, DUM);
    expect(h2h).toMatchObject({ wins: 1, losses: 0 });
  });
});

describe("liens vers les équipes", () => {
  it("l'équipe suivie vers sa page, les autres vers leur fiche", async () => {
    const { teamPath, findTeamRef, teamMatches } = await import("@/lib/derive");
    const snap = snapshot();
    expect(teamPath(snap, "rocketleague", M8)).toBe("/equipe/m8-rl");
    expect(teamPath(snap, "rocketleague", DUM)).toBe("/equipes/rocketleague/DUMORNAY_GOAT");
    expect(teamPath(snap, "rocketleague", { name: "Sans page" })).toBeUndefined();
    expect(findTeamRef(snap, "rocketleague", "DUMORNAY GOAT")).toMatchObject({ name: "DUMORNAY GOAT", short: "DUM" });
    expect(teamMatches(snap, "rocketleague", DUM).map((x) => x.match.id)).toEqual(["tournament"]);
  });
});

describe("chaînes françaises", () => {
  it("passent avant les diffusions officielles, sans doublon", async () => {
    const { matchStreams } = await import("@/lib/streams");
    const { toFollowed } = await import("@/config/follow");
    const team = toFollowed({ id: "m8-rl", game: "rocketleague", page: "Gentle Mates" });
    expect(team.streams).toEqual(["rocketbaguette", "gotaga", "squeezie", "brawks"]);
    const official = [
      { platform: "twitch", channel: "RocketBaguette", url: "https://www.twitch.tv/RocketBaguette" },
      { platform: "twitch", channel: "rocketleague", url: "https://www.twitch.tv/rocketleague" },
    ];
    expect(matchStreams(team, official).map((s) => `${s.channel}${s.fr ? " (fr)" : ""}`)).toEqual([
      "rocketbaguette (fr)",
      "gotaga (fr)",
      "squeezie (fr)",
      "brawks (fr)",
      "rocketleague",
    ]);
    expect(matchStreams(toFollowed({ id: "x", game: "rocketleague", page: "X", streams: [] }), official)).toEqual(official);
  });
});

describe("un match qui reçoit son horaire", () => {
  it("garde son ancien lien", () => {
    const m = {
      id: "callofduty:1794081600:g2-minnesota~paris-gentle-mates",
      wiki: "callofduty",
      timestamp: 1794081600,
      finished: false,
      streams: [],
      games: [],
      scores: [null, null],
      opponents: [
        { name: "Paris Gentle Mates", page: "Paris Gentle Mates" },
        { name: "G2 Minnesota", page: "G2 Minnesota" },
      ],
    } as unknown as Match;
    const snap = {
      teams: {},
      tournaments: { k: { wiki: "callofduty", page: "P", participating: true, stages: [{ blocks: [{ kind: "matchlist", list: { title: "T", matches: [m] } }] }] } },
    } as unknown as Snapshot;
    expect(undatedId(m)).toBe("callofduty:nodate:g2-minnesota~paris-gentle-mates");
    expect(findMatch(snap, undatedId(m))?.o.match.id).toBe(m.id);
    expect(findMatch(snap, "callofduty:nodate:autre~paris-gentle-mates")).toBeUndefined();
    expect(findMatch(snap, "callofduty:1:g2-minnesota~paris-gentle-mates")).toBeUndefined();
  });
});

describe("une compétition terminée depuis plus d'une semaine", () => {
  const VITALITY = { id: "vitality-cs2", game: "counterstrike" as const, page: "Team Vitality", watch: "s-tier" as const };
  const at = (iso: string) => Date.parse(iso) / 1000;
  const final = (iso: string) => bracket("Playoffs", ["Finale"], [played("counterstrike", "Team Vitality", "NAVI", 1, at(iso))]);
  const card = (over: Partial<Tournament>, now: number) => trackedTournaments(snapshotOf([VITALITY], [tour("counterstrike", "Coupe", over)]), now)[0];
  const over = (t: Partial<Tournament>, now: string) => longOver(card(t, at(now)), at(now));

  it("quitte l'accueil le huitième jour après sa fin, pas avant", () => {
    const t = { startDate: "2026-12-09", endDate: "2026-12-13", stages: [final("2026-12-13T19:00:00Z")] };
    expect(over(t, "2026-12-14T12:00:00Z")).toBe(false);
    expect(over(t, "2026-12-20T22:00:00Z")).toBe(false);
    expect(over(t, "2026-12-21T08:00:00Z")).toBe(true);
  });

  it("se date par son dernier match quand sa page n'a pas de date, ou qu'il a débordé", () => {
    expect(over({ stages: [final("2026-12-13T19:00:00Z")] }, "2026-12-20T12:00:00Z")).toBe(false);
    expect(over({ stages: [final("2026-12-13T19:00:00Z")] }, "2026-12-21T12:00:00Z")).toBe(true);
    expect(over({ startDate: "2026-12-09", endDate: "2026-12-10", stages: [final("2026-12-13T19:00:00Z")] }, "2026-12-19T12:00:00Z")).toBe(false);
  });

  it("n'est pas « terminée » tant que sa date de fin est à venir, même sans match annoncé", () => {
    const season = { startDate: "2026-12-04", endDate: "2027-07-11", stages: [final("2026-12-13T19:00:00Z")] };
    expect(card(season, at("2026-12-26T12:00:00Z")).state).toBe("running");
    expect(over(season, "2026-12-26T12:00:00Z")).toBe(false);
    expect(card(season, at("2027-07-11T22:30:00Z")).state).toBe("finished");
  });

  it("reste si rien ne dit quand elle s'est jouée", () => {
    expect(over({}, "2026-12-26T12:00:00Z")).toBe(false);
  });
});
