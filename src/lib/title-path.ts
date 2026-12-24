/**
 * « Le chemin vers le titre » : les matchs qui séparent encore une équipe de la finale, et qui peut l'y attendre.
 * Tout se lit dans le tableau de Liquipedia : ni simulation, ni probabilité.
 */
import type { FollowedTeam } from "../config/follow";
import { bracketLayout } from "./bracket";
import { isTeam, sameTeam } from "./derive";
import { fateIn } from "./team-news";
import { tournamentMatches } from "./tournament";
import type { Bracket, BracketNode, Match, Stage, TeamRef, Tournament } from "./types";

/** La route qui reste dans un arbre : le match où l'équipe en est (`current`), puis chaque match jusqu'à sa racine. */
export interface Route {
  current: BracketNode | null;
  ahead: Set<BracketNode>;
}

export const NO_ROUTE: Route = { current: null, ahead: new Set() };

export function winnerOf(m: Match | null): TeamRef | null {
  return m?.winner ? m.opponents[m.winner - 1] : null;
}

/** La route de l'équipe dans cet arbre, du prochain match à la racine. Vide si elle y est éliminée ou n'y joue pas. */
export function routeOf(root: BracketNode, team: FollowedTeam): Route {
  let best: { node: BracketNode; trail: BracketNode[] } | null = null;
  const walk = (node: BracketNode, trail: BracketNode[]) => {
    // Le plus haut match où elle apparaît : c'est là qu'elle en est.
    if (node.match?.opponents.some((o) => isTeam(o, team)) && (!best || trail.length < best.trail.length)) best = { node, trail };
    for (const c of node.children) walk(c, [node, ...trail]);
  };
  walk(root, []);
  const found = best as { node: BracketNode; trail: BracketNode[] } | null;
  if (!found) return NO_ROUTE;
  const w = winnerOf(found.node.match);
  if (w && !isTeam(w, team)) return NO_ROUTE;
  return { current: found.node, ahead: new Set(found.trail) };
}

export interface PathStep {
  /** Le tour, dans les mots de Liquipedia (« Upper Bracket Final »). */
  round: string;
  match: Match | null;
  /** L'adversaire, ou ceux qui peuvent encore l'être ; vide quand le tableau n'en dit rien. */
  opponents: TeamRef[];
  /** L'adversaire est désigné. */
  known: boolean;
  /** D'où viendra l'adversaire, quand aucun nom n'est encore possible. */
  note?: string;
}

export interface TitlePath {
  /** Les matchs à jouer, la finale en dernier. */
  steps: PathStep[];
  /** Pas encore dans le tableau final : ce qu'il reste à jouer avant, et combien de matchs il demandera (finale exclue). */
  before?: { stage?: string; next?: Match; left: number; rounds: [number, number] };
}

const FINAL = /grand final|^finals?$/i;
const SMALL_FINAL = /third|3rd|bronze|consolation/i;
const LOWER = /lower|losers?/i;

/** L'arbre de la finale et, en double élimination, celui du bas du tableau, que Liquipedia range à part. */
function treesOf(bracket: Bracket): { final: BracketNode; lower?: BracketNode } | undefined {
  // Une colonne « Qualified » : le tableau désigne des qualifiés, pas un vainqueur.
  if (bracket.sections.some((s) => bracketLayout(s).trailing)) return undefined;
  const roots = bracket.sections.flatMap((s) => s.roots).filter((r) => !SMALL_FINAL.test(r.match?.round ?? ""));
  const final = roots.find((r) => FINAL.test(r.match?.round ?? "")) ?? (roots.length === 1 ? roots[0] : undefined);
  return final && { final, lower: roots.find((r) => r !== final && LOWER.test(r.match?.round ?? "")) };
}

const inNode = (n: BracketNode, team: FollowedTeam): boolean => Boolean(n.match?.opponents.some((o) => isTeam(o, team))) || n.children.some((c) => inNode(c, team));

