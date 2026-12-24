import { alpha, rand, type Draw, type Pointer, type Scene } from "./kit";

/** Accueil : une constellation aux couleurs des jeux, reliée au curseur. */
const scene: Scene = constellation;
export default scene;

function constellation(pointer: Pointer, small: boolean): Draw {
  // Les jeux, ou les couleurs de l'équipe préférée quand il y en a une.
  const style = getComputedStyle(document.documentElement);
  const favA = style.getPropertyValue("--fav-a").trim();
  const favB = style.getPropertyValue("--fav-b").trim();
  const COLORS = favA ? [favA, favB || favA, "#ffffff"] : ["#4c8dff", "#f4a62a", "#9be15d", "#b78bff"];
  const nodes: { x: number; y: number; vx: number; vy: number; c: string; r: number }[] = [];
  return (c, w, h, _t, dt) => {
    const count = small ? 26 : 60;
    while (nodes.length < count) {
      const a = rand(0, Math.PI * 2);
      const v = rand(6, 22);
      nodes.push({ x: rand(0, w), y: rand(0, h), vx: Math.cos(a) * v, vy: Math.sin(a) * v, c: COLORS[nodes.length % COLORS.length], r: rand(0.8, 2) });
    }
    const reach = small ? 90 : 130;
    for (const n of nodes) {
      n.x += n.vx * dt;
      n.y += n.vy * dt;
      if (n.x < -20) n.x = w + 20;
      if (n.x > w + 20) n.x = -20;
      if (n.y < -20) n.y = h + 20;
      if (n.y > h + 20) n.y = -20;
    }
    c.lineWidth = 1;
    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i];
      for (let j = i + 1; j < nodes.length; j++) {
        const b = nodes[j];
        const dx = a.x - b.x;
        const dy = a.y - b.y;
        if (Math.abs(dx) > reach || Math.abs(dy) > reach) continue;
        const d = Math.hypot(dx, dy);
        if (d > reach) continue;
        c.strokeStyle = alpha(a.c, 0.16 * (1 - d / reach));
        c.beginPath();
        c.moveTo(a.x, a.y);
        c.lineTo(b.x, b.y);
        c.stroke();
      }
      if (pointer.active) {
        const d = Math.hypot(a.x - pointer.x, a.y - pointer.y);
        if (d < 200) {
          c.strokeStyle = alpha(a.c, 0.42 * (1 - d / 200));
          c.beginPath();
          c.moveTo(a.x, a.y);
          c.lineTo(pointer.x, pointer.y);
          c.stroke();
        }
      }
      c.fillStyle = alpha(a.c, 0.6);
      c.beginPath();
      c.arc(a.x, a.y, a.r, 0, Math.PI * 2);
      c.fill();
    }
  };
}
