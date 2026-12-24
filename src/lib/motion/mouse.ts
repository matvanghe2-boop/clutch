import { watchCursor } from "./cursor";
import { watchGlide } from "./glide";
import { watchTilt } from "./tilt";

/** Tout ce qui suit la souris, en un seul fichier, chargé seulement là où il y en a une. */
export const watchMouse = () => [watchTilt(), watchGlide(), watchCursor()];
