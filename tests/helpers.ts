import type { TeamConfig } from "@/config/follow";
import { emptySnapshot } from "@/lib/snapshot";
import type { BracketNode, GameId, Match, RosterEntry, Snapshot, Stage, StandingRow, TeamRef, TeamSnapshot, Tournament } from "@/lib/types";

/** De quoi écrire un instantané à la main, sans capture. */
export const ref = (name: string): TeamRef => ({ name, page: name });

export const match = (wiki: GameId, a: string | null, b: string | null, timestamp?: number, over: Partial<Match> = {}): Match => ({
  id: `${wiki}:${timestamp ?? "nodate"}:${a}~${b}`,
  wiki,
  timestamp,
  finished: false,
  opponents: [a ? ref(a) : null, b ? ref(b) : null],
  scores: [null, null],
  streams: [],
  games: [],
  ...over,
});

/** Un match fini, gagné par `winner`. */
export const played = (wiki: GameId, a: string, b: string, winner: 1 | 2, timestamp: number, over: Partial<Match> = {}) =>
  match(wiki, a, b, timestamp, { finished: true, winner, scores: winner === 1 ? ["2", "0"] : ["0", "2"], ...over });

export const tour = (wiki: GameId, page: string, over: Partial<Tournament> = {}): Tournament => ({
  key: `${wiki}:${page}`,
  wiki,
  page,
  name: page.split("/").join(" "),
  info: {},
  participating: true,
  stages: [],
  fetchedAt: "x",
  ...over,
});

export const group = (title: string, rows: (Partial<StandingRow> & { name: string })[], matches: Match[]): Stage => ({
  title,
  anchor: title.replace(/ /g, "_"),
  blocks: [
    { kind: "group", table: { title, rows: rows.map(({ name, ...r }, i) => ({ rank: `${i + 1}`, team: ref(name), cells: [], ...r })) } },
    { kind: "matchlist", list: { title, matches } },
  ],
});

export const bracket = (title: string, headers: string[], matches: Match[], qualified?: string[]): Stage => ({
  title,
  anchor: title.replace(/ /g, "_"),
  blocks: [
    {
      kind: "bracket",
      bracket: {
        sections: [
          {
            headers,
            roots: [
              ...matches.map((m): BracketNode => ({ match: m, children: [] })),
              ...(qualified ? [{ match: null, qualified: qualified.map(ref), children: [] } as BracketNode] : []),
            ],
          },
        ],
      },
    },
  ],
});

export const teamData = (cfg: TeamConfig, over: Partial<TeamSnapshot> = {}): TeamSnapshot => ({
  id: cfg.id,
  name: cfg.page,
  upcoming: [],
  recent: [],
  roster: [],
  fetchedAt: "x",
  ...over,
});

export const players = (...ids: string[]): RosterEntry[] => ids.map((id) => ({ id }));

export function snapshotOf(followed: TeamConfig[], tournaments: Tournament[] = [], over: Partial<Snapshot> = {}): Snapshot {
  return {
    ...emptySnapshot(),
    updatedAt: "x",
    followed,
    teams: Object.fromEntries(followed.map((c) => [c.id, teamData(c)])),
    tournaments: Object.fromEntries(tournaments.map((t) => [t.key, t])),
    ...over,
  };
}
