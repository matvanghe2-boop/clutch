import Link from "next/link";
import { GAMES } from "@/config/follow";
import { accentOf, duelVars, largeLogo, smallLogo } from "@/lib/team-colors";
import type { GameId, TeamRef } from "@/lib/types";
import { ArenaCollapse, ArenaDock } from "./Dock";
import { Logo } from "./Logo";
import { cn, GameTag, LiveBadge } from "./ui";
import "@/styles/versus.css";

/** Un logo flou, derrière la scène : chaque équipe éclaire son côté de ses propres couleurs. Flou : la petite version suffit. */
function Backlight({ team, side }: { team: TeamRef | null; side: "left" | "right" }) {
  if (!team?.logo) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- décor : le logo de Liquipedia, sans proxy
    <img src={smallLogo(team)} alt="" aria-hidden referrerPolicy="no-referrer" className="backlight" style={side === "left" ? { left: "-4%" } : { right: "-4%" }} />
  );
}

function Fighter({ team, href, side, dim, lineup }: { team: TeamRef | null; href?: string; side: "left" | "right"; dim?: boolean; lineup?: React.ReactNode }) {
  const name = team?.name ?? "À déterminer";
  return (
    <div className={cn(side === "left" ? "arena-left" : "arena-right", "flex min-w-0 flex-col items-center gap-3 text-center transition-opacity", dim && "opacity-55")}>
      <span className="arena-logo">
        <Logo team={team && { ...team, logo: largeLogo(team) }} size={108} eager className="!size-16 sm:!size-24 lg:!size-28" />
      </span>
      <div className="arena-name w-full min-w-0">
        <div className="display line-clamp-3 break-words text-lg sm:text-2xl lg:text-4xl">
          {href ? (
            <Link href={href} className="transition-colors hover:text-[var(--accent)]">
              {name}
            </Link>
          ) : (
            name
          )}
        </div>
        {team?.short && team.short !== name && <div className="mt-1 text-xs tracking-[0.2em] text-faint">{team.short}</div>}
      </div>
      {lineup && <div className="arena-lineup">{lineup}</div>}
    </div>
  );
}

/** L'affiche : les noms des équipes en très grand, qui défilent derrière elles en sens opposés. */
function Poster({ us, them }: { us: TeamRef | null; them: TeamRef | null }) {
  const row = (team: TeamRef | null, cls: string) => (
    <span className={`poster-row ${cls}`}>
      {Array.from({ length: 8 }, (_, i) => (
        <span key={i}>{team?.name ?? "À déterminer"}</span>
      ))}
    </span>
  );
  return (
    <span className="poster" aria-hidden>
      {row(us, "poster-a")}
      {row(them, "poster-b")}
    </span>
  );
}

/** Le haut de la scène : le jeu, la compétition, l'état. Au téléphone, la compétition a sa propre ligne, entière. */
export function ArenaTop({ game, name, href, live, state }: { game: GameId; name?: string; href?: string; live: boolean; state: string }) {
  const cls = "arena-event order-last basis-full text-sm text-dim sm:order-none sm:min-w-0 sm:flex-1 sm:basis-0 sm:truncate sm:text-xs";
  return (
    <>
      <GameTag game={game} />
      {!name ? null : href ? (
        <Link href={href} className={cn(cls, "hover:text-ink")}>
          {name}
        </Link>
      ) : (
        <span className={cls}>{name}</span>
      )}
      {live ? <LiveBadge className="ml-auto" /> : <span className="display ml-auto shrink-0 text-sm tracking-[0.14em] text-faint">{state}</span>}
    </>
  );
}

/**
 * La scène d'un match, sur l'accueil comme sur sa feuille : les deux équipes se font
 * face, chacune sur sa moitié et dans ses couleurs, et l'enjeu (heure ou score) au centre.
 */
