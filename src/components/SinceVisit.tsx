import Link from "next/link";
import { TIMEZONE } from "@/config/follow";
import { type Change, changesOf } from "@/lib/changes";
import { matchHref, type PastMatch } from "@/lib/derive";
import { clock, shortDay } from "@/lib/format";
import { loadView } from "@/lib/load-view";
import { AWAY_MIN_S, showSince } from "@/lib/since";
import { accentOf } from "@/lib/team-colors";
import type { TeamNews } from "@/lib/types";
import { VISIT_COOKIE } from "@/lib/visit";
import { SinceMore, SinceSort, VisitClose } from "./SinceSort";
import { Logo } from "./Logo";
import "@/styles/since.css";

const NEWS: Record<TeamNews["kind"], { label: string; tone: string }> = {
  qualified: { label: "Qualifiée", tone: "good" },
  eliminated: { label: "Éliminée", tone: "bad" },
  registered: { label: "Inscrite", tone: "info" },
  roster: { label: "Effectif", tone: "info" },
};

/**
 * « Ce qui a changé » : en rouvrant le site, ce qui s'est passé pendant l'absence, en une seule carte. Les
 * résultats, les heures déplacées, les adversaires enfin connus, les qualifications.
 *
 * Le serveur envoie les derniers changements, cachés et datés, les mêmes à tout le monde : la page peut ainsi
 * être commune (lib/common-page.ts). Le navigateur montre ceux d'après sa dernière visite, avant le premier
 * affichage : rien ne saute à l'écran.
 */
export async function SinceVisit({ now }: { now: number }) {
  const snap = await loadView();
  const changes = changesOf(snap, now);
  if (!changes.length) return null;
  const results = changes.filter((c) => c.kind === "result");
  const others = changes.filter((c) => c.kind !== "result");
  const args = [VISIT_COOKIE, AWAY_MIN_S, TIMEZONE] as const;

  // `suppressHydrationWarning` : le script ci-dessous a déjà retiré des `hidden` quand React arrive.
  return (
    <section data-since hidden suppressHydrationWarning className="since panel" aria-label="Ce qui a changé depuis ta dernière visite">
      <div className="since-head">
        <div className="min-w-0">
          <h2 data-since-title suppressHydrationWarning className="display text-xl sm:text-2xl">
            Ce qui a changé
          </h2>
          {/* Jamais vide : le script y écrit, et React refuse un texte apparu là où il n'en attendait aucun. */}
          <p className="text-xs text-faint">
            <span data-since-text suppressHydrationWarning>
              Depuis ta dernière visite
            </span>
            <span data-since-count suppressHydrationWarning className="hidden sm:inline">
              {" "}
            </span>
          </p>
        </div>
        <VisitClose />
      </div>
      {results.length > 0 && (
        <ul hidden suppressHydrationWarning data-max={4} className="since-results">
          {results.map(({ key, at, r }, i) => {
            const logo = snap.teams[r.team.id]?.logo;
            return (
              <li key={key} hidden suppressHydrationWarning data-at={at} data-kind="result" data-result={r.result} style={{ ...accentOf({ name: r.team.page, page: r.team.page, logo }), "--i": i } as React.CSSProperties}>
                <Result r={r} logo={logo} />
              </li>
            );
          })}
        </ul>
      )}
      {others.length > 0 && (
        <ul hidden suppressHydrationWarning data-max={3} className="since-moves">
          {others.map((c) => (
            <li key={c.key} hidden suppressHydrationWarning data-at={c.at} data-kind={c.kind}>
              <Line c={c} now={now} />
            </li>
          ))}
        </ul>
      )}
      <SinceMore />
      <script suppressHydrationWarning dangerouslySetInnerHTML={{ __html: `(${showSince.toString()})(${args.map((a) => JSON.stringify(a)).join(",")})` }} />
      <SinceSort args={[...args]} at={now} />
    </section>
  );
}

const short = (t: { short?: string; name: string } | null) => t?.short ?? t?.name ?? "?";

/** Un changement, en une ligne : ce que c'est, puis les faits. */
function Line({ c, now }: { c: Exclude<Change, { kind: "result" }>; now: number }) {
  if (c.kind === "news")
    return (
      <Link href={c.href} className="since-line">
        <span className="since-tag" data-tone={NEWS[c.news].tone}>
          {NEWS[c.news].label}
        </span>
        <span>
          <b className="text-ink">{c.title}</b> {c.body && <span className="text-faint">· {c.body}</span>}
        </span>
      </Link>
    );
  const { o } = c;
  const when = o.match.timestamp !== undefined && `${shortDay(o.match.timestamp, now)}${o.match.timeTbd ? "" : ` à ${clock(o.match.timestamp)}`}`;
  return (
    <Link href={matchHref(o.match)} className="since-line">
      <span className="since-tag" data-tone={c.kind === "moved" ? "time" : "new"}>
        {c.kind === "moved" ? "Heure changée" : "Adversaire connu"}
      </span>
      {c.kind === "moved" ? (
        <span>
          {short(o.us)} – {short(o.them)} : <s className="text-faint">{clock(c.move.from)}</s> →{" "}
          <b className="text-ink">
            {shortDay(c.move.to, now)} {clock(c.move.to)}
          </b>
        </span>
      ) : (
        <span>
          {short(o.us)} jouera contre <b className="text-ink">{short(o.them)}</b>
          {when && <span className="text-faint"> · {when}</span>}
        </span>
      )}
    </Link>
  );
}

function Result({ r, logo }: { r: PastMatch; logo?: string }) {
  const body = (
    <>
      <Logo team={{ name: r.team.page, logo }} size={20} />
      <b className={r.result === "win" ? "text-win" : r.result === "loss" ? "text-loss" : "text-dim"}>{r.result === "win" ? "V" : r.result === "loss" ? "D" : "N"}</b>
      <span className="score text-lg tabular-nums">
        {r.usScore}–{r.themScore}
      </span>
      <Logo team={r.opponent} size={20} />
      <span className="truncate text-xs text-dim">{r.opponent?.short ?? r.opponent?.name ?? "?"}</span>
    </>
  );
  return r.matchId ? (
    <Link href={`/match/${encodeURIComponent(r.matchId)}`} className="since-chip" data-result={r.result}>
      {body}
    </Link>
  ) : (
    <span className="since-chip" data-result={r.result}>
      {body}
    </span>
  );
}
