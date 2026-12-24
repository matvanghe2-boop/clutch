"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { GAME_IDS, MAX_TEAMS, presetsFor, type TeamConfig, TWITCH_LOGIN, WATCH_PRESETS, type WatchPreset } from "@/config/follow";
import { ADMIN_COOKIE, currentTeams, isAdmin, pinDigest, rememberTeams } from "@/lib/admin";
import { autoPreset, infoboxRegion, knownRegion, suggestionsFor } from "@/lib/catalogue";
import { formatGroups, formatIds, GROUPS_COOKIE, groupName, MAX_GROUPS, OFF_COOKIE } from "@/lib/follow-view";
import { HIDDEN_COOKIE, readHidden } from "@/lib/hidden";
import { findTeams, leadSections, resolvePages } from "@/lib/liquipedia/client";
import { readGroups, readOff } from "@/lib/load-view";
import { type Addition, mergeTeams } from "@/lib/team-list";
import { saveTeamConfig } from "@/lib/sync/team-config";
import { findMatch, matchHref, norm, statusOf } from "@/lib/derive";
import { loadSnapshot } from "@/lib/load-snapshot";
import { savePrediction } from "@/lib/prediction-store";
import { CHANNEL_COOKIE, parseChannel } from "@/lib/streams";
import { validScore } from "@/lib/predictions";
import type { GameId } from "@/lib/types";

async function setHidden(update: (set: Set<string>) => void) {
  const set = await readHidden();
  update(set);
  (await cookies()).set(HIDDEN_COOKIE, JSON.stringify([...set]), {
    maxAge: 365 * 86400,
    path: "/",
    sameSite: "lax",
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
  });
  revalidatePath("/", "layout");
}

export async function hideCompetition(form: FormData) {
  const key = String(form.get("key") ?? "");
  if (key) await setHidden((s) => s.add(key));
}

export async function showCompetition(form: FormData) {
  const key = String(form.get("key") ?? "");
  if (key) await setHidden((s) => s.delete(key));
}

/**
 * Les équipes sont communes à tous les visiteurs : les modifier demande le code
 * défini dans la variable CLUTCH_ADMIN_PIN de Vercel (ou de .env.local). On le
 * saisit une fois (« Déverrouiller ») ; un cookie en garde l'empreinte 30 jours.
 */
async function checkPin(): Promise<string | null> {
  if (!process.env.CLUTCH_ADMIN_PIN) return "Aucun code défini : ajoute la variable CLUTCH_ADMIN_PIN dans Vercel (ou .env.local), puis redéploie.";
  return (await isAdmin()) ? null : "Déverrouille d'abord les réglages avec ton code.";
}

export async function unlock(form: FormData) {
  const expected = process.env.CLUTCH_ADMIN_PIN;
  if (!expected) back({ erreur: "Aucun code défini : ajoute la variable CLUTCH_ADMIN_PIN dans Vercel (ou .env.local), puis redéploie." });
  if (String(form.get("pin") ?? "") !== expected) {
    // Freine les essais en série.
    await new Promise((r) => setTimeout(r, 1500));
    back({ erreur: "Code incorrect." });
  }
  (await cookies()).set(ADMIN_COOKIE, pinDigest(expected!), {
    maxAge: 30 * 86400,
    path: "/",
    sameSite: "lax",
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
  });
  back({ ok: "Réglages déverrouillés pour 30 jours sur ce navigateur." });
}

export async function lock() {
  (await cookies()).delete(ADMIN_COOKIE);
  back({ ok: "Réglages verrouillés." });
}

const back = (params: Record<string, string>): never => redirect(`/reglages?${new URLSearchParams(params)}`);

/** Enregistre la liste et la garde aussi dans un cookie, le temps que le CDN de Blob suive. */
async function store(list: TeamConfig[]) {
  await saveTeamConfig(list);
  await rememberTeams(list);
}

export interface TeamPick {
  game: GameId;
  page: string;
  /** « auto » : d'après le jeu et la région de l'équipe. */
  watch: WatchPreset | "auto";
}

export interface AddOutcome {
  /** Ce qui a été fait. */
  message?: string;
  /** Ce qui n'a pas pu l'être, et pourquoi. */
  trouble?: string;
  /** Les titres enregistrés, tels que demandés. */
  added: string[];
}

