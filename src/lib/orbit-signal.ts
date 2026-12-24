/**
 * Ce que Clutch dit au réseau Orbit : une ligne pour sa carte sur le hub (lue par /api/orbit)
 * et l'humeur du pingouin dans la barre du site.
 */
import { type Oriented, recentFeed, statusOf, upcomingFeed } from "./derive";
import { dayLabel } from "./format";
import type { Snapshot } from "./types";

/** Le contrat est écrit côté hub (Orbit, lib/vivant.ts) : 90 signes au plus. */
export interface OrbitSignal {
  texte: string;
  ton: "match" | "direct" | "fete";
  /** L'heure du match : le hub l'écrit à l'heure du visiteur. */
  date?: string;
}

/** Une victoire se fête une journée. */
const PARTY_S = 24 * 3600;
const MAX = 90;

const nameOf = (t: { name: string; short?: string } | null | undefined) => t?.short ?? t?.name;

export const hasFreshWin = (snap: Snapshot, now: number) =>
  recentFeed(snap).some((r) => r.result === "win" && now >= r.timestamp && now - r.timestamp < PARTY_S);

/** D'abord ce qui se joue, puis le prochain match, puis la dernière victoire. */
export function orbitSignal(snap: Snapshot, now: number): OrbitSignal | null {
  const feed = upcomingFeed(snap).filter((o) => o.them && statusOf(o.match, now) !== "stale");
  const live = feed.find((o) => statusOf(o.match, now) === "live");
  if (live) return { ton: "direct", texte: `${nameOf(live.us)} ${live.usScore ?? 0} – ${live.themScore ?? 0} ${nameOf(live.them)}`.slice(0, MAX) };

  const next = feed.find((o): o is Oriented => o.match.timestamp !== undefined);
  if (next) {
    const texte = `${nameOf(next.us)} contre ${nameOf(next.them)}`;
    const ts = next.match.timestamp!;
    return next.match.timeTbd
      ? { ton: "match", texte: `${texte}, ${dayLabel(ts, now).toLowerCase()}`.slice(0, MAX) }
      : { ton: "match", texte: texte.slice(0, MAX), date: new Date(ts * 1000).toISOString() };
  }

  const win = recentFeed(snap).find((r) => r.result === "win" && now - r.timestamp < PARTY_S);
  return win ? { ton: "fete", texte: `Victoire de ${win.team.page} contre ${nameOf(win.opponent) ?? "?"}`.slice(0, MAX) } : null;
}
