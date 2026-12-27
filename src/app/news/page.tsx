import type { Metadata } from "next";
import Link from "next/link";
import { GAME_IDS, GAMES } from "@/config/follow";
import { Pills } from "@/components/Pills";
import { Logo } from "@/components/Logo";
import { cn, Empty, SectionTitle } from "@/components/ui";
import { PageWait } from "@/components/PageWait";
import { teamPath, teamsOf } from "@/lib/derive";
import { dayLabel, relative } from "@/lib/format";
import { loadView } from "@/lib/load-view";
import { mercato, type MercatoRow } from "@/lib/mercato";
import { FEEDS } from "@/lib/news";
import type { GameId, NewsItem, Snapshot, TeamRef } from "@/lib/types";

export const metadata: Metadata = { title: "News" };
type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** En dessous, le filtre « circuit » laisserait la colonne presque vide : on montre tout le mercato. */
const MIN_NOTABLE = 6;
const MERCATO_MAX = 40;

const noonOf = (day: string) => Date.parse(`${day}T12:00:00Z`) / 1000;
const liquipedia = (wiki: GameId, page: string) => `https://liquipedia.net/${wiki}/${encodeURIComponent(page.replace(/ /g, "_")).replace(/%2F/g, "/")}`;

export default function NewsPage(props: { searchParams: SearchParams }) {
  return (
    <PageWait>
      <NewsContent {...props} />
    </PageWait>
  );
}

async function NewsContent({ searchParams }: { searchParams: SearchParams }) {
  const sp = await searchParams;
  const snap = await loadView();
  const now = Date.now() / 1000;
  const games = GAME_IDS.filter((g) => teamsOf(snap).some((t) => t.game === g));
  const wanted = first(sp.jeu);
  const game = games.find((g) => g === wanted || GAMES[g].short.toLowerCase() === wanted?.toLowerCase());
  const href = (patch: Record<string, string | null>) => {
    const q = new URLSearchParams();
    const next = { jeu: game ?? null, mercato: first(sp.mercato) ?? null, ...patch };
    for (const [k, v] of Object.entries(next)) if (v) q.set(k, v);
    const s = q.toString();
    return s ? `/news?${s}` : "/news";
  };

  const items = (game ? [game] : games)
    .flatMap((g) => (snap.news?.[g]?.items ?? []).map((i) => ({ ...i, wiki: g })))
    .sort((a, b) => (b.at ?? "").localeCompare(a.at ?? ""))
    .slice(0, 40);

  const all = mercato(snap, game);
  const notable = all.filter((r) => r.notable);
  const wide = first(sp.mercato) === "tout" || notable.length < MIN_NOTABLE;
  const shown = (wide ? all : notable).slice(0, MERCATO_MAX);
  const days = new Map<string, MercatoRow[]>();
  for (const r of shown) days.set(r.date, [...(days.get(r.date) ?? []), r]);

  const fetched = (game ? [game] : games).map((g) => snap.news?.[g]?.fetchedAt).filter(Boolean).sort().at(-1);

  return (
    <div className="space-y-8">
      <header>
        <h1 className="brand-text display text-5xl sm:text-7xl">News</h1>
        <p className="mt-1 text-sm text-dim">
          Le mercato et l&apos;actu de {game ? GAMES[game].label : "tes jeux"}, au-delà de tes équipes.
          {fetched && <span className="text-faint"> Actus relues {relative(Date.parse(fetched) / 1000, now)}.</span>}
        </p>
      </header>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Pills skew label="Filtrer par jeu">
          {[undefined, ...games].map((g) => (
            <Link key={g ?? "all"} href={href({ jeu: g ?? null })} data-game={g} data-on={game === g ? "" : undefined} className="pill pill-game">
              {g ? GAMES[g].short : "Tout"}
            </Link>
          ))}
        </Pills>
      </div>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <section>
          <SectionTitle aside={<span className="text-xs text-faint">{sources(game ? [game] : games)}</span>}>Actus</SectionTitle>
          {items.length ? (
            <ol className="space-y-2">
              {items.map((i) => (
                <NewsCard key={i.link} item={i} wiki={i.wiki} now={now} showGame={!game} />
              ))}
            </ol>
          ) : (
            <Empty>Les actus arrivent avec la prochaine synchronisation (toutes les 30 minutes).</Empty>
          )}
        </section>

        <section>
          <SectionTitle
            aside={
              notable.length >= MIN_NOTABLE ? (
                <Pills label="Mouvements affichés" className="pills-round text-xs">
                  <Link href={href({ mercato: null })} data-on={!wide ? "" : undefined} className="pill">
                    Circuit
                  </Link>
                  <Link href={href({ mercato: "tout" })} data-on={wide ? "" : undefined} className="pill">
                    Tout
                  </Link>
                </Pills>
              ) : undefined
            }
          >
            Mercato
          </SectionTitle>
          {shown.length ? (
            <div className="space-y-5">
              {[...days].map(([day, rows]) => (
                <div key={day}>
                  <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-faint">{dayLabel(noonOf(day), now)}</h3>
                  <ol className="space-y-1.5">
                    {rows.map((r, i) => (
                      <TransferLine key={`${day}-${i}`} row={r} snap={snap} showGame={!game} />
                    ))}
                  </ol>
                </div>
              ))}
              <p className="text-xs text-faint">Source : Liquipedia (Portal:Transfers), licence CC BY-SA.</p>
            </div>
          ) : (
            <Empty>Le mercato arrive avec la prochaine synchronisation.</Empty>
          )}
        </section>
      </div>
    </div>
  );
}

