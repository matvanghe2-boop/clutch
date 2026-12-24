"use client";

import { useLayoutEffect } from "react";
import { showSince } from "@/lib/since";
import { markVisit } from "./VisitClock";

/** Refait le tri de la carte quand React l'affiche lui-même : retour à l'accueil, mise à jour du direct. */
export function SinceSort({ args }: { args: Parameters<typeof showSince>; /** Change à chaque page rendue : c'est ce qui relance le tri. */ at: number }) {
  useLayoutEffect(() => showSince(...args));
  return null;
}

/** Au téléphone, la carte se limite aux premiers changements ; ce bouton montre le reste (compté par lib/since.ts). */
export function SinceMore() {
  return (
    <button
      type="button"
      hidden
      data-since-more
      suppressHydrationWarning
      className="since-more"
      onClick={(e) => e.currentTarget.closest<HTMLElement>(".since")?.setAttribute("data-all", "")}
    >
      Voir le reste
    </button>
  );
}

/** « Vu » : la carte s'en va, et ne reviendra qu'après une nouvelle absence. */
export function VisitClose() {
  return (
    <button
      type="button"
      className="since-close"
      aria-label="Masquer ce résumé"
      onClick={(e) => {
        markVisit();
        const card = e.currentTarget.closest<HTMLElement>(".since");
        if (!card) return;
        const quiet = matchMedia("(prefers-reduced-motion: reduce)").matches;
        // Cachée et non retirée : React la croit toujours là, et la retrouvera à la prochaine mise à jour.
        const hide = () => {
          card.hidden = true;
        };
        if (quiet) return hide();
        const h = card.offsetHeight;
        card
          .animate(
            [
              { opacity: 1, transform: "none", height: `${h}px` },
              { opacity: 0, transform: "translateY(-8px) scale(0.98)", height: `${h}px`, offset: 0.55 },
              { opacity: 0, height: "0px", marginBottom: "-2.5rem" },
            ],
            { duration: 520, easing: "cubic-bezier(0.16, 1, 0.3, 1)" },
          )
          .finished.then(hide, hide);
      }}
    >
      Vu
    </button>
  );
}
