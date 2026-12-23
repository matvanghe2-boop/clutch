import fs from "node:fs";
import path from "node:path";
import type { GameId } from "../types";

/**
 * Seul point de contact avec Liquipedia. Les conditions d'utilisation de l'API
 * (liquipedia.net/api-terms-of-use) imposent :
 *   - un User-Agent qui nomme le projet et donne un contact ;
 *   - au plus 1 requête toutes les 2 s, et 1 `action=parse` toutes les 30 s ;
 *   - la prise en charge de gzip, et un cache aussi long que possible.
 * L'horodatage du dernier appel est gardé sur disque : relancer le processus
 * ne permet pas de dépasser le rythme.
 */

const GAP_ANY = 2_100;
const GAP_PARSE = 31_000;
/** Une réponse qui traîne au-delà est abandonnée : la passe continue avec la page suivante. */
const TIMEOUT = 30_000;
const request = (url: URL) =>
  fetch(url, { headers: { "User-Agent": userAgent(), "Accept-Encoding": "gzip" }, signal: AbortSignal.timeout(TIMEOUT) });
// Sur Vercel, seul /tmp est inscriptible ; une instance n'y garde son état que le temps de sa vie.
const STATE_FILE = process.env.VERCEL
  ? "/tmp/clutch-ratelimit.json"
  : path.join(process.cwd(), "data", ".ratelimit.json");

function userAgent(): string {
  const contact = process.env.LIQUIPEDIA_CONTACT || "https://github.com/matvanghe2-boop";
  return `Clutch/0.1 (tableau de bord esport personnel; ${contact})`;
}

export class LiquipediaError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

interface RateState {
  last: number;
  lastParse: number;
}

function readState(): RateState {
  try {
    return JSON.parse(fs.readFileSync(STATE_FILE, "utf8")) as RateState;
  } catch {
    return { last: 0, lastParse: 0 };
  }
}

function writeState(state: RateState) {
  fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true });
  fs.writeFileSync(STATE_FILE, JSON.stringify(state));
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Une seule requête à la fois, et jamais plus vite que le rythme permis. */
let queue: Promise<unknown> = Promise.resolve();

function scheduled<T>(isParse: boolean, run: () => Promise<T>, onWait?: (ms: number) => void): Promise<T> {
  const next = queue.then(async () => {
    const state = readState();
    const at = Math.max(state.last + GAP_ANY, isParse ? state.lastParse + GAP_PARSE : 0);
    const wait = at - Date.now();
    if (wait > 0) {
      onWait?.(wait);
      await sleep(wait);
    }
    const now = Date.now();
    writeState({ last: now, lastParse: isParse ? now : state.lastParse });
    return run();
  });
  queue = next.catch(() => undefined);
  return next;
}

/**
 * Le wikitexte brut d'une page, sans rendu : une requête légère, soumise au
 * seul écart général de 2 s. Sert aux listes tenues à la main, comme
 * Liquipedia:Tournaments.
 */
export function queryWikitext(wiki: GameId, title: string, onWait?: (ms: number) => void): Promise<string> {
  const url = new URL(`https://liquipedia.net/${wiki}/api.php`);
  url.search = new URLSearchParams({
    action: "query",
    titles: title,
    prop: "revisions",
    rvprop: "content",
    rvslots: "main",
    format: "json",
    formatversion: "2",
  }).toString();

  return scheduled(
    false,
    async () => {
      const res = await request(url);
      if (!res.ok) throw new LiquipediaError(`http-${res.status}`, `HTTP ${res.status} sur ${wiki}:${title}`);
      const json = (await res.json()) as {
        query?: { pages?: { missing?: boolean; revisions?: { slots: { main: { content: string } } }[] }[] };
      };
      const page = json.query?.pages?.[0];
      if (!page || page.missing) throw new LiquipediaError("missingtitle", `Page absente : ${wiki}:${title}`);
      return page.revisions?.[0]?.slots.main.content ?? "";
    },
    onWait,
  );
}

export async function apiQuery(wiki: GameId, params: Record<string, string>, onWait?: (ms: number) => void): Promise<unknown> {
  const url = new URL(`https://liquipedia.net/${wiki}/api.php`);
  url.search = new URLSearchParams({ action: "query", format: "json", formatversion: "2", ...params }).toString();
  return scheduled(
    false,
    async () => {
      const res = await request(url);
      if (!res.ok) throw new LiquipediaError(`http-${res.status}`, `HTTP ${res.status} sur ${wiki} (query)`);
      return res.json();
    },
    onWait,
  );
}

/** Liquipedia Commons, où vivent les images (photos de joueurs) : même rythme que le reste de l'API. */
export async function commonsQuery(params: Record<string, string>, onWait?: (ms: number) => void): Promise<unknown> {
  const url = new URL("https://liquipedia.net/commons/api.php");
  url.search = new URLSearchParams({ action: "query", format: "json", formatversion: "2", ...params }).toString();
  return scheduled(
    false,
    async () => {
      const res = await request(url);
      if (!res.ok) throw new LiquipediaError(`http-${res.status}`, `HTTP ${res.status} sur commons (query)`);
      return res.json();
    },
    onWait,
  );
}

