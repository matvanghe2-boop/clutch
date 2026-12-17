import { afterEach, describe, expect, it, vi } from "vitest";
import { upcomingFeed } from "@/lib/derive";
import { parseMatchTicker } from "@/lib/liquipedia/ticker";
import { parseTransfers } from "@/lib/liquipedia/transfers";
import { parseFeed } from "@/lib/news";
import { emptySnapshot } from "@/lib/snapshot";
import { discover } from "@/lib/sync/engine";
import { toFollowed } from "@/config/follow";
import type { Tournament } from "@/lib/types";
import { fixture } from "./fixtures";

describe("page « Liquipedia:Matches » (CoD, capture du 17 décembre)", () => {
  const matches = parseMatchTicker(fixture("ticker-cod.html"), "callofduty");
  const paris = matches.filter((m) => m.opponents.some((o) => o?.page === "Paris Gentle Mates"));

  it("connaît des matchs de Paris Gentle Mates que sa page d'équipe ne montrait pas", () => {
    expect(paris.length).toBeGreaterThanOrEqual(4);
    const faze = paris.find((m) => m.opponents.some((o) => o?.page === "FaZe Vegas"));
    expect(faze).toMatchObject({
      timestamp: Date.parse("2027-01-15T19:00:00Z") / 1000,
      finished: false,
      tournament: { page: "Call of Duty League/Season 8/Stage 1" },
    });
    expect(faze?.streams.length).toBeGreaterThan(0);
  });

  it("garde un match dont l'adversaire est encore à déterminer", () => {
    const tbd = paris.find((m) => m.timestamp === Date.parse("2027-01-09T22:00:00Z") / 1000);
    expect(tbd?.opponents.filter(Boolean)).toHaveLength(1);
    expect(tbd?.tournament?.page).toBe("Call of Duty League/Season 8/Stage 1/Minor 2");
  });

  it("distingue les matchs joués", () => {
    expect(matches.some((m) => m.finished)).toBe(true);
    expect(matches.some((m) => !m.finished)).toBe(true);
  });

  it("alimente les matchs à venir, et fait lire leurs compétitions", () => {
    const snap = emptySnapshot();
    snap.followed = [{ id: "m8-cdl", game: "callofduty", page: "Paris Gentle Mates" }];
    snap.teams["m8-cdl"] = { id: "m8-cdl", name: "Paris Gentle Mates", upcoming: [], recent: [], fetchedAt: "2026-12-17T10:00:00Z" };
    snap.tickers = { callofduty: { matches: paris, fetchedAt: "2026-12-17T10:00:00Z" } };
    const feed = upcomingFeed(snap);
    expect(feed.map((o) => o.them?.name)).toContain("FaZe Vegas");
    expect(feed.some((o) => o.them === null)).toBe(true);
    const pages = [...discover(snap, snap.followed.map(toFollowed)).values()].map((d) => d.page);
    expect(pages).toContain("Call of Duty League/Season 8/Stage 1/Minor 2");
  });
});

describe("phases d'une compétition", () => {
  afterEach(() => vi.useRealTimers());

  it("lues dès qu'une équipe suivie dispute la compétition mère", () => {
    // Le 30 novembre : le Major a commencé, la Stage 3 de Vitality approche.
    vi.useFakeTimers({ now: new Date("2026-11-30T12:00:00Z"), toFake: ["Date"] });
    const snap = emptySnapshot();
    snap.followed = [{ id: "vitality-cs2", game: "counterstrike", page: "Team Vitality" }];
    const parent: Tournament = {
      key: "counterstrike:PGL/2026/Singapore",
      wiki: "counterstrike",
      page: "PGL/2026/Singapore",
      name: "PGL Major Singapore 2026",
      info: {},
      startDate: "2026-11-24",
      endDate: "2026-12-13",
      participating: true,
      stages: [],
      subpages: ["PGL/2026/Singapore/Stage 3", "PGL/2026/Singapore/Playoffs"],
      fetchedAt: "2026-11-30T10:00:00Z",
    };
    snap.tournaments[parent.key] = parent;
    snap.portals = { counterstrike: { entries: [{ wiki: "counterstrike", page: parent.page, name: parent.name, status: "ongoing" }], fetchedAt: "2026-11-30T10:00:00Z" } };
    const pages = [...discover(snap, snap.followed.map(toFollowed)).values()].map((d) => d.page);
    expect(pages).toEqual(expect.arrayContaining(["PGL/2026/Singapore/Stage 3", "PGL/2026/Singapore/Playoffs"]));
  });

  it("plus lues une fois la compétition finie, ni pour une saison entière", () => {
    vi.useFakeTimers({ now: new Date("2026-12-17T12:00:00Z"), toFake: ["Date"] });
    const snap = emptySnapshot();
    snap.followed = [{ id: "m8-cdl", game: "callofduty", page: "Paris Gentle Mates" }];
    const season: Tournament = {
      key: "callofduty:Call of Duty League/Season 8",
      wiki: "callofduty",
      page: "Call of Duty League/Season 8",
      name: "CDL 2027",
      info: {},
      startDate: "2026-12-04",
      endDate: "2027-07-19",
      participating: true,
      stages: [],
      subpages: ["Call of Duty League/Season 8/Stage 4"],
      fetchedAt: "2026-12-17T10:00:00Z",
    };
    snap.tournaments[season.key] = season;
    snap.portals = { callofduty: { entries: [{ wiki: "callofduty", page: season.page, name: season.name, status: "ongoing" }], fetchedAt: "2026-12-17T10:00:00Z" } };
    const pages = [...discover(snap, snap.followed.map(toFollowed)).values()].map((d) => d.page);
    expect(pages).not.toContain("Call of Duty League/Season 8/Stage 4");
  });
});

