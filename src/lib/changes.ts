/**
 * Ce qui a changé pour mes équipes, daté, du plus récent au plus ancien : leurs résultats, puis les heures
 * déplacées, les adversaires enfin connus et la vie de l'équipe (qualification, élimination, inscription,
 * effectif). Tout est déjà noté par la synchro : ici, on réunit. Le tri selon la dernière visite se fait
 * dans le navigateur (lib/since.ts).
 */
import { competitionHref, type Oriented, type PastMatch, recentFeed, teamsOf, upcomingFeed } from "./derive";
import { teamNewsText } from "./push/events";
import { expectedLength, moveOf, pairKey } from "./schedule";
import type { ScheduleMove, Snapshot, TeamNews } from "./types";

/** `at` : quand on l'a appris (secondes). */
export type Change = { at: number; key: string } & (
  | { kind: "result"; r: PastMatch }
  | { kind: "moved"; o: Oriented; move: ScheduleMove }
  | { kind: "opponent"; o: Oriented }
  | { kind: "news"; news: TeamNews["kind"]; teamId: string; title: string; body: string; href: string }
);

const MAX_RESULTS = 8;
const MAX_OTHERS = 6;
const seconds = (iso: string) => Date.parse(iso) / 1000;
const newest = (a: Change, b: Change) => b.at - a.at;

export function changesOf(snap: Snapshot, now: number): Change[] {
  // Un résultat compte dès que le match a pu finir après le départ : on n'a pas pu le voir.
  const results = recentFeed(snap)
    .filter((r) => r.timestamp < now)
    .map((r): Change => ({ kind: "result", key: `${r.team.id}-${r.timestamp}`, at: r.timestamp + expectedLength(), r }));

  const others: Change[] = [];
  for (const o of upcomingFeed(snap)) {
    const pair = pairKey(o);
    const move = moveOf(snap, o);
    const drawn = pair ? snap.drawn?.[pair] : undefined;
    if (pair && drawn) others.push({ kind: "opponent", key: `adversaire:${pair}`, at: seconds(drawn.at), o });
    if (pair && move) others.push({ kind: "moved", key: `horaire:${pair}`, at: seconds(move.at), o, move });
  }
  const names = new Map(teamsOf(snap).map((t) => [t.id, t.page]));
  for (const n of snap.teamNews ?? []) {
    const team = names.get(n.teamId);
    if (n.silent || !team) continue;
    const href = n.tournament && n.kind !== "roster" ? competitionHref(n.tournament.wiki, n.tournament.page) : `/equipe/${n.teamId}`;
    others.push({ kind: "news", key: n.key, at: seconds(n.at), news: n.kind, teamId: n.teamId, href, ...teamNewsText(n, team) });
  }
  return [...results.sort(newest).slice(0, MAX_RESULTS), ...others.sort(newest).slice(0, MAX_OTHERS)];
}
