import { alpha, layers, rand, type Draw, type Pointer, type Scene } from "./kit";

/** Valorant : des éclats taillés qui dérivent, et un hexagone qui pulse et s'ouvre. */
const scene: Scene = layers(drift, hexPulse);
export default scene;

/** Valorant : des éclats taillés qui montent en tournant, que la souris écarte. */
function drift(pointer: Pointer, small: boolean): Draw {
  const make = (w: number, h: number, anywhere: boolean) => {
    const size = rand(10, small ? 34 : 58);
    return {
      x: rand(0, 1) * w,
      y: anywhere ? rand(0, 1) * h : h + size * 2,
      size,
      cut: rand(0.25, 0.75),
      turn: rand(0, Math.PI * 2),
      spin: rand(-0.35, 0.35),
      rise: rand(9, 34),
      alpha: rand(0.07, 0.26),
      filled: Math.random() < 0.4,
    };
  };
  let shapes: ReturnType<typeof make>[] = [];
  const count = small ? 12 : 26;
  return (c, w, h, _t, dt, color) => {
    while (shapes.length < count) shapes.push(make(w, h, true));
    shapes = shapes.map((s) => {
      s.y -= s.rise * dt;
      s.turn += s.spin * dt;
      if (pointer.active) {
        const d = Math.hypot(s.x - pointer.x, s.y - pointer.y);
        if (d < 190 && d > 1) {
          s.x += ((s.x - pointer.x) / d) * (190 - d) * dt * 0.9;
          s.y += ((s.y - pointer.y) / d) * (190 - d) * dt * 0.9;
        }
      }
      c.save();
      c.translate(s.x, s.y);
      c.rotate(s.turn);
      c.beginPath();
      c.moveTo(-s.size / 2, s.size / 2);
      c.lineTo((s.cut - 0.5) * s.size, -s.size / 2);
      c.lineTo(s.size / 2, s.size * 0.18);
      c.closePath();
      if (s.filled) {
        c.fillStyle = alpha(color, s.alpha * 0.7);
        c.fill();
      } else {
        c.strokeStyle = alpha(color, s.alpha * 1.4);
        c.lineWidth = 1.2;
        c.stroke();
      }
      c.restore();
      return s.y < -s.size * 2 ? make(w, h, false) : s;
    });
  };
}

/** Un hexagone au repos dans un coin : il bat, puis libère un anneau qui s'ouvre. */
function hexPulse(_pointer: Pointer, small: boolean): Draw {
  const hexagon = (c: CanvasRenderingContext2D, x: number, y: number, r: number, turn: number) => {
    c.beginPath();
    for (let i = 0; i <= 6; i++) c.lineTo(x + Math.cos(turn + (i * Math.PI) / 3) * r, y + Math.sin(turn + (i * Math.PI) / 3) * r);
    c.stroke();
  };
  return (c, w, h, t, _dt, color) => {
    const R = small ? 46 : 84;
    const x = w * (small ? 0.8 : 0.84);
    const y = h * 0.34;
    const period = 5;
    const phase = (t % period) / period;
    const beat = 1 + Math.sin(t * 2.4) * 0.03;
    c.lineWidth = 1.4;
    c.strokeStyle = alpha(color, 0.3);
    hexagon(c, x, y, R * beat, t * 0.12);
    c.strokeStyle = alpha(color, 0.16);
    hexagon(c, x, y, R * 0.62 * beat, -t * 0.2);
    c.strokeStyle = alpha(color, 0.3 * (1 - phase) ** 2);
    hexagon(c, x, y, R * (1 + phase * (small ? 3.5 : 5)), t * 0.12);
  };
}
