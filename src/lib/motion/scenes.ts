import { frames } from "./clock";
import { quiet, sober } from "./fx";
import type { Draw, Pointer, Scene } from "./scenes/kit";

/**
 * Le fond vivant : une scène par jeu, dessinée sur un canvas derrière la page, très discrète.
 * Chacune a son fichier (scenes/<jeu>.ts), chargé avec la première page qui l'utilise.
 * Trente images par seconde au plus, moins d'éléments sur téléphone. Tout s'arrête quand l'onglet
 * est masqué, et rien ne se lance pour qui a coupé les animations ou activé l'économie de données.
 */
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

  let last = 0;
  let elapsed = 0;
  let draw: Draw | null = null;
  let color = "#4c8dff";
  const loop = frames((now) => {
    if (!draw || document.hidden) return false;
    // Pendant le direct d'une de mes équipes, tout va plus vite et le bord de l'écran bat en rouge.
    const live = document.documentElement.hasAttribute("data-live");
    const dt = Math.min(0.05, Math.max(0, now - last) / 1000) * (live ? 1.8 : 1);
    last = now;
    elapsed += dt;
    ctx.clearRect(0, 0, w, h);
    draw(ctx, w, h, elapsed, dt, color);
    if (live) {
      const beat = 0.5 + 0.5 * Math.sin(elapsed * 2.6);
      const g = ctx.createRadialGradient(w / 2, h * 0.45, Math.min(w, h) * 0.35, w / 2, h * 0.45, Math.max(w, h) * 0.8);
      g.addColorStop(0, "rgba(255,59,92,0)");
      g.addColorStop(1, `rgba(255,59,92,${0.1 + beat * 0.12})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }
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
    ctx.clearRect(0, 0, w, h);
    if (!draw) return;
    canvas.setAttribute("data-on", "");
    loop.wake();
  };
  /** Lit la scène voulue par la page : le jeu et la couleur portés par sa racine. */
  const read = () => {
    const root = document.querySelector<HTMLElement>(".page-enter > [data-game]");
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

  const mo = new MutationObserver(read);
  const main = document.querySelector("main");
  if (main) mo.observe(main, { childList: true, subtree: true });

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
  addEventListener("resize", resize);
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
    removeEventListener("resize", resize);
  };
}
