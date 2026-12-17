import * as cheerio from "cheerio";
import type { GameId, Match, TeamRef } from "../types";
import { clean, makeMatch, parseHref, scoreWinner, streamsFrom, teamFrom, text, timerFrom } from "./html";

/**
 * Page « Liquipedia:Matches » d'un wiki : le fil des matchs à venir et des derniers joués, une carte par
 * match (`.match-ticker-card`). Une seconde source à côté des pages d'équipe : elle connaît des matchs
 * des semaines suivantes et des matchs à adversaire encore inconnu (« Paris Gentle Mates contre TBD »),
 * avec la page de leur compétition (souvent une phase : « …/Stage 1/Minor 2 »).
 */
export function parseMatchTicker(html: string, wiki: GameId): Match[] {
  const $ = cheerio.load(html);
  const out: Match[] = [];
  const seen = new Set<string>();
  $(".match-ticker-card").each((_, el) => {
    const $card = $(el);
    const { timestamp, finished, timeTbd } = timerFrom($card);
    const sides = $card.find(".match-ticker-card__opponent").toArray().slice(0, 2);
    if (sides.length < 2) return;
    const opponents = sides.map((s) => teamFrom($, $(s).find(".block-team").first())) as [TeamRef | null, TeamRef | null];
    if (!opponents.some(Boolean)) return;
    const scores = sides.map((s) => text($(s).find(".match-ticker-card__opponent-score").first()) || null) as [string | null, string | null];
    const $t = $card.find(".match-ticker-card-tournament-name a").first();
    const target = parseHref($t.attr("href"));
    const bo = clean($card.find(".match-ticker-card__header").text()).match(/\bBo(\d+)\b/i);
    const match = makeMatch(wiki, {
      timestamp,
      timeTbd,
      finished,
      opponents,
      scores,
      winner: finished ? scoreWinner(scores) : undefined,
      bestOf: bo ? Number(bo[1]) : undefined,
      tournament: { name: text($t) || target?.page || "?", page: target?.page, anchor: target?.anchor },
      streams: streamsFrom($, $card),
    });
    if (seen.has(match.id)) return;
    seen.add(match.id);
    out.push(match);
  });
  return out;
}
