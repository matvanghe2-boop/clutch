"use client";

import { useEffect } from "react";
import { VISIT_COOKIE } from "@/lib/visit";

/** Note l'heure de la visite. */
export const markVisit = () => {
  document.cookie = `${VISIT_COOKIE}=${Math.round(Date.now() / 1000)}; path=/; max-age=${365 * 86400}; samesite=lax`;
};

/**
 * Note l'heure à laquelle on quitte le site (onglet masqué, appli en arrière-plan, page fermée) :
 * à la visite suivante, l'accueil résume ce qui s'est passé depuis (lib/since.ts). Rien ne part ailleurs.
 */
export function VisitClock() {
  useEffect(() => {
    // Une toute première visite : on a au moins un point de départ.
    if (!document.cookie.includes(`${VISIT_COOKIE}=`)) markVisit();
    const hide = () => {
      if (document.visibilityState === "hidden") markVisit();
    };
    document.addEventListener("visibilitychange", hide);
    addEventListener("pagehide", markVisit);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      removeEventListener("pagehide", markVisit);
    };
  }, []);
  return null;
}
