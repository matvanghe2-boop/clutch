/** Ajouter des équipes à la liste enregistrée : identifiants uniques, pas de doublon, plafond tenu. */
import { GAMES, MAX_TEAMS, type TeamConfig, type WatchPreset } from "@/config/follow";
import type { GameId } from "./types";

const slug = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

export interface Addition {
  game: GameId;
  page: string;
  watch: WatchPreset;
}

export interface MergeResult {
  list: TeamConfig[];
  added: string[];
  /** Déjà enregistrées. */
  already: string[];
  /** Refusées : la liste est pleine. */
  refused: string[];
}

export function mergeTeams(teams: TeamConfig[], additions: Addition[]): MergeResult {
  const out: MergeResult = { list: [...teams], added: [], already: [], refused: [] };
  for (const { game, page, watch } of additions) {
    if (out.list.some((t) => t.game === game && t.page === page)) {
      if (!out.added.includes(page)) out.already.push(page);
      continue;
    }
    if (out.list.length >= MAX_TEAMS) {
      out.refused.push(page);
      continue;
    }
    const base = slug(`${page}-${GAMES[game].short}`);
    let id = base;
    for (let n = 2; out.list.some((t) => t.id === id); n++) id = `${base}-${n}`;
    out.list.push({ id, game, page, watch });
    out.added.push(page);
  }
  return out;
}
