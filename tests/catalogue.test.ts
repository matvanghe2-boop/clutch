import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_TEAMS, GAME_IDS, MAX_TEAMS, presetsFor, type TeamConfig } from "@/config/follow";
import { autoPreset, infoboxRegion, suggestionsFor } from "@/lib/catalogue";
import { norm } from "@/lib/derive";
import { resolvedTitles, teamsFound } from "@/lib/liquipedia/client";
import { mergeTeams } from "@/lib/team-list";
import type { GameId } from "@/lib/types";
import { match, ref, snapshotOf, tour } from "./helpers";

const jar = new Map<string, string>();
const docs = new Map<string, unknown>();
let database = true;
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (k: string) => (jar.has(k) ? { value: jar.get(k) } : undefined),
    set: (k: string, v: string) => void jar.set(k, v),
    delete: (k: string) => void jar.delete(k),
  }),
}));
vi.mock("@/lib/store", () => ({
  hasOnlineStore: () => true,
  hasDatabase: () => database,
  readDoc: async (name: string) => docs.get(name) ?? null,
  // Le CDN de Blob sert encore l'ancienne liste : sans base, l'écriture ne se relit pas tout de suite.
  writeDoc: async (name: string, value: unknown) => (database && docs.set(name, value), true),
}));

describe("recherche sur Liquipedia", () => {
  it("un titre saisi suit l'orthographe normalisée puis les redirections, sans tourner en boucle", () => {
    const answer = {
      query: {
        normalized: [{ from: "vitality", to: "Vitality" }],
        redirects: [{ from: "Vitality", to: "Team Vitality" }, { from: "A", to: "B" }, { from: "B", to: "A" }],
        pages: [{ title: "Team Vitality" }, { title: "Inconnue", missing: true }],
      },
    };
    expect([...resolvedTitles(["vitality", "Inconnue", "A"], answer)]).toEqual([["vitality", "Team Vitality"]]);
  });

  it("ne garde que les équipes, dans l'ordre de la recherche", () => {
    const team = [{ title: "Category:Teams" }];
    const pages = [
      { title: "OpTic Texas", index: 2, categories: team },
      { title: "OpTic Gaming", index: 1, categories: team },
      { title: "OpTic Gaming/Results", index: 3, categories: team },
      { title: "Un joueur", index: 4 },
    ];
    expect(teamsFound({ query: { pages } })).toEqual(["OpTic Gaming", "OpTic Texas"]);
    expect(teamsFound({ batchcomplete: true })).toEqual([]);
  });

  it("lit la région de l'infobox", () => {
    expect(infoboxRegion("{{Infobox team\n|name=X\n| region = Europe\n|x=1}}")).toBe("Europe");
    expect(infoboxRegion("{{Infobox team\n|region=\n|location=France}}")).toBeUndefined();
  });
});

describe("équipes proposées", () => {
  it.each(GAME_IDS)("%s : du bon jeu, sans doublon, sans celles déjà enregistrées", (game) => {
    const [first] = suggestionsFor(snapshotOf([]), [], game);
    const saved: TeamConfig[] = [{ id: "x", game, page: first.page }];
    const list = suggestionsFor(snapshotOf(saved), saved, game);
    expect(list.length).toBeGreaterThanOrEqual(10);
    expect(new Set(list.map((s) => norm(s.page))).size).toBe(list.length);
    expect(list.map((s) => s.page)).not.toContain(first.page);
  });

  it("ajoute les équipes croisées par la synchro, seulement celles de ce jeu", () => {
    const snap = snapshotOf(DEFAULT_TEAMS, [
      tour("valorant", "VCT/2027/EMEA/Kickoff", { participants: [ref("Equipe Valorant Inconnue"), ref("TBD"), ref("Club/Mobile")] }),
      tour("counterstrike", "PGL/2027", { stages: [{ title: "x", anchor: "x", blocks: [{ kind: "matchlist", list: { title: "x", matches: [match("counterstrike", "Equipe CS Inconnue", "Team Vitality")] } }] }] }),
      tour("callofduty", "Call of Duty Mobile/2027", { name: "Call of Duty Mobile World Championship", participants: [ref("Equipe Mobile")] }),
    ]);
    const pages = (g: GameId) => suggestionsFor(snap, DEFAULT_TEAMS, g).map((s) => s.page);
    expect(pages("valorant")).toContain("Equipe Valorant Inconnue");
    expect(pages("valorant")).not.toContain("Equipe CS Inconnue");
    expect(pages("valorant")).not.toContain("TBD");
    expect(pages("valorant")).not.toContain("Club/Mobile");
    expect(pages("counterstrike")).toContain("Equipe CS Inconnue");
    expect(pages("counterstrike")).not.toContain("Team Vitality");
    expect(pages("callofduty")).not.toContain("Equipe Mobile");
    // Le même club dans un autre jeu reste proposé.
    expect(pages("rocketleague")).toContain("Team Vitality");
  });

  it("choisit les compétitions à surveiller d'après la région, et toujours une règle du jeu", () => {
    expect(autoPreset("valorant", "Asia-Pacific")).toBe("vct-pacific");
    expect(autoPreset("valorant", "br")).toBe("vct-americas");
    expect(autoPreset("valorant")).toBe("vct-emea");
    expect(autoPreset("rocketleague", "NA")).toBe("rlcs-north-america");
    expect(autoPreset("rocketleague", "mena")).toBe("rlcs-mena");
    expect(autoPreset("counterstrike", "br")).toBe("s-tier");
    expect(autoPreset("callofduty")).toBe("cdl");
    for (const g of GAME_IDS) for (const r of [undefined, "eu", "sam", "cn", "ssa", "oce"]) expect(presetsFor(g)).toContain(autoPreset(g, r));
  });
});

