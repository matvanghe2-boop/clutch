/**
 * La vie de mes équipes : un effectif qui change, une inscription, une qualification, une
 * élimination. La synchro compare l'instantané avant et après chaque lecture et note chaque fait
 * une seule fois (`snapshot.teamNews`) ; les notifications en partent (push/events.ts).
 *
 * Deux garde-fous contre les fausses alertes :
 *   - Liquipedia colore les places qualificatives d'une poule avant même qu'elle commence : un
 *     statut ne compte qu'une fois la poule jouée (ou trois victoires ou défaites en ronde suisse) ;
 *   - ce qu'on apprend en découvrant une équipe, ou avec deux jours de retard, est noté en silence.
 */
import type { FollowedTeam } from "../config/follow";
import { isTeam, teamsOf } from "./derive";
import { tournamentMatches } from "./tournament";
import type { BracketNode, Match, RosterEntry, Snapshot, Stage, StandingRow, TeamNews, Tournament } from "./types";

const DAY_S = 86400;
/** Les inscriptions connues dans la journée qui suit l'ajout d'une équipe ne sont pas des nouvelles. */
const DISCOVERY_S = DAY_S;
/** Ses compétitions déjà commencées sont lues dans les deux heures. */
const FIRST_READS_S = 2 * 3600;
/** Une qualification apprise plus tard que ça après le dernier match n'est plus une nouvelle. */
const STALE_S = 2 * DAY_S;
/** Un fait oublié avant ça pourrait être noté deux fois. */
const KEEP_S = 60 * DAY_S;

/** Le même joueur : même page, ou même pseudo (sa page peut être créée ou renommée entre deux lectures). */
const samePlayer = (a: RosterEntry, b: RosterEntry) =>
  a.id.toLowerCase() === b.id.toLowerCase() || Boolean(a.page && a.page.toLowerCase() === b.page?.toLowerCase());

/** L'effectif de chaque équipe suivie avant une lecture. */
export function rostersOf(snap: Snapshot): Map<string, RosterEntry[]> {
  return new Map(teamsOf(snap).map((t) => [t.id, snap.teams[t.id]?.roster ?? []]));
}

type Fact = Omit<TeamNews, "at" | "silent"> & { /** Dernier match qui l'établit (secondes). */ asOf?: number };

/** Les arrivées et départs entre deux lectures. Un effectif vide est une page illisible, pas un départ général. */
function rosterFact(team: FollowedTeam, before: RosterEntry[], after: RosterEntry[], day: string): Fact | undefined {
  if (!before.length || !after.length) return undefined;
  const joined = after.filter((p) => !before.some((b) => samePlayer(b, p))).map((p) => p.id);
  const left = before.filter((p) => !after.some((a) => samePlayer(a, p))).map((p) => p.id);
  if (!joined.length && !left.length) return undefined;
  return { key: `effectif:${team.id}:${day}:+${joined.join(",")}:-${left.join(",")}`, teamId: team.id, kind: "roster", joined, left };
}

const inMatch = (m: Match | null | undefined, team: FollowedTeam) => Boolean(m?.opponents.some((o) => isTeam(o, team)));
const lostBy = (m: Match, team: FollowedTeam) => m.finished && m.winner !== undefined && !isTeam(m.opponents[m.winner - 1], team);

function stageMatches(stage: Stage): Match[] {
  const out: Match[] = [];
  const walk = (n: BracketNode) => {
    if (n.match) out.push(n.match);
    n.children.forEach(walk);
  };
  for (const b of stage.blocks) {
    if (b.kind === "matchlist") out.push(...b.list.matches);
    if (b.kind === "bracket") b.bracket.sections.forEach((s) => s.roots.forEach(walk));
  }
  return out;
}

/** Le verdict d'une ligne de classement, une fois la place acquise. */
function verdictOf(row: StandingRow, matches: Match[]): Fate["kind"] | undefined {
  const [up, down] = [row.status === "up" || row.status === "stayup", row.status === "down" || row.status === "staydown"];
  // Ronde suisse : trois victoires ou trois défaites suffisent, avant la fin de la phase et quelle que soit la
  // couleur (Liquipedia laisse en « stay » les qualifiés à 3-2 du PGL Masters 2026).
  const count = (r: "win" | "loss") => (row.rounds ?? []).filter((x) => x.result === r).length;
  if (count("win") >= 3 && !down) return "qualified";
  if (count("loss") >= 3 && !up) return "eliminated";
  if (!matches.every((m) => m.finished)) return undefined;
  return up ? "qualified" : down ? "eliminated" : undefined;
}

type Fate = { kind: "qualified" | "eliminated"; asOf: number; round?: string };

