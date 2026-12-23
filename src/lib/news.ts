/**
 * Actus de chaque jeu, lues dans des flux RSS publics (choix de l'utilisateur, 2026-12-17) : HLTV pour
 * Counter-Strike, VLR.gg pour Valorant, Dexerto pour Rocket League et Call of Duty. Le site n'en montre que le titre, la date,
 * la source et le début du chapeau, avec un lien vers l'article : rien n'est recopié au-delà.
 *
 * Lus par la synchro (comme Liquipedia), jamais au chargement d'une page. Ces sites ne sont pas soumis
 * aux règles de Liquipedia ; on les lit toutes les 30 minutes au plus.
 */
import * as cheerio from "cheerio";
import type { GameId, NewsItem } from "./types";

export interface Feed {
  id: string;
  name: string;
  url: string;
  /** Flux général du jeu (patchs, astuces…) : on n'en garde que ce qui touche à l'esport. */
  esportsOnly?: boolean;
}

export const FEEDS: Record<GameId, Feed[]> = {
  counterstrike: [{ id: "hltv", name: "HLTV", url: "https://www.hltv.org/rss/news" }],
  rocketleague: [{ id: "dexerto-rl", name: "Dexerto", url: "https://www.dexerto.com/rocket-league/feed/", esportsOnly: true }],
  callofduty: [{ id: "dexerto-cod", name: "Dexerto", url: "https://www.dexerto.com/call-of-duty/feed/", esportsOnly: true }],
  valorant: [{ id: "vlr", name: "VLR.gg", url: "https://www.vlr.gg/rss" }],
};

/**
 * La date d'un article. VLR.gg écrit le fuseau en toutes lettres (« CET »), que JavaScript ne lit pas :
 * on le remplace par son décalage.
 */
const ZONES: Record<string, string> = { CET: "+0100", CEST: "+0200", WET: "+0000", BST: "+0100" };
export const feedDate = (raw: string) => Date.parse(raw.trim().replace(/\b(CET|CEST|WET|BST)$/, (z) => ZONES[z]));

/** Articles gardés par jeu. */
const MAX_ITEMS = 30;
const SUMMARY_MAX = 220;

/** Mots de l'esport (compétitions, mercato) : « League » seul n'y est pas, il est dans « Rocket League ». */
const ESPORTS = [
  /\b(e-?sports?|pros?|roster|signs?|signed|signing|transfers?|bench(ed)?|coach|tournaments?|qualifiers?|qualif\w*|championship|playoffs?|grand final|organi[sz]ation|org|lineup|free agent|retires?|retirement|kick-?off|challengers)\b/i,
  /\b(CDL|RLCS|BLAST|IEM|PGL|ESL|EWC|Call of Duty League|Esports World Cup|Major|Minor|Champs|LAN)\b/,
];

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", hellip: "…", ndash: "–", mdash: "—", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“" };

function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, code: string) => {
    if (code[0] === "#") {
      const n = code[1].toLowerCase() === "x" ? parseInt(code.slice(2), 16) : Number(code.slice(1));
      return Number.isFinite(n) ? String.fromCodePoint(n) : all;
    }
    return ENTITIES[code.toLowerCase()] ?? all;
  });
}

/** Texte brut : balises retirées (un chapeau HTML dans un CDATA), entités décodées, espaces resserrés. */
const plain = (s: string) => decodeEntities(s.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();

function shorten(s: string): string {
  if (s.length <= SUMMARY_MAX) return s;
  const cut = s.slice(0, SUMMARY_MAX);
  return `${cut.slice(0, cut.lastIndexOf(" ") > 0 ? cut.lastIndexOf(" ") : SUMMARY_MAX)}…`;
}

export function parseFeed(xml: string, feed: Feed): NewsItem[] {
  const $ = cheerio.load(xml, { xml: true });
  const out: NewsItem[] = [];
  $("item").each((_, el) => {
    const $i = $(el);
    const title = plain($i.children("title").first().text());
    const link = $i.children("link").first().text().trim();
    if (!title || !/^https?:\/\//.test(link)) return;
    const summary = plain($i.children("description").first().text());
    if (feed.esportsOnly && !ESPORTS.some((r) => r.test(`${title} ${summary}`))) return;
    const date = feedDate($i.children("pubDate").first().text());
    out.push({
      title,
      link,
      source: feed.name,
      at: Number.isFinite(date) ? new Date(date).toISOString() : undefined,
      summary: summary && summary !== title ? shorten(summary) : undefined,
    });
  });
  return out;
}

/** Les actus d'un jeu, tous flux confondus, de la plus récente à la plus ancienne. */
export async function readNews(wiki: GameId): Promise<NewsItem[]> {
  const all: NewsItem[] = [];
  for (const feed of FEEDS[wiki]) {
    const res = await fetch(feed.url, {
      headers: { "User-Agent": "Clutch/0.1 (lecteur RSS)", Accept: "application/rss+xml, application/xml;q=0.9, */*;q=0.5" },
      signal: AbortSignal.timeout(15_000),
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} sur ${feed.name} (${wiki})`);
    all.push(...parseFeed(await res.text(), feed));
  }
  const seen = new Set<string>();
  return all
    .filter((i) => !seen.has(i.link) && Boolean(seen.add(i.link)))
    .sort((a, b) => (b.at ?? "").localeCompare(a.at ?? ""))
    .slice(0, MAX_ITEMS);
}
