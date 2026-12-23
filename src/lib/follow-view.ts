/**
 * « Mon suivi » : parmi les équipes enregistrées (communes au site, lues par la synchro), celles que
 * cet appareil veut voir. Le choix est une vue de l'instantané : les pages qui listent des matchs
 * lisent `viewOf(...)`, et n'ont rien d'autre à savoir. Les liens directs (un match, une équipe)
 * et la synchro gardent l'instantané entier.
 *
 * On retient les équipes décochées, pas les cochées : une équipe enregistrée ensuite, depuis
 * n'importe quel appareil, arrive cochée partout.
 */
import { DEFAULT_TEAMS, type TeamConfig, toFollowed } from "@/config/follow";
import { isTeam } from "./derive";
import { tournamentMatches } from "./tournament";
import type { GameId, Snapshot, Tournament } from "./types";

/** Les équipes décochées sur cet appareil. */
export const OFF_COOKIE = "clutch_suivi";
/** Ses groupes d'équipes. */
export const GROUPS_COOKIE = "clutch_groupes";

const ID = /^[a-z0-9-]{1,80}$/;

/** Des identifiants d'équipe séparés par des points : compact, et rien à échapper dans un cookie ou une adresse. */
export const parseIds = (raw: string | null | undefined) => [...new Set((raw ?? "").split(".").filter((s) => ID.test(s)))];
export const formatIds = (ids: string[]) => parseIds(ids.join(".")).join(".");

/** Les équipes cochées. Jamais aucune : tout décocher (ou perdre la dernière cochée) revient à tout suivre. */
export function selected<T extends { id: string }>(teams: T[], off: Iterable<string>): T[] {
  const out = new Set(off);
  const on = teams.filter((t) => !out.has(t.id));
  return on.length ? on : teams;
}

/** Les équipes à décocher pour ne garder que celles-ci. */
export const offFor = (teams: { id: string }[], on: string[]) => teams.map((t) => t.id).filter((id) => !on.includes(id));

export interface TeamGroup {
  name: string;
  ids: string[];
}

export const MAX_GROUPS = 6;
export const GROUP_NAME_MAX = 24;
/** Un nom sans les séparateurs du cookie. */
export const groupName = (s: string) => s.replace(/[~|\p{Cc}]/gu, " ").replace(/\s+/g, " ").trim().slice(0, GROUP_NAME_MAX).trim();

/** « Soirée CS2|vitality-cs2.fnatic-cs2~Gentle Mates|m8-rl » */
export function parseGroups(raw: string | null | undefined): TeamGroup[] {
  const out: TeamGroup[] = [];
  for (const part of (raw ?? "").split("~")) {
    const [name, ids] = [groupName(part.split("|")[0] ?? ""), parseIds(part.split("|")[1])];
    if (name && ids.length && !out.some((g) => g.name === name)) out.push({ name, ids });
  }
  return out.slice(0, MAX_GROUPS);
}
export const formatGroups = (groups: TeamGroup[]) => groups.map((g) => `${groupName(g.name)}|${formatIds(g.ids)}`).join("~");

/** Les équipes d'un groupe qui existent encore. */
export const membersOf = (group: TeamGroup, teams: { id: string }[]) => group.ids.filter((id) => teams.some((t) => t.id === id));

/** Le groupe actif : celui dont les équipes sont exactement celles cochées. */
export function activeGroup(groups: TeamGroup[], teams: { id: string }[], off: Iterable<string>): TeamGroup | undefined {
  const on = selected(teams, off);
  return groups.find((g) => {
    const members = membersOf(g, teams);
    return members.length === on.length && on.every((t) => members.includes(t.id));
  });
}

/** L'équipe joue cette compétition : inscrite, dans un match, une poule, ou annoncée par sa propre page. */
function plays(snap: Snapshot, t: Tournament, cfg: TeamConfig): boolean {
  if (cfg.game !== t.wiki) return false;
  const team = toFollowed(cfg);
  const data = snap.teams[cfg.id];
  return (
    (t.participants ?? []).some((p) => isTeam(p, team)) ||
    tournamentMatches(t).some((m) => m.opponents.some((o) => isTeam(o, team))) ||
    t.stages.some((s) => s.blocks.some((b) => b.kind === "group" && b.table.rows.some((r) => isTeam(r.team, team)))) ||
    (data?.upcoming ?? []).some((m) => m.tournament?.page === t.page) ||
    (data?.recent ?? []).some((r) => r.tournament.page === t.page) ||
    (snap.tickers?.[t.wiki]?.matches ?? []).some((m) => m.tournament?.page === t.page && m.opponents.some((o) => isTeam(o, team))) ||
    (t.subpages ?? []).some((p) => snap.tournaments[`${t.wiki}:${p}`] && plays(snap, { ...snap.tournaments[`${t.wiki}:${p}`], subpages: undefined }, cfg))
  );
}

/**
 * L'instantané vu par cet appareil. La liste enregistrée (`registered`) peut devancer l'instantané d'une synchro :
 * si seules des équipes toutes neuves sont cochées, la vue est vide, elle ne remontre pas toutes les autres.
 */
export function viewOf(snap: Snapshot, off: Iterable<string>, registered: { id: string }[] = snap.followed ?? DEFAULT_TEAMS): Snapshot {
  return only(snap, selected(registered, off).map((t) => t.id));
}

/**
 * L'instantané réduit à ces équipes. Si elles y sont toutes, c'est l'instantané lui-même. Sinon une
 * copie de surface : l'original est partagé par toutes les pages de l'instance, on n'y touche pas.
 */
export function only(snap: Snapshot, ids: string[]): Snapshot {
  const all = snap.followed ?? DEFAULT_TEAMS;
  const on = all.filter((t) => ids.includes(t.id));
  if (on.length === all.length) return snap;
  const out = all.filter((t) => !on.includes(t));
  const games = new Set(on.map((t) => t.game));
  const byGame = <T,>(store: Partial<Record<GameId, T>> | undefined) =>
    store && (Object.fromEntries(Object.entries(store).filter(([g]) => games.has(g as GameId))) as Partial<Record<GameId, T>>);
  const tournaments = Object.fromEntries(
    Object.entries(snap.tournaments)
      .filter(([, t]) => games.has(t.wiki))
      .map(([key, t]) => {
        if (t.participating === false || on.some((c) => plays(snap, t, c)) || !out.some((c) => plays(snap, t, c))) return [key, t];
        // Seule une équipe décochée la joue : pour cet appareil, c'est une compétition du circuit comme une autre.
        return [key, { ...t, participating: false }];
      }),
  );
  return {
    ...snap,
    followed: on,
    tournaments,
    portals: byGame(snap.portals),
    tickers: byGame(snap.tickers),
    transfers: byGame(snap.transfers),
    news: byGame(snap.news),
    listings: snap.listings && Object.fromEntries(Object.entries(snap.listings).filter(([key]) => games.has(key.split(":")[0] as GameId))),
  };
}
