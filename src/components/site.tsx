import Link from "next/link";
import { after } from "next/server";
import { GAME_IDS, GAMES } from "@/config/follow";
import { liveSoon, matchHref, recentFeed, statusOf, teamsOf, upcomingFeed } from "@/lib/derive";
import { clock, dayKey, relative, shortDate } from "@/lib/format";
import { isAdmin } from "@/lib/admin";
import { loadSnapshot } from "@/lib/load-snapshot";
import { loadView } from "@/lib/load-view";
import { awaitingPick, PICK_SOON_S } from "@/lib/picks";
import { loadPredictions } from "@/lib/prediction-store";
import { markSvg } from "@/lib/brand-mark";
import { matchMorph, teamMorph } from "@/lib/morph-attrs";
import { hasFreshWin } from "@/lib/orbit-signal";
import { autoRefresh, STALE_MS } from "@/lib/sync/auto";
import { accentOf, largeLogo, teamColors } from "@/lib/team-colors";
import { LiveRefresher } from "./LiveRefresher";
import { LiveSignal } from "./LiveSignal";
import { ScoreToast } from "./ScoreToast";
import { NavIndicator, NavLink } from "./Motion";
import { PageShape } from "./PageWait";
import { InstallButton } from "./Pwa";
import { TeamsMenu } from "./TeamsMenu";
import { Logo } from "./Logo";

/**
 * Le fil d'information sous l'en-tête : ce qui se joue, ce qui vient, ce qui s'est joué.
 * Il défile en boucle, s'arrête au survol, et reste un simple défilement manuel pour qui
 * a désactivé les animations.
 */
function Ticker({ snap, now }: { snap: Awaited<ReturnType<typeof loadSnapshot>>; now: number }) {
  const upcoming = upcomingFeed(snap).filter((o) => statusOf(o.match, now) !== "stale").slice(0, 6);
  const results = recentFeed(snap).slice(0, 10);
  if (!upcoming.length && !results.length) return null;
  const items = (
    <div aria-hidden={false}>
      {upcoming.map((o) => {
        const status = statusOf(o.match, now);
        const isLive = status === "live";
        return (
          <Link key={o.match.id} href={matchHref(o.match)} data-game={o.match.wiki} style={accentOf(o.us)} {...matchMorph(o.us, o.them)} className="flex shrink-0 items-center gap-2 text-xs text-dim transition-colors hover:text-ink">
            {isLive ? (
              <span className="flex items-center gap-1.5 font-display font-extrabold italic tracking-wider text-live">
                <span className="live-dot size-1.5 rounded-full bg-live" />
                LIVE
              </span>
            ) : (
              <span className="font-display font-bold italic text-[var(--accent)]">
                {o.match.timestamp ? `${dayKey(o.match.timestamp) === dayKey(now) ? "" : `${shortDate(o.match.timestamp, now)} `}${o.match.timeTbd ? "" : clock(o.match.timestamp)}` : "À venir"}
              </span>
            )}
            <Logo team={o.us} size={14} />
            <span className="font-medium text-ink">{o.us.short ?? o.us.name}</span>
            <span className="text-faint">{isLive ? `${o.usScore ?? 0} – ${o.themScore ?? 0}` : "vs"}</span>
            <Logo team={o.them} size={14} />
            <span className="font-medium text-ink">{o.them?.short ?? o.them?.name ?? "?"}</span>
          </Link>
        );
      })}
      {results.map((r) => {
        const body = (
          <>
            <span className={r.result === "win" ? "font-display font-extrabold italic text-win" : r.result === "loss" ? "font-display font-extrabold italic text-loss" : "font-display font-extrabold italic text-dim"}>
              {r.result === "win" ? "V" : r.result === "loss" ? "D" : "N"}
            </span>
            <span className="font-medium text-ink">{r.team.page}</span>
            <span className="font-display font-bold tabular-nums text-ink">
              {r.usScore}–{r.themScore}
            </span>
            <Logo team={r.opponent} size={14} />
            <span className="text-dim">{r.opponent?.short ?? r.opponent?.name}</span>
          </>
        );
        return r.matchId ? (
          <Link key={`${r.team.id}-${r.timestamp}`} href={`/match/${encodeURIComponent(r.matchId)}`} {...matchMorph({ name: r.team.page, page: r.team.page }, r.opponent)} className="flex shrink-0 items-center gap-2 text-xs transition-opacity hover:opacity-80">
            {body}
          </Link>
        ) : (
          <span key={`${r.team.id}-${r.timestamp}`} className="flex shrink-0 items-center gap-2 text-xs">
            {body}
          </span>
        );
      })}
    </div>
  );
  return (
    <div className="ticker" aria-label="Fil des matchs">
      <div className="ticker-track py-1.5" style={{ "--ticker-duration": `${(upcoming.length + results.length) * 7}s` } as React.CSSProperties}>
        {items}
        {/* Deuxième copie : la boucle se referme sans à-coup. Masquée aux lecteurs d'écran. */}
        <div aria-hidden inert>
          {items.props.children}
        </div>
      </div>
    </div>
  );
}

