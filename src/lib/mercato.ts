/**
 * Le mercato de chaque jeu (Portal:Transfers de Liquipedia), trié pour la page News : CS en compte
 * des dizaines par jour, surtout d'équipes de troisième division. On marque les mouvements qui
 * touchent mes équipes et ceux des équipes du circuit que le site connaît déjà.
 */
import { isTeam, norm, teamsOf } from "./derive";
import type { GameId, Snapshot, TeamRef, Transfer } from "./types";

export interface MercatoRow extends Transfer {
  wiki: GameId;
  /** Une équipe suivie arrive ou part. */
  mine: boolean;
  /** Une équipe du circuit : classement de saison, compétitions lues, adversaires. */
  notable: boolean;
}

/** Les équipes du circuit d'un jeu, d'après ce que la synchro a déjà lu (pages Liquipedia, normalisées). */
export function circuitTeams(snap: Snapshot, wiki: GameId): Set<string> {
  const out = new Set<string>();
  const add = (t?: TeamRef | null) => {
    const key = norm(t?.page ?? t?.name);
    if (key) out.add(key);
  };
  for (const r of snap.rankings?.[wiki]?.rows ?? []) add(r.team);
  for (const t of Object.values(snap.tournaments)) if (t.wiki === wiki) for (const p of t.participants ?? []) add(p);
  for (const o of Object.values(snap.opponents ?? {})) if (o.wiki === wiki) add({ name: o.name, page: o.page });
  return out;
}

export function mercato(snap: Snapshot, game?: GameId): MercatoRow[] {
  const teams = teamsOf(snap);
  const rows: MercatoRow[] = [];
  for (const [wiki, entry] of Object.entries(snap.transfers ?? {}) as [GameId, { rows: Transfer[] }][]) {
    if (game && wiki !== game) continue;
    const circuit = circuitTeams(snap, wiki);
    const mineOf = (t?: TeamRef) => teams.some((f) => f.game === wiki && isTeam(t, f));
    for (const r of entry.rows) {
      const mine = mineOf(r.from) || mineOf(r.to);
      const notable = mine || [r.from, r.to].some((t) => circuit.has(norm(t?.page ?? t?.name)));
      rows.push({ ...r, wiki, mine, notable });
    }
  }
  return rows.sort((a, b) => b.date.localeCompare(a.date));
}