function sources(games: GameId[]): string {
  const names = new Set(games.flatMap((g) => FEEDS[g].map((f) => f.name)));
  return [...names].join(" · ");
}

function NewsCard({ item, wiki, now, showGame }: { item: NewsItem; wiki: GameId; now: number; showGame: boolean }) {
  const at = item.at ? Date.parse(item.at) / 1000 : undefined;
  return (
    <li data-game={wiki}>
      <a href={item.link} target="_blank" rel="noopener noreferrer" className="news-card panel lift">
        <span className="news-meta">
          {showGame && <span className="news-game">{GAMES[wiki].short}</span>}
          <span>{item.source}</span>
          {at && <span className="text-faint">{relative(at, now)}</span>}
        </span>
        <span className="news-title">{item.title}</span>
        {item.summary && <span className="news-summary">{item.summary}</span>}
      </a>
    </li>
  );
}

/** Ce que Liquipedia écrit à la place d'une équipe. */
const STATUS: Record<string, string> = { Retired: "Retraité", Inactive: "Inactif", Coach: "Coach", Substitute: "Remplaçant" };

function TransferLine({ row, snap, showGame }: { row: MercatoRow; snap: Snapshot; showGame: boolean }) {
  const side = (t: TeamRef | undefined, role: string | undefined, align: "start" | "end") => {
    const path = t ? teamPath(snap, row.wiki, t) : undefined;
    const body = (
      <>
        {t ? <Logo team={t} size={20} /> : null}
        <span className="truncate">{t ? (t.short ?? t.name) : role ? (STATUS[role] ?? role) : "Sans équipe"}</span>
      </>
    );
    return (
      <span className={cn("transfer-team", align === "end" && "transfer-team-end", !t && "text-faint")}>
        {path ? (
          <Link href={path} className="transfer-team-link" title={t?.name}>
            {body}
          </Link>
        ) : (
          body
        )}
        {t && role && <span className="transfer-role">{role}</span>}
      </span>
    );
  };
  return (
    <li data-game={row.wiki} className={cn("transfer-line", row.mine && "is-mine")}>
      <span className="transfer-players">
        {showGame && <span className="news-game">{GAMES[row.wiki].short}</span>}
        {row.players.map((p, i) => (
          <span key={`${p.name}-${i}`}>
            {p.page ? (
              <a href={liquipedia(row.wiki, p.page)} target="_blank" rel="noopener noreferrer" className="font-semibold hover:text-white">
                {p.name}
              </a>
            ) : (
              <span className="font-semibold">{p.name}</span>
            )}
            {i < row.players.length - 1 && <span className="text-faint">,</span>}
          </span>
        ))}
        {row.ref && (
          <a href={row.ref} target="_blank" rel="noopener noreferrer" className="transfer-ref" title="L'annonce">
            annonce ↗
          </a>
        )}
      </span>
      <span className="transfer-move">
        {side(row.from, row.fromRole, "end")}
        <span className="transfer-arrow" aria-label="vers">
          →
        </span>
        {side(row.to, row.toRole, "start")}
      </span>
    </li>
  );
}
