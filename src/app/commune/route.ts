import { io } from "next/cache";
import { COMMON_SOURCE } from "@/lib/common-page";

/**
 * L'accueil commun, en une seule réponse que le CDN peut garder (lib/common-page.ts). L'accueil lui-même part en deux
 * temps, sa forme puis son contenu : le CDN n'en garderait que la forme. Rien de la demande n'est transmis.
 */
export async function GET(request: Request) {
  await io();
  const page = await fetch(new URL(COMMON_SOURCE, new URL(request.url).origin), {
    headers: { accept: "text/html" },
    redirect: "manual",
    cache: "no-store",
  });
  const headers = new Headers({ "content-type": page.headers.get("content-type") ?? "text/plain" });
  const link = page.headers.get("link");
  if (link) headers.set("link", link);
  // Entière ou rien : une page coupée en route ne doit pas être gardée 30 secondes.
  return new Response(await page.text(), { status: page.status === 200 ? 200 : 502, headers });
}
