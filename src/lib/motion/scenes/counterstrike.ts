import { alpha, layers, rand, type Draw, type Pointer, type Scene } from "./kit";

/** Counter-Strike : un radar qui balaie, des fumigènes et des rafales de traçantes. */
const scene: Scene = layers(radar, smoke);
export default scene;

function radar(pointer: Pointer, small: boolean): Draw {
  const blips: { x: number; y: number; born: number; angle: number; lit: number }[] = [];
  let lastSweep = 0;
  let cx = 0;
  let cy = 0;
  return (c, w, h, t, _dt, color) => {
    const R = Math.max(w, h) * (small ? 0.62 : 0.5);
    const homeX = w * (small ? 0.72 : 0.78);
    const homeY = h * 0.3;
    // Le radar se penche à peine vers la souris : assez pour sentir que le fond écoute.
    const aimX = pointer.active ? homeX + (pointer.x - homeX) * 0.05 : homeX;
    const aimY = pointer.active ? homeY + (pointer.y - homeY) * 0.05 : homeY;
    cx = cx ? cx + (aimX - cx) * 0.05 : aimX;
    cy = cy ? cy + (aimY - cy) * 0.05 : aimY;
    const sweep = (t * 0.55) % (Math.PI * 2);

    c.strokeStyle = alpha(color, 0.15);
    c.lineWidth = 1;
    for (let i = 1; i <= 5; i++) {
      c.beginPath();
      c.arc(cx, cy, (R * i) / 5, 0, Math.PI * 2);
      c.stroke();
    }
    c.beginPath();
    c.moveTo(cx - R, cy);
    c.lineTo(cx + R, cy);
    c.moveTo(cx, cy - R);
    c.lineTo(cx, cy + R);
    c.stroke();

    // Le faisceau, et sa traîne.
    if ("createConicGradient" in c) {
      const g = c.createConicGradient(sweep - 1.15, cx, cy);
      g.addColorStop(0, alpha(color, 0));
      g.addColorStop(1.15 / (Math.PI * 2), alpha(color, 0.28));
      g.addColorStop(1.15 / (Math.PI * 2) + 0.0005, alpha(color, 0));
      g.addColorStop(1, alpha(color, 0));
      c.fillStyle = g;
      c.beginPath();
      c.arc(cx, cy, R, 0, Math.PI * 2);
      c.fill();
    }
    c.strokeStyle = alpha(color, 0.5);
    c.lineWidth = 1.2;
    c.beginPath();
    c.moveTo(cx, cy);
    c.lineTo(cx + Math.cos(sweep) * R, cy + Math.sin(sweep) * R);
    c.stroke();

    // De nouveaux échos, à intervalles irréguliers, sur la trajectoire du faisceau.
    if (t - lastSweep > (small ? 0.9 : 0.45)) {
      lastSweep = t;
      const d = rand(0.18, 0.96) * R;
      const a = sweep + rand(0.05, 0.3);
      blips.push({ x: cx + Math.cos(a) * d, y: cy + Math.sin(a) * d, born: t, angle: a, lit: 0 });
      if (blips.length > 22) blips.shift();
    }
    for (const b of blips) {
      const age = t - b.born;
      if (age > 4) continue;
      const fade = Math.max(0, 1 - age / 4);
      c.fillStyle = alpha(color, 0.65 * fade);
      c.fillRect(b.x - 2.5, b.y - 2.5, 5, 5);
      c.strokeStyle = alpha(color, 0.5 * fade);
      c.lineWidth = 1;
      const ring = 5 + age * 12;
      c.strokeRect(b.x - ring, b.y - ring, ring * 2, ring * 2);
    }
  };
}

/** Counter-Strike : des fumigènes qui éclosent et se dissipent, et des rafales de traçantes. */
function smoke(_pointer: Pointer, small: boolean): Draw {
  type Cloud = { x: number; y: number; born: number; puffs: { dx: number; dy: number; r: number }[] };
  const clouds: Cloud[] = [];
  const shots: { x0: number; y0: number; x1: number; y1: number; at: number }[] = [];
  let nextCloud = 1.2;
  let nextBurst = 0.8;
  const LIFE = 15;
  return (c, w, h, t) => {
    if (t > nextCloud) {
      nextCloud = t + rand(5, 9);
      clouds.push({ x: rand(0.08, 0.92) * w, y: rand(0.3, 0.95) * h, born: t, puffs: Array.from({ length: small ? 5 : 8 }, () => ({ dx: rand(-1, 1), dy: rand(-0.6, 0.6), r: rand(0.55, 1) })) });
      if (clouds.length > 3) clouds.shift();
    }
    for (const cl of clouds) {
      const age = t - cl.born;
      if (age > LIFE) continue;
      const grow = 1 - Math.pow(1 - Math.min(1, age / 1.6), 3);
      const fade = age < LIFE - 4 ? 1 : (LIFE - age) / 4;
      const R = (small ? 70 : 125) * (0.35 + 0.65 * grow);
      for (const p of cl.puffs) {
        const px = cl.x + p.dx * R * 0.75 + Math.sin(t * 0.35 + p.dx * 5) * 7;
        const py = cl.y + p.dy * R * 0.5 - age * 2.5;
        const g = c.createRadialGradient(px, py, 0, px, py, R * p.r);
        g.addColorStop(0, `rgba(205,212,226,${0.075 * fade})`);
        g.addColorStop(1, "rgba(205,212,226,0)");
        c.fillStyle = g;
        c.beginPath();
        c.arc(px, py, R * p.r, 0, Math.PI * 2);
        c.fill();
      }
    }
    // Une rafale : trois à cinq balles traçantes, du bord vers le milieu de l'écran.
    if (t > nextBurst) {
      nextBurst = t + rand(1.4, small ? 5 : 3.6);
      const left = Math.random() < 0.5;
      const y0 = rand(0.2, 0.9) * h;
      const x1 = left ? rand(0.45, 1.05) * w : rand(-0.05, 0.55) * w;
      const y1 = y0 + rand(-90, 90);
      const n = Math.floor(rand(3, 6));
      for (let i = 0; i < n; i++) shots.push({ x0: left ? -30 : w + 30, y0: y0 + rand(-6, 6), x1, y1: y1 + rand(-14, 14), at: t + i * 0.085 });
    }
    c.globalCompositeOperation = "lighter";
    c.lineCap = "round";
    for (let i = shots.length - 1; i >= 0; i--) {
      const s = shots[i];
      const k = (t - s.at) / 0.22;
      if (k < 0) continue;
      if (k > 1.25) {
        shots.splice(i, 1);
        continue;
      }
      const head = Math.min(1, k);
      const tail = Math.max(0, k - 0.3);
      const hx = s.x0 + (s.x1 - s.x0) * head;
      const hy = s.y0 + (s.y1 - s.y0) * head;
      const tx = s.x0 + (s.x1 - s.x0) * tail;
      const ty = s.y0 + (s.y1 - s.y0) * tail;
      const g = c.createLinearGradient(tx, ty, hx, hy);
      g.addColorStop(0, "rgba(255,210,140,0)");
      g.addColorStop(1, "rgba(255,236,190,0.55)");
      c.strokeStyle = g;
      c.lineWidth = 1.4;
      c.beginPath();
      c.moveTo(tx, ty);
      c.lineTo(hx, hy);
      c.stroke();
    }
    c.globalCompositeOperation = "source-over";
  };
}