describe("ajout de plusieurs équipes", () => {
  const add = (n: number) => ({ game: "counterstrike" as const, page: `Equipe ${n}`, watch: "s-tier" as const });

  it("en une fois, sans doublon, avec un identifiant unique", () => {
    const r = mergeTeams(DEFAULT_TEAMS, [add(1), add(1), { game: "counterstrike", page: "Team Vitality", watch: "s-tier" }, { game: "counterstrike", page: "Équipe-1", watch: "none" }]);
    expect(r.added).toEqual(["Equipe 1", "Équipe-1"]);
    expect(r.already).toEqual(["Team Vitality"]);
    expect(new Set(r.list.map((t) => t.id)).size).toBe(5);
  });

  it(`refuse la ${MAX_TEAMS + 1}e`, () => {
    expect(MAX_TEAMS).toBe(16);
    const r = mergeTeams([], Array.from({ length: 17 }, (_, i) => add(i)));
    expect(r.list).toHaveLength(16);
    expect(r.refused).toEqual(["Equipe 16"]);
  });
});

describe("liste enregistrée puis relue", () => {
  beforeEach(() => {
    jar.clear();
    docs.clear();
  });
  const sixteen: TeamConfig[] = Array.from({ length: 16 }, (_, i) => ({
    id: `equipe-au-nom-assez-long-${i}`,
    game: "rocketleague",
    page: `Equipe au nom assez long ${i}`,
    watch: "rlcs-sub-saharan-africa",
    streams: ["rocketbaguette", "gotaga", "squeezie", "brawks"],
  }));

  it("avec la base, seize équipes et leurs chaînes restent après une seconde modification", async () => {
    const { currentTeams, rememberTeams } = await import("@/lib/admin");
    const { saveTeamConfig } = await import("@/lib/sync/team-config");
    database = true;
    // Un vieux relais, d'avant : il ne doit plus masquer la vraie liste.
    jar.set("clutch_equipes", JSON.stringify(sixteen.slice(0, 2)));
    await saveTeamConfig(sixteen);
    await rememberTeams(sixteen);
    expect(await currentTeams()).toEqual(sixteen);
    const next = (await currentTeams()).map((t, i) => (i ? t : { ...t, streams: [] }));
    await saveTeamConfig(next);
    await rememberTeams(next);
    expect(await currentTeams()).toEqual(next);
    expect(jar.has("clutch_equipes")).toBe(false);
  });

  it("sans base, le cookie fait le relais, seize équipes comprises, et tient dans 4 Ko", async () => {
    const { currentTeams, rememberTeams } = await import("@/lib/admin");
    database = false;
    await rememberTeams(DEFAULT_TEAMS);
    expect(await currentTeams()).toEqual(DEFAULT_TEAMS);
    await rememberTeams(sixteen);
    expect(await currentTeams()).toEqual(sixteen);
    expect(jar.get("clutch_equipes")!.length).toBeLessThan(3800);
    jar.set("clutch_equipes", "illisible");
    expect(await currentTeams()).toEqual(DEFAULT_TEAMS);
  });
});
