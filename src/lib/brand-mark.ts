/**
 * Le C tranché de Clutch, à plat : il ne sert plus qu'au badge des notifications Android. Partout ailleurs,
 * le logo est l'objet 3D fait dans Atelier (`blender/reseau/logos.py` écrit les icônes et `public/pieces`).
 */

/** Le C : un arc épais ouvert à droite, plus haut que large comme les lettres du site, centré une fois incliné. */
const ARC = "M 362.9 167.3 A 116 138 0 1 0 362.9 344.7";
/** L'inclinaison des titres (une dizaine de degrés), recentrée sur le milieu du carré. */
const ITALIC = "matrix(1 0 -0.176 1 45 0)";
/** La coupure : de (306, 0) à (216, 512), la même pente que l'italique. */
const LEFT = "0,0 306,0 216,512 0,512";
const RIGHT = "306,0 512,0 512,512 216,512";

/**
 * Le pictogramme des notifications sur Android (« badge ») : Android n'en garde que la forme,
 * en blanc, dans la barre d'état. Le C seul, sans fond, toujours tranché.
 */
export function badgeSvg(): string {
  const letter = `<path d="${ARC}" fill="none" stroke="#fff" stroke-width="88" transform="${ITALIC}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs>
    <clipPath id="b-l"><polygon points="${LEFT}"/></clipPath>
    <clipPath id="b-r"><polygon points="${RIGHT}"/></clipPath>
  </defs>
  <g clip-path="url(#b-l)">${letter}</g>
  <g clip-path="url(#b-r)"><g transform="translate(16 -22)">${letter}</g></g>
</svg>
`;
}
