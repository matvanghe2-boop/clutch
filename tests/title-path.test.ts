import { describe, expect, it } from "vitest";
import { DEFAULT_TEAMS, toFollowed } from "@/config/follow";
import { pathText, roundFr, titlePath } from "@/lib/title-path";
import type { BracketNode, BracketSection, Match, Stage } from "@/lib/types";
import { group, match, played, ref, tour } from "./helpers";

const paris = toFollowed(DEFAULT_TEAMS[2]);
const US = paris.page;
const T = 1_800_000_000;

type Side = string | null;
const m = (round: string, a: Side, b: Side): Match => match("callofduty", a, b, undefined, { round });
const won = (round: string, a: string, b: string, winner: 1 | 2): Match => played("callofduty", a, b, winner, T, { round });
const node = (x: Match | null, ...children: BracketNode[]): BracketNode => ({ match: x, children });
const stage = (title: string, ...sections: BracketSection[]): Stage => ({ title, anchor: title, blocks: [{ kind: "bracket", bracket: { sections } }] });
const names = (x: { name: string }[]) => x.map((o) => o.name);

/** Les playoffs de la CDL, comme sur Liquipedia : la grande finale en haut, le bas du tableau dans un arbre à part. */
const cdl = (o: { quarter?: Match; other?: Match; semi?: Match; lower?: Match; upperFinal?: Match } = {}) =>
  stage(
    "Playoffs",
    {
      headers: ["Upper Bracket Quarterfinals", "Upper Bracket Semifinals", "Upper Bracket Final", "Grand Final"],
      roots: [
        node(m("Grand Final", null, null), {
          ...node(
            o.upperFinal ?? m("Upper Bracket Final", null, null),
            node(m("Upper Bracket Semifinals", null, null), node(m("Upper Bracket Quarterfinals", "OpTic Texas", "Cloud9 New York")), node(m("Upper Bracket Quarterfinals", "Toronto KOI", "Riyadh Falcons"))),
            node(o.semi ?? m("Upper Bracket Semifinals", null, null), node(o.other ?? m("Upper Bracket Quarterfinals", "Miami Heretics", "FaZe Vegas")), node(o.quarter ?? m("Upper Bracket Quarterfinals", US, "G2 Minnesota"))),
          ),
          skip: 1,
        }),
      ],
    },
    {
      headers: ["Lower Bracket Round 1", "Lower Bracket Semifinals", "Lower Bracket Final"],
      roots: [node(m("Lower Bracket Final", null, null), node(m("Lower Bracket Semifinals", null, null), node(o.lower ?? m("Lower Bracket Round 1", null, null))))],
    },
  );

