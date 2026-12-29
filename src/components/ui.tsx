import { GAMES } from "@/config/follow";
import type { GameId, TeamRef } from "@/lib/types";

export function cn(...parts: (string | false | null | undefined)[]) {
  return parts.filter(Boolean).join(" ");
}

/** L'image d'un logo, à l'adresse donnée. Une page prend plutôt `Logo` (components/Logo.tsx), qui choisit la taille. */
export function LogoImage({ team, size = 28, className, eager }: { team: TeamRef | null; size?: number; className?: string; eager?: boolean }) {
  if (team?.logo)
    return (
      // eslint-disable-next-line @next/next/no-img-element -- logos servis par Liquipedia, sans proxy
      <img
        src={team.logo}
        alt=""
        width={size}
        height={size}
        loading={eager ? "eager" : "lazy"}
        decoding="async"
        referrerPolicy="no-referrer"
        className={cn("shrink-0 object-contain", className)}
        style={{ width: size, height: size }}
      />
    );
  const initials = (team?.short ?? team?.name ?? "?").slice(0, 3).toUpperCase();
  return (
    <span
      className={cn("grid shrink-0 place-items-center rounded-md bg-panel-2 font-display font-bold text-faint", className)}
      style={{ width: size, height: size, fontSize: Math.max(9, size * 0.34) }}
    >
      {initials}
    </span>
  );
}

export function GameTag({ game, long }: { game: GameId; long?: boolean }) {
  return (
    <span data-game={game} className="tag">
      <span>{long ? GAMES[game].label : GAMES[game].short}</span>
    </span>
  );
}

export function LiveBadge({ className }: { className?: string }) {
  return (
    <span className={cn("live-pill inline-flex items-center gap-1.5 rounded bg-live px-2 py-0.5 font-display text-xs font-extrabold italic tracking-widest text-white", className)}>
      <span className="live-dot size-1.5 rounded-full bg-white" />
      LIVE
    </span>
  );
}

export function ResultBadge({ result }: { result: "win" | "loss" | "draw" }) {
  const map = {
    win: ["V", "text-win bg-win/15"],
    loss: ["D", "text-loss bg-loss/15"],
    draw: ["N", "text-dim bg-panel-2"],
  } as const;
  const [label, cls] = map[result];
  return (
    <span className={cn("grid size-6 place-items-center rounded font-display text-sm font-extrabold italic", cls)} title={result}>
      {label}
    </span>
  );
}

export function SectionTitle({ children, aside }: { children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <div className="ghost-wrap mb-4 flex items-end justify-between gap-3">
      <h2 className="section-title ghost-title" data-ghost={typeof children === "string" ? children : undefined}>
        {children}
      </h2>
      {aside}
    </div>
  );
}

const STRIP = "0123456789".split("").map((d) => <span key={d}>{d}</span>);

/**
 * Un entier à rouleaux : chaque chiffre fait défiler sa colonne à l'entrée à l'écran, et jusqu'à
 * sa nouvelle valeur quand elle change. Rendu côté serveur ; le lecteur d'écran garde le nombre,
 * et sans animation la valeur s'affiche d'emblée.
 */
export function Num({ value, suffix }: { value: number; suffix?: string }) {
  const digits = String(Math.abs(Math.trunc(value))).split("");
  return (
    <span className="whitespace-nowrap">
      <span className="sr-only">{value}</span>
      <span className="odo" aria-hidden>
        {value < 0 && "−"}
        {digits.map((d, i) => (
          // La clé est la position depuis la droite : les unités restent les unités quand la valeur change de longueur.
          <span key={digits.length - i} className="odo-digit">
            <span className="odo-roll" style={{ "--d": Number(d), "--i": i } as React.CSSProperties}>
              {STRIP}
            </span>
          </span>
        ))}
      </span>
      {suffix}
    </span>
  );
}

/** `piece` : un objet 3D à la place du radar, là où l'écran vide tient la vedette. */
export function Empty({ children, piece }: { children: React.ReactNode; piece?: React.ReactNode }) {
  return (
    <div className="empty-state rounded-xl border border-dashed border-line px-4 py-6 text-center text-sm text-faint">
      {piece ?? <span className="empty-radar" aria-hidden />}
      {children}
    </div>
  );
}
