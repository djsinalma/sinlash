// The living start photo of sinlash (kit/backdrop.js): the yard rave at sunset.
// People near the pointer jump, a tap sends a wave through the crowd and fires the flame cannon next to it.
const FIRE = [[255, 236, 170], [255, 180, 70], [255, 110, 30]];
let jets = [];

function shoot(s, [x, y], power = 1, delay = 0) { jets.push({ x, y, power, left: 0.75, delay }); s.pulse("light", x, y - 0.12, { r: 0.42, v: 0.75 * power, life: 1.3 }); }

export default {
  bpm: 140,
  torch: { color: [255, 170, 110], size: 0.26, power: 0.85 },
  photos: {
    yard: { eggs: [[0.105, 0.19, 0.055]], cannons: [[0.383, 0.49], [0.598, 0.49]], stage: [0.4, 0.34, 0.59, 0.54], lamps: [{ x: 0.383, y: 0.4, r: 0.05, c: [255, 150, 50], kind: "candle" }, { x: 0.598, y: 0.4, r: 0.05, c: [255, 150, 50], kind: "candle" }, { x: 0.681, y: 0.218, r: 0.06, c: [255, 150, 60] }] },
    "yard-portrait": { eggs: [[0.84, 0.1, 0.04]], cannons: [[0.345, 0.47], [0.69, 0.47]], stage: [0.32, 0.44, 0.66, 0.55], lamps: [{ x: 0.7, y: 0.39, r: 0.05, c: [255, 150, 50], kind: "candle" }, { x: 0.92, y: 0.12, r: 0.05, c: [255, 150, 60] }] },
  },
  sounds: {
    ufo: (t, k) => { for (let i = 0; i < 9; i++) k.blip("sine", i % 2 ? 520 : 760, t + i * 0.16, 0.18, 0.09, i % 2 ? 760 : 520); },
    flame: (t, k) => { k.noise(t, 0.7, 0.4, 500, 2600, 0.8); k.blip("sine", 90, t, 0.4, 0.4, 45); },
  },
  tick(s, dt) {
    for (const j of jets) {
      if ((j.delay -= dt) > 0) continue;
      j.left -= dt; const [x, y] = s.at(j.x, j.y);
      for (let i = 0; i < (s.calm ? 1 : 4); i++) { const v = s.rnd(38, 74) * j.power; s.add({ x: x + s.rnd(-0.7, 0.7) * s.unit, y, vx: s.rnd(-4, 4), vy: -v, drag: 2.2, size: s.rnd(1.1, 2.6) * j.power, life: s.rnd(0.25, 0.6), c: s.pick(FIRE) }); }
    }
    jets = jets.filter((j) => j.left > 0);
  },
  // Easter egg: rest the pointer on the lit window under the roof (tall photo: next to the chimney) and a disco UFO visits the yard.
  egg: {
    life: 8, sound: "ufo",
    draw(s, k) {
      const { g } = s, u = s.unit, [l, r] = s.span, w = r - l, go = k < 0.3 ? 1 - (1 - k / 0.3) ** 3 : 1, off = k > 0.8 ? ((k - 0.8) / 0.2) ** 3 : 0;
      const ux = l + w * (-0.12 + go * 0.34 + Math.max(0, Math.min(1, (k - 0.3) / 0.5)) * 0.6 + off * 0.5), uy = 0.2 + Math.sin(k * 26) * 0.012 - off * 0.35, [x, y] = s.at(ux, uy, 0.45), on = Math.max(0, Math.min(1, (k - 0.22) * 9, (0.82 - k) * 12));
      if (on > 0) { // the beam makes the crowd below go wild
        const h = u * 52, gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, `rgba(120,240,255,${0.5 * on})`); gr.addColorStop(1, "rgba(252,4,140,0)");
        g.globalCompositeOperation = "lighter"; g.fillStyle = gr; g.beginPath(); g.moveTo(x - u * 3, y); g.lineTo(x + u * 3, y); g.lineTo(x + u * 13, y + h); g.lineTo(x - u * 13, y + h); g.fill();
        s.pulse("stir", ux, 0.66, { r: 0.24, v: 0.45, life: 0.25 }); s.pulse("light", ux, 0.68, { r: 0.2, v: 0.12, life: 0.2 });
        if (Math.random() < 0.6) s.add({ x: x + s.rnd(-9, 9) * u, y: y + h * s.rnd(0.6, 1), vy: s.rnd(-34, -16), size: s.rnd(0.4, 1), life: s.rnd(0.6, 1.2) });
      }
      g.globalCompositeOperation = "source-over"; g.translate(x, y); g.rotate(Math.sin(k * 26) * 0.08 + off * 0.3);
      g.fillStyle = "rgba(170,240,255,.55)"; g.beginPath(); g.ellipse(0, -u * 1.2, u * 3.6, u * 3.6, 0, Math.PI, 0); g.fill();
      g.fillStyle = "#7dff9a"; g.beginPath(); g.ellipse(0, -u * 2.3, u * 1.1, u * 1.4, 0, 0, 7); g.fill(); g.fillStyle = "#121212"; g.beginPath(); g.ellipse(-u * 0.45, -u * 2.4, u * 0.3, u * 0.5, 0.4, 0, 7); g.ellipse(u * 0.45, -u * 2.4, u * 0.3, u * 0.5, -0.4, 0, 7); g.fill();
      const m = g.createLinearGradient(0, -u * 2, 0, u * 2.2); m.addColorStop(0, "#ffd3ea"); m.addColorStop(0.45, "#fc048c"); m.addColorStop(1, "#4b0230"); g.fillStyle = m; g.beginPath(); g.ellipse(0, 0, u * 8, u * 2.1, 0, 0, 7); g.fill();
      for (let i = -3; i <= 3; i++) s.glow(i * u * 2.1, u * (0.9 - Math.abs(i) * 0.16), u * 1.3, (Math.floor(s.t * 5) + i) % 2 ? [255, 230, 120] : [0, 224, 255], 0.95);
    },
  },
  click(s, x, y) {
    const { cannons, stage } = s.spec, onStage = x > stage[0] && x < stage[2] && y > stage[1] && y < stage[3];
    if (onStage) { cannons.forEach((c, i) => { shoot(s, c, 1.25); shoot(s, c, 1, 0.45 + i * 0.12); }); s.pulse("stir", 0.5, 0.6, { r: 0.1, v: 1, life: 2, grow: 0.5 }); s.burst(x, y, 60, { speed: 70, up: 30 }); return "flame"; }
    shoot(s, cannons[Math.abs(x - cannons[0][0]) < Math.abs(x - cannons[1][0]) ? 0 : 1]);
    s.burst(x, y, 26, { speed: 45, colors: [[255, 200, 110], [252, 4, 140], [255, 255, 255]] });
    return "flame";
  },
};