describe("le chemin vers le titre", () => {
  it("compte les matchs avant la finale et nomme les adversaires possibles", () => {
    const p = titlePath(tour("callofduty", "CDL", { stages: [cdl()] }), paris)!;
    expect(p.steps.map((s) => s.round)).toEqual(["Upper Bracket Quarterfinals", "Upper Bracket Semifinals", "Upper Bracket Final", "Grand Final"]);
    expect(p.steps[0]).toMatchObject({ known: true, opponents: [{ name: "G2 Minnesota" }] });
    expect(p.steps[1].known).toBe(false);
    expect(names(p.steps[1].opponents)).toEqual(["Miami Heretics", "FaZe Vegas"]);
    expect(names(p.steps[2].opponents)).toEqual(["OpTic Texas", "Cloud9 New York", "Toronto KOI", "Riyadh Falcons"]);
    expect(pathText(p)).toEqual({ left: "Encore 3 matchs avant la finale", next: "Prochain adversaire : G2 Minnesota" });
  });

  it("un match gagné sort du chemin : l'adversaire possible est encore à désigner", () => {
    const p = titlePath(tour("callofduty", "CDL", { stages: [cdl({ quarter: won("Upper Bracket Quarterfinals", US, "G2 Minnesota", 1), semi: m("Upper Bracket Semifinals", null, US) })] }), paris)!;
    expect(p.steps).toHaveLength(3);
    expect(pathText(p)).toEqual({ left: "Encore 2 matchs avant la finale", next: "Prochain adversaire possible : Miami Heretics ou FaZe Vegas" });
  });

  it("une équipe battue n'est plus un adversaire possible", () => {
    const other = won("Upper Bracket Quarterfinals", "Miami Heretics", "FaZe Vegas", 2);
    const p = titlePath(tour("callofduty", "CDL", { stages: [cdl({ other })] }), paris)!;
    expect(names(p.steps[1].opponents)).toEqual(["FaZe Vegas"]);
  });

  it("repêchée en bas du tableau, elle passe par la finale du bas avant la grande finale", () => {
    const quarter = won("Upper Bracket Quarterfinals", US, "G2 Minnesota", 2);
    const placed = titlePath(tour("callofduty", "CDL", { stages: [cdl({ quarter, lower: m("Lower Bracket Round 1", US, "FaZe Vegas") })] }), paris)!;
    expect(placed.steps.map((s) => s.round)).toEqual(["Lower Bracket Round 1", "Lower Bracket Semifinals", "Lower Bracket Final", "Grand Final"]);
    // L'adversaire de la grande finale vient du haut du tableau ; elle-même n'y est plus.
    expect(names(placed.steps[3].opponents)).not.toContain(US);
    expect(names(placed.steps[3].opponents)).toContain("G2 Minnesota");
    // Pas encore replacée par Liquipedia : on ne devine pas.
    expect(titlePath(tour("callofduty", "CDL", { stages: [cdl({ quarter })] }), paris)).toBeNull();
  });

  it("éliminée ou déjà titrée : plus de chemin", () => {
    const out = cdl({ quarter: won("Upper Bracket Quarterfinals", US, "G2 Minnesota", 2), lower: won("Lower Bracket Round 1", US, "FaZe Vegas", 2) });
    expect(titlePath(tour("callofduty", "CDL", { stages: [out] }), paris)).toBeNull();
    const simple = (final: Match) => stage("Playoffs", { headers: ["Semifinals", "Grand Final"], roots: [node(final, node(won("Semifinals", US, "FaZe Vegas", 1)), node(won("Semifinals", "OpTic Texas", "Toronto KOI", 1)))] });
    expect(titlePath(tour("callofduty", "X", { stages: [simple(won("Grand Final", US, "OpTic Texas", 1))] }), paris)).toBeNull();
    expect(pathText(titlePath(tour("callofduty", "X", { stages: [simple(m("Grand Final", US, "OpTic Texas"))] }), paris)!)).toEqual({ left: "Plus que la finale", next: "Prochain adversaire : OpTic Texas" });
  });

  it("la petite finale ne mène pas au titre", () => {
    const s = stage("Playoffs", {
      headers: ["Semifinals", "Grand Final"],
      roots: [node(m("Grand Final", "OpTic Texas", null), node(won("Semifinals", US, "OpTic Texas", 2)), node(m("Semifinals", "A", "B"))), node(m("Third Place Match", US, null))],
    });
    expect(titlePath(tour("callofduty", "X", { stages: [s] }), paris)).toBeNull();
  });

  /** Entrée directe en demi-finale pour les premiers : un seul enfant par demi-finale. */
  const rivals = stage("Playoffs", {
    headers: ["Quarterfinals", "Semifinals", "Grand Final"],
    roots: [node(m("Grand Final", null, null), node(m("Semifinals", null, null), node(m("Quarterfinals", null, null))), node(m("Semifinals", null, null), node(m("Quarterfinals", null, null))))],
  });

  it("encore en poule : la phase d'abord, puis ce que demande le tableau final", () => {
    const next = match("callofduty", US, "FaZe Vegas", T + 3600);
    const poule = group("Group Stage", [{ name: US }, { name: "FaZe Vegas" }], [next, match("callofduty", US, "OpTic Texas", T + 7200), match("callofduty", "FaZe Vegas", "OpTic Texas", T)]);
    const p = titlePath(tour("callofduty", "X", { stages: [poule, rivals] }), paris)!;
    expect(p.before).toMatchObject({ stage: "Group Stage", left: 2, next: { id: next.id } });
    expect(p.steps.map((s) => s.round)).toEqual(["Quarterfinals", "Semifinals", "Grand Final"]);
    expect(pathText(p)).toEqual({ left: "Encore 2 matchs dans «\u00a0Group Stage\u00a0»", next: "Puis 1 ou 2 matchs avant la finale, en cas de qualification" });
  });

  it("dit les tours en français, et garde ceux qu'il ne connaît pas", () => {
    expect(["Upper Bracket Quarterfinals", "Lower Bracket Semifinals", "Upper Bracket Final", "Grand Final", "Lower Bracket Round 2", "Semifinals", "Round of 16", "Play-In"].map(roundFr)).toEqual([
      "Quart de finale (haut)",
      "Demi-finale (bas)",
      "Finale du haut",
      "Grande finale",
      "Tour 2 (bas)",
      "Demi-finale",
      "Huitième de finale",
      "Play-In",
    ]);
  });

  it("éliminée en poule : plus de chemin", () => {
    const poule = group("Group Stage", [{ name: US, status: "down" }], [played("callofduty", US, "FaZe Vegas", 2, T)]);
    expect(titlePath(tour("callofduty", "X", { stages: [poule, rivals] }), paris)).toBeNull();
  });

  it("un tableau de qualification n'a pas de titre au bout, et une équipe absente pas de chemin", () => {
    const qualif = stage("Group Stage", { headers: ["Semifinals", "Final", "Qualified"], roots: [node(m("Final", null, null), node(m("Semifinals", US, "A")), node(m("Semifinals", "B", "C")))] });
    expect(titlePath(tour("callofduty", "X", { stages: [qualif] }), paris)).toBeNull();
    expect(titlePath(tour("callofduty", "X", { stages: [rivals] }), paris)).toBeNull();
    expect(titlePath(tour("callofduty", "X", { stages: [rivals], participants: [ref(US)] }), paris)?.steps).toHaveLength(3);
  });
});