/** Dans le menu, le nom court : la page de l'équipe garde le nom complet. */
const NAV_LABELS: Record<string, string> = { "Paris Gentle Mates": "Paris", "Team Vitality": "Vitality" };
/** Au-delà, le menu n'en montre que deux et range la liste entière dans un panneau. */
const NAV_TEAMS = 3;

/** Les dessins du menu. */
const ICONS = {
  soir: <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z" strokeLinejoin="round" />,
  calendrier: (
    <>
      <rect x="3.5" y="5" width="17" height="15" rx="2.5" />
      <path d="M3.5 10h17M8 3v4M16 3v4" strokeLinecap="round" />
    </>
  ),
  pronos: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="4.5" />
      <circle cx="12" cy="12" r="1" fill="currentColor" />
    </>
  ),
  news: (
    <>
      <path d="M5 4.5h11.5v14a2 2 0 0 0 2 2H6.5A2.5 2.5 0 0 1 4 18V5.5a1 1 0 0 1 1-1Z" strokeLinejoin="round" />
      <path d="M16.5 9H20v9.5a2 2 0 0 1-2 2M7.5 8.5h5.5M7.5 12h5.5M7.5 15.5h3.5" strokeLinecap="round" />
    </>
  ),
};

function NavIcon({ name }: { name: keyof typeof ICONS }) {
  return (
    <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
      {ICONS[name]}
    </svg>
  );
}

function Brand() {
  return (
    <Link href="/" className="group flex items-center gap-2">
      <Mark className="size-7" />
      <span className="brand-text display text-2xl tracking-[0.1em]">CLUTCH</span>
    </Link>
  );
}

function SettingsLink() {
  return (
    <Link href="/reglages" className="shrink-0 rounded-lg p-1.5 text-faint transition-colors hover:bg-panel-2 hover:text-ink" title="Réglages">
      <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
        <circle cx="12" cy="12" r="3" />
        <path
          d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"
          strokeLinejoin="round"
        />
      </svg>
    </Link>
  );
}

/**
 * L'en-tête d'avant l'en-tête : le même, sans rien qui dépende de l'appareil ni des matchs. Il part avec la forme de
 * la page, prête d'avance, et le vrai prend sa place sans que rien ne bouge : mêmes hauteurs, mêmes liens.
 */
export function HeaderShell() {
  return (
    <>
      <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 z-30 h-[env(safe-area-inset-top)] bg-bg" />
      <header className="sticky top-[env(safe-area-inset-top)] z-20 border-b border-line/70 bg-bg/80 backdrop-blur-md">
        <div className="site-bar mx-auto flex h-14 w-full max-w-6xl items-center gap-4 px-4 sm:px-6">
          {/* La place du pingouin Orbit, qui n'arrive qu'une fois : avec le vrai en-tête. */}
          <span aria-hidden className="size-10 shrink-0" />
          <Brand />
          <nav className="site-nav -mx-1 flex min-w-0 flex-1 items-center gap-1 overflow-x-auto px-1 py-1">
            {(
              [
                ["/ce-soir", "soir", "Ce soir"],
                ["/calendrier", "calendrier", "Calendrier"],
                ["/pronostics", "pronos", "Pronos"],
                ["/news", "news", "News"],
              ] as const
            ).map(([href, icon, label]) => (
              <Link key={href} href={href} title={label} className="nav-link">
                <NavIcon name={icon} />
                <span className="hidden lg:inline">{label}</span>
              </Link>
            ))}
          </nav>
          <SettingsLink />
        </div>
      </header>
      <div className="ticker" aria-hidden>
        <div className="ticker-track py-1.5">
          <div className="text-xs">&nbsp;</div>
        </div>
      </div>
    </>
  );
}

