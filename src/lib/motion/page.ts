/**
 * La page qu'on voit. Next garde dans le document, cachées, les dernières pages quittées : le retour les
 * retrouve telles quelles. Chercher « la page » ou « la scène » dans tout le document tomberait donc sur une
 * page qui n'est plus à l'écran : toutes les animations passent par ici.
 */

/** Affiché, ou caché avec la page qui le contient ? Une opacité nulle compte comme affiché. */
export const shown = (el: Element): boolean => el.checkVisibility?.() ?? el.getClientRects().length > 0;

export const currentPage = (): HTMLElement | null => [...document.querySelectorAll<HTMLElement>("main > .page-enter")].find(shown) ?? null;

/** Dans la page courante aussi, une partie peut être cachée : d'un match à l'autre, seule la feuille change. */
export const allInPage = <T extends Element = HTMLElement>(selector: string): T[] => [...(currentPage()?.querySelectorAll<T>(selector) ?? [])].filter(shown);

export const inPage = <T extends Element = HTMLElement>(selector: string): T | null => allInPage<T>(selector)[0] ?? null;

/** Le contenu est arrivé : la page ne montre plus sa forme d'attente (components/PageWait.tsx). */
export const pageReady = (): boolean => currentPage() !== null && inPage("[data-attente]") === null;

/** Pour observer `main` : un contenu qui arrive, ou une page que Next montre ou cache par son style. */
export const PAGE_CHANGES: MutationObserverInit = { childList: true, subtree: true, attributes: true, attributeFilter: ["style"] };

/** Parmi ces changements, ceux d'une page entière : une animation qui écrit un style n'en est pas un. */
export const pageChanged = (records: MutationRecord[]): boolean => records.some((r) => r.type === "childList" || Boolean((r.target as Element).parentElement?.matches("main, .page-enter")));
