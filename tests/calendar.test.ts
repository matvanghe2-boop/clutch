import { describe, expect, it } from "vitest";
import { DEFAULT_TEAMS, toFollowed } from "@/config/follow";
import { calendarData } from "@/lib/calendar";
import { emptySnapshot } from "@/lib/snapshot";
import type { Match, Snapshot, TeamRef, Tournament } from "@/lib/types";
import { match, snapshotOf, teamData } from "./helpers";

const NOW = Date.parse("2026-12-17T12:00:00Z") / 1000;
const VIT: TeamRef = { name: "Team Vitality", page: "Team Vitality" };
const NAVI: TeamRef = { name: "Natus Vincere", page: "Natus Vincere" };

const tour = (wiki: Tournament["wiki"], page: string, startDate?: string, endDate?: string, extra: Partial<Tournament> = {}): Tournament => ({
  key: `${wiki}:${page}`,
  wiki,
  page,
  name: page.split("/").join(" "),
  info: {},
  startDate,
  endDate,
  participating: true,
  stages: [],
  fetchedAt: "2026-12-17T10:00:00Z",
  ...extra,
});

function snapshot(): Snapshot {
  const snap = emptySnapshot();
  const add = (t: Tournament) => (snap.tournaments[t.key] = t);
  // Les pages qui couvrent toute une saison CDL : des bandes de décembre à juillet.
  add(tour("callofduty", "Call of Duty League/Season 8", "2026-12-04", "2027-07-19"));
  add(tour("callofduty", "Call of Duty League/Season 8/Regular Season", "2026-12-04", "2027-07-11"));
  add(tour("callofduty", "Call of Duty Challengers/2027", "2026-11-13", "2027-07-11", { participating: false }));
  // Les vraies compétitions de la saison, elles, restent.
  add(tour("callofduty", "Call of Duty League/Season 8/Stage 1/Minor 2", "2027-01-08", "2027-01-10"));
  add(tour("counterstrike", "PGL/2027/Bucharest", "2027-01-17", "2027-01-24"));
  return snap;
}

describe("bandes du calendrier", () => {
  it("n'affiche plus les pages de saison (plus de 45 jours), mais garde les compétitions", () => {
    const pages = calendarData(snapshot(), NOW, "tout").competitions.map((c) => c.page);
    expect(pages).not.toContain("Call of Duty League/Season 8");
    expect(pages).not.toContain("Call of Duty League/Season 8/Regular Season");
    expect(pages).not.toContain("Call of Duty Challengers/2027");
    expect(pages).toContain("Call of Duty League/Season 8/Stage 1/Minor 2");
    expect(pages).toContain("PGL/2027/Bucharest");
  });

  it("une phase lue à part (sous-page aux dates incluses) ne double pas la bande de sa compétition", () => {
    const snap = snapshot();
    const stage3 = tour("counterstrike", "PGL/2026/Singapore/Stage 3", undefined, undefined, {
      stages: [
        {
          title: "Detailed Results",
          anchor: "Detailed_Results",
          blocks: [
            {
              kind: "matchlist",
              list: {
                title: "Round 1",
                matches: [
                  {
                    id: "counterstrike:1796980000:natus-vincere~team-vitality",
                    wiki: "counterstrike",
                    timestamp: Date.parse("2026-12-18T09:30:00Z") / 1000,
                    finished: false,
                    opponents: [VIT, NAVI],
                    scores: [null, null],
                    streams: [],
                    games: [],
                    tournament: { name: "PGL 2026 Singapore Stage 3", page: "PGL/2026/Singapore/Stage 3" },
                  } satisfies Match,
                ],
              },
            },
          ],
        },
      ],
    });
    snap.tournaments[stage3.key] = stage3;
    const parent = tour("counterstrike", "PGL/2026/Singapore", "2026-12-15", "2026-12-21");
    snap.tournaments[parent.key] = parent;
    const pages = calendarData(snap, NOW, "tout").competitions.map((c) => c.page);
    expect(pages).toContain("PGL/2026/Singapore");
    expect(pages).not.toContain("PGL/2026/Singapore/Stage 3");
    // Ses matchs, eux, restent au calendrier.
    expect(calendarData(snap, NOW, "mes").matches.map((m) => m.id)).toContain("counterstrike:1796980000:natus-vincere~team-vitality");
  });
});

describe("streams du calendrier", () => {
  it("mes matchs portent mes chaînes françaises, comme partout : la préférée peut passer en tête", () => {
    const team = toFollowed(DEFAULT_TEAMS[0]);
    const official = [{ platform: "twitch" as const, channel: "officiel", url: "https://www.twitch.tv/officiel" }];
    const mine = { ...match(team.game, team.page, "Karmine Corp", NOW + 3600), streams: official };
    const snap = snapshotOf(DEFAULT_TEAMS, [], { teams: { [team.id]: teamData(DEFAULT_TEAMS[0], { upcoming: [mine] }) } });
    const [m] = calendarData(snap, NOW, "mes").matches;
    expect(m.streams.map((x) => x.channel)).toEqual([...team.streams, "officiel"]);
  });
});