export async function SiteHeader() {
  // Le menu et les fils montrent les équipes cochées sur cet appareil ; la synchro, elle, lit toutes les équipes.
  const [snap, full] = await Promise.all([loadView(), loadSnapshot()]);
  const now = Date.now() / 1000;
  const live = liveSoon(snap, now);
  const teams = teamsOf(snap);
  const many = teams.length > NAV_TEAMS;
  const inNav = many ? teams.slice(0, NAV_TEAMS - 1) : teams;
  // Les pronostics à faire d'ici demain : seul le navigateur déverrouillé peut pronostiquer.
  const toPick = (await isAdmin()) ? awaitingPick(snap, await loadPredictions(), now, PICK_SOON_S).length : 0;
  // Après l'envoi de la page : synchro de secours ou mode « match en cours », si besoin.
  after(() => autoRefresh(full).catch((e) => console.error("[clutch] passe de secours :", e)));
  return (
    <>
    {/*
      Installée sur iPhone, l'appli s'étend sous la barre d'état. L'en-tête commence
      juste en dessous et y reste collé ; un aplat fixe garde cette bande opaque.
      Ailleurs, la marge vaut 0.
    */}
    <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 z-30 h-[env(safe-area-inset-top)] bg-bg" />
    <header className="sticky top-[env(safe-area-inset-top)] z-20 border-b border-line/70 bg-bg/80 backdrop-blur-md">
      <div className="site-bar mx-auto flex h-14 w-full max-w-6xl items-center gap-4 px-4 sm:px-6" data-many={many ? "" : undefined}>
        {/* Le réseau Orbit tient dans cette barre : un pingouin, qui mène au hub et fête les victoires. « Idée ou bug » est en pied de page. */}
        <orbit-header app-name="Clutch" theme="esport" pastille mood={hasFreshWin(snap, now) ? "victoire" : undefined} />
        <Brand />
        <nav className="site-nav -mx-1 flex min-w-0 flex-1 items-center gap-1 overflow-x-auto px-1 py-1">
          <NavLink href="/ce-soir" title="Ce soir">
            <NavIcon name="soir" />
            <span className="hidden lg:inline">Ce soir</span>
          </NavLink>
          <NavLink href="/calendrier" title="Calendrier">
            <NavIcon name="calendrier" />
            <span className="hidden lg:inline">Calendrier</span>
          </NavLink>
          <NavLink href="/pronostics" title={toPick ? `Pronostics · ${toPick} à faire d'ici demain` : "Pronostics"}>
            <NavIcon name="pronos" />
            <span className="hidden lg:inline">Pronos</span>
            {toPick > 0 && (
              <span className="nav-badge" aria-label={`${toPick} à faire`}>
                {toPick}
              </span>
            )}
          </NavLink>
          <NavLink href="/news" title="News : mercato et actus de mes jeux">
            <NavIcon name="news" />
            <span className="hidden lg:inline">News</span>
          </NavLink>
          <span className="mx-1 h-5 w-px shrink-0 bg-line" aria-hidden />
          {inNav.map((t) => {
            const data = snap.teams[t.id];
            return (
              <NavLink key={t.id} href={`/equipe/${t.id}`} game={t.game} style={accentOf({ name: t.page, page: t.page, logo: data?.logo })} morph={teamMorph({ name: t.page, page: t.page, logo: data?.logo })} title={`${t.page} · ${GAMES[t.game].label}`}>
                <Logo team={{ name: t.page, logo: data?.logo }} size={18} />
                <span className="hidden md:inline">{NAV_LABELS[t.page] ?? t.page}</span>
                <span className="font-display text-[11px] font-bold tracking-wider text-[var(--accent)]">
                  {GAMES[t.game].short}
                </span>
              </NavLink>
            );
          })}
          <NavIndicator />
        </nav>
        {many && (
          <TeamsMenu count={teams.length} shown={inNav.map((t) => t.id)}>
            {GAME_IDS.filter((g) => teams.some((t) => t.game === g)).map((g) => (
              <section key={g} data-game={g}>
                <h2 className="follow-game-name">{GAMES[g].label}</h2>
                <ul>
                  {teams
                    .filter((t) => t.game === g)
                    .map((t) => (
                      <li key={t.id}>
                        <Link href={`/equipe/${t.id}`}>
                          <Logo team={{ name: t.page, logo: snap.teams[t.id]?.logo }} size={22} />
                          <span className="truncate">{t.page}</span>
                        </Link>
                      </li>
                    ))}
                </ul>
              </section>
            ))}
            <Link href="/reglages#suivi" className="teams-choose">
              Choisir les équipes à suivre
            </Link>
          </TeamsMenu>
        )}
        <Freshness checkedAt={snap.checkedAt ?? snap.updatedAt} />
        <InstallButton />
        <SettingsLink />
      </div>
      <StaleBanner checkedAt={snap.checkedAt ?? snap.updatedAt} now={now} />
      <LiveRefresher active={live} />
      <LiveSignal
        matches={upcomingFeed(snap)
          .filter((o) => statusOf(o.match, now) === "live")
          .map((o) => ({ label: `${o.us.short ?? o.us.name}–${o.them?.short ?? o.them?.name ?? "?"}`, score: `${o.usScore ?? 0}–${o.themScore ?? 0}` }))}
      />
    </header>
    <ScoreToast
      live={upcomingFeed(snap)
        .filter((o) => statusOf(o.match, now) === "live")
        .map((o) => ({
          id: o.match.id,
          href: matchHref(o.match),
          us: { name: o.us.short ?? o.us.name, logo: largeLogo(o.us) },
          them: { name: o.them?.short ?? o.them?.name ?? "?", logo: o.them ? largeLogo(o.them) : undefined },
          usScore: Number(o.usScore ?? 0),
          themScore: Number(o.themScore ?? 0),
          color: teamColors(o.us)?.a,
        }))}
      done={recentFeed(snap)
        .filter((r) => now - r.timestamp < 8 * 3600)
        .map((r) => {
          const us = { name: r.team.page, page: r.team.page, logo: snap.teams[r.team.id]?.logo };
          return {
            id: r.matchId ?? `${r.team.id}:${r.timestamp}`,
            href: r.matchId ? `/match/${encodeURIComponent(r.matchId)}` : undefined,
            us: { name: NAV_LABELS[r.team.page] ?? r.team.page, logo: largeLogo(us) },
            them: { name: r.opponent?.short ?? r.opponent?.name ?? "?", logo: r.opponent ? largeLogo(r.opponent) : undefined },
            score: `${r.usScore}–${r.themScore}`,
            result: r.result,
            color: teamColors(us)?.a,
          };
        })}
    />
    <Ticker snap={snap} now={now} />
    </>
  );
}

