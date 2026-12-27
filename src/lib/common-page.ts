/**
 * La page d'accueil commune : la même pour tous ceux qui n'ont rien réglé, gardée 30 secondes par le CDN
 * au lieu d'être fabriquée à chaque visite.
 *
 *   visiteur sans réglage → proxy.ts → « /commune », demandée SANS AUCUN COOKIE et gardée 30 s ; elle-même lit
 *                           « /?vue=commune », sans rien transmettre (app/commune/route.ts)
 *   tout autre visiteur   → la page fabriquée pour lui, comme toujours, que personne ne garde
 *
 * L'étanchéité tient à trois verrous indépendants (tests/common-page.test.ts) :
 *   1. la liste des cookies sans effet est fermée : un cookie personnel, nouveau ou inconnu, écarte la page commune ;
 *   2. la page commune se fabrique sans cookie : elle ne peut rien contenir de personnel ni de déverrouillé ;
 *   3. le CDN n'a le droit de garder qu'une réponse à une demande sans cookie, à cette seule adresse (next.config.ts).
 *
 * Les mises à jour en cours de visite (le direct, chaque minute) ne passent jamais par ici.
 */
import type { NextRequest } from "next/server";
import { REVEAL_COOKIE, VISIT_COOKIE } from "./visit";

export const COMMON_URL = "/commune";
/** L'accueil que /commune rapporte : la requête le tient à l'écart de proxy.ts, sinon il se demanderait lui-même. */
export const COMMON_SOURCE = "/?vue=commune";
export const COMMON_SECONDS = 30;
/** Posé par next.config.ts sur la page commune seulement : la preuve qu'elle a été fabriquée sans cookie. */
export const COMMON_MARK = "X-Clutch-Commune";

/**
 * Les seuls cookies qui ne changent rien à l'accueil. L'heure de la dernière visite est lue par le navigateur
 * (components/SinceVisit.tsx) ; les pronostics retournés ne servent qu'aux feuilles de match et aux pronostics.
 */
export const HARMLESS_COOKIES: ReadonlySet<string> = new Set([VISIT_COOKIE, REVEAL_COOKIE]);

/** Une ouverture de l'accueil par quelqu'un qui n'a aucun réglage. Au moindre doute : non. */
export function wantsCommonPage(req: Pick<NextRequest, "method" | "nextUrl" | "headers" | "cookies">): boolean {
  return (
    req.method === "GET" &&
    req.nextUrl.pathname === "/" &&
    req.nextUrl.search === "" &&
    // Une page entière, pas une mise à jour de Next (qui demande n'importe quel type).
    (req.headers.get("accept") ?? "").includes("text/html") &&
    !req.headers.has("authorization") &&
    req.cookies.getAll().every((c) => HARMLESS_COOKIES.has(c.name))
  );
}

/** Ce que le visiteur reçoit de la page commune ; le reste (cache, cookies, traces du CDN) ne lui est pas transmis. */
const PASSED = ["content-type", "link", "vary", "x-frame-options", "x-content-type-options", "referrer-policy", "permissions-policy"];

/** La réponse au visiteur, ou `null` si la page commune n'est pas exactement celle qu'on attend. */
export function commonAnswer(page: Response): Response | null {
  if (page.status !== 200 || !page.body || !page.headers.has(COMMON_MARK) || !page.headers.get("content-type")?.startsWith("text/html")) return null;
  const headers = new Headers({ "Cache-Control": "private, no-cache, no-store, max-age=0, must-revalidate" });
  for (const name of PASSED) {
    const value = page.headers.get(name);
    if (value) headers.set(name, value);
  }
  // Pour vérifier en ligne : HIT quand le CDN avait la page, MISS quand il a fallu la fabriquer.
  headers.set(COMMON_MARK, page.headers.get("x-vercel-cache") ?? "directe");
  return new Response(page.body, { status: 200, headers });
}
