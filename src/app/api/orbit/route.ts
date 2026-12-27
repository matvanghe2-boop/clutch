import { io } from "next/cache";
import { NextResponse } from "next/server";
import { loadSnapshot } from "@/lib/load-snapshot";
import { orbitSignal } from "@/lib/orbit-signal";

/**
 * La ligne d'actualité de Clutch sur le hub Orbit : le prochain match, ou le score en direct.
 * Rien que des données déjà publiques. Lit l'instantané enregistré, jamais Liquipedia.
 */
export async function GET() {
  await io();
  const snap = await loadSnapshot();
  return NextResponse.json(
    { signal: orbitSignal(snap, Date.now() / 1000) },
    // Une minute sur le réseau de Vercel ; un instantané vide (base illisible) n'est pas gardé.
    { headers: { "Cache-Control": snap.updatedAt ? "public, s-maxage=60, stale-while-revalidate=300" : "no-store" } },
  );
}
