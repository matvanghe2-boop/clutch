import type { Metadata } from "next";
import { GAME_IDS, MAX_TEAMS, presetsFor, toFollowed, WATCH_PRESETS } from "@/config/follow";
import { lock, removeTeam, setTeamStreams, setTeamWatch, showCompetition, unlock } from "@/app/actions";
import { ChannelPicker } from "@/components/ChannelPicker";
import { EffectsSetting } from "@/components/EffectsSetting";
import { FollowPicker } from "@/components/FollowPicker";
import { PushSetting } from "@/components/PushSetting";
import { TeamPicker } from "@/components/TeamPicker";
import { Logo } from "@/components/Logo";
import { cn, Empty, GameTag, SectionTitle } from "@/components/ui";
import { PageWait } from "@/components/PageWait";
import { currentTeams, isAdmin } from "@/lib/admin";
import { logoOf, type Suggestion, suggestionsFor } from "@/lib/catalogue";
import { readHidden } from "@/lib/hidden";
import { loadSnapshot } from "@/lib/load-snapshot";
import { readChannel, readGroups, readOff } from "@/lib/load-view";
import { channelsOf, parseChannel } from "@/lib/streams";
import { smallLogo } from "@/lib/team-colors";
import type { GameId } from "@/lib/types";

export const metadata: Metadata = { title: "Réglages" };
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const button = "btn-line";
const PLATFORMS: Record<string, string> = { twitch: "Twitch", youtube: "YouTube", kick: "Kick" };

export default function SettingsPage(props: { searchParams: SearchParams }) {
  return (
    <PageWait>
      <SettingsContent {...props} />
    </PageWait>
  );
}