/** Titres des pages qui commencent par `prefix` (requête légère). */
export async function listPages(wiki: GameId, prefix: string, descending = false, onWait?: (ms: number) => void): Promise<string[]> {
  const json = (await apiQuery(
    wiki,
    { list: "allpages", apprefix: prefix, aplimit: "500", apnamespace: "0", ...(descending ? { apdir: "descending" } : {}) },
    onWait,
  )) as { query?: { allpages?: { title: string }[] } };
  return (json.query?.allpages ?? []).map((p) => p.title);
}

/**
 * Le début du wikitexte (section 0, où vit l'infobox) de plusieurs pages en une
 * requête légère : de quoi lire nom et dates de dizaines de compétitions sans
 * les rendre une à une (une page rendue toutes les 30 s).
 */
export async function leadSections(wiki: GameId, titles: string[], onWait?: (ms: number) => void): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (let i = 0; i < titles.length; i += 50) {
    const json = (await apiQuery(
      wiki,
      { titles: titles.slice(i, i + 50).join("|"), prop: "revisions", rvprop: "content", rvslots: "main", rvsection: "0" },
      onWait,
    )) as { query?: { pages?: { title: string; revisions?: { slots: { main: { content: string } } }[] }[] } };
    for (const p of json.query?.pages ?? []) out.set(p.title, p.revisions?.[0]?.slots.main.content ?? "");
  }
  return out;
}

/** La page existe-t-elle ? Renvoie son titre exact (redirections suivies), ou rien. */
export async function pageExists(wiki: GameId, title: string, onWait?: (ms: number) => void): Promise<string | undefined> {
  const json = (await apiQuery(wiki, { titles: title, redirects: "1" }, onWait)) as {
    query?: { pages?: { title: string; missing?: boolean }[] };
  };
  const page = json.query?.pages?.[0];
  return page && !page.missing ? page.title : undefined;
}

type TitleMove = { from: string; to: string };
interface TitlesAnswer {
  query?: {
    normalized?: TitleMove[];
    redirects?: TitleMove[];
    pages?: { title: string; missing?: boolean; invalid?: boolean; index?: number; categories?: { title: string }[] }[];
  };
}

/** Relie chaque titre demandé à la page qui lui répond (orthographe normalisée, redirections suivies). */
export function resolvedTitles(titles: string[], json: unknown): Map<string, string> {
  const q = (json as TitlesAnswer).query;
  const exists = new Set((q?.pages ?? []).filter((p) => !p.missing && !p.invalid).map((p) => p.title));
  const moves = new Map([...(q?.normalized ?? []), ...(q?.redirects ?? [])].map((m) => [m.from, m.to]));
  const out = new Map<string, string>();
  for (const title of titles) {
    let page = title;
    // Un titre peut être normalisé, puis redirigé, puis redirigé encore : quatre pas suffisent, et bornent une boucle.
    for (let i = 0; i < 4 && moves.has(page); i++) page = moves.get(page)!;
    if (exists.has(page)) out.set(title, page);
  }
  return out;
}

/** Les titres exacts de plusieurs pages, en une requête légère. Une page absente manque à la réponse. */
export async function resolvePages(wiki: GameId, titles: string[], onWait?: (ms: number) => void): Promise<Map<string, string>> {
  if (!titles.length) return new Map();
  return resolvedTitles(titles, await apiQuery(wiki, { titles: titles.join("|"), redirects: "1" }, onWait));
}

/** Les équipes parmi les pages trouvées : pas une sous-page (« …/Results »), ni un joueur ou un tournoi. */
export function teamsFound(json: unknown): string[] {
  return ((json as TitlesAnswer).query?.pages ?? [])
    .filter((p) => !p.missing && !p.title.includes("/") && p.categories?.length)
    .sort((a, b) => (a.index ?? 99) - (b.index ?? 99))
    .map((p) => p.title);
}

/** Les équipes d'un jeu dont le nom (ou une redirection) commence par ce texte : une requête légère. */
export async function findTeams(wiki: GameId, text: string, onWait?: (ms: number) => void): Promise<string[]> {
  const json = await apiQuery(
    wiki,
    { generator: "prefixsearch", gpssearch: text, gpslimit: "30", redirects: "1", prop: "categories", clcategories: "Category:Teams", cllimit: "max" },
    onWait,
  );
  return teamsFound(json).slice(0, 12);
}

export interface ParsedPage {
  title: string;
  html: string;
}

export function parsePage(wiki: GameId, page: string, onWait?: (ms: number) => void): Promise<ParsedPage> {
  const url = new URL(`https://liquipedia.net/${wiki}/api.php`);
  url.search = new URLSearchParams({
    action: "parse",
    page,
    prop: "text",
    format: "json",
    formatversion: "2",
    redirects: "1",
    disablelimitreport: "1",
    disableeditsection: "1",
    disabletoc: "1",
  }).toString();

  return scheduled(
    true,
    async () => {
      const res = await request(url);
      if (!res.ok) throw new LiquipediaError(`http-${res.status}`, `HTTP ${res.status} sur ${wiki}:${page}`);
      const json = (await res.json()) as {
        parse?: { title: string; text: string };
        error?: { code: string; info: string };
      };
      if (json.error) throw new LiquipediaError(json.error.code, json.error.info);
      if (!json.parse) throw new LiquipediaError("empty", `Réponse vide pour ${wiki}:${page}`);
      return { title: json.parse.title, html: json.parse.text };
    },
    onWait,
  );
}
