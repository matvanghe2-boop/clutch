import { createHash } from "node:crypto";
import { deflateRawSync, inflateRawSync } from "node:zlib";
import { cookies } from "next/headers";
import type { TeamConfig } from "@/config/follow";
import { hasDatabase, hasOnlineStore } from "@/lib/store";
import { loadTeamConfig, parseTeamConfig } from "@/lib/sync/team-config";

/** Cookie qui garde l'empreinte du code des réglages (jamais le code lui-même). */
export const ADMIN_COOKIE = "clutch_admin";

export const pinDigest = (pin: string) => createHash("sha256").update(`clutch:${pin}`).digest("hex");

/** Ce navigateur a déverrouillé les réglages avec le code en vigueur. */
export async function isAdmin(): Promise<boolean> {
  const pin = process.env.CLUTCH_ADMIN_PIN;
  if (!pin) return false;
  return (await cookies()).get(ADMIN_COOKIE)?.value === pinDigest(pin);
}

/**
 * Dernière liste d'équipes enregistrée depuis ce navigateur. Le CDN de Blob
 * sert encore l'ancienne une minute ou deux : sans ce relais, la page Réglages
 * afficherait l'état d'avant, et une seconde modification l'écraserait. Avec la base (ou un fichier
 * local), l'écriture se relit aussitôt : pas de relais.
 */
const RECENT_TEAMS_COOKIE = "clutch_equipes";
const needsRelay = () => hasOnlineStore() && !hasDatabase();
/** Un navigateur refuse un cookie de plus de 4 Ko, et garderait alors l'ancien : seize équipes n'y tiennent que comprimées. */
const RELAY_MAX = 3800;
const pack = (list: TeamConfig[]) => deflateRawSync(JSON.stringify(list)).toString("base64url");
function unpack(raw: string | undefined): TeamConfig[] | null {
  try {
    // Borné : le cookie vient du navigateur, il ne doit pas pouvoir gonfler la mémoire du serveur.
    return raw ? parseTeamConfig(inflateRawSync(Buffer.from(raw, "base64url"), { maxOutputLength: 64 * 1024 }).toString("utf8")) : null;
  } catch {
    return null;
  }
}

export async function currentTeams(): Promise<TeamConfig[]> {
  const relay = needsRelay() ? unpack((await cookies()).get(RECENT_TEAMS_COOKIE)?.value) : null;
  return relay ?? (await loadTeamConfig());
}

export async function rememberTeams(list: TeamConfig[]) {
  const relay = needsRelay() ? pack(list) : "";
  if (!relay || relay.length > RELAY_MAX) {
    (await cookies()).delete(RECENT_TEAMS_COOKIE);
    return;
  }
  (await cookies()).set(RECENT_TEAMS_COOKIE, relay, {
    maxAge: 5 * 60,
    path: "/",
    sameSite: "lax",
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
  });
}