export function Versus({
  us,
  them,
  usHref,
  themHref,
  top,
  center,
  bottom,
  live,
  game,
  dimUs,
  dimThem,
  outcome,
  morph,
  dock,
  lineups,
}: {
  /** Les visages des deux lignes, sous les noms (photos : navigateur déverrouillé seulement). */
  lineups?: [React.ReactNode, React.ReactNode];
  us: TeamRef | null;
  them: TeamRef | null;
  usHref?: string;
  themHref?: string;
  top: React.ReactNode;
  center: React.ReactNode;
  bottom?: React.ReactNode;
  live?: boolean;
  game: string;
  dimUs?: boolean;
  dimThem?: boolean;
  /** Le match est fini : la scène le dit, éclat doré ou couleurs éteintes. */
  outcome?: "win" | "loss" | "draw";
  /** Attributs de transition, quand la scène est aussi un lien (accueil). */
  morph?: Record<`data-${string}`, string>;
  /** Le petit tableau de score qui prend le relais au défilement. */
  dock?: React.ReactNode;
}) {
  return (
    <section data-game={game} data-outcome={outcome} {...morph} style={duelVars(us, them)} className={cn("arena arena-duel", live && "live-ring")}>
      <span className="arena-half arena-half-a" aria-hidden>
        <Backlight team={us} side="left" />
      </span>
      <span className="arena-half arena-half-b" aria-hidden>
        <Backlight team={them} side="right" />
      </span>
      <span className="arena-seam" aria-hidden />
      <Poster us={us} them={them} />
      <div className="relative p-4 sm:p-7">
        <div className="arena-top flex flex-wrap items-center gap-x-2 gap-y-2 text-xs sm:flex-nowrap">{top}</div>
        <div className="mt-6 grid grid-cols-2 items-center gap-x-3 gap-y-5 sm:mt-8 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] sm:gap-6">
          <Fighter team={us} href={usHref} side="left" dim={dimUs} lineup={lineups?.[0]} />
          <div className="arena-center col-span-2 row-start-2 text-center sm:col-span-1 sm:row-start-auto">{center}</div>
          <Fighter team={them} href={themHref} side="right" dim={dimThem} lineup={lineups?.[1]} />
        </div>
        {bottom && <div className="arena-bottom mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4 text-sm sm:mt-8">{bottom}</div>}
      </div>
      {dock && <ArenaDock>{dock}</ArenaDock>}
    </section>
  );
}

/** Le jeu d'une équipe, en plaque à sa couleur : la même structure existe souvent dans plusieurs jeux. */
export function GamePlate({ game, short }: { game: GameId; short?: boolean }) {
  return (
    <span data-game={game} className={cn("game-plate", short && "game-plate-short")}>
      <span>{short ? GAMES[game].short : GAMES[game].label}</span>
    </span>
  );
}

/** Le nom d'une équipe avec son jeu juste à côté : Vitality en Rocket League n'est pas Vitality en CS2. */
export function TeamTitle({ name, game }: { name: string; game: GameId }) {
  return (
    <h1 className="team-title">
      <span className="display min-w-0 break-words text-4xl sm:text-6xl">{name}</span>
      <GamePlate game={game} />
    </h1>
  );
}

/** Le décor d'une page d'équipe : son logo en filigrane, et sa lumière. */
export function TeamHero({ team, game, children, aside }: { team: TeamRef; game: string; children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <section data-game={game} style={accentOf(team)} className="arena arena-solo" data-aside={aside ? "" : undefined}>
      {team.logo && (
        <span className="arena-half" aria-hidden>
          {/* eslint-disable-next-line @next/next/no-img-element -- décor : le logo de Liquipedia, sans proxy */}
          <img src={smallLogo(team)} alt="" referrerPolicy="no-referrer" className="backlight" style={{ left: "-8%", width: "60%" }} />
          {/* eslint-disable-next-line @next/next/no-img-element -- filigrane */}
          <img
            src={largeLogo(team)}
            alt=""
            referrerPolicy="no-referrer"
            className="watermark pointer-events-none absolute -right-10 top-1/2 size-72 -translate-y-1/2 -rotate-12 object-contain opacity-[0.07] sm:size-96"
          />
        </span>
      )}
      <div className="arena-left relative flex items-center gap-4 p-5 sm:gap-7 sm:p-8">
        <span className="arena-logo shrink-0">
          <Logo team={{ ...team, logo: largeLogo(team) }} size={112} eager className="!size-20 sm:!size-28" />
        </span>
        <div className="arena-name min-w-0">{children}</div>
      </div>
      {/* À droite de l'en-tête : la ligne de l'équipe en portraits, quand il y en a. */}
      {aside && <div className="hero-aside">{aside}</div>}
      <ArenaCollapse />
    </section>
  );
}
