import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import table from "@/config/team-colors.json";
import { smallLogo } from "@/lib/team-colors";

const thumb = (file: string, w: number) => `https://liquipedia.net/commons/images/thumb/4/42/${file}/${w}px-${file}`;
const width = (url?: string) => Number(url?.match(/\/(\d+)px-/)?.[1]);

describe("petits logos", () => {
  it("80 px au plus, dans une taille que Liquipedia a vraiment", () => {
    // 80 px n'existe pas pour ce logo (404) : 78 px, oui.
    expect(smallLogo({ name: "Gentle Mates", logo: thumb("Gentle_Mates_2024_darkmode.png", 104) })).toContain("/78px-");
    const known = Object.values(table as Record<string, { s?: number }>).flatMap((e) => (e.s ? [e.s] : []));
    expect(known.length).toBeGreaterThan(150);
    expect(Math.max(...known)).toBeLessThanOrEqual(80);
    expect(Math.min(...known)).toBeGreaterThanOrEqual(60);
  });

  it("ne grandit jamais une image, et laisse un logo inconnu tel quel", () => {
    expect(width(smallLogo({ name: "Gentle Mates", logo: thumb("Gentle_Mates_2024_darkmode.png", 52) }))).toBe(52);
    const unknown = thumb("Jamais_vu_allmode.png", 120);
    expect(smallLogo({ name: "Inconnue", logo: unknown })).toBe(unknown);
  });

  it("la table des logos ne part pas au navigateur", () => {
    const files = readdirSync("src", { withFileTypes: true, recursive: true }).filter((e) => e.isFile() && /\.tsx?$/.test(e.name));
    const text = (e: (typeof files)[number]) => readFileSync(path.join(e.parentPath, e.name), "utf8");
    const client = files.filter((e) => /^"use client"/.test(text(e)) || e.name === "ui.tsx");
    expect(client.length).toBeGreaterThan(10);
    expect(client.filter((e) => /import (?!type)[^;]*from "[^"]*(team-colors|\.\/Logo|components\/Logo)"/.test(text(e))).map((e) => e.name)).toEqual([]);
  });
});

describe("polices", () => {
  it("deux graisses pour les titres", () => {
    const layout = readFileSync("src/app/layout.tsx", "utf8");
    expect(layout.match(/weight: \[([^\]]*)\]/)?.[1].split(",").length).toBe(2);
  });
});