/** Les équipes qui peuvent encore sortir gagnantes de ce sous-arbre. */
function contenders(n: BracketNode, team: FollowedTeam): TeamRef[] {
  const w = winnerOf(n.match);
  if (w) return isTeam(w, team) ? [] : [w];
  const named = n.match?.opponents.filter((o): o is TeamRef => o !== null) ?? [];
  const all = named.length === 2 ? named : [...named, ...n.children.flatMap((c) => contenders(c, team))];
  return all.filter((o, i) => !isTeam(o, team) && all.findIndex((x) => sameTeam(x, o)) === i);
}

/** Un match du chemin, où l'équipe arrive en venant de `from`. */
function stepOf(node: BracketNode, from: BracketNode | null, team: FollowedTeam): PathStep {
  const m = node.match;
  const them = m?.opponents.find((o) => o && !isTeam(o, team));
  const opponents = them ? [them] : node.children.filter((c) => c !== from).flatMap((c) => contenders(c, team));
  return { round: m?.round ?? "Match suivant", match: m, opponents, known: Boolean(them) };
}

const plays = (t: Tournament, team: FollowedTeam) =>
  (t.participants ?? []).some((p) => isTeam(p, team)) ||
  tournamentMatches(t).some((m) => m.opponents.some((o) => isTeam(o, team))) ||
  t.stages.some((s) => s.blocks.some((b) => b.kind === "group" && b.table.rows.some((r) => isTeam(r.team, team))));

/** Le chemin d'une équipe jusqu'à la finale. Rien si elle n'y joue pas, si elle est éliminée ou si tout est joué. */
export function titlePath(t: Tournament, team: FollowedTeam): TitlePath | null {
  if (t.participating === false || !plays(t, team)) return null;
  let trees: ReturnType<typeof treesOf>;
  let index = t.stages.length;
  while (!trees && index-- > 0) for (const b of t.stages[index].blocks) if (b.kind === "bracket") trees ??= treesOf(b.bracket);
  if (!trees || winnerOf(trees.final.match)) return null;
  const { final, lower } = trees;

  const [up, down] = [routeOf(final, team), lower ? routeOf(lower, team) : NO_ROUTE];
  const route = up.current ? up : down;
  if (route.current) {
    const { current } = route;
    const nodes = [...(winnerOf(current.match) ? [] : [current]), ...route.ahead];
    const steps = nodes.map((n, i) => stepOf(n, i ? nodes[i - 1] : current === n ? null : current, team));
    // Le vainqueur du bas du tableau retrouve celui du haut en grande finale.
    if (route === down) steps.push(stepOf(final, null, team));
    else if (lower && !steps.at(-1)!.opponents.length) steps.at(-1)!.note = "Contre le vainqueur du bas du tableau";
    return { steps };
  }
  if (inNode(final, team) || (lower && inNode(lower, team))) return null;
  return beforeBracket(t.stages.slice(0, index), final, team);
}

/** L'équipe n'est pas encore dans le tableau final : une phase à finir d'abord, ou une place à recevoir. */
function beforeBracket(stages: Stage[], final: BracketNode, team: FollowedTeam): TitlePath | null {
  const fates = stages.map((s) => fateIn(s, team));
  if (fates.findLast(Boolean)?.kind === "eliminated") return null;

  // Les entrées du tableau : là où une place ne vient d'aucun match précédent. La plus lointaine donne le chemin entier.
  const entries: BracketNode[][] = [];
  const walk = (n: BracketNode, trail: BracketNode[]) => {
    if (n.children.length < 2 && (n !== final || !n.children.length)) entries.push([n, ...trail]);
    for (const c of n.children) walk(c, [n, ...trail]);
  };
  walk(final, []);
  // Toutes les places sont prises, et pas par elle.
  if (entries.every(([n]) => n.match?.opponents.every(Boolean))) return null;
  const lengths = entries.map((e) => e.length - 1);
  const longest = entries.find((e) => e.length - 1 === Math.max(...lengths))!;

  const open = stages.map((s, i) => ({ s, mine: fates[i] ? [] : tournamentMatches({ stages: [s] }).filter((m) => m.opponents.some((o) => isTeam(o, team))) }));
  const current = open.find(({ mine }) => mine.length);
  const todo = (current?.mine ?? []).filter((m) => !m.finished).sort((a, b) => (a.timestamp ?? Infinity) - (b.timestamp ?? Infinity));
  return {
    steps: longest.map((n) => ({ round: n.match?.round ?? "Match suivant", match: n.match, opponents: [], known: false })),
    before: { stage: current?.s.title, next: todo[0], left: todo.length, rounds: [Math.min(...lengths), Math.max(...lengths)] },
  };
}

