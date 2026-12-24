/**
 * Hors de l'écran, rien ne s'anime : chaque bloc de la page qui n'est plus visible reçoit `data-idle`,
 * et globals.css y suspend toutes les animations, pseudo-éléments compris. Elles reprennent là où
 * elles en étaient, un peu avant que le bloc ne revienne.
 */

/** Les blocs où quelque chose peut tourner en boucle : ils s'arrêtent d'un coup. */
export const ALIVE = "main section, main .live-ring, main .bk-card[data-heat], main .empty-radar, .ticker";

export function watchIdle(root: Document = document): () => void {
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) e.target.toggleAttribute("data-idle", !e.isIntersecting);
    },
    { rootMargin: "120px" },
  );
  // Observer deux fois le même élément ne fait rien : on peut tout redemander à chaque changement de page.
  let timer: ReturnType<typeof setTimeout> | undefined;
  const scan = () => {
    timer = undefined;
    for (const el of root.querySelectorAll(ALIVE)) io.observe(el);
    // Un bloc plus haut que l'écran reste à moitié visible : chaque élément qui boucle est donc suivi aussi.
    for (const { effect } of root.getAnimations())
      if (effect instanceof KeyframeEffect && effect.target && effect.getTiming().iterations === Infinity) io.observe(effect.target);
  };
  scan();
  // Une page qui change le fait par rafales : un seul passage après chacune.
  const mo = new MutationObserver(() => {
    timer ??= setTimeout(scan, 400);
  });
  mo.observe(root.body, { childList: true, subtree: true });
  return () => {
    clearTimeout(timer);
    mo.disconnect();
    io.disconnect();
    for (const el of root.querySelectorAll("[data-idle]")) el.removeAttribute("data-idle");
  };
}
