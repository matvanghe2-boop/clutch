import { alpha, layers, rand, type Draw, type Pointer, type Scene } from "./kit";

/** Rocket League : des traînées de boost qui filent en biais, et la balle qui rebondit. */
const scene: Scene = layers(boost, ball);
export default scene;

function boost(pointer: Pointer, small: boolean): Draw {
  const angle = -0.32;
  const dir = { x: Math.cos(angle), y: Math.sin(angle) };
  /** `anywhere` : à l'ouverture, la scène est déjà en mouvement au lieu de partir du bord. */
  const make = (w: number, h: number, anywhere: boolean) => {
    const size = rand(0.35, 1);
    return {
      x: anywhere ? rand(-0.2, 1.2) * w : rand(-0.45, -0.1) * w,
      y: anywhere ? rand(0, 1.1) * h : rand(0.1, 1.5) * h,
      speed: rand(280, 820) * size,
      length: rand(160, 520) * size,
      width: rand(1, 3.2) * size,
      alpha: rand(0.28, 0.75) * size,
    };
  };
  let trails: ReturnType<typeof make>[] = [];
  const count = small ? 8 : 20;
  return (c, w, h, _t, dt, color) => {
    while (trails.length < count) trails.push(make(w, h, true));
    c.globalCompositeOperation = "lighter";
    c.lineCap = "round";
    trails = trails.map((s) => {
      s.x += dir.x * s.speed * dt;
      s.y += dir.y * s.speed * dt;
      // La souris dévie les traînées qui passent près d'elle, comme un souffle.
      let bend = 0;
      if (pointer.active) {
        const d = Math.hypot(s.x - pointer.x, s.y - pointer.y);
        if (d < 260) bend = ((260 - d) / 260) * 46 * Math.sign(s.y - pointer.y || 1);
      }
      const hx = s.x;
      const hy = s.y + bend;
      const tx = s.x - dir.x * s.length;
      const ty = s.y - dir.y * s.length;
      const g = c.createLinearGradient(hx, hy, tx, ty);
      g.addColorStop(0, `rgba(255,255,255,${s.alpha})`);
      g.addColorStop(0.1, alpha(color, s.alpha));
      g.addColorStop(1, alpha(color, 0));
      c.strokeStyle = g;
      c.lineWidth = s.width;
      c.beginPath();
      c.moveTo(hx, hy);
      c.quadraticCurveTo((hx + tx) / 2, (hy + ty) / 2 + bend * 0.2, tx, ty);
      c.stroke();
      return s.x - s.length > w * 1.1 || s.y + s.length < -40 ? make(w, h, false) : s;
    });
    c.globalCompositeOperation = "source-over";
  };
}

/** Rocket League : la balle, qui rebondit d'un bord à l'autre avec sa traîne. La souris la frappe. */
function ball(pointer: Pointer, small: boolean): Draw {
  let b: { x: number; y: number; vx: number; vy: number } | null = null;
  const trail: { x: number; y: number }[] = [];
  return (c, w, h, _t, dt, color) => {
    const r = small ? 9 : 13;
    b ??= { x: w * 0.18, y: h * 0.55, vx: 280, vy: -220 };
    b.vy += 170 * dt;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    if (b.x < r) {
      b.x = r;
      b.vx = Math.abs(b.vx);
    }
    if (b.x > w - r) {
      b.x = w - r;
      b.vx = -Math.abs(b.vx);
    }
    if (b.y < r) {
      b.y = r;
      b.vy = Math.abs(b.vy);
    }
    // Au sol, la balle repart toujours assez haut : la scène ne s'éteint jamais.
    if (b.y > h - r) {
      b.y = h - r;
      b.vy = -Math.max(small ? 260 : 360, Math.abs(b.vy) * 0.92);
    }
    if (pointer.active) {
      const dx = b.x - pointer.x;
      const dy = b.y - pointer.y;
      const d = Math.hypot(dx, dy);
      if (d < 70 && d > 0) {
        b.vx += (dx / d) * 900 * dt * 6;
        b.vy += (dy / d) * 900 * dt * 6;
      }
    }
    const speed = Math.hypot(b.vx, b.vy);
    const max = small ? 520 : 760;
    if (speed > max) {
      b.vx *= max / speed;
      b.vy *= max / speed;
    }
    if (Math.abs(b.vx) < 160) b.vx = Math.sign(b.vx || 1) * 160;

    trail.push({ x: b.x, y: b.y });
    if (trail.length > (small ? 16 : 26)) trail.shift();
    c.globalCompositeOperation = "lighter";
    trail.forEach((p, i) => {
      const k = i / trail.length;
      c.fillStyle = alpha(color, 0.16 * k);
      c.beginPath();
      c.arc(p.x, p.y, r * (0.25 + 0.75 * k), 0, Math.PI * 2);
      c.fill();
    });
    const g = c.createRadialGradient(b.x, b.y, 0, b.x, b.y, r * 3.2);
    g.addColorStop(0, "rgba(255,255,255,0.5)");
    g.addColorStop(0.28, alpha(color, 0.3));
    g.addColorStop(1, alpha(color, 0));
    c.fillStyle = g;
    c.beginPath();
    c.arc(b.x, b.y, r * 3.2, 0, Math.PI * 2);
    c.fill();
    c.globalCompositeOperation = "source-over";
    c.fillStyle = "rgba(235,242,255,0.55)";
    c.beginPath();
    c.arc(b.x, b.y, r * 0.62, 0, Math.PI * 2);
    c.fill();
  };
}
