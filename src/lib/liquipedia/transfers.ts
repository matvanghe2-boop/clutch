import * as cheerio from "cheerio";
import type { TeamRef, Transfer } from "../types";
import { clean, type El, logoFrom, parseHref, text } from "./html";

/** Au-delà, les mouvements sont trop anciens pour être des nouvelles. */
const MAX_ROWS = 80;

/**
 * Page « Portal:Transfers » d'un wiki : le mercato de tout le jeu, une ligne par mouvement (`.divRow`),
 * colonnes Date, Name (un ou plusieurs joueurs), OldTeam, NewTeam et Ref (l'annonce). Une case d'équipe
 * vide porte « None » ; le rôle autre que titulaire y est noté entre parenthèses (« (Coach) »).
 */
export function parseTransfers(html: string): Transfer[] {
  const $ = cheerio.load(html);
  const rows: Transfer[] = [];
  $(".divRow").each((_, el) => {
    if (rows.length >= MAX_ROWS) return;
    const $r = $(el);
    const date = text($r.children(".Date").first()).match(/^\d{4}-\d{2}-\d{2}/)?.[0];
    if (!date) return;
    const players = $r
      .find(".Name .block-player .name")
      .toArray()
      .map((n) => {
        const $a = $(n).find("a[href]").first();
        return { name: text($(n)), page: parseHref($a.attr("href"))?.page };
      })
      .filter((p) => p.name);
    if (!players.length) return;
    const side = ($cell: El): { team?: TeamRef; role?: string } => {
      const $a = $cell.find("a[href]").filter((_, a) => !/File:|Special:/.test($(a).attr("href") ?? "")).first();
      const href = parseHref($a.attr("href"));
      const role = clean($cell.text()).match(/\(([^)]+)\)/)?.[1];
      if (!href) {
        // Sans équipe, la case peut porter un statut en italique (« Retired ») : c'est l'information du mouvement.
        const status = clean($cell.text()).replace(/\([^)]*\)/g, "").trim();
        return { role: role ?? (status && !/^none$/i.test(status) ? status : undefined) };
      }
      return { team: { name: $a.attr("title") ?? href.page, page: href.page, logo: logoFrom($cell), short: text($cell.find(".team-template-text").first()) || undefined }, role };
    };
    const from = side($r.children(".OldTeam").first());
    const to = side($r.children(".NewTeam").first());
    const ref = $r.children(".Ref").find("a[href^='http']").first().attr("href");
    rows.push({ date, players, from: from.team, to: to.team, fromRole: from.role, toRole: to.role, ref });
  });
  return rows;
}
