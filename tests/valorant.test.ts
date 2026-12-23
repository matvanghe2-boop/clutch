import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { presetsFor, toFollowed } from "@/config/follow";
import { watchingTeam } from "@/lib/derive";
import { parseListing } from "@/lib/liquipedia/listing";
import { parsePortal } from "@/lib/liquipedia/portal";
import { parseTeamPage } from "@/lib/liquipedia/team-page";
import { parseMatchTicker } from "@/lib/liquipedia/ticker";
import { parseTournamentPage } from "@/lib/liquipedia/tournament-page";
import { parseTransfers } from "@/lib/liquipedia/transfers";
import { feedDate } from "@/lib/news";
import { fixture } from "./fixtures";

/** Pages du wiki Valorant capturées le 23 décembre 2026. */
const CAPTURED = new Date("2026-12-23T14:00:00Z");
const m8 = toFollowed({ id: "m8-val", game: "valorant", page: "Gentle Mates", watch: "vct-emea" });

beforeEach(() => void vi.useFakeTimers({ now: CAPTURED, toFake: ["Date"] }));
afterEach(() => void vi.useRealTimers());

describe("Valorant, sur de vraies pages", () => {
  it("lit la page d'une équipe : effectif, logo, derniers résultats", () => {
    const t = parseTeamPage(fixture("team-val-gentle-mates.html"), m8);
    // Sans match à venir, le logo vient de l'infobox : celui pour fond sombre, pas le noir.
    expect(t.logo).toMatch(/^https:\/\/liquipedia\.net\/.*darkmode/);
    expect(t.roster.length).toBeGreaterThanOrEqual(5);
    expect(t.recent.length).toBeGreaterThan(5);
    for (const r of t.recent) expect(["win", "loss", "draw"]).toContain(r.result);
  });

  it("lit les prochains matchs du wiki", () => {
    const matches = parseMatchTicker(fixture("ticker-val.html"), "valorant");
    expect(matches.length).toBeGreaterThan(40);
    expect(matches.every((m) => m.wiki === "valorant")).toBe(true);
    expect(matches.some((m) => !m.finished && m.timestamp && m.opponents.every(Boolean) && m.tournament?.page)).toBe(true);
  });

  it("lit une compétition : dates, participants, phase", () => {
    const t = parseTournamentPage(fixture("tournament-val-kickoff-pacific.html"), "valorant", "VCT/2027/Pacific/Kickoff");
    expect(t).toMatchObject({ startDate: "2027-01-11", endDate: "2027-01-31" });
    expect(t.participants).toHaveLength(12);
    expect(t.stages.some((s) => s.blocks.some((b) => b.kind === "bracket"))).toBe(true);
  });

  it("lit les listes du wiki et le mercato", () => {
    expect(parsePortal(fixture("portal-val.wiki"), "valorant", CAPTURED).length).toBeGreaterThan(5);
    const listing = parseListing(fixture("listing-val-s-tier.html"), "valorant", "S-Tier Tournaments", "2026-12-23");
    expect(listing.map((e) => e.page)).toContain("VCT/2027/EMEA/Kickoff");
    expect(parseTransfers(fixture("transfers-val.html")).length).toBeGreaterThan(10);
  });

  it("surveille la ligue de sa région et les Masters, pas les autres ligues ni les qualifications", () => {
    const watched = (page: string) => Boolean(watchingTeam([m8], "valorant", page));
    expect(watched("VCT/2027/EMEA/Kickoff")).toBe(true);
    expect(watched("VCT/2027/Masters/Santiago")).toBe(true);
    expect(watched("VCT/2027/Champions")).toBe(true);
    expect(watched("VCT/2027/Pacific/Kickoff")).toBe(false);
    expect(watched("VCT/2027/EMEA/Kickoff/Europe")).toBe(false);
    expect(watched("VCT/2027/Game Changers/EMEA")).toBe(false);
  });

  it("ne propose que les règles du jeu choisi", () => {
    expect(presetsFor("valorant")).toEqual(expect.arrayContaining(["vct-emea", "s-tier", "none"]));
    expect(presetsFor("valorant").some((p) => p.startsWith("rlcs") || p === "cdl")).toBe(false);
    expect(presetsFor("rocketleague").some((p) => p.startsWith("vct"))).toBe(false);
  });

  it("lit la date de VLR.gg, au fuseau écrit en lettres", () => {
    expect(new Date(feedDate("Wed, 23 Dec 2026 12:00:00 CET")).toISOString()).toBe("2026-12-23T11:00:00.000Z");
    expect(new Date(feedDate("Wed, 08 Jul 2026 12:00:00 CEST")).toISOString()).toBe("2026-07-08T10:00:00.000Z");
    expect(new Date(feedDate("Wed, 23 Dec 2026 12:00:00 GMT")).toISOString()).toBe("2026-12-23T12:00:00.000Z");
  });
});
