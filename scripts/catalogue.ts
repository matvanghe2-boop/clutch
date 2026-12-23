/**
 * Les équipes proposées d'office dans Réglages → Ajouter des équipes : des noms choisis ici, puis
 * vérifiés sur Liquipedia (titre exact, région, logo). À relancer quand un circuit change d'équipes.
 * Usage : npx tsx scripts/catalogue.ts   (requêtes légères seulement, une toutes les 2 s)
 */
import fs from "node:fs";
import { apiQuery, commonsQuery } from "../src/lib/liquipedia/client";
import type { GameId } from "../src/lib/types";

const NAMES: Record<GameId, string[]> = {
  rocketleague: [
    "Gentle Mates", "Karmine Corp", "Team Vitality", "Team BDS", "Dignitas", "Geekay Esports", "Ninjas in Pyjamas", "Synergy", "Endpoint", "Virtus.pro", "OG", "FUT Esports",
    "NRG", "Spacestation Gaming", "G2 Esports", "Gen.G Mobil1 Racing", "The Ultimates", "Shopify Rebellion", "FURIA", "Team Secret", "MIBR", "Complexity Gaming",
    "Team Falcons", "Twisted Minds", "R8 Esports", "PWR", "Wildcard", "Chiefs Esports Club", "Pioneers", "Limitless",
  ],
  counterstrike: [
    "Team Vitality", "Team Spirit", "Natus Vincere", "MOUZ", "FaZe Clan", "G2 Esports", "Team Falcons", "Aurora Gaming", "The MongolZ", "FURIA", "Team Liquid", "Astralis", "HEROIC",
    "Virtus.pro", "3DMAX", "PaiN Gaming", "Complexity", "GamerLegion", "BIG", "Ninjas in Pyjamas", "Fnatic", "SAW", "MIBR", "Imperial Esports", "Legacy", "FlyQuest", "TYLOO",
    "Lynn Vision Gaming", "Wildcard", "NRG", "M80", "B8", "OG", "ENCE", "Monte", "Gentle Mates", "PARIVISION", "BetBoom Team", "FUT Esports", "100 Thieves", "Passion UA",
  ],
  callofduty: [
    "Paris Gentle Mates", "OpTic Texas", "FaZe Vegas", "Toronto KOI", "Boston Breach", "Carolina Royal Ravens", "Cloud9 New York", "Los Angeles Thieves", "Miami Heretics",
    "G2 Minnesota", "M80 Boston", "Vancouver Surge", "Riyadh Falcons",
  ],
  valorant: [
    "Gentle Mates", "Team Vitality", "Karmine Corp", "Fnatic", "Team Liquid", "Team Heretics", "Natus Vincere", "BBL Esports", "FUT Esports", "GIANTX", "KOI", "Eternal Fire",
    "Sentinels", "G2 Esports", "NRG", "100 Thieves", "Cloud9", "Evil Geniuses", "KRÜ Esports", "MIBR", "LOUD", "FURIA", "2GAME Esports",
    "Paper Rex", "DRX", "T1", "Gen.G Esports", "Nongshim RedForce", "Rex Regum Qeon", "TALON", "Global Esports", "DetonatioN FocusMe", "ZETA DIVISION", "Team Secret",
    "EDward Gaming", "Bilibili Gaming", "FunPlus Phoenix", "Trace Esports", "XLG Esports", "Wolves Esports", "Dragon Ranger Gaming",
  ],
};

interface Page {
  title: string;
  missing?: boolean;
  categories?: unknown[];
  revisions?: { slots: { main: { content: string } } }[];
  imageinfo?: { thumburl?: string; url: string }[];
}
const pagesOf = (json: unknown) => (json as { query?: { pages?: Page[] } }).query?.pages ?? [];

async function main() {
  const out: Record<string, { page: string; region?: string; logo?: string }[]> = {};
  for (const [game, names] of Object.entries(NAMES) as [GameId, string[]][]) {
    const pages = pagesOf(
      await apiQuery(game, { titles: names.join("|"), redirects: "1", prop: "revisions|categories", clcategories: "Category:Teams", cllimit: "500", rvprop: "content", rvslots: "main", rvsection: "0" }),
    );
    const teams = pages
      .filter((p) => !p.missing && p.categories?.length)
      .map((p) => {
        const wikitext = p.revisions?.[0]?.slots.main.content ?? "";
        const field = (k: string) => wikitext.match(new RegExp(`\\|\\s*${k}\\s*=\\s*([^|\\n}]*)`))?.[1]?.trim() || undefined;
        return { page: p.title, region: field("region"), file: field("imagedark") ?? field("imagedarkmode") ?? field("image"), disbanded: field("disbanded") };
      });
    for (const n of names) if (!teams.some((t) => t.page === n)) console.warn(`  ${game} : « ${n} » introuvable ou renommée`);
    const files = teams.filter((t) => t.file).map((t) => `File:${t.file}`);
    const images = pagesOf(await commonsQuery({ titles: files.join("|"), prop: "imageinfo", iiprop: "url", iiurlwidth: "120" }));
    const url = (file?: string) => images.find((i) => i.title.replace(/_/g, " ") === `File:${file?.replace(/_/g, " ")}`)?.imageinfo?.[0]?.thumburl;
    const rank = new Map(names.map((n, i) => [n, i]));
    out[game] = teams
      .filter((t) => !t.disbanded)
      .sort((a, b) => (rank.get(a.page) ?? 99) - (rank.get(b.page) ?? 99))
      .map(({ page, region, file }) => ({ page, ...(region ? { region } : {}), ...(url(file) ? { logo: url(file) } : {}) }));
    console.log(`${game} : ${out[game].length} équipes, ${out[game].filter((t) => t.logo).length} logos, régions ${[...new Set(out[game].map((t) => t.region ?? "?"))].join(", ")}`);
    for (const t of teams.filter((x) => x.disbanded)) console.log(`  dissoute, écartée : ${t.page} (${t.disbanded})`);
  }
  // Une équipe par ligne : un diff lisible quand un circuit change.
  const lines = Object.entries(out).map(([g, list]) => `  ${JSON.stringify(g)}: [\n${list.map((t) => `    ${JSON.stringify(t)}`).join(",\n")}\n  ]`);
  fs.writeFileSync("src/config/catalogue.json", `{\n${lines.join(",\n")}\n}\n`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