const quoted = (names: string[]) => names.map((n) => `« ${n} »`).join(", ");

/** Un titre de page : ce que MediaWiki interdit couperait la requête en deux ou viserait une autre page. */
const TITLE = /^[^|#<>[\]{}\n]{2,80}$/;

/** Ajoute en une fois les équipes cochées dans « Ajouter des équipes », et celles saisies à la main. */
export async function addTeams(picks: TeamPick[]): Promise<AddOutcome> {
  const fail = (trouble: string): AddOutcome => ({ trouble, added: [] });
  const error = await checkPin();
  if (error) return fail(error);
  const wanted = (Array.isArray(picks) ? picks : [])
    .slice(0, 2 * MAX_TEAMS)
    .map((p) => ({ game: p?.game, page: String(p?.page ?? "").trim(), watch: p?.watch }))
    .filter((p) => GAME_IDS.includes(p.game) && TITLE.test(p.page) && (p.watch === "auto" || presetsFor(p.game).includes(p.watch)));
  if (!wanted.length) return fail("Coche au moins une équipe, ou saisis le titre de sa page Liquipedia.");

  const [teams, snap] = await Promise.all([currentTeams(), loadSnapshot()]);
  if (teams.length >= MAX_TEAMS) return fail(`Tu as déjà ${MAX_TEAMS} équipes, le maximum : retires-en une avant d'en ajouter.`);

  const additions: (Addition & { asked: string })[] = [];
  const missing: string[] = [];
  let unreachable = false;
  for (const game of GAME_IDS) {
    const ours = wanted.filter((p) => p.game === game);
    if (!ours.length) continue;
    // Le titre exact (redirections suivies) : « vitality » → « Team Vitality ». Une requête légère par jeu.
    const proposed = new Set(suggestionsFor(snap, [], game).map((s) => s.page));
    const titles = await resolvePages(game, ours.map((p) => p.page)).catch(() => {
      unreachable = true;
      // Liquipedia ne répond pas : une équipe proposée a déjà sa page exacte, un titre saisi à la main attendra.
      return new Map(ours.filter((p) => proposed.has(p.page)).map((p) => [p.page, p.page]));
    });
    // « vitality academy » : le wiki distingue les majuscules, sa recherche non.
    for (const p of ours.filter((x) => !titles.has(x.page)).slice(0, 3)) {
      const same = (await findTeams(game, p.page).catch(() => [])).find((t) => norm(t) === norm(p.page));
      if (same) titles.set(p.page, same);
    }
    const regions = new Map([...titles.values()].map((page) => [page, knownRegion(snap, game, page)]));
    const unknown = ours.filter((p) => p.watch === "auto" && titles.has(p.page) && !regions.get(titles.get(p.page)!)).map((p) => titles.get(p.page)!);
    // Rocket League et Valorant se jouent par région : sans elle, on suivrait la mauvaise ligue.
    if (unknown.length && (game === "rocketleague" || game === "valorant")) {
      const leads = await leadSections(game, unknown).catch(() => new Map<string, string>());
      for (const page of unknown) regions.set(page, infoboxRegion(leads.get(page)));
    }
    for (const p of ours) {
      const page = titles.get(p.page);
      if (!page) missing.push(p.page);
      else additions.push({ game, page, watch: p.watch === "auto" ? autoPreset(game, regions.get(page)) : p.watch, asked: p.page });
    }
  }

  const { list, added, already, refused } = mergeTeams(teams, additions);
  if (added.length) {
    await store(list);
    // Une équipe retirée puis remise revient cochée.
    const fresh = list.slice(teams.length).map((t) => t.id);
    await setPreference(OFF_COOKIE, formatIds((await readOff()).filter((id) => !fresh.includes(id))));
  }
  const many = added.length > 1;
  const message = added.length ? `${added.join(", ")} : ${many ? "ajoutées" : "ajoutée"}. ${many ? "Leurs" : "Ses"} matchs arrivent en quelques minutes.` : undefined;
  const trouble = [
    already.length ? `Déjà enregistrée${already.length > 1 ? "s" : ""} : ${already.join(", ")}.` : "",
    refused.length ? `${MAX_TEAMS} équipes au plus, pour rester dans le rythme imposé par Liquipedia : ${refused.join(", ")} ${refused.length > 1 ? "n'ont" : "n'a"} pas été ajoutée${refused.length > 1 ? "s" : ""}.` : "",
    missing.length ? (unreachable ? `Liquipedia ne répond pas, impossible de vérifier ${quoted(missing)} : réessaie dans une minute.` : `Aucune page ${quoted(missing)} sur Liquipedia : cherche l'équipe pour trouver son titre exact.`) : "",
  ]
    .filter(Boolean)
    .join(" ");
  return { message, trouble: trouble || undefined, added: additions.filter((x) => list.some((t) => t.game === x.game && t.page === x.page)).map((x) => `${x.game}:${x.asked}`) };
}

/** Cherche une équipe sur le wiki d'un jeu, à la demande (jamais pendant la frappe : Liquipedia limite ses lecteurs). */
export async function searchTeams(game: GameId, text: string): Promise<{ pages: string[]; error?: string }> {
  const error = await checkPin();
  if (error) return { pages: [], error };
  const title = String(text ?? "").trim();
  if (!GAME_IDS.includes(game) || !TITLE.test(title)) return { pages: [], error: "Saisis au moins deux lettres du nom de l'équipe." };
  try {
    return { pages: await findTeams(game, title) };
  } catch {
    return { pages: [], error: "Liquipedia ne répond pas : réessaie dans une minute." };
  }
}

/* ─────────────  « Mon suivi » : propre à cet appareil, sans code  ───────────── */

async function setPreference(name: string, value: string) {
  const jar = await cookies();
  if (value) jar.set(name, value, { maxAge: 365 * 86400, path: "/", sameSite: "lax", httpOnly: true, secure: process.env.NODE_ENV === "production" });
  else jar.delete(name);
  revalidatePath("/", "layout");
}

/**
 * Les équipes décochées sur cet appareil. Toute la liste à chaque fois : deux clics rapides ne se perdent pas.
 * Avec `only` (un groupe), toutes les autres se décochent, même celle que la page ouverte ne connaît pas encore.
 */
export async function setFollow(off: string[], only?: string[]) {
  const known = (await currentTeams()).map((t) => t.id);
  const strings = (list: unknown) => (Array.isArray(list) ? list.map(String) : []);
  const ids = only ? known.filter((id) => !strings(only).includes(id)) : known.filter((id) => strings(off).includes(id));
  await setPreference(OFF_COOKIE, ids.length < known.length ? formatIds(ids) : "");
}

/** La chaîne préférée de cet appareil ; sans valeur, plus aucune. */
export async function setChannel(channel?: string) {
  await setPreference(CHANNEL_COOKIE, parseChannel(String(channel ?? "")) ?? "");
}

/** Crée un groupe, ou remplace celui du même nom. */
export async function saveGroup(name: string, ids: string[]): Promise<{ error?: string }> {
  const label = groupName(String(name ?? ""));
  const teams = await currentTeams();
  const members = (Array.isArray(ids) ? ids.map(String) : []).filter((id) => teams.some((t) => t.id === id));
  if (!label) return { error: "Donne un nom au groupe." };
  if (!members.length) return { error: "Coche au moins une équipe." };
  const groups = await readGroups();
  const same = groups.findIndex((g) => g.name.toLowerCase() === label.toLowerCase());
  if (same < 0 && groups.length >= MAX_GROUPS) return { error: `${MAX_GROUPS} groupes au plus : supprimes-en un d'abord.` };
  const next = same < 0 ? [...groups, { name: label, ids: members }] : groups.map((g, i) => (i === same ? { name: label, ids: members } : g));
  const value = formatGroups(next);
  // Un navigateur refuse un cookie de plus de 4 Ko, sans rien dire.
  if (encodeURIComponent(value).length > 3600) return { error: "Trop d'équipes dans tes groupes : supprimes-en un d'abord." };
  await setPreference(GROUPS_COOKIE, value);
  return {};
}

export async function deleteGroup(name: string) {
  await setPreference(GROUPS_COOKIE, formatGroups((await readGroups()).filter((g) => g.name !== name)));
}

export async function removeTeam(form: FormData) {
  const error = await checkPin();
  if (error) back({ erreur: error });
  const id = String(form.get("id") ?? "");
  const teams = await currentTeams();
  const next = teams.filter((t) => t.id !== id);
  if (!next.length) back({ erreur: "Il faut garder au moins une équipe." });
  if (next.length === teams.length) back({ erreur: "Équipe introuvable." });
  await store(next);
  await setPreference(OFF_COOKIE, formatIds((await readOff()).filter((x) => x !== id)));
  back({ ok: "Équipe retirée. Elle disparaît à la prochaine synchro." });
}

export async function setTeamWatch(form: FormData) {
  const error = await checkPin();
  if (error) back({ erreur: error });
  const id = String(form.get("id") ?? "");
  const watch = String(form.get("watch") ?? "none") as WatchPreset;
  if (!(watch in WATCH_PRESETS)) back({ erreur: "Règle de surveillance inconnue." });
  const teams = await currentTeams();
  await store(teams.map((t) => (t.id === id ? { ...t, watch } : t)));
  back({ ok: "Règle de surveillance enregistrée." });
}

/** Chaînes Twitch françaises d'une équipe : noms ou adresses twitch.tv, séparés par des virgules ou des espaces. */
export async function setTeamStreams(form: FormData) {
  const error = await checkPin();
  if (error) back({ erreur: error });
  const id = String(form.get("id") ?? "");
  const streams = [
    ...new Set(
      String(form.get("streams") ?? "")
        .split(/[\s,;]+/)
        .map((s) => s.replace(/^(https?:\/\/)?(www\.)?twitch\.tv\//i, "").replace(/\/.*$/, "").trim().toLowerCase())
        .filter(Boolean),
    ),
  ];
  const wrong = streams.filter((s) => !TWITCH_LOGIN.test(s));
  if (wrong.length) back({ erreur: `Nom de chaîne Twitch invalide : ${wrong.join(", ")}.` });
  if (streams.length > 8) back({ erreur: "Huit chaînes au plus par équipe." });
  const teams = await currentTeams();
  await store(teams.map((t) => (t.id === id ? { ...t, streams } : t)));
  back({ ok: streams.length ? `Chaînes enregistrées : ${streams.join(", ")}.` : "Plus aucune chaîne française pour cette équipe." });
}

/**
 * Pronostic sur un match à venir. Réservé au navigateur déverrouillé (le site
 * est public) ; refusé dès que le match a commencé. Retour sur la page du
 * match, avec un mot sur ce qui s'est passé.
 */
export async function predict(form: FormData) {
  const { status, page } = await savePick(form);
  if (!page) redirect("/pronostics?prono=introuvable");
  redirect(`${page}?prono=${status}#pronostic`);
}

/**
 * Le même pronostic, sans quitter la page : le choix d'un score sur la feuille de match. Une
 * redirection viderait l'écran et le remonterait en haut, juste au moment du tampon.
 */
export async function predictScore(_previous: { status?: string; at?: number }, form: FormData): Promise<{ status?: string; at?: number }> {
  const { status, page } = await savePick(form);
  if (page) revalidatePath(page);
  return { status, at: Date.now() };
}

async function savePick(form: FormData): Promise<{ status: string; page?: string }> {
  const id = String(form.get("id") ?? "");
  const snap = await loadSnapshot();
  const found = findMatch(snap, id);
  if (!found) return { status: "introuvable" };
  const { o } = found;
  const m = o.match;
  const page = matchHref(m);
  if (!(await isAdmin())) return { status: "verrouille", page };
  if (statusOf(m, Date.now() / 1000) !== "upcoming") return { status: "commence", page };
  const picked = String(form.get("score") ?? "");
  const [us, them] = picked ? picked.split("-").map(Number) : [Number(form.get("us")), Number(form.get("them"))];
  if (!validScore(us, them, m.bestOf)) return { status: "invalide", page };
  await savePrediction(id, {
    us,
    them,
    at: new Date().toISOString(),
    wiki: m.wiki,
    teamId: o.team.id,
    opponent: { name: o.them?.name ?? "À déterminer", page: o.them?.page },
    timestamp: m.timestamp,
    tournament: m.tournament?.name,
    bestOf: m.bestOf,
  });
  return { status: "enregistre", page };
}