/** Le sort d'une équipe au terme d'une phase, quand il ne fait plus de doute. */
export function fateIn(stage: Stage, team: FollowedTeam): Fate | undefined {
  const matches = stageMatches(stage);
  const mine = matches.filter((m) => inMatch(m, team) && m.finished && m.timestamp !== undefined).sort((a, b) => a.timestamp! - b.timestamp!);
  const last = mine.at(-1);
  if (!last) return undefined;
  const asOf = last.timestamp!;

  for (const b of stage.blocks) {
    if (b.kind === "group") {
      const row = b.table.rows.find((r) => isTeam(r.team, team));
      const kind = row && verdictOf(row, matches);
      if (kind) return { kind, asOf };
    }
    if (b.kind === "bracket") {
      const qualified = (n: BracketNode): boolean => Boolean(n.qualified?.some((q) => isTeam(q, team))) || n.children.some(qualified);
      if (b.bracket.sections.some((s) => s.roots.some(qualified))) return { kind: "qualified", asOf };
    }
  }

  // Une défaite élimine, sauf si l'arbre lui laisse une seconde chance (haut de tableau) ou s'il reste un match.
  if (!lostBy(last, team) || matches.some((m) => !m.finished && inMatch(m, team))) return undefined;
  const headers = stage.blocks.flatMap((b) => (b.kind === "bracket" ? b.bracket.sections.flatMap((s) => s.headers) : []));
  if (!headers.length) return undefined;
  const secondChance = headers.some((h) => /upper|lower|middle|winners?|losers?/i.test(h));
  if (secondChance && !/lower|losers?|grand final/i.test(last.round ?? "")) return undefined;
  if (/semi/i.test(last.round ?? "") && headers.some((h) => /third|3rd/i.test(h))) return undefined;
  return { kind: "eliminated", asOf, round: last.round };
}

/** La compétition mère d'une phase tenue sur sa propre page (« …/Stage 3 »), sinon la compétition elle-même. */
function rootOf(snap: Snapshot, t: Tournament): Tournament {
  return Object.values(snap.tournaments).find((p) => p !== t && p.wiki === t.wiki && p.subpages?.includes(t.page)) ?? t;
}

/** Ce que l'instantané permet d'affirmer aujourd'hui sur le parcours de mes équipes. */
function currentFacts(snap: Snapshot, today: string): Fact[] {
  const out: Fact[] = [];
  const all = Object.values(snap.tournaments).filter((t) => t.participating !== false);
  for (const team of teamsOf(snap)) {
    for (const t of all) {
      if (t.wiki !== team.game) continue;
      const root = rootOf(snap, t);
      const tournament = { wiki: root.wiki, page: root.page, name: root.name };

      if (root === t && (t.startDate ?? "") >= today && (t.participants ?? []).some((p) => isTeam(p, team)))
        out.push({ key: `inscription:${team.id}:${t.key}`, teamId: team.id, kind: "registered", tournament });

      const fates = t.stages.map((stage) => ({ stage, fate: fateIn(stage, team) }));
      fates.forEach(({ stage, fate }, i) => {
        if (!fate) return;
        // Éliminée d'une phase, mais un match l'attend ailleurs dans la compétition (barrage, repêchage).
        const family = all.filter((x) => x.wiki === root.wiki && rootOf(snap, x) === root);
        const plays = family.flatMap(tournamentMatches).filter((m) => inMatch(m, team));
        if (fate.kind === "eliminated") {
          if (i < fates.length - 1 && fates.slice(i + 1).some((f) => f.fate)) return;
          if (plays.some((m) => !m.finished || (m.timestamp ?? 0) > fate.asOf)) return;
          out.push({ key: `elimination:${team.id}:${root.key}`, teamId: team.id, kind: "eliminated", tournament, stage: fate.round ?? stage.title, asOf: fate.asOf });
        } else {
          out.push({ key: `qualification:${team.id}:${t.key}:${stage.anchor}`, teamId: team.id, kind: "qualified", tournament, stage: root === t ? stage.title : t.page.split("/").at(-1), asOf: fate.asOf });
        }
      });
    }
  }
  return out;
}

/** Note dans l'instantané ce qui est nouveau depuis la lecture précédente. */
export function recordTeamNews(snap: Snapshot, before: Map<string, RosterEntry[]>, now = Date.now()): void {
  const teams = teamsOf(snap);
  const iso = new Date(now).toISOString();
  const today = iso.slice(0, 10);
  const since = Object.fromEntries(teams.map((t) => [t.id, snap.teamNewsSince?.[t.id] ?? iso]));
  snap.teamNewsSince = since;

  const facts: Fact[] = currentFacts(snap, today);
  for (const team of teams) {
    const f = rosterFact(team, before.get(team.id) ?? [], snap.teams[team.id]?.roster ?? [], today);
    if (f) facts.push(f);
  }
  const keys = new Set(facts.map((f) => f.key));
  const ids = new Set(teams.map((t) => t.id));
  const kept = (snap.teamNews ?? []).filter((n) => ids.has(n.teamId) && (keys.has(n.key) || now - Date.parse(n.at) < KEEP_S * 1000));
  const known = new Set(kept.map((n) => n.key));
  for (const { asOf, ...fact } of facts) {
    if (known.has(fact.key)) continue;
    known.add(fact.key);
    const age = (now - Date.parse(since[fact.teamId])) / 1000;
    const silent =
      fact.kind === "registered" ? age < DISCOVERY_S : fact.kind === "roster" ? false : age < FIRST_READS_S || now / 1000 - (asOf ?? 0) > STALE_S;
    kept.push({ ...fact, at: iso, ...(silent ? { silent } : {}) });
  }
  if (kept.length) snap.teamNews = kept;
  else delete snap.teamNews;
}
