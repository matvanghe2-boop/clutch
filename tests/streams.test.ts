import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { StreamPlayer } from "@/components/StreamPlayer";
import { DEFAULT_TEAMS, toFollowed } from "@/config/follow";
import { channelsOf, embeddable, favoriteFirst, parseChannel, playersOf } from "@/lib/streams";
import { match, snapshotOf, teamData } from "./helpers";

vi.mock("@/app/actions", () => ({ setChannel: vi.fn() }));
vi.mock("@/styles/player.css", () => ({}));
// Next compile le JSX sans ce nom ; Vitest, non.
vi.stubGlobal("React", React);
const [M8] = DEFAULT_TEAMS;

describe("streams intégrables", () => {
  const streams = [
    { platform: "twitch", channel: "BLAST_Premier", url: "https://www.twitch.tv/BLAST_Premier" },
    { platform: "kick", channel: "pgl", url: "https://kick.com/pgl" },
    { platform: "youtube", channel: "BLASTPremier", url: "https://liquipedia.net/counterstrike/Special:Stream/youtube/BLASTPremier" },
  ];

  it("Twitch avec le nom du site hôte, sans le port ; Kick tel quel ; YouTube écarté", () => {
    expect(embeddable(streams, "localhost:3240")).toEqual([
      { label: "Twitch · BLAST_Premier", src: "https://player.twitch.tv/?channel=BLAST_Premier&parent=localhost&autoplay=true", url: streams[0].url },
      { label: "Kick · pgl", src: "https://player.kick.com/pgl", url: streams[1].url },
    ]);
  });

  it("en production, le domaine du site", () => {
    expect(embeddable(streams.slice(0, 1), "clutch-ochre.vercel.app")[0].src).toContain("parent=clutch-ochre.vercel.app");
  });
});

describe("direct YouTube dans la page", () => {
  const yt = (channel: string, wiki = "counterstrike") => ({ platform: "youtube", channel, url: `https://liquipedia.net/${wiki}/Special:Stream/youtube/${channel}` });
  const twitch = { platform: "twitch", channel: "BLAST_Premier", url: "https://www.twitch.tv/BLAST_Premier" };

  it("une chaîne connue se lit par son identifiant, après les autres", () => {
    const [a, b] = playersOf([yt("BLAST_Premier"), twitch], "localhost");
    expect(a.label).toBe("Twitch · BLAST_Premier");
    expect(b).toEqual({
      label: "YouTube · BLAST Premier",
      src: "https://www.youtube.com/embed/live_stream?channel=UC9k--dE_UE0Faxzgb_DDkYQ&autoplay=1",
      url: yt("BLAST_Premier").url,
      channel: "youtube:blast_premier",
    });
  });

  it("les trois chaînes que Liquipedia annonce pour mes équipes, l'adresse en « /live » comprise", () => {
    expect(embeddable([yt("francetvslash", "rocketleague"), yt("codleague/live", "callofduty")], "x")).toHaveLength(2);
    expect(embeddable([yt("chaine_inconnue")], "x")).toEqual([]);
  });

  it("muet quand un autre lecteur tourne déjà", () => {
    expect(embeddable([yt("BLAST_Premier")], "x", { muted: true })[0].src).toContain("&mute=1");
  });
});

describe("chaîne préférée", () => {
  const twitch = { platform: "twitch", channel: "BLAST_Premier", url: "t" };
  const kick = { platform: "kick", channel: "BLAST_Premier", url: "k" };
  const youtube = { platform: "youtube", channel: "BLAST_Premier", url: "y" };
  const fr = { platform: "twitch", channel: "slash_ftv", url: "f", fr: true };

  it("passe en tête, sans déranger les autres", () => {
    expect(favoriteFirst([fr, twitch, kick], "kick:blast_premier")).toEqual([kick, fr, twitch]);
    expect(favoriteFirst([fr, twitch], "kick:blast_premier")).toEqual([fr, twitch]);
    expect(favoriteFirst([fr, twitch], undefined)).toEqual([fr, twitch]);
  });

  it("s'ouvre d'elle-même dans le lecteur, même sur YouTube", () => {
    expect(playersOf([twitch, kick, youtube], "x", { favorite: "youtube:blast_premier" })[0].label).toBe("YouTube · BLAST Premier");
  });

  it("se relit depuis son cookie, et rien d'autre", () => {
    expect(parseChannel("twitch:slash_ftv")).toBe("twitch:slash_ftv");
    expect(parseChannel("youtube:codleague/live")).toBe("youtube:codleague/live");
    for (const bad of ["", "twitch", "twitch:", "x:y", "twitch:a b", 'twitch:"><script>', `twitch:${"a".repeat(80)}`]) expect(parseChannel(bad)).toBeUndefined();
  });

  it("se choisit parmi les chaînes de mes équipes et de leurs matchs à venir", () => {
    const snap = snapshotOf([M8], [], { teams: { [M8.id]: teamData(M8, { upcoming: [match("rocketleague", "Gentle Mates", "Karmine Corp", 1, { streams: [{ platform: "twitch", channel: "RocketLeague", url: "r" }, fr] })] }) } });
    expect(channelsOf(snap).map((c) => c.key)).toEqual([...toFollowed(M8).streams.map((s) => `twitch:${s.toLowerCase()}`), "twitch:rocketleague", "twitch:slash_ftv"].filter((k, i, all) => all.indexOf(k) === i));
  });
});

describe("lecteurs de la soirée", () => {
  it("le premier démarre seul, les autres attendent un appui", () => {
    const html = renderToStaticMarkup(React.createElement(StreamPlayer, { streams: [{ label: "Twitch · a", src: "https://player.twitch.tv/?channel=a", url: "u", channel: "twitch:a" }] }));
    expect(html).toContain("<iframe");
    const waiting = renderToStaticMarkup(React.createElement(StreamPlayer, { waits: true, streams: [{ label: "Twitch · a", src: "https://player.twitch.tv/?channel=a", url: "u", channel: "twitch:a" }] }));
    expect(waiting).not.toContain("<iframe");
    expect(waiting).toContain("Lancer");
  });
});
