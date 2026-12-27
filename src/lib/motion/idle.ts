/**
 * Hors de l'écran, rien ne s'anime : chaque bloc de la page qui n'est plus visible reçoit `data-idle`,
 * et globals.css y suspend toutes les animations, pseudo-éléments compris. Elles reprennent là où
 * elles en étaient, un peu avant que le bloc ne revienne.
 */

/** Les blocs où quelque chose peut tourner en boucle : ils s'arrêtent d'un coup. */
export const ALIVE = "main section, main .live-ring, main .bk-card[data-heat], main .empty-radar, .ticker";

/**
 * Le pingouin Orbit rêve sans arrêt : ses « zz » tournent même éveillé, quand personne ne les voit, et font recalculer
 * la page à chaque image. Son script est une copie qui ne se modifie pas ici : cette règle s'ajoute à son style.
 */
const AWAKE = ".mascot:not(.dort) .zz{animation:none}";
let awake: CSSStyleSheet | undefined;

function restPenguin(root: Document): void {
  for (const el of root.querySelectorAll("orbit-header")) {
    const shadow = el.shadowRoot;
    if (!shadow?.adoptedStyleSheets || (awake && shadow.adoptedStyleSheets.includes(awake))) continue;
    if (!awake) (awake = new CSSStyleSheet()).replaceSync(AWAKE);
    shadow.adoptedStyleSheets.push(awake);
  }
}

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
    restPenguin(root);
    for (const el of root.querySelectorAll(ALIVE)) io.observe(el);
    // Un bloc plus haut que l'écran reste à moitié visible : chaque élément qui boucle est donc suivi aussi.
    for (const { effect } of root.getAnimations())
      if (effect instanceof KeyframeEffect && effect.target && effect.getTiming().iterations === Infinity) io.observe(effect.target);
  };
  scan();
  // Le script du pingouin arrive après la page, et son arrivée ne change rien au document.
  let done = false;
  if (typeof customElements !== "undefined") void customElements.whenDefined("orbit-header").then(() => done || restPenguin(root));
  // Une page qui change le fait par rafales : un seul passage après chacune.
  const mo = new MutationObserver(() => {
    timer ??= setTimeout(scan, 400);
  });
  mo.observe(root.body, { childList: true, subtree: true });
  return () => {
    done = true;
    clearTimeout(timer);
    mo.disconnect();
    io.disconnect();
    for (const el of root.querySelectorAll("[data-idle]")) el.removeAttribute("data-idle");
  };
}
