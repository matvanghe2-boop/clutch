/**
 * L'horloge des animations dessinées en JavaScript. Elle ne tourne que lorsqu'il y a quelque chose à
 * dessiner : `step` rend `true` pour une image de plus, `false` pour s'arrêter, et `wake` la relance.
 *
 * Avec `fps`, elle dort entre deux dessins au lieu de se réveiller à chaque image de l'écran : sur un
 * écran à 144 Hz, un fond à 30 images par seconde ne coûte pas 144 réveils.
 */
export interface Frames {
  wake: () => void;
  stop: () => void;
}

/** L'écran n'affiche qu'à ses propres images : on se réveille un peu avant la bonne. */
const EARLY_MS = 9;

export function frames(step: (now: number) => boolean, fps?: number): Frames {
  const gap = fps ? 1000 / fps : 0;
  let frame = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let drawn = -Infinity;

  const ask = () => {
    timer = undefined;
    frame = requestAnimationFrame(tick);
  };
  const tick = (now: number) => {
    frame = 0;
    if (now - drawn < gap - 1) return ask();
    drawn = now;
    if (!step(now) || frame) return;
    if (gap > EARLY_MS * 2) timer = setTimeout(ask, gap - EARLY_MS);
    else ask();
  };
  return {
    wake: () => {
      if (!frame && timer === undefined) ask();
    },
    stop: () => {
      if (frame) cancelAnimationFrame(frame);
      if (timer !== undefined) clearTimeout(timer);
      frame = 0;
      timer = undefined;
    },
  };
}

export type Box = { x: number; y: number; w: number; h: number };

/** En dessous, l'écart ne se voit plus : on se pose. */
const CLOSE = 0.1;

/** Rapproche `now` de `aim` d'une fraction de l'écart. Rend `false` une fois posé dessus : plus rien à dessiner. */
export function chase(now: Box, aim: Box, k: number): boolean {
  let moving = false;
  for (const key of ["x", "y", "w", "h"] as const) {
    const gap = aim[key] - now[key];
    if (Math.abs(gap) <= CLOSE) now[key] = aim[key];
    else {
      now[key] += gap * k;
      moving = true;
    }
  }
  return moving;
}
