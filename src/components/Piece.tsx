import type { GameId } from "@/lib/types";

/** L'objet 3D de chaque jeu : un bolide, un viseur, une plaque, un cristal. Aucun n'est le logo du jeu. */
const BY_GAME: Record<GameId, string> = { rocketleague: "bolide", counterstrike: "viseur", callofduty: "matricule", valorant: "cristal" };

/** Un objet 3D rendu dans Blender (projet Atelier, `blender/reseau`). Décoratif : le texte à côté dit tout. */
export function Piece({ name, game, className }: { name?: "trophee" | "buzzer" | "logo"; game?: GameId; className?: string }) {
  // Une image fixe déjà à la bonne taille : rien à optimiser.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={`/pieces/${name ?? BY_GAME[game!]}.webp`} width={360} height={360} alt="" draggable={false} className={`piece ${className ?? ""}`} />;
}
