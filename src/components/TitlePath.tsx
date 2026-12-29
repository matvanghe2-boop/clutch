import Link from "next/link";
import type { FollowedTeam } from "@/config/follow";
import { isTeam, matchHref, statusOf } from "@/lib/derive";
import { clock, shortDay } from "@/lib/format";
import { type PathStep, pathText, roundFr, type TitlePath as Path } from "@/lib/title-path";
import type { Match, TeamRef } from "@/lib/types";
import { Logo } from "./Logo";
import { Piece } from "./Piece";
import "@/styles/title-path.css";

/** Au-delà, les noms ne tiennent plus : on compte. */
const NAMED_MAX = 4;

/** La date d'un match à venir ; une heure passée sans résultat ne dit plus rien. */
function when(m: Match | null | undefined, now: number): string | null {
  if (m?.timestamp === undefined) return null;
  const status = statusOf(m, now);
  if (status === "live") return "En direct";
  return status === "upcoming" ? `${shortDay(m.timestamp, now)}${m.timeTbd ? "" : ` à ${clock(m.timestamp)}`}` : null;
}

/**
 * « Le chemin vers le titre » : les matchs qui restent jusqu'à la finale, et qui peut attendre l'équipe à chacun
 * (lib/title-path.ts).
 */
export function TitlePath({ path, team, now }: { path: Path; team: FollowedTeam; now: number }) {
  const text = pathText(path);
  const { before, steps } = path;
  return (
    <section className="path panel" aria-label="Le chemin vers le titre">
      <header className="path-head">
        <p className="path-kicker">Le chemin vers le titre</p>
        <h2 className="display text-xl sm:text-3xl">{text.left}</h2>
        <p className="mt-1 text-sm text-dim">{text.next}</p>
      </header>
      <Piece name="trophee" className="path-piece" />
      <ol className="path-steps">
        {before && (
          <li className="path-step" data-now="" style={{ "--i": 0 } as React.CSSProperties}>
            <span className="path-dot" aria-hidden />
            <div className="path-body">
              <b className="path-round">{before.stage ?? "Avant le tableau"}</b>
              {before.next ? <Rivals teams={before.next.opponents.filter((o): o is TeamRef => o !== null && !isTeam(o, team))} known /> : <span className="path-wait">Sa place dans le tableau n&apos;est pas encore connue</span>}
              {before.left > 0 && (
                <span className="path-when">
                  {[when(before.next, now), before.left > 1 && `puis ${before.left - 1} autre${before.left > 2 ? "s" : ""} match${before.left > 2 ? "s" : ""}`].filter(Boolean).join(", ")}
                </span>
              )}
            </div>
          </li>
        )}
        {steps.map((s, i) => (
          <Step key={i} step={s} i={i + (before ? 1 : 0)} current={!before && i === 0} final={i === steps.length - 1} quiet={Boolean(before)} now={now} />
        ))}
      </ol>
    </section>
  );
}

function Step({ step, i, current, final, quiet, now }: { step: PathStep; i: number; current: boolean; final: boolean; quiet: boolean; now: number }) {
  const date = when(step.match, now);
  const body = (
    <>
      <b className="path-round">{roundFr(step.round)}</b>
      {step.opponents.length ? <Rivals teams={step.opponents} known={step.known} /> : !quiet && <span className="path-wait">{step.note ?? "Adversaire à déterminer"}</span>}
      {date && <span className="path-when">{date}</span>}
    </>
  );
  return (
    <li className="path-step" data-now={current ? "" : undefined} data-final={final ? "" : undefined} style={{ "--i": i } as React.CSSProperties}>
      <span className="path-dot" aria-hidden>
        {final && (
          <svg viewBox="0 0 24 24">
            <path d="M7 4h10v5a5 5 0 0 1-10 0V4Zm0 2H4v1a3 3 0 0 0 3 3m10-4h3v1a3 3 0 0 1-3 3m-5 4v3m-4 3h8" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        )}
      </span>
      {step.known && step.match ? (
        <Link href={matchHref(step.match)} className="path-body">
          {body}
        </Link>
      ) : (
        <div className="path-body">{body}</div>
      )}
    </li>
  );
}

/** « A, B ou C ». */
const oneOf = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} ou ${names.at(-1)}` : names[0]);

/** L'adversaire, ou ceux qui peuvent l'être. */
function Rivals({ teams, known }: { teams: TeamRef[]; known: boolean }) {
  return (
    <span className="path-rivals" data-known={known ? "" : undefined}>
      <span className="path-logos">
        {teams.slice(0, NAMED_MAX).map((t) => (
          <Logo key={t.page ?? t.name} team={t} size={24} />
        ))}
      </span>
      <span className="path-names">{teams.length > NAMED_MAX ? `${teams.length} équipes possibles` : oneOf(teams.map((t) => (known ? t.name : (t.short ?? t.name))))}</span>
    </span>
  );
}
