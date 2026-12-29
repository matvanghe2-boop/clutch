/**
 * Génère les icônes plates : les raccourcis « Ce soir » et « Calendrier », et le badge blanc des notifications (Android).
 * Usage : npx tsx scripts/icons.ts  (sharp est fourni avec Next)
 *
 * Le logo, les icônes de l'appli et les raccourcis des jeux sont des objets 3D : `blender/reseau/logos.py`, dans Atelier.
 */
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { badgeSvg } from "../src/lib/brand-mark";

/** Un pictogramme blanc sur le fond du logo, pour les raccourcis. */
const glyph = (body: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#141c2e"/><stop offset="1" stop-color="#07090d"/></linearGradient></defs>
  <rect width="512" height="512" rx="112" fill="url(#g)"/>
  <g transform="translate(256 256) scale(11) translate(-12 -12)" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${body}</g>
</svg>`;

const SHORTCUTS: Record<string, string> = {
  "raccourci-ce-soir": glyph(`<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z"/>`),
  "raccourci-calendrier": glyph(`<rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>`),
};

async function png(source: string, size: number, out: string) {
  fs.mkdirSync(path.dirname(out), { recursive: true });
  await sharp(Buffer.from(source), { density: 300 }).resize(size, size).png().toFile(out);
  console.log(out);
}

async function main() {
  await png(badgeSvg(), 96, "public/icons/badge-96.png");
  for (const [name, source] of Object.entries(SHORTCUTS)) await png(source, 96, `public/icons/${name}.png`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