async function SettingsContent({ searchParams }: { searchParams: SearchParams }) {
  const sp = await searchParams;
  const ok = typeof sp.ok === "string" ? sp.ok : undefined;
  const error = typeof sp.erreur === "string" ? sp.erreur : undefined;
  const [teams, snap, hidden, admin, off, groups, favorite] = await Promise.all([currentTeams(), loadSnapshot(), readHidden(), isAdmin(), readOff(), readGroups(), readChannel()]);
  const channels = channelsOf(snap).map(({ key, stream }) => ({ key, name: stream.channel.replace(/\/live$/, ""), platform: PLATFORMS[stream.platform] ?? stream.platform }));
  // Une chaîne choisie qui ne diffuse plus rien reste là, pour pouvoir l'enlever.
  if (favorite && parseChannel(favorite) && !channels.some((c) => c.key === favorite)) channels.unshift({ key: favorite, name: favorite.split(":")[1], platform: PLATFORMS[favorite.split(":")[0]] });
  // Les équipes à proposer ne servent qu'à qui peut en ajouter.
  const suggestions = admin ? (Object.fromEntries(GAME_IDS.map((g) => [g, suggestionsFor(snap, teams, g).map((s) => ({ ...s, logo: smallLogo(s) }))])) as Record<GameId, Suggestion[]>) : undefined;
  const pinSet = Boolean(process.env.CLUTCH_ADMIN_PIN);

  // Noms lisibles des compétitions masquées, d'après l'instantané et les listes.
  const names = new Map<string, string>();
  for (const t of Object.values(snap.tournaments)) names.set(t.key, t.name);
  for (const l of [...Object.values(snap.portals ?? {}), ...Object.values(snap.listings ?? {})])
    for (const e of l?.entries ?? []) if (!names.has(`${e.wiki}:${e.page}`)) names.set(`${e.wiki}:${e.page}`, e.name);

  return (
    <div className="space-y-10">
      <header>
        <h1 className="brand-text display text-5xl sm:text-7xl">Réglages</h1>
        <p className="mt-1 text-sm text-dim">Ce que tu coches ici ne change que cet appareil. La liste des équipes, elle, est commune à tout le site.</p>
      </header>

      {ok && <div className="rounded-xl border border-win/30 bg-win/10 px-4 py-3 text-sm text-win">{ok}</div>}
      {error && <div className="rounded-xl border border-loss/30 bg-loss/10 px-4 py-3 text-sm text-loss">{error}</div>}

      <section id="suivi" className="scroll-mt-20">
        <SectionTitle aside={<span className="text-xs text-faint">sur cet appareil</span>}>Mon suivi</SectionTitle>
        <p className="mb-3 text-sm text-dim">Une équipe décochée disparaît d&apos;ici : matchs, calendrier, menu, news et notifications. Elle reste enregistrée.</p>
        <FollowPicker
          teams={teams.map((t) => ({ id: t.id, name: t.page, game: t.game, logo: smallLogo({ name: t.page, logo: snap.teams[t.id]?.logo ?? logoOf(snap, t.game, t.page) }), pending: !snap.teams[t.id] }))}
          off={off}
          groups={groups}
        />
      </section>

      {channels.length > 1 && (
        <section id="chaine" className="scroll-mt-20">
          <SectionTitle aside={<span className="text-xs text-faint">sur cet appareil</span>}>Ma chaîne préférée</SectionTitle>
          <p className="mb-3 text-sm text-dim">Quand elle diffuse un match, elle passe en tête partout et s&apos;ouvre la première.</p>
          <ChannelPicker channels={channels} favorite={favorite} />
        </section>
      )}

      {!pinSet ? (
        <div className="rounded-xl border border-cs/30 bg-cs/10 px-4 py-3 text-sm text-cs">
          Pour modifier les équipes, définis un code dans la variable <code>CLUTCH_ADMIN_PIN</code> (Vercel → projet clutch →
          Settings → Environment Variables), puis redéploie. En attendant, les équipes restent en lecture seule.
        </div>
      ) : admin ? (
        <form action={lock} className="flex items-center justify-between gap-3 panel px-4 py-3 text-sm text-dim">
          <span>Réglages déverrouillés sur ce navigateur.</span>
          <button className={button}>Verrouiller</button>
        </form>
      ) : (
        <form action={unlock} className="flex flex-wrap items-center gap-3 panel px-4 py-3 text-sm text-dim">
          <span className="min-w-48 flex-1">Saisis ton code pour modifier les équipes.</span>
          <input type="password" name="pin" placeholder="Code" autoComplete="current-password" className="field w-36" required />
          <button className="btn-main">Déverrouiller</button>
        </form>
      )}

      <section>
        <SectionTitle aside={<span className="text-xs text-faint">sur cet appareil</span>}>Notifications</SectionTitle>
        <PushSetting admin={admin} />
      </section>

      <section id="ajouter" className="scroll-mt-20">
        <SectionTitle aside={<span className="text-xs text-faint">pour tout le site</span>}>Ajouter des équipes</SectionTitle>
        {suggestions ? (
          <TeamPicker suggestions={suggestions} count={teams.length} saved={teams.map((t) => `${t.game}:${t.page}`)} />
        ) : (
          <Empty>Déverrouille les réglages avec ton code pour ajouter des équipes de Rocket League, Counter-Strike, Call of Duty ou Valorant.</Empty>
        )}
      </section>

      <section>
        <SectionTitle
          aside={
            <span className="text-xs text-faint">
              {teams.length} sur {MAX_TEAMS}
            </span>
          }
        >
          Équipes enregistrées
        </SectionTitle>
        <ul className="divide-y divide-line overflow-hidden panel">
          {teams.map((cfg) => {
            const team = toFollowed(cfg);
            return (
              <li key={cfg.id} data-game={cfg.game}>
                <details className="saved-team">
                  <summary>
                    <Logo team={{ name: cfg.page, logo: snap.teams[cfg.id]?.logo ?? logoOf(snap, cfg.game, cfg.page) }} size={28} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <span className="truncate font-medium">{cfg.page}</span>
                        <GameTag game={cfg.game} />
                      </span>
                      <span className="block truncate text-xs text-faint">
                        {team.preset && team.preset !== "none" ? WATCH_PRESETS[team.preset].label : "Aucune surveillance"}
                        {!snap.teams[cfg.id] && " · en attente de la prochaine synchro"}
                      </span>
                    </span>
                    <svg viewBox="0 0 16 16" className="saved-chevron" aria-hidden>
                      <path d="m3.5 6 4.5 4.5L12.5 6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </summary>
                  <div className="saved-body">
                    <form action={setTeamWatch} className="saved-row">
                      <input type="hidden" name="id" value={cfg.id} />
                      <label>
                        Compétitions à surveiller
                        <select name="watch" defaultValue={cfg.watch ?? "none"} className="field min-w-0" disabled={!admin}>
                          {presetsFor(cfg.game).map((p) => (
                            <option key={p} value={p}>
                              {WATCH_PRESETS[p].label}
                            </option>
                          ))}
                        </select>
                      </label>
                      <button className={button} disabled={!admin}>
                        Enregistrer
                      </button>
                    </form>
                    <form action={setTeamStreams} className="saved-row">
                      <input type="hidden" name="id" value={cfg.id} />
                      <label>
                        Chaînes françaises (Twitch)
                        <input name="streams" defaultValue={team.streams.join(", ")} placeholder="rocketbaguette, gotaga…" className="field min-w-0" disabled={!admin} />
                      </label>
                      <button className={button} disabled={!admin}>
                        Enregistrer
                      </button>
                    </form>
                    <form action={removeTeam}>
                      <input type="hidden" name="id" value={cfg.id} />
                      <button className={cn(button, "text-loss")} disabled={!admin}>
                        Retirer cette équipe du site
                      </button>
                    </form>
                  </div>
                </details>
              </li>
            );
          })}
        </ul>
      </section>

      <section>
        <SectionTitle aside={<span className="text-xs text-faint">sur ce navigateur</span>}>Intensité des effets</SectionTitle>
        <EffectsSetting />
      </section>

      <section>
        <SectionTitle>Compétitions masquées</SectionTitle>
        {hidden.size ? (
          <ul className="divide-y divide-line overflow-hidden panel">
            {[...hidden].map((key) => (
              <li key={key} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                <span className="truncate">{names.get(key) ?? key.split(":").slice(1).join(":")}</span>
                <form action={showCompetition}>
                  <input type="hidden" name="key" value={key} />
                  <button className={button}>Réafficher</button>
                </form>
              </li>
            ))}
          </ul>
        ) : (
          <Empty>Aucune. Le bouton « Masquer » de la liste des compétitions, dans le calendrier, les retire de ta vue.</Empty>
        )}
      </section>
    </div>
  );
}
