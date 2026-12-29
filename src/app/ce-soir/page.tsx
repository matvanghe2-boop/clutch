import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { FollowBar } from "@/components/FollowBar";
import { MatchRow, NextMatch, ResultRow } from "@/components/matches";
import { StreamPlayer } from "@/components/StreamPlayer";
import { Logo } from "@/components/Logo";
import { StreamLinks } from "@/components/StreamLinks";
import { Piece } from "@/components/Piece";
import { cn, Empty, LiveBadge, SectionTitle } from "@/components/ui";
import { PageWait } from "@/components/PageWait";
import { headToHead, matchHref, type Oriented, statusOf, upcomingFeed } from "@/lib/derive";
import { clock, dayLabel } from "@/lib/format";
import { loadView, readChannel } from "@/lib/load-view";
import { matchMorph } from "@/lib/morph-attrs";
import { accentOf, largeLogo, teamColors } from "@/lib/team-colors";
import { embeddable, matchStreams, playersOf } from "@/lib/streams";
import { eveningOf, onAir, soloTeam } from "@/lib/tonight";
import { overlapsOf } from "@/lib/schedule";
import "@/styles/tonight.css";

export const metadata: Metadata = { title: "Ce soir" };

const fullDate = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Paris" });
const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? "s" : ""}`;

export default function TonightPage() {
  return (
    <PageWait>
      <TonightContent />
    </PageWait>
  );
}

async function TonightContent() {
  const [snap, favorite] = await Promise.all([loadView(), readChannel()]);
  const now = Date.now() / 1000;
  const host = (await headers()).get("host") ?? "localhost";
  const evening = eveningOf(snap, now);
  // Une seule de mes équipes joue : la page prend son jeu et ses couleurs, fond compris.
  const solo = soloTeam(snap, evening);

  // Plusieurs lecteurs côte à côte : le premier démarre, les autres attendent un appui, sans le son.
  const air = evening.tonight ? onAir(evening.matches, now) : [];
  const players = air.map((o) => ({ o, streams: matchStreams(o.team, o.match.streams) })).filter((p) => embeddable(p.streams, host).length > 0);
  const shown = new Set(players.map((p) => p.o.match.id));
  const rest = evening.matches.filter((o) => !shown.has(o.match.id));
  const [hero, ...others] = players.length ? [undefined, ...rest] : rest;

  const first = evening.matches[0]?.match.timestamp;
  const title = evening.tonight ? "Ce soir" : first ? dayLabel(first - 6 * 3600, now) : "Ce soir";
  const live = evening.matches.filter((o) => statusOf(o.match, now) === "live").length;
  const next = evening.matches.find((o) => statusOf(o.match, now) === "upcoming" && !o.match.timeTbd)?.match.timestamp;
  const summary = [
    plural(evening.matches.length + evening.done.length, "match"),
    live ? plural(live, "en direct") : undefined,
    next && !live ? `prochain à ${clock(next)}` : undefined,
  ].filter(Boolean);
  const nothing = !evening.matches.length && !evening.done.length;
  // Tout est joué ce soir : la page annonce la suite au lieu de rester vide.
  const after = evening.tonight && !evening.matches.length ? upcomingFeed(snap).find((o) => statusOf(o.match, now) === "upcoming") : undefined;
  // Deux de mes équipes en même temps ce soir : la page le dit avant qu'on le découvre.
  const clashes = overlapsOf(evening.matches);
  const clashing = evening.matches.filter((o) => clashes.has(o.match.id));

  return (
    <div data-game={solo?.game} style={solo && accentOf({ name: solo.page, page: solo.page, logo: snap.teams[solo.id]?.logo })} className={cn("space-y-8", solo && "tonight-solo")}>
      <header>
        <h1 className="brand-text display text-6xl sm:text-8xl">{title}</h1>
        <p className="mt-2 text-sm text-dim">
          {evening.tonight ? fullDate.format(new Date(now * 1000)) : "Rien pour tes équipes ce soir : voici leur prochaine soirée."}
          {!nothing && <span className="text-faint"> · {summary.join(" · ")}</span>}
        </p>
      </header>

      <FollowBar />

      {nothing && <Empty piece={<Piece name="logo" />}>Aucun match annoncé pour tes équipes pour le moment.</Empty>}

      {clashing.length > 1 && (
        <div className="clash-banner panel">
          <span className="clash-icons" aria-hidden>
            {clashing.slice(0, 3).map((o) => (
              <Logo key={o.match.id} team={o.us} size={26} />
            ))}
          </span>
          <p className="min-w-0 text-sm">
            <b className="text-ink">Matchs en même temps</b>
            <span className="text-dim">
              {" "}
              · {clashing.map((o) => `${o.us.short ?? o.us.name} à ${o.match.timestamp ? clock(o.match.timestamp) : "?"}`).join(", ")}.
              {!players.length && " Les lecteurs s'affichent ici une heure avant le début."}
            </span>
          </p>
        </div>
      )}

      {players.length > 0 && (
        <section>
          <SectionTitle>À regarder maintenant</SectionTitle>
          <div className={cn("grid gap-4", players.length > 1 && "lg:grid-cols-2")}>
            {players.map(({ o, streams }, i) => (
              <Screen key={o.match.id} o={o} now={now} host={host} streams={streams} favorite={favorite} waits={i > 0} />
            ))}
          </div>
        </section>
      )}

      {hero && <NextMatch o={hero} now={now} h2h={headToHead(snap, hero.team, hero.them)} />}

      {after && (
        <div className="space-y-4">
          <h2 className="display text-2xl text-dim sm:text-3xl">Prochain rendez-vous</h2>
          <NextMatch o={after} now={now} h2h={headToHead(snap, after.team, after.them)} />
        </div>
      )}

      {others.length > 0 && (
        <section>
          <SectionTitle>{players.length ? "Ensuite" : "Puis"}</SectionTitle>
          <div className="space-y-2">
            {others.map((o) => o && <MatchRow key={o.match.id} o={o} now={now} h2h={headToHead(snap, o.team, o.them)} />)}
          </div>
        </section>
      )}

      {evening.done.length > 0 && (
        <section>
          <SectionTitle>Déjà joués ce soir</SectionTitle>
          <div className="divide-y divide-line overflow-hidden panel">
            {evening.done.map((r) => (
              <ResultRow key={`${r.team.id}-${r.timestamp}`} r={r} now={now} ours={{ logo: snap.teams[r.team.id]?.logo }} />
            ))}
          </div>
        </section>
      )}

      {evening.undated.length > 0 && (
        <section>
          <SectionTitle aside={<span className="text-xs text-faint">relu toutes les 10 min</span>}>Horaire à venir</SectionTitle>
          <div className="space-y-2">
            {evening.undated.map((o) => (
              <MatchRow key={o.match.id} o={o} now={now} h2h={headToHead(snap, o.team, o.them)} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function Screen({ o, now, host, streams, favorite, waits }: { o: Oriented; now: number; host: string; streams: ReturnType<typeof matchStreams>; favorite?: string; waits: boolean }) {
  const m = o.match;
  return (
    <div data-game={m.wiki} className="min-w-0 space-y-2">
      <div className="flex items-center justify-between gap-3 text-sm">
        <Link href={matchHref(m)} {...matchMorph(o.us, o.them)} className="flex min-w-0 items-center gap-2 font-medium hover:underline">
          <Logo team={o.us} size={20} />
          <span className="truncate">{o.us.short ?? o.us.name}</span>
          <span className="text-xs text-faint">vs</span>
          <Logo team={o.them} size={20} />
          <span className="truncate">{o.them?.short ?? o.them?.name ?? "À déterminer"}</span>
        </Link>
        {statusOf(m, now) === "live" ? <LiveBadge className="shrink-0" /> : <span className="shrink-0 font-display font-semibold">{m.timestamp ? clock(m.timestamp) : ""}</span>}
      </div>
      <StreamPlayer
        streams={playersOf(streams, host, { muted: waits, favorite })}
        waits={waits}
        favorite={favorite}
        board={{
          id: m.id,
          us: { name: o.us.short ?? o.us.name, logo: largeLogo(o.us), color: teamColors(o.us)?.a },
          them: { name: o.them?.short ?? o.them?.name ?? "?", logo: o.them ? largeLogo(o.them) : undefined, color: o.them ? teamColors(o.them)?.a : undefined },
          score: statusOf(m, now) === "live" ? `${o.usScore ?? 0} – ${o.themScore ?? 0}` : m.timestamp ? clock(m.timestamp) : "VS",
          live: statusOf(m, now) === "live",
        }}
      />
      <StreamLinks streams={streams.filter((s) => !embeddable([s], host).length)} max={2} />
    </div>
  );
}