describe("transferts (Portal:Transfers de CS, capture du 17 décembre)", () => {
  const rows = parseTransfers(fixture("transfers-cs.html"));

  it("lit date, joueurs, équipes et source", () => {
    // La page en compte 200 : on garde les 80 plus récents.
    expect(rows).toHaveLength(80);
    expect(rows[0]).toMatchObject({ date: "2026-12-17", players: [{ name: "rakoN" }], from: { name: "UOL FROX" }, to: undefined });
    expect(rows[0].ref).toMatch(/^https:\/\/x\.com\//);
  });

  it("garde le rôle (coach, remplaçant, inactif) et plusieurs joueurs d'un coup", () => {
    expect(rows.find((r) => r.players.some((p) => p.name === "Jeebs"))?.fromRole).toBe("Coach");
    expect(rows.find((r) => r.players.some((p) => p.name === "kisserek"))).toMatchObject({ toRole: "Inactive", to: { name: "SINNERS Esports" } });
    expect(rows.find((r) => r.players.length === 4)?.players.map((p) => p.name)).toEqual(["flompy", "deaNz", "Skies3", "Shouxy"]);
  });

  it("garde le statut écrit à la place d'une équipe (« Retired »), mais pas « None »", () => {
    expect(rows.find((r) => r.players.some((p) => p.name === "Bakorino"))).toMatchObject({ to: undefined, toRole: "Retired" });
    expect(rows[0].toRole).toBeUndefined();
  });
});

describe("flux d'actus (RSS)", () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/"><channel><title>Site</title>
<item><title><![CDATA[Team signs <b>star</b> AWPer & coach]]></title><link>https://example.com/a</link>
<pubDate>Wed, 16 Dec 2026 18:30:00 +0000</pubDate><description><![CDATA[<p>The organisation has &amp; announced…</p>]]></description></item>
<item><title>RLCS 2027 &#8211; schedule revealed</title><link>https://example.com/b</link><pubDate>Tue, 15 Dec 2026 09:00:00 GMT</pubDate></item>
<item><title>How to unlock a new camo</title><link>https://example.com/c</link><pubDate>Mon, 14 Dec 2026 09:00:00 GMT</pubDate></item>
<item><title></title><link>https://example.com/d</link></item>
</channel></rss>`;

  it("lit titre, lien, date et résumé, en texte brut", () => {
    const items = parseFeed(xml, { id: "hltv", name: "HLTV", url: "https://example.com/rss" });
    expect(items[0]).toMatchObject({ title: "Team signs star AWPer & coach", link: "https://example.com/a", source: "HLTV", at: "2026-12-16T18:30:00.000Z", summary: "The organisation has & announced…" });
    expect(items[1].title).toBe("RLCS 2027 – schedule revealed");
    expect(items).toHaveLength(3);
  });

  it("un flux général ne garde que l'esport", () => {
    const items = parseFeed(xml, { id: "dexerto", name: "Dexerto", url: "https://example.com/rss", esportsOnly: true });
    expect(items.map((i) => i.link)).toEqual(["https://example.com/a", "https://example.com/b"]);
  });
});
