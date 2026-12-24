import type { FollowedTeam } from "@/config/follow";
import { YOUTUBE_CHANNELS } from "@/config/youtube";
import { teamsOf, upcomingFeed } from "./derive";
import type { Snapshot, Stream } from "./types";

/**
 * Les streams d'un match de mon équipe : ses chaînes françaises d'abord
 * (réglées dans les Réglages), puis les diffusions officielles relevées par
 * Liquipedia, sans doublon.
 */
export function matchStreams(team: FollowedTeam | undefined, official: Stream[]): Stream[] {
  const french: Stream[] = (team?.streams ?? []).map((channel) => ({ platform: "twitch", channel, url: `https://www.twitch.tv/${channel}`, fr: true }));
  const seen = new Set(french.map((f) => f.channel.toLowerCase()));
  return [...french, ...official.filter((o) => !(o.platform === "twitch" && seen.has(o.channel.toLowerCase())))];
}

export interface EmbeddableStream {
  label: string;
  /** Adresse du lecteur intégrable. */
  src: string;
  /** La chaîne sur sa plateforme, pour l'ouvrir à part. */
  url: string;
}

/**
 * Les streams qu'on peut lire dans la page. Twitch exige le nom du site qui
 * l'intègre (`parent`), d'où l'hôte de la requête ; Kick n'exige rien.
 * YouTube réclame l'identifiant de la chaîne, dont Liquipedia ne donne que le nom : on lit celles
 * que config/youtube.ts connaît ; pour une autre, le lien reste dans la liste des streams.
 *
 * `muted` : plusieurs lecteurs côte à côte ne doivent pas parler en même temps.
 */
export function embeddable(streams: Stream[], host: string, { muted = false } = {}): EmbeddableStream[] {
  const parent = host.replace(/:\d+$/, "");
  return streams.flatMap((s): EmbeddableStream[] => {
    const channel = encodeURIComponent(s.channel);
    if (s.platform === "twitch")
      return [{ label: s.fr ? `FR · ${s.channel}` : `Twitch · ${s.channel}`, src: `https://player.twitch.tv/?channel=${channel}&parent=${parent}&autoplay=true${muted ? "&muted=true" : ""}`, url: s.url }];
    if (s.platform === "kick") return [{ label: `Kick · ${s.channel}`, src: `https://player.kick.com/${channel}${muted ? "?muted=true" : ""}`, url: s.url }];
    const known = s.platform === "youtube" ? YOUTUBE_CHANNELS[s.channel] : undefined;
    // « live_stream » : le direct du moment de la chaîne, sans connaître l'adresse de la vidéo.
    if (known) return [{ label: `YouTube · ${known.name}`, src: `https://www.youtube.com/embed/live_stream?channel=${known.id}&autoplay=1${muted ? "&mute=1" : ""}`, url: s.url }];
    return [];
  });
}

/* ─────────────  La chaîne préférée : choisie une fois, en tête partout  ───────────── */

/** Le choix de cet appareil : « plateforme:chaîne ». */
export const CHANNEL_COOKIE = "clutch_chaine";

export const channelKey = (s: Pick<Stream, "platform" | "channel">) => `${s.platform}:${s.channel}`.toLowerCase();
export const parseChannel = (raw: string | null | undefined) => (raw && /^(twitch|kick|youtube):[\w./-]{1,60}$/i.test(raw) ? raw.toLowerCase() : undefined);

export function favoriteFirst<T extends Pick<Stream, "platform" | "channel">>(streams: T[], favorite: string | undefined): T[] {
  const mine = streams.filter((s) => channelKey(s) === favorite);
  return mine.length ? [...mine, ...streams.filter((s) => channelKey(s) !== favorite)] : streams;
}

export interface Player extends EmbeddableStream {
  /** De quoi en faire sa chaîne préférée. */
  channel: string;
}

/**
 * Les lecteurs d'un match : la chaîne préférée d'abord, puis Twitch et Kick, puis YouTube, qui ne montre
 * qu'un direct par chaîne quand un tournoi en diffuse deux.
 */
export function playersOf(streams: Stream[], host: string, { muted, favorite }: { muted?: boolean; favorite?: string } = {}): Player[] {
  const last = (s: Stream) => Number(s.platform === "youtube");
  return favoriteFirst([...streams].sort((a, b) => last(a) - last(b)), favorite).flatMap((s) => embeddable([s], host, { muted }).map((p) => ({ ...p, channel: channelKey(s) })));
}

/** Les chaînes à proposer : celles de mes équipes, puis celles qui diffusent leurs prochains matchs. */
export function channelsOf(snap: Snapshot): { key: string; stream: Stream }[] {
  const out = new Map<string, Stream>();
  const all = [...teamsOf(snap).flatMap((t) => matchStreams(t, [])), ...upcomingFeed(snap).flatMap((o) => o.match.streams)];
  for (const s of all) {
    const key = parseChannel(channelKey(s));
    if (key && !out.has(key)) out.set(key, s);
  }
  return [...out].map(([key, stream]) => ({ key, stream }));
}
