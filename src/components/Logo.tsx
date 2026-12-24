import { smallLogo } from "@/lib/team-colors";
import type { TeamRef } from "@/lib/types";
import { LogoImage } from "./ui";

/** Au-delà, la vignette d'origine ou `largeLogo` : la petite serait floue. */
const SMALL_MAX = 44;

/**
 * Le logo d'une équipe, à la taille qu'il faut. Côté serveur seulement : la table des logos ne part pas au
 * navigateur. Un composant client prend `LogoImage`, avec l'adresse que la page lui donne (`smallLogo`).
 */
export function Logo({ team, size = 28, ...rest }: { team: TeamRef | null; size?: number; className?: string; eager?: boolean }) {
  return <LogoImage team={team && size <= SMALL_MAX ? { ...team, logo: smallLogo(team) } : team} size={size} {...rest} />;
}
