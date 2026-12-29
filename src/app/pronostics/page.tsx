import type { Metadata } from "next";
import Link from "next/link";
import { GAME_IDS, GAMES } from "@/config/follow";
import { ExactMoment } from "@/components/Moments";
import { type BoardLine, PronoBoard } from "@/components/PronoBoard";
import { PronoReveal } from "@/components/PronoReveal";
import { Logo } from "@/components/Logo";
import { Piece } from "@/components/Piece";
import { cn, Empty, Num, SectionTitle } from "@/components/ui";
import { PageWait } from "@/components/PageWait";
import { findMatch, findPickMatch, matchHref, predictionResult, resolvePredictions, teamById } from "@/lib/derive";
import { isAdmin } from "@/lib/admin";
import { clock, dayLabel, shortDate } from "@/lib/format";
import { awaitingPick } from "@/lib/picks";
import { revealedIds } from "@/lib/reveal-store";
import { largeLogo, teamColors } from "@/lib/team-colors";
import { loadSnapshot } from "@/lib/load-snapshot";
import { loadView } from "@/lib/load-view";
import { matchMorph } from "@/lib/morph-attrs";
import { loadPredictions } from "@/lib/prediction-store";
import { judge, possibleScores, type Verdict } from "@/lib/predictions";
import type { TeamRef } from "@/lib/types";

export const metadata: Metadata = { title: "Pronostics" };
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const ANY_FORMAT: [number, number][] = [3, 5, 7]
  .flatMap((bo) => possibleScores(bo) ?? [])
  .filter(([a, b], i, all) => all.findIndex(([x, y]) => x === a && y === b) === i)
  // Rangés par format : 2–0 2–1, puis 3–0 3–1 3–2, puis 4–0 … 4–3.
  .sort((p, q) => Math.max(...p) - Math.max(...q) || Math.min(...p) - Math.min(...q));

/** Un verdict plus vieux que ça est déjà connu : on ne le cache plus derrière une carte à retourner. */
const REVEAL_WINDOW_S = 4 * 86400;

const percent = (n: number, d: number) => (d ? `${Math.round((100 * n) / d)} %` : "—");

export default function PredictionsPage(props: { searchParams: SearchParams }) {
  return (
    <PageWait>
      <PredictionsContent {...props} />
    </PageWait>
  );
}

