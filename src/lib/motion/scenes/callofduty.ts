import { alpha, layers, rand, type Draw, type Pointer, type Scene } from "./kit";

/** Call of Duty : une trame de balayage, un viseur qui suit la souris et la mini-carte du drone. */
const scene: Scene = layers(scan, uav);
export default scene;

function scan(pointer: Pointer, small: boolean): Draw {
  const glitches: { x: number; y: number; w: number; until: number }[] = [];
  let px = 0;
  let py = 0;
  return (c, w, h, t, _dt, color) => {
    // La trame.
    c.fillStyle = alpha(color, 0.028);
    for (let y = (t * 18) % 4; y < h; y += 4) c.fillRect(0, y, w, 1);

    // Le grand balayage, de haut en bas.
    const period = 7;
    const phase = (t % period) / period;
    const y = phase * (h + 280) - 140;
    const band = c.createLinearGradient(0, y - 180, 0, y + 2);
    band.addColorStop(0, alpha(color, 0));
    band.addColorStop(1, alpha(color, 0.13));
    c.fillStyle = band;
    c.fillRect(0, y - 180, w, 182);
    c.fillStyle = alpha(color, 0.5);
    c.fillRect(0, y, w, 1.5);

    // Des fragments d'interface qui clignotent sur le passage du balayage.
    if (Math.random() < (small ? 0.05 : 0.14)) glitches.push({ x: rand(0, w), y: y - rand(0, 160), w: rand(20, 150), until: t + rand(0.1, 0.7) });
    for (let i = glitches.length - 1; i >= 0; i--) {
      const g = glitches[i];
      if (t > g.until) {
        glitches.splice(i, 1);
        continue;
      }
      c.fillStyle = alpha(color, 0.22);
      c.fillRect(g.x, g.y, g.w, 2);
      c.fillRect(g.x, g.y + 5, g.w * 0.4, 1);
    }

    // Les coins d'un viseur, au repos en haut à droite, qui rejoignent la souris en douceur.
    const aimX = pointer.active ? pointer.x : w * 0.74;
    const aimY = pointer.active ? pointer.y : h * 0.3 + Math.sin(t * 0.6) * 14;
    px = px ? px + (aimX - px) * 0.08 : aimX;
    py = py ? py + (aimY - py) * 0.08 : aimY;
    const s = 34 + Math.sin(t * 2.2) * 3;
    const arm = 12;
    c.strokeStyle = alpha(color, 0.5);
    c.lineWidth = 1.5;
    c.beginPath();
    for (const [sx, sy] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]) {
      c.moveTo(px + sx * s, py + sy * (s - arm));
      c.lineTo(px + sx * s, py + sy * s);
      c.lineTo(px + sx * (s - arm), py + sy * s);
    }
    c.stroke();
    c.fillStyle = alpha(color, 0.6);
    c.fillRect(px - 1, py - 1, 2, 2);
    c.strokeStyle = alpha(color, 0.12);
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(0, py);
    c.lineTo(w, py);
    c.moveTo(px, 0);
    c.lineTo(px, h);
    c.stroke();
  };
}

/** Call of Duty : la mini-carte du drone (UAV), dans un coin, qui balaie et révèle des ennemis. */
function uav(_pointer: Pointer, small: boolean): Draw {
  const pings: { x: number; y: number; born: number }[] = [];
  let last = 0;
  return (c, w, h, t, _dt, color) => {
    const R = small ? 44 : 68;
    const cx = w - R - (small ? 14 : 34);
    const cy = h - R - (small ? 96 : 40);
    c.strokeStyle = alpha(color, 0.28);
    c.lineWidth = 1.2;
    c.beginPath();
    c.arc(cx, cy, R, 0, Math.PI * 2);
    c.stroke();
    c.strokeStyle = alpha(color, 0.12);
    c.beginPath();
    c.arc(cx, cy, R * 0.5, 0, Math.PI * 2);
    c.moveTo(cx - R, cy);
    c.lineTo(cx + R, cy);
    c.moveTo(cx, cy - R);
    c.lineTo(cx, cy + R);
    c.stroke();
    const sweep = (t * 1.7) % (Math.PI * 2);
    if ("createConicGradient" in c) {
      const g = c.createConicGradient(sweep - 0.9, cx, cy);
      g.addColorStop(0, alpha(color, 0));
      g.addColorStop(0.9 / (Math.PI * 2), alpha(color, 0.3));
      g.addColorStop(0.9 / (Math.PI * 2) + 0.0005, alpha(color, 0));
      g.addColorStop(1, alpha(color, 0));
      c.fillStyle = g;
      c.beginPath();
      c.arc(cx, cy, R, 0, Math.PI * 2);
      c.fill();
    }
    if (t - last > 0.75) {
      last = t;
      const a = sweep - rand(0, 0.35);
      const d = rand(0.2, 0.92) * R;
      pings.push({ x: cx + Math.cos(a) * d, y: cy + Math.sin(a) * d, born: t });
      if (pings.length > 7) pings.shift();
    }
    for (const p of pings) {
      const age = t - p.born;
      if (age > 2.6) continue;
      c.fillStyle = `rgba(255,59,92,${0.75 * (1 - age / 2.6)})`;
      c.beginPath();
      c.arc(p.x, p.y, 2.6, 0, Math.PI * 2);
      c.fill();
    }
    // Le joueur, au centre : une flèche à la couleur de l'équipe.
    c.fillStyle = alpha(color, 0.8);
    c.beginPath();
    c.moveTo(cx, cy - 6);
    c.lineTo(cx + 4.5, cy + 5);
    c.lineTo(cx, cy + 2.5);
    c.lineTo(cx - 4.5, cy + 5);
    c.closePath();
    c.fill();
    c.fillStyle = alpha(color, 0.45);
    c.font = "600 10px system-ui, sans-serif";
    c.fillText("UAV", cx - R, cy - R - 6);
  };
}
