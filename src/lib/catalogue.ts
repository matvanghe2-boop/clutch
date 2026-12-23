/**
 * Les équipes proposées dans Réglages → Ajouter des équipes : une liste vérifiée par jeu
 * (config/catalogue.json, écrite par scripts/catalogue.ts), complétée par toutes celles que la
 * synchro a croisées (participants, adversaires, classements). Aucune lecture de Liquipedia ici.
 */
import table from "@/config/catalogue.json";
import type { TeamConfig, WatchPreset } from "@/config/follow";
import { isOtherTitle, norm } from "./derive";
import { tournamentMatches } from "./tournament";
import type { GameId, Snapshot, TeamRef } from "./types";

export interface Suggestion {
  /** Titre exact de la page Liquipedia. */
  page: string;
  name: string;
  logo?: string;
  /** « Europe », « Amér. du Nord »… quand on la connaît : court, pour tenir sous le nom. */
  region?: string;
}

type Entry = { page: string; region?: string; logo?: string };
const CATALOGUE = table as Record<GameId, Entry[]>;

/** Au-delà, la liste ne s'explore plus : la recherche sur Liquipedia prend le relais. */
const MAX_PER_GAME = 90;

type Region = "eu" | "cis" | "mena" | "na" | "sa" | "apac" | "oce" | "ssa" | "cn";

/** Les contributeurs de Liquipedia écrivent les régions de vingt façons (« eu », « Europe », « sam », « br »…). */
const REGIONS: [Region, RegExp, string][] = [
  ["ssa", /^(ssa|sub-?saharan.*|south africa)$/, "Afrique"],
  ["mena", /^(mena|middle east.*|me|north africa)$/, "Moyen-Orient"],
  ["eu", /^(eu|europe|emea|tr|turkey|türkiye|france|fr|uk|germany|spain)$/, "Europe"],
  ["cis", /^(cis|ru|russia)$/, "CEI"],
  ["na", /^(na|north america|us|usa|canada|americas?)$/, "Amér. du Nord"],
  ["sa", /^(sa|sam|south america|br|brazil|latam.*|latin america.*|las|lan)$/, "Amér. du Sud"],
  ["oce", /^(oce|oceania|au|australia)$/, "Océanie"],
  ["cn", /^(cn|china)$/, "Chine"],
  ["apac", /^(ap|apac|asia.*|sea|southeast asia|south asia|kr|korea|south korea|jp|japan|in|india|pacific|id|indonesia|th|thailand|vn|vietnam|sg|singapore)$/, "Asie-Pacifique"],
];

const regionEntry = (raw?: string) => {
  const s = raw?.trim().toLowerCase();
  return s ? REGIONS.find(([, re]) => re.test(s)) : undefined;
};

export const regionLabel = (raw?: string) => regionEntry(raw)?.[2];

const RLCS: Record<Region, WatchPreset> = {
  eu: "rlcs-europe",
  cis: "rlcs-europe",
  mena: "rlcs-mena",
  na: "rlcs-north-america",
  sa: "rlcs-south-america",
  oce: "rlcs-oceania",
  apac: "rlcs-asia-pacific",
  cn: "rlcs-asia-pacific",
  ssa: "rlcs-sub-saharan-africa",
};
const VCT: Record<Region, WatchPreset> = {
  eu: "vct-emea",
  cis: "vct-emea",
  mena: "vct-emea",
  ssa: "vct-emea",
  na: "vct-americas",
  sa: "vct-americas",
  oce: "vct-pacific",
  apac: "vct-pacific",
  cn: "vct-china",
};

/** Les compétitions à surveiller pour une équipe, d'après son jeu et sa région. */
export function autoPreset(game: GameId, rawRegion?: string): WatchPreset {
  if (game === "callofduty") return "cdl";
  if (game === "counterstrike") return "s-tier";
  const region = regionEntry(rawRegion)?.[0] ?? "eu";
  return game === "rocketleague" ? RLCS[region] : VCT[region];
}

