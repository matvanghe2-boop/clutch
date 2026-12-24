import { type NextRequest, NextResponse } from "next/server";
import { COMMON_URL, commonAnswer, wantsCommonPage } from "@/lib/common-page";

/** Au-delà, la page habituelle prend le relais. */
const PATIENCE_MS = 8000;

/**
 * Sert la page commune à qui n'a aucun réglage (lib/common-page.ts dit pourquoi et comment). Le moindre
 * doute ou la moindre panne rend la main à la page habituelle.
 */
export async function middleware(req: NextRequest): Promise<Response> {
  if (process.env.NODE_ENV !== "production" || !wantsCommonPage(req)) return NextResponse.next();
  try {
    const page = await fetch(new URL(COMMON_URL, req.nextUrl.origin), {
      // Rien du visiteur ne part : ni cookie, ni adresse, ni navigateur.
      headers: { accept: "text/html" },
      redirect: "manual",
      signal: AbortSignal.timeout(PATIENCE_MS),
    });
    return commonAnswer(page) ?? NextResponse.next();
  } catch (e) {
    console.error("[clutch] page commune :", e);
    return NextResponse.next();
  }
}

/**
 * Next lit cette règle sans exécuter le fichier : elle s'écrit en toutes lettres. Elle évite un détour inutile à
 * ceux qui ont un réglage, et écarte les mises à jour de Next, dont il cache l'en-tête à l'intergiciel. Ce n'est
 * pas elle qui protège : `wantsCommonPage` refuse tout cookie qu'elle ne connaît pas.
 */
export const config = {
  matcher: [
    {
      source: "/",
      missing: [
        { type: "query", key: "vue" },
        { type: "query", key: "jeu" },
        { type: "header", key: "rsc" },
        { type: "header", key: "next-action" },
        { type: "cookie", key: "clutch_admin" },
        { type: "cookie", key: "clutch_equipes" },
        { type: "cookie", key: "clutch_suivi" },
        { type: "cookie", key: "clutch_groupes" },
        { type: "cookie", key: "clutch_masquees" },
        { type: "cookie", key: "clutch_accueil" },
        { type: "cookie", key: "clutch_chaine" },
        { type: "cookie", key: "clutch_pronos" },
      ],
    },
  ],
};
