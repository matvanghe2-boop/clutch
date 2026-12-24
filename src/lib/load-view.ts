import { cookies } from "next/headers";
import { cache } from "react";
import { DEFAULT_TEAMS } from "@/config/follow";
import { currentTeams } from "./admin";
import { forReading } from "./derive";
import { GROUPS_COOKIE, OFF_COOKIE, parseGroups, parseIds, viewOf } from "./follow-view";
import { loadSnapshot } from "./load-snapshot";
import { CHANNEL_COOKIE, parseChannel } from "./streams";

/** Les équipes décochées sur ce navigateur. */
export const readOff = async () => parseIds((await cookies()).get(OFF_COOKIE)?.value);

/** Ses groupes d'équipes. */
export const readGroups = async () => parseGroups((await cookies()).get(GROUPS_COOKIE)?.value);

/** La chaîne préférée de ce navigateur. */
export const readChannel = cache(async () => parseChannel((await cookies()).get(CHANNEL_COOKIE)?.value));

/** Les équipes enregistrées, lues une fois par page. */
export const registeredTeams = cache(currentTeams);

/** L'instantané réduit aux équipes que ce navigateur suit : pour tout ce qui liste des matchs, jamais pour un lien direct. */
export const loadView = cache(async () => {
  const [snap, off] = await Promise.all([loadSnapshot(), readOff()]);
  if (!off.length) return snap;
  const teams = await registeredTeams();
  // La liste par défaut est aussi ce que rend une base illisible : l'instantané fait alors foi.
  return forReading(viewOf(snap, off, teams === DEFAULT_TEAMS ? undefined : teams));
});