/** La région connue d'une équipe, telle que Liquipedia l'écrit : catalogue, puis fiches et classements déjà lus. */
export function knownRegion(snap: Snapshot, game: GameId, page: string): string | undefined {
  return (
    CATALOGUE[game]?.find((e) => e.page === page)?.region ??
    Object.values(snap.opponents ?? {}).find((o) => o.wiki === game && o.page === page)?.info?.region ??
    (snap.rankings?.[game]?.rows ?? []).find((r) => r.team.page === page)?.region
  );
}

/** Le logo d'une équipe pas encore lue par la synchro : celui du catalogue, sinon celui du même club dans un autre jeu. */
export function logoOf(snap: Snapshot, game: GameId, page: string): string | undefined {
  return CATALOGUE[game]?.find((e) => e.page === page)?.logo ?? Object.values(snap.teams).find((t) => norm(t.name) === norm(page))?.logo;
}

/** Le champ « region » de l'infobox, dans le début du wikitexte d'une page d'équipe. */
export const infoboxRegion = (wikitext = "") => wikitext.match(/^\s*\|\s*region\s*=\s*([^\n|}<]+)/im)?.[1].trim() || undefined;

/** Une vraie page d'équipe : ni une section d'un autre jeu (« Exclusive/Mobile »), ni une place à pourvoir. */
const usable = (t?: TeamRef | null): t is TeamRef & { page: string } => Boolean(t?.page && !t.page.includes("/") && !/^(tbd|to be determined|bye)$/i.test(t.page));

/** Les équipes d'un jeu à proposer : celles du catalogue, puis les autres, de la plus croisée à la moins croisée. */
export function suggestionsFor(snap: Snapshot, saved: TeamConfig[], game: GameId): Suggestion[] {
  const taken = new Set(saved.filter((t) => t.game === game).flatMap((t) => [t.page, ...(t.aliases ?? [])].map(norm)));
  const seen = new Map<string, { ref: Suggestion; count: number }>();
  const add = (ref: TeamRef | null | undefined, region?: string) => {
    if (!usable(ref)) return;
    const key = norm(ref.page);
    if (!key || taken.has(key)) return;
    const known = seen.get(key);
    if (known) {
      known.count++;
      known.ref.logo ??= ref.logo;
      known.ref.region ??= regionLabel(region);
    } else seen.set(key, { ref: { page: ref.page, name: ref.name || ref.page, logo: ref.logo, region: regionLabel(region) }, count: 1 });
  };
  for (const e of CATALOGUE[game] ?? []) add({ name: e.page, page: e.page, logo: e.logo }, e.region);
  const listed = seen.size;
  for (const r of snap.rankings?.[game]?.rows ?? []) add(r.team, r.region);
  for (const o of Object.values(snap.opponents ?? {})) if (o.wiki === game) add({ name: o.name, page: o.page, logo: o.logo }, o.info?.region);
  for (const t of Object.values(snap.tournaments)) {
    if (t.wiki !== game || isOtherTitle(t.wiki, t.name, t.info["Game"])) continue;
    for (const p of t.participants ?? []) add(p);
    for (const m of tournamentMatches(t)) for (const o of m.opponents) add(o);
  }
  // Un club a le même logo d'un jeu à l'autre : celui de ses équipes déjà enregistrées dépanne le catalogue.
  const logos = new Map(Object.values(snap.teams).map((t) => [norm(t.name), t.logo]));
  const all = [...seen.entries()].map(([key, v]) => ({ ...v, ref: { ...v.ref, logo: v.ref.logo ?? logos.get(key) } }));
  const others = all.slice(listed).sort((a, b) => b.count - a.count || a.ref.name.localeCompare(b.ref.name));
  return [...all.slice(0, listed), ...others].slice(0, MAX_PER_GAME).map((v) => v.ref);
}