/** Le même dessin que l'icône de l'appli (src/lib/brand-mark.ts). Au survol, la coupure s'ouvre un peu plus. */
function Mark({ className }: { className?: string }) {
  return <span className={`brand-mark ${className ?? ""}`} aria-hidden dangerouslySetInnerHTML={{ __html: markSvg({ rounded: true, id: "entete" }) }} />;
}

/** Heure de la dernière vérification par la synchro (signal de vie publié au moins toutes les 2 h). */
function Freshness({ checkedAt }: { checkedAt?: string | null }) {
  if (!checkedAt) return <span className="shrink-0 text-xs text-faint">jamais synchronisé</span>;
  const ts = Date.parse(checkedAt) / 1000;
  const now = Date.now() / 1000;
  return (
    <span className="hidden shrink-0 text-xs text-faint sm:block" title={`Données vérifiées ${relative(ts, now)}`}>
      {dayKey(ts) === dayKey(now) ? clock(ts) : shortDate(ts, now)}
    </span>
  );
}

/**
 * La synchro publie au moins toutes les deux heures : au-delà de 2 h 30 sans
 * nouvelles, elle est en retard. La visite a déjà lancé une passe de secours.
 */
function StaleBanner({ checkedAt, now }: { checkedAt?: string | null; now: number }) {
  if (!checkedAt) return null;
  const ts = Date.parse(checkedAt) / 1000;
  if ((now - ts) * 1000 < STALE_MS) return null;
  return (
    <div className="border-t border-cs/30 bg-cs/10 px-4 py-1.5 text-center text-xs text-cs">
      Données vérifiées {relative(ts, now)} : la synchronisation automatique a pris du retard. Une mise à jour vient
      d&apos;être lancée, recharge la page dans une minute.
    </div>
  );
}

/** La forme d'une page en attendant le serveur. Affiché seulement si la réponse tarde (voir fx.css). */
export function NavSkeleton() {
  return (
    <div className="nav-skeleton" aria-hidden>
      <PageShape />
    </div>
  );
}

export function SiteFooter() {
  return (
    <footer className="mx-auto w-full max-w-5xl px-4 pb-10 text-xs text-faint sm:px-6">
      <div className="border-t border-line pt-5">
        Données{" "}
        <a href="https://liquipedia.net" target="_blank" rel="noopener noreferrer" className="underline hover:text-dim">
          Liquipedia
        </a>
        , sous licence{" "}
        <a
          href="https://creativecommons.org/licenses/by-sa/3.0/"
          target="_blank"
          rel="noopener noreferrer"
          className="underline hover:text-dim"
        >
          CC BY-SA 3.0
        </a>
        . Chaque compétition renvoie vers sa page source. Horaires à l&apos;heure de Paris.{" "}
        <a
          href="https://orbit-umber-sigma.vercel.app/signaler?projet=clutch"
          target="_blank"
          rel="noopener noreferrer"
          className="underline hover:text-dim"
        >
          Une idée ou un bug ?
        </a>
      </div>
    </footer>
  );
}