async function PredictionsContent({ searchParams }: { searchParams: SearchParams }) {
  // L'historique garde tous les pronos donnés ; seul le plateau « à faire » suit les équipes cochées sur cet appareil.
  const [snap, view, stored, admin, revealed] = await Promise.all([loadSnapshot(), loadView(), loadPredictions(), isAdmin(), revealedIds()]);
  const lost = (await searchParams).prono === "introuvable";
  const now = Date.now() / 1000;
  // Les pronos donnés contre « à déterminer » prennent l'adversaire connu depuis, et un match pronostiqué
  // deux fois ne compte qu'une fois (le dernier score donné).
  const predictions = resolvePredictions(snap, stored);

  const rows = Object.entries(predictions)
    .map(([id, p]) => {
      const found = findMatch(snap, id) ?? findPickMatch(snap, p);
      // Un pronostic donné avant que Liquipedia publie l'heure n'en garde pas : on prend celle du match,
      // connue depuis, sinon le moment où il a été donné. Sans date, il restait en tête de l'historique.
      const when = p.timestamp ?? found?.o.match.timestamp ?? Date.parse(p.at) / 1000;
      const result = predictionResult(snap, id, { ...p, timestamp: p.timestamp ?? found?.o.match.timestamp });
      const verdict: Verdict | undefined = result ? judge(p, result) : undefined;
      const team = teamById(snap, p.teamId);
      return { id, p, when, found, result, verdict, team };
    })
    .sort((a, b) => b.when - a.when);

  const judged = rows.filter((r) => r.verdict);
  const points = judged.reduce((n, r) => n + r.verdict!.points, 0);
  const exact = judged.filter((r) => r.verdict!.exact).length;
  const winners = judged.filter((r) => r.verdict!.winner).length;
  const pending = rows.length - judged.length;

  const side = (ref: TeamRef) => ({ name: ref.name, short: ref.short ?? ref.name, logo: largeLogo(ref), color: teamColors(ref)?.a });
  // Le plateau de la semaine : les matchs sans pronostic. Un match sans date connue se pronostique aussi.
  const lines: BoardLine[] = admin
    ? awaitingPick(view, stored, now, 7 * 86400, { undated: true }).flatMap(({ match: m, us, them }) =>
        them
          ? [
              {
                id: m.id,
                game: m.wiki,
                us: side(us),
                them: side(them),
                when: m.timestamp === undefined ? "Date à venir" : `${dayLabel(m.timestamp, now)} · ${m.timeTbd ? "heure à venir" : clock(m.timestamp)}`,
                tournament: m.tournament?.name,
                // Format inconnu (Liquipedia ne l'a pas encore écrit) : les scores d'un Bo3, d'un Bo5 et d'un Bo7.
                scores: possibleScores(m.bestOf) ?? ANY_FORMAT,
                format: m.bestOf ? `Bo${m.bestOf}` : undefined,
              },
            ]
          : [],
      )
    : [];

  const byGame = GAME_IDS.map((g) => {
    const of = judged.filter((r) => r.p.wiki === g);
    return { game: g, count: of.length, points: of.reduce((n, r) => n + r.verdict!.points, 0), winners: of.filter((r) => r.verdict!.winner).length };
  }).filter((g) => g.count);

  return (
    <div className="space-y-10">
      <div>
        <header className="board-top" aria-label="Bilan des pronostics">
          <h1 className="board-title display">
            <Piece name="buzzer" className="board-piece" />
            <span>Pronos</span>
          </h1>
          <Cell label="Points" value={<Num value={points} />} big />
          <Cell label="Exacts" value={<Num value={exact} />} detail={judged.length ? `sur ${judged.length}` : undefined} />
          <Cell label="Vainqueurs" value={percent(winners, judged.length)} detail={judged.length ? `${winners} sur ${judged.length}` : undefined} />
          <Cell label="En attente" value={<Num value={pending} />} />
        </header>
        <p className="mt-3 text-sm text-dim">Score exact : 3 points. Bon vainqueur : 1 point. On pronostique ici ou depuis la feuille de chaque match, jusqu&apos;au coup d&apos;envoi.</p>
      </div>

      {lost && <div className="rounded-xl border border-loss/30 bg-loss/10 px-4 py-3 text-sm text-loss">Ce match n&apos;est plus connu du site.</div>}

      {lines.length > 0 && (
        <section>
          <SectionTitle aside={<span className="text-xs text-faint">{lines.length} match{lines.length > 1 ? "s" : ""} cette semaine</span>}>Sur le plateau</SectionTitle>
          <PronoBoard lines={lines} />
        </section>
      )}

      {byGame.length > 0 && (
        <section className="board-strip" aria-label="Points par jeu">
          <span className="board-strip-title display">Par jeu</span>
          {byGame.map((g) => (
            <span key={g.game} data-game={g.game} className="board-strip-cell">
              <span className="board-strip-dot" />
              <span className="text-dim">{GAMES[g.game].short}</span>
              <b className="score text-xl text-ink">{g.points}</b>
              <span className="text-xs text-faint">pts · {percent(g.winners, g.count)}</span>
            </span>
          ))}
        </section>
      )}

      <section>
        <SectionTitle>Résultats</SectionTitle>
        {rows.length ? (
          <ol className="space-y-1.5">
            {rows.map(({ id, p, when, found, result, verdict, team }) => {
              const us: TeamRef = found?.o.us ?? { name: team?.page ?? p.teamId, page: team?.page };
              const them: TeamRef = found?.o.them ?? { name: p.opponent.name, page: p.opponent.page };
              const tone = verdict ? (verdict.points === 3 ? "exact" : verdict.points === 1 ? "winner" : "miss") : "wait";
              const face = (
                <>
                  <span className="result-side">
                    <Logo team={us} size={22} />
                    <span className="truncate">{us.short ?? us.name}</span>
                  </span>
                  <span className="result-real score">{result ? `${result.us}–${result.them}` : "vs"}</span>
                  <span className="result-side result-side-b">
                    <span className="truncate">{them.short ?? them.name}</span>
                    <Logo team={them} size={22} />
                  </span>
                </>
              );
              return (
                <li key={id} data-game={p.wiki} data-tone={tone} className="result-line">
                  <span className="result-date">{shortDate(when, now)}</span>
                  <span className="min-w-0">
                    {found ? (
                      <Link href={matchHref(found.o.match)} {...matchMorph(found.o.us, found.o.them)} className="result-face hover:text-white">
                        {face}
                      </Link>
                    ) : (
                      <span className="result-face">{face}</span>
                    )}
                    {p.tournament && <span className="block truncate text-xs text-faint">{p.tournament}</span>}
                  </span>
                  <span className="result-pick" title="Mon prono">
                    <span className="result-pick-label">prono</span>
                    <span className="score text-lg">
                      {p.us}–{p.them}
                    </span>
                  </span>
                  <span className="result-verdict">
                    {verdict ? (
                      <PronoReveal id={id} covered={Boolean(result && now - when < REVEAL_WINDOW_S && !revealed.has(id))} verdict={verdict}>
                        <span className={cn("verdict-pill", `verdict-${tone}`)}>
                          {verdict.exact ? "Exact · +3" : verdict.winner ? "Vainqueur · +1" : "Raté · 0"}
                          {verdict.exact && <ExactMoment id={id} />}
                        </span>
                      </PronoReveal>
                    ) : (
                      <span className="text-xs text-faint">{when > now ? "à venir" : "en attente"}</span>
                    )}
                  </span>
                </li>
              );
            })}
          </ol>
        ) : (
          <Empty piece={<Piece name="buzzer" />}>Aucun pronostic pour l&apos;instant. Ouvre un match à venir (« Détails du match ») pour donner ton score.</Empty>
        )}
      </section>
    </div>
  );
}

function Cell({ label, value, detail, big }: { label: string; value: React.ReactNode; detail?: string; big?: boolean }) {
  return (
    <div className={cn("board-cell", big && "board-cell-big")}>
      <span className="board-cell-label">{label}</span>
      <span className="score board-cell-value">{value}</span>
      {detail && <span className="board-cell-detail">{detail}</span>}
    </div>
  );
}
