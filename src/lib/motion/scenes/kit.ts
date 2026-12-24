/** Ce que les scènes du fond partagent : la souris, le pinceau et de quoi superposer des calques. */
export type Pointer = { x: number; y: number; active: boolean };
export type Draw = (c: CanvasRenderingContext2D, w: number, h: number, t: number, dt: number, color: string) => void;
/** Une scène, prête à dessiner. `small` : téléphone ou petit écran, moins d'éléments. */
export type Scene = (p: Pointer, small: boolean) => Draw;

export const rand = (a: number, b: number) => a + Math.random() * (b - a);

/** Une couleur `#rrggbb` avec une opacité : les dégradés du canvas ne connaissent pas color-mix. */
export function alpha(hex: string, a: number) {
  const m = /^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})/i.exec(hex);
  if (!m) return `rgba(255,255,255,${a})`;
  return `rgba(${parseInt(m[1], 16)},${parseInt(m[2], 16)},${parseInt(m[3], 16)},${a})`;
}

/** Plusieurs calques dessinés l'un sur l'autre. */
export const layers =
  (...makers: ((p: Pointer, small: boolean) => Draw)[]) =>
  (p: Pointer, small: boolean): Draw => {
    const draws = makers.map((m) => m(p, small));
    return (...args) => draws.forEach((d) => d(...args));
  };
