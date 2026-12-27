import { frames } from "./clock";
import { quiet, sober } from "./fx";
import { inPage, PAGE_CHANGES, pageChanged } from "./page";
import type { Draw, Pointer, Scene } from "./scenes/kit";

/**
 * Le fond vivant : une scène par jeu, dessinée sur un canvas derrière la page, très discrète.
 * Chacune a son fichier (scenes/<jeu>.ts), chargé avec la première page qui l'utilise.
 * Trente images par seconde au plus. Sur téléphone, moins d'éléments, et la scène ne s'anime qu'à l'ouverture : elle se
 * pose ensuite en une image que la feuille de style fait dériver, sans rien demander au processeur. Tout s'arrête quand
 * l'onglet est masqué, et rien ne se lance pour qui a coupé les animations ou activé l'économie de données.
 */
/** Sur téléphone, le temps que la scène s'anime avant de se poser, en secondes. */
const SETTLE_S = 2.4;

const SCENES: Record<string, () => Promise<{ default: Scene }>> = {
  rocketleague: () => import("./scenes/rocketleague"),
  counterstrike: () => import("./scenes/counterstrike"),
  callofduty: () => import("./scenes/callofduty"),
  valorant: () => import("./scenes/valorant"),
  home: () => import("./scenes/home"),
};

export function watchBackground(): () => void {
  const canvas = document.querySelector<HTMLCanvasElement>(".scene");
  const ambient = document.querySelector<HTMLElement>(".ambient");
  const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
  if (!canvas || !ambient || quiet() || sober() || saveData) return () => undefined;
  const ctx = canvas.getContext("2d");
  if (!ctx) return () => undefined;

  const small = matchMedia("(pointer: coarse)").matches || innerWidth < 640;
  const pointer: Pointer = { x: 0, y: 0, active: false };
  let w = 0;
  let h = 0;
  const resize = () => {
    const ratio = small ? 1 : Math.min(devicePixelRatio || 1, 1.5);
    w = canvas.clientWidth;
    h = canvas.clientHeight;
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  };
  resize();
  // La dérive et le battement du direct sont dans fx.css, pour qui a ce fond seulement.
  ambient.setAttribute("data-alive", small ? "small" : "");

  let last = 0;
  let lived = 0;
  let elapsed = 0;
  let draw: Draw | null = null;
  let color = "#4c8dff";
  const loop = frames((now) => {
    if (!draw || document.hidden) return false;
    // En temps réel : un téléphone lent dessine moins d'images, il ne s'anime pas plus longtemps.
    if (last) lived += (now - last) / 1000;
    const real = Math.min(0.05, Math.max(0, now - last) / 1000);
    last = now;
    if (small && lived > SETTLE_S) return false;
    // Pendant le direct d'une de mes équipes, tout va plus vite (et le bord de l'écran bat en rouge, dans fx.css).
    const dt = real * (document.documentElement.hasAttribute("data-live") ? 1.8 : 1);
    elapsed += dt;
    ctx.clearRect(0, 0, w, h);
    draw(ctx, w, h, elapsed, dt, color);
    return true;
  }, 30);

  let name = "";
  let current: Element | null | undefined;
  /** Charge une scène et la lance, sauf si la page a encore changé entre-temps. */
  const play = async (wanted: string, delay: number) => {
    // Hors connexion ou juste après une mise en ligne, le fichier peut manquer : le fond reste nu, la page n'en souffre pas.
    const [scene] = await Promise.all([(SCENES[wanted] ?? SCENES.home)().catch(() => null), new Promise((r) => setTimeout(r, delay))]);
    if (wanted !== name || stopped) return;
    draw = scene?.default(pointer, small) ?? null;
    lived = last = 0;
    ctx.clearRect(0, 0, w, h);
    if (!draw) return;
    canvas.setAttribute("data-on", "");
    loop.wake();
  };
  /** Lit la scène voulue par la page : le jeu et la couleur portés par sa racine. */
  const read = () => {
    const root = inPage(":scope > [data-game]");
    if (root === current) return;
    current = root;
    const wanted = root?.getAttribute("data-game") ?? "home";
    if (root) color = getComputedStyle(root).getPropertyValue("--accent").trim() || color;
    // Sans page d'équipe, la lueur prend les couleurs de l'équipe préférée, à défaut celles des jeux.
    ambient.style.setProperty("--glow-a", root ? color : "var(--fav-a, var(--color-rl))");
    ambient.style.setProperty("--glow-b", root ? color : "var(--fav-b, var(--color-cod))");
    if (wanted === name) return;
    name = wanted;
    // Fondu au noir, puis la nouvelle scène : on ne mêle jamais deux dessins.
    canvas.removeAttribute("data-on");
    void play(wanted, draw ? 320 : 0);
  };
  let stopped = false;
  read();

  const mo = new MutationObserver((records) => {
    if (pageChanged(records)) read();
  });
  const main = document.querySelector("main");
  if (main) mo.observe(main, PAGE_CHANGES);

  const move = (e: PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    pointer.x = e.clientX;
    pointer.y = e.clientY;
    pointer.active = true;
  };
  const leave = () => {
    pointer.active = false;
  };
  const seen = () => {
    if (!document.hidden) loop.wake();
  };
  addEventListener("pointermove", move, { passive: true });
  document.documentElement.addEventListener("pointerleave", leave);
  document.addEventListener("visibilitychange", seen);
  const resized = () => {
    // Sur téléphone, la barre d'adresse change la hauteur à chaque défilement : l'image s'étire, elle ne se refait pas.
    if (small && canvas.clientWidth === w) return;
    resize();
    lived = last = 0;
    loop.wake();
  };
  addEventListener("resize", resized);
  // Une nouvelle équipe préférée : l'accueil redessine sa constellation à ses couleurs.
  const refav = () => {
    if (name === "home") void play("home", 0);
  };
  addEventListener("clutch:fav", refav);
  return () => {
    stopped = true;
    loop.stop();
    mo.disconnect();
    removeEventListener("clutch:fav", refav);
    removeEventListener("pointermove", move);
    document.documentElement.removeEventListener("pointerleave", leave);
    document.removeEventListener("visibilitychange", seen);
    removeEventListener("resize", resized);
    ambient.removeAttribute("data-alive");
  };
}