const matches = (n: number) => `${n} match${n > 1 ? "s" : ""}`;
/** Au-delà, la liste ne dit plus rien. */
const NAMED_MAX = 4;

/** Un tour de Liquipedia, en français : « Upper Bracket Semifinals » devient « Demi-finale (haut) ». */
export function roundFr(round: string): string {
  const upper = /^(upper|winners?'?)\b/i.test(round);
  const lower = /^(lower|losers?'?)\b/i.test(round);
  const side = upper ? " (haut)" : lower ? " (bas)" : "";
  const name = round.replace(/^(upper|lower|winners?'?|losers?'?)\s*(bracket)?\s*/i, "");
  if (/^grand finals?$/i.test(name)) return "Grande finale";
  if (/^finals?$/i.test(name)) return upper ? "Finale du haut" : lower ? "Finale du bas" : "Finale";
  if (/^semi-?finals?$/i.test(name)) return `Demi-finale${side}`;
  if (/^quarter-?finals?$/i.test(name)) return `Quart de finale${side}`;
  if (/^round of 16$/i.test(name)) return `Huitième de finale${side}`;
  if (/^round of 32$/i.test(name)) return `Seizième de finale${side}`;
  const n = name.match(/^round (\d+)$/i)?.[1];
  return n ? `Tour ${n}${side}` : round;
}

/** Espaces insécables : au téléphone, un guillemet ne reste pas seul en bout de ligne. */
const quoted = (name: string) => `«\u00a0${name}\u00a0»`;

/** Le chemin en deux phrases : ce qu'il reste à jouer, puis le prochain adversaire ou la suite. */
export function pathText({ steps, before }: TitlePath): { left: string; next: string } {
  const [min, max] = before?.rounds ?? [steps.length - 1, steps.length - 1];
  const range = min === max ? matches(max) : `${min} ou ${matches(max)}`;
  const left = max ? `Encore ${range} avant la finale` : "Plus que la finale";
  if (before) {
    const then = max ? `${range} avant la finale` : "la finale";
    // La phase en cours d'abord : annoncer « 1 match avant la finale » à qui en a encore cinq à jouer tromperait.
    if (before.stage && before.left) return { left: `Encore ${matches(before.left)} dans ${quoted(before.stage)}`, next: `Puis ${then}, en cas de qualification` };
    return { left: max ? then : "Directement la finale", next: before.stage ? `Une fois ${quoted(before.stage)} terminé` : "Une fois sa place connue dans le tableau" };
  }
  const first = steps[0];
  if (first.known) return { left, next: `Prochain adversaire : ${first.opponents[0].name}` };
  const maybe = first.opponents.map((o) => o.name);
  if (!maybe.length || maybe.length > NAMED_MAX) return { left, next: maybe.length ? `${maybe.length} adversaires possibles au prochain match` : "Prochain adversaire à déterminer" };
  return { left, next: `Prochain adversaire possible : ${maybe.length > 1 ? `${maybe.slice(0, -1).join(", ")} ou ${maybe.at(-1)}` : maybe[0]}` };
}
