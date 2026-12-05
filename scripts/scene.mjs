// Generates the animated home-screen background: an open-air Berlin club yard at sunset
// (brick warehouses, graffiti walls, string lights, beer tables, a deck and a dancing crowd).
// Original illustration in the Sin Alma palette. Output: public/img/home-scene.svg
// Run: node scripts/scene.mjs
import fs from "node:fs";

let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
const r1 = (n) => Math.round(n * 10) / 10;

const W = 1600, H = 1000, HORIZON = 650;
const TOPS = ["#c2036c", "#0aa3b8", "#c9a72e", "#6d4cc2", "#c8642a", "#d8d8d8", "#2b2b2b", "#9b1d3a", "#1f6b4a"];
const SKIN = ["#7a4a36", "#9a6248", "#5a3426", "#b07a5c", "#8a5a40"];
const HAIR = ["#140a10", "#2b1a12", "#5a2a14", "#c2036c", "#d8b85a", "#0aa3b8", "#1b1b1b"];
const INK = "#140a16";

// ---------- people ---------------------------------------------------------------
function personStanding(x, y, s, mood) {
  const top = pick(TOPS), skin = pick(SKIN), hair = pick(HAIR), legs = pick(["#1a1020", "#2a2440", "#121212", "#3a2a24"]);
  const d = r1(-rnd() * 2);
  const hairShape = pick(["short", "long", "bun", "cap", "afro", "short"]);
  const hairSvg = {
    short: `<path d="M-11 -86 C-11 -100 11 -100 11 -86 C6 -92 -6 -92 -11 -86Z" fill="${hair}"/>`,
    long: `<path d="M-12 -84 C-14 -102 14 -102 12 -84 L13 -66 L8 -68 L8 -84 L-8 -84 L-8 -68 L-13 -66Z" fill="${hair}"/>`,
    bun: `<circle cx="0" cy="-101" r="6" fill="${hair}"/><path d="M-11 -86 C-11 -100 11 -100 11 -86 C6 -93 -6 -93 -11 -86Z" fill="${hair}"/>`,
    cap: `<path d="M-11 -88 C-11 -100 11 -100 11 -88Z M8 -90 L20 -88 L10 -86Z" fill="${pick(["#fc048c", "#00a6c8", "#f4f4f4", "#ffd84a"])}"/>`,
    afro: `<circle cx="0" cy="-90" r="15" fill="${hair}"/>`,
  }[hairShape];
  const armUp = mood === "dance" ? rnd() < 0.6 : mood === "cheers";
  const leftArm = armUp
    ? `<g class="wave" style="animation-delay:${d}s"><path d="M-10 -66 L-20 -92 L-22 -104" stroke="${skin}" stroke-width="6" fill="none" stroke-linecap="round" stroke-linejoin="round"/></g>`
    : `<path d="M-10 -66 L-14 -44 L-10 -30" stroke="${top}" stroke-width="7" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
  const rightArm = mood === "cheers" || (mood === "dance" && rnd() < 0.4)
    ? `<g class="cheers" style="animation-delay:${r1(d - 0.7)}s"><path d="M10 -66 L22 -86 L22 -98" stroke="${skin}" stroke-width="6" fill="none" stroke-linecap="round" stroke-linejoin="round"/><rect x="17" y="-112" width="10" height="14" rx="2" fill="#ffc94a" stroke="${INK}" stroke-width="1.5"/><rect x="17" y="-112" width="10" height="4" fill="#fff"/></g>`
    : `<path d="M10 -66 L15 -46 L12 -32" stroke="${top}" stroke-width="7" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
  const anim = mood === "dance" ? "dance" : mood === "cheers" ? "sway" : pick(["sway", "nod", "sway"]);
  return `<g transform="translate(${r1(x)} ${r1(y)}) scale(${r1(s * 100) / 100})"><g class="${anim}" style="animation-delay:${d}s">
    <ellipse cx="0" cy="0" rx="18" ry="4" fill="#000" opacity="0.35"/>
    <path d="M-7 -38 L-8 -2 M7 -38 L8 -2" stroke="${legs}" stroke-width="8" stroke-linecap="round"/>
    <path d="M-12 -68 C-12 -74 12 -74 12 -68 L10 -34 L-10 -34Z" fill="${top}"/>
    <path d="M6 -70 C11 -70 12 -66 12 -64 L10 -34 L5 -34Z" fill="#ff9a5a" opacity="0.35"/>
    ${leftArm}${rightArm}
    <rect x="-3.5" y="-78" width="7" height="8" fill="${skin}"/>
    <circle cx="0" cy="-86" r="10" fill="${skin}"/>
    <path d="M4 -94 A10 10 0 0 1 8 -80" stroke="#ffb07a" stroke-width="2" fill="none" opacity="0.6"/>
    ${hairSvg}
  </g></g>`;
}

function personSeated(x, y, s, flip) {
  const top = pick(TOPS), skin = pick(SKIN), hair = pick(HAIR);
  const d = r1(-rnd() * 3);
  const cheers = rnd() < 0.3;
  const arm = cheers
    ? `<g class="cheers" style="animation-delay:${d}s"><path d="M8 -40 L18 -58 L18 -66" stroke="${skin}" stroke-width="6" fill="none" stroke-linecap="round"/><rect x="13" y="-80" width="10" height="14" rx="2" fill="#ffc94a" stroke="${INK}" stroke-width="1.5"/><rect x="13" y="-80" width="10" height="4" fill="#fff"/></g>`
    : `<path d="M8 -40 L14 -22" stroke="${top}" stroke-width="7" stroke-linecap="round"/>`;
  return `<g transform="translate(${r1(x)} ${r1(y)}) scale(${flip ? -s : s} ${s})"><g class="${pick(["nod", "talk", "nod"])}" style="animation-delay:${d}s">
    <path d="M-12 -40 C-12 -46 12 -46 12 -40 L10 -6 L-10 -6Z" fill="${top}"/>
    ${arm}
    <rect x="-3.5" y="-50" width="7" height="8" fill="${skin}"/>
    <circle cx="0" cy="-58" r="10" fill="${skin}"/>
    <path d="M-11 -58 C-11 -72 11 -72 11 -58 C6 -65 -6 -65 -11 -58Z" fill="${hair}"/>
  </g></g>`;
}

function table(cx, y, s, seats) {
  const w = 220 * s;
  let out = "";
  // people behind the table
  for (let i = 0; i < seats; i++) out += personSeated(cx - w / 2 + (w / seats) * (i + 0.5), y - 2 * s, s, rnd() < 0.5);
  out += `<g transform="translate(${r1(cx)} ${r1(y)}) scale(${s})">
    <rect x="-110" y="-4" width="220" height="10" rx="2" fill="#a8683e" stroke="${INK}" stroke-width="2"/>
    <rect x="-110" y="-4" width="220" height="3" fill="#e0a070"/>
    <path d="M-90 6 L-100 40 M90 6 L100 40 M-80 6 L-60 40 M80 6 L60 40" stroke="#5a3a22" stroke-width="5"/>
    <rect x="-118" y="22" width="236" height="7" rx="2" fill="#8a5432" stroke="${INK}" stroke-width="2"/>
    ${Array.from({ length: Math.max(1, seats - 1) }, (_, i) => `<rect x="${r1(-90 + i * (180 / Math.max(1, seats - 1)) + rnd() * 20)}" y="-18" width="9" height="14" rx="2" fill="#ffc94a" stroke="${INK}" stroke-width="1.5"/>`).join("")}
  </g>`;
  return out;
}

// ---------- scenery ------------------------------------------------------------------
function windows(x0, y0, cols, rows, w, h, gx, gy, cls) {
  let out = "";
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const lit = rnd() < 0.35;
    const flick = lit && rnd() < 0.25;
    out += `<rect x="${x0 + c * gx}" y="${y0 + r * gy}" width="${w}" height="${h}" rx="2" fill="${lit ? pick(["#ffb35c", "#ff8a3c", "#ffd27a", "#ff6ec7"]) : "#1d0b1c"}"${flick ? ` class="flicker" style="animation-delay:${r1(-rnd() * 5)}s"` : ""}${cls ? ` opacity="${lit ? 0.9 : 0.8}"` : ""}/>`;
  }
  return out;
}

function tower(x, base, w, h, roofH) {
  return `<g>
    <rect x="${x}" y="${base - h}" width="${w}" height="${h}" fill="#5a2034"/>
    <rect x="${x + w * 0.7}" y="${base - h}" width="${w * 0.3}" height="${h}" fill="#3a1226" opacity="0.7"/>
    <path d="M${x - 8} ${base - h} L${x + w / 2} ${base - h - roofH} L${x + w + 8} ${base - h}Z" fill="#3e1430"/>
    <path d="M${x + w / 2} ${base - h - roofH} L${x - 8} ${base - h} L${x + w * 0.25} ${base - h}Z" fill="#ff8a5a" opacity="0.35"/>
    ${windows(x + 14, base - h + 20, 2, Math.floor((h - 40) / 46), 14, 26, w - 42, 46)}
  </g>`;
}

function graffitiWall(x, y, w, h) {
  const blobs = [];
  for (let i = 0; i < 9; i++) {
    const bx = x + rnd() * w, by = y + 10 + rnd() * (h - 20), rr = 14 + rnd() * 34;
    blobs.push(`<ellipse cx="${r1(bx)}" cy="${r1(by)}" rx="${r1(rr * 1.4)}" ry="${r1(rr)}" fill="${pick(["#fc048c", "#00b8d4", "#ffd84a", "#9b6bff", "#ff8a3c", "#3dffa2"])}" opacity="0.85"/>`);
  }
  const zig = Array.from({ length: Math.floor(w / 24) }, (_, i) => `${x + 10 + i * 24},${y + h * 0.55 + (i % 2 ? -18 : 18)}`).join(" ");
  return `<g>
    <rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#4a2a3a"/>
    <clipPath id="gw${x}"><rect x="${x}" y="${y}" width="${w}" height="${h}"/></clipPath>
    <g clip-path="url(#gw${x})">
      ${blobs.join("")}
      <polyline points="${zig}" fill="none" stroke="#121212" stroke-width="7" stroke-linejoin="round"/>
      <polyline points="${zig}" fill="none" stroke="#f4f4f4" stroke-width="2.5" stroke-linejoin="round"/>
      <path d="M${x + w * 0.2} ${y + h * 0.35} q20 -30 40 0 t40 0 t40 0" stroke="#121212" stroke-width="9" fill="none" stroke-linecap="round"/>
      <path d="M${x + w * 0.2} ${y + h * 0.35} q20 -30 40 0 t40 0 t40 0" stroke="#fc048c" stroke-width="4" fill="none" stroke-linecap="round"/>
      <rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#2a0f2a" opacity="0.35"/>
    </g>
    <rect x="${x}" y="${y - 6}" width="${w}" height="6" fill="#2a1424"/>
  </g>`;
}

function stringLights(x1, y1, x2, y2, sag, n) {
  const mx = (x1 + x2) / 2, my = (y1 + y2) / 2 + sag;
  let bulbs = "";
  for (let i = 1; i < n; i++) {
    const t = i / n;
    const bx = (1 - t) ** 2 * x1 + 2 * (1 - t) * t * mx + t * t * x2;
    const by = (1 - t) ** 2 * y1 + 2 * (1 - t) * t * my + t * t * y2;
    const col = pick(["#ffe6a8", "#ffe6a8", "#ffd27a", "#ff9ad5"]);
    bulbs += `<circle cx="${r1(bx)}" cy="${r1(by + 5)}" r="4" fill="${col}" class="twinkle" style="animation-delay:${r1(-rnd() * 3)}s"/>`;
  }
  return `<path d="M${x1} ${y1} Q${mx} ${my} ${x2} ${y2}" stroke="#1d0b1c" stroke-width="2" fill="none"/>${bulbs}`;
}

function plant(x, y, s, flip) {
  const leaves = Array.from({ length: 9 }, (_, i) => {
    const a = -150 + i * 22 + rnd() * 10;
    return `<path d="M0 0 C10 -30 30 -60 22 -110 C10 -70 -6 -40 0 0Z" fill="${pick(["#0e1a14", "#13241a", "#0a140f"])}" transform="rotate(${r1(a + 90)})"/>`;
  }).join("");
  return `<g transform="translate(${x} ${y}) scale(${flip ? -s : s} ${s})"><g class="leaf" style="animation-delay:${r1(-rnd() * 4)}s">${leaves}</g></g>`;
}

// ---------- compose --------------------------------------------------------------------
const stars = Array.from({ length: 50 }, () => `<circle cx="${r1(rnd() * W)}" cy="${r1(rnd() * 260)}" r="${r1(0.8 + rnd() * 1.4)}" fill="#fff" class="twinkle" style="animation-delay:${r1(-rnd() * 4)}s;animation-duration:${r1(2 + rnd() * 3)}s" opacity="0.7"/>`).join("");
const sunStripes = [0, 1, 2, 3, 4, 5].map((i) => `<rect x="0" y="${468 + i * 22 + i * i * 2}" width="${W}" height="${3 + i * 2.2}" fill="#000"/>`).join("");
const birds = [0, 1, 2, 3].map((i) => `<g class="bird" style="animation-delay:${-i * 9}s;animation-duration:${36 + i * 6}s"><path d="M0 ${200 + i * 42} q8 -8 16 0 q8 -8 16 0" stroke="#3a1238" stroke-width="3" fill="none" stroke-linecap="round"/></g>`).join("");

// building blocks behind the yard
const farSkyline = Array.from({ length: 22 }, (_, i) => { const w = 60 + rnd() * 70; const h = 40 + rnd() * 90; const x = i * 76 - 20; return `<rect x="${r1(x)}" y="${r1(HORIZON - 70 - h)}" width="${r1(w)}" height="${r1(h + 70)}" fill="#6a2048" opacity="0.55"/>`; }).join("");

const leftHall = `<g>
  <rect x="-20" y="430" width="560" height="230" fill="#6a2a34"/>
  <rect x="380" y="430" width="160" height="230" fill="#4a1a2a" opacity="0.8"/>
  ${windows(10, 452, 9, 2, 34, 50, 52, 70)}
  <path d="M-20 430 L540 430" stroke="#ff9a6a" stroke-width="3" opacity="0.5"/>
  <path d="M0 420 L520 420" stroke="#2a0f1e" stroke-width="3"/>${Array.from({ length: 27 }, (_, i) => `<path d="M${i * 20} 420 L${i * 20} 430" stroke="#2a0f1e" stroke-width="2"/>`).join("")}
</g>`;
const rightHall = `<g>
  <rect x="1180" y="410" width="440" height="250" fill="#62263a"/>
  ${windows(1200, 432, 7, 2, 32, 46, 56, 66)}
  <path d="M1180 410 L1620 410" stroke="#ff9a6a" stroke-width="3" opacity="0.5"/>
  <path d="M1040 560 L1620 500 L1620 520 L1060 572Z" fill="#2a1428"/>
  ${Array.from({ length: 8 }, (_, i) => `<path d="M${1080 + i * 70} ${566 - i * 7} L${1080 + i * 70} 680" stroke="#2a1428" stroke-width="5"/>`).join("")}
</g>`;

const ledWall = `<g>
  <rect x="690" y="548" width="220" height="104" rx="4" fill="#0c0610" stroke="#2a1428" stroke-width="6"/>
  ${Array.from({ length: 18 }, (_, i) => `<rect x="${702 + i * 11.2}" y="560" width="8" height="80" fill="${["#fc048c", "#ff6ec7", "#00e0ff", "#9b6bff"][i % 4]}" class="eq" style="animation-delay:${r1(-rnd() * 1.2)}s"/>`).join("")}
  <rect x="690" y="548" width="220" height="104" fill="url(#scan)" opacity="0.35"/>
  <path d="M700 652 L700 700 M900 652 L900 700" stroke="#1d0b1c" stroke-width="6"/>
</g>`;

const trees = [[600, 600, 70], [950, 600, 60], [1010, 590, 50], [130, 610, 55]].map(([x, y, r]) => `<g fill="#1a1a2a"><circle cx="${x}" cy="${y - r}" r="${r}"/><circle cx="${x - r * 0.7}" cy="${y - r * 0.6}" r="${r * 0.7}"/><circle cx="${x + r * 0.7}" cy="${y - r * 0.5}" r="${r * 0.75}"/><rect x="${x - 5}" y="${y - 20}" width="10" height="${HORIZON + 20 - y + 20}"/></g><path d="M${x - r * 0.6} ${y - r * 1.75} A${r} ${r} 0 0 1 ${x + r * 0.8} ${y - r * 1.5}" stroke="#ff8a5a" stroke-width="4" fill="none" opacity="0.35"/>`).join("");

const deck = `<g>
  <path d="M1040 730 L1620 700 L1620 760 L1040 790Z" fill="#7a4228"/>
  <path d="M1040 730 L1620 700 L1620 708 L1040 738Z" fill="#c8804e"/>
  <path d="M1000 790 L1620 760 L1620 790 L1000 820Z" fill="#6a3820"/>
  <path d="M1000 790 L1620 760 L1620 766 L1000 796Z" fill="#b8703e"/>
  ${Array.from({ length: 12 }, (_, i) => `<path d="M${1060 + i * 48} ${738 - i * 2.4} L${1060 + i * 48} ${788 - i * 2.4}" stroke="#4a2414" stroke-width="2" opacity="0.6"/>`).join("")}
  <rect x="1300" y="660" width="130" height="50" rx="3" fill="#1a0f1a" stroke="#2a1428" stroke-width="4"/>
  <rect x="1310" y="668" width="40" height="6" fill="#fc048c" class="flicker"/><rect x="1380" y="668" width="40" height="6" fill="#00e0ff" class="flicker" style="animation-delay:-1.3s"/>
  <circle cx="1330" cy="690" r="10" fill="#2a2a2a" stroke="#555" stroke-width="2"/><circle cx="1400" cy="690" r="10" fill="#2a2a2a" stroke="#555" stroke-width="2"/>
</g>`;

const umbrella = (x, y, c) => `<g><path d="M${x} ${y} L${x} ${y + 120}" stroke="#2a2a2a" stroke-width="4"/><path d="M${x - 70} ${y + 20} Q${x} ${y - 30} ${x + 70} ${y + 20}Z" fill="${c}"/><path d="M${x - 70} ${y + 20} Q${x} ${y - 30} ${x + 70} ${y + 20}" fill="none" stroke="#fff" stroke-width="2" opacity="0.4"/></g>`;

// crowd + tables, back to front
let crowd = "";
// DJ on the deck
crowd += personStanding(1365, 668, 0.62, "dance");
// people on the deck
for (let i = 0; i < 8; i++) crowd += personStanding(1080 + i * 64 + rnd() * 20, 738 - i * 3, 0.62 + rnd() * 0.06, pick(["dance", "cheers", "chill"]));
// back row tables
for (const cx of [140, 420, 660]) crowd += table(cx, 690, 0.5, 4);
// dancing crowd in front of the LED wall
for (let i = 0; i < 14; i++) crowd += personStanding(660 + rnd() * 320, 700 + rnd() * 30, 0.55 + rnd() * 0.1, rnd() < 0.75 ? "dance" : "cheers");
// middle tables
crowd += umbrella(470, 600, "#00a6c8");
for (const cx of [90, 330, 1180, 1430]) crowd += table(cx, 790 + (cx > 1000 ? 30 : 0), 0.72, 4);
// standing groups mid
for (let i = 0; i < 10; i++) crowd += personStanding(560 + rnd() * 480, 780 + rnd() * 40, 0.72 + rnd() * 0.08, pick(["dance", "cheers", "chill", "chill"]));
// front tables
for (const cx of [220, 640, 1080, 1460]) crowd += table(cx, 912, 0.95, 4);
for (let i = 0; i < 6; i++) crowd += personStanding(380 + i * 160 + rnd() * 40, 960 + rnd() * 20, 0.95 + rnd() * 0.08, pick(["dance", "cheers", "chill"]));

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMax slice">
<style>
  .twinkle { animation: tw 2.6s ease-in-out infinite; }
  .flicker { animation: fl 4s steps(1) infinite; }
  .eq { transform-box: fill-box; transform-origin: 50% 100%; animation: eq 0.94s ease-in-out infinite alternate; }
  .dance { animation: dance 0.47s ease-in-out infinite alternate; }
  .sway { transform-box: fill-box; transform-origin: 50% 100%; animation: sway 2.8s ease-in-out infinite alternate; }
  .nod { animation: nod 1.6s ease-in-out infinite alternate; }
  .talk { animation: nod 0.7s ease-in-out infinite alternate; }
  .wave { transform-box: fill-box; transform-origin: 80% 100%; animation: wave 0.94s ease-in-out infinite alternate; }
  .cheers { transform-box: fill-box; transform-origin: 20% 100%; animation: cheers 3.2s ease-in-out infinite; }
  .leaf { animation: leaf 5s ease-in-out infinite alternate; transform-origin: 0 0; }
  .bird { animation: bird 40s linear infinite; }
  .cloud { animation: cloud 90s linear infinite alternate; }
  @keyframes tw { 50% { opacity: 0.35; } }
  @keyframes fl { 0%, 100% { opacity: 1; } 47% { opacity: 0.25; } 52% { opacity: 1; } 80% { opacity: 0.5; } }
  @keyframes eq { 0% { transform: scaleY(0.25); } 60% { transform: scaleY(0.9); } 100% { transform: scaleY(0.45); } }
  @keyframes dance { from { transform: translateY(0); } to { transform: translateY(-6px); } }
  @keyframes sway { from { transform: rotate(-2.5deg); } to { transform: rotate(2.5deg); } }
  @keyframes nod { from { transform: translateY(0); } to { transform: translateY(-2.5px); } }
  @keyframes wave { from { transform: rotate(-14deg); } to { transform: rotate(16deg); } }
  @keyframes cheers { 0%, 60%, 100% { transform: rotate(0); } 72% { transform: rotate(-16deg) translateY(-4px); } 84% { transform: rotate(4deg); } }
  @keyframes leaf { from { transform: rotate(-2deg); } to { transform: rotate(3deg); } }
  @keyframes bird { from { transform: translateX(-120px); } to { transform: translateX(${W + 120}px); } }
  @keyframes cloud { from { transform: translateX(-60px); } to { transform: translateX(60px); } }
  @media (prefers-reduced-motion: reduce) { * { animation: none !important; } }
</style>
<defs>
  <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#140818"/><stop offset="0.2" stop-color="#2e0c34"/><stop offset="0.34" stop-color="#7a1258"/>
    <stop offset="0.44" stop-color="#e0087e"/><stop offset="0.52" stop-color="#ff5a4a"/><stop offset="0.6" stop-color="#ffa24c"/><stop offset="0.66" stop-color="#ffcf7a"/>
  </linearGradient>
  <linearGradient id="sun" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe9a0"/><stop offset="0.55" stop-color="#ff8a3c"/><stop offset="1" stop-color="#fc048c"/></linearGradient>
  <radialGradient id="glow"><stop offset="0" stop-color="#ffb35c" stop-opacity="0.7"/><stop offset="1" stop-color="#fc048c" stop-opacity="0"/></radialGradient>
  <linearGradient id="ground" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a1a36"/><stop offset="0.5" stop-color="#24121f"/><stop offset="1" stop-color="#121212"/></linearGradient>
  <linearGradient id="refl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff8a5a" stop-opacity="0.45"/><stop offset="1" stop-color="#fc048c" stop-opacity="0"/></linearGradient>
  <pattern id="scan" width="4" height="4" patternUnits="userSpaceOnUse"><rect width="4" height="2" fill="#000"/></pattern>
  <mask id="sunmask"><rect width="${W}" height="${H}" fill="#fff"/>${sunStripes}</mask>
</defs>
<rect width="${W}" height="${H}" fill="url(#sky)"/>
${stars}
<circle cx="800" cy="560" r="420" fill="url(#glow)"/>
<circle cx="800" cy="600" r="230" fill="url(#sun)"/>
<clipPath id="sunclip"><circle cx="800" cy="600" r="230"/></clipPath><g clip-path="url(#sunclip)" fill="#d0106e" opacity="0.85">${[0, 1, 2, 3, 4, 5].map((i) => `<rect x="560" y="${470 + i * 20 + i * i * 2}" width="480" height="${3 + i * 2}"/>`).join("")}</g>
<g class="cloud" opacity="0.5"><rect x="180" y="300" width="300" height="10" rx="5" fill="#ff9ad5"/><rect x="250" y="318" width="200" height="6" rx="3" fill="#ff9ad5"/><rect x="1040" y="250" width="340" height="10" rx="5" fill="#ff9ad5"/><rect x="1120" y="268" width="180" height="6" rx="3" fill="#ff9ad5"/><rect x="620" y="380" width="220" height="7" rx="3.5" fill="#ffd27a"/></g>
${birds}
${farSkyline}
${tower(250, 660, 90, 300, 90)}
${leftHall}
${tower(560, 660, 80, 230, 80)}
${rightHall}
${trees}
${graffitiWall(150, 560, 420, 100)}
${graffitiWall(990, 580, 170, 80)}
${ledWall}
<rect x="0" y="${HORIZON}" width="${W}" height="${H - HORIZON}" fill="url(#ground)"/>
<path d="M700 ${HORIZON} L900 ${HORIZON} L1020 ${H} L580 ${H}Z" fill="url(#refl)" opacity="0.6"/>
${stringLights(-20, 470, 700, 520, 70, 22)}
${stringLights(700, 520, 1300, 470, 60, 18)}
${stringLights(-20, 540, 1050, 560, 120, 30)}
${stringLights(1050, 560, 1620, 520, 50, 16)}
${deck}
${crowd}
${plant(40, 1010, 1.4, false)}
${plant(1570, 1010, 1.3, true)}
${plant(1480, 1020, 0.9, false)}
</svg>
`;
fs.writeFileSync(new URL("../public/img/home-scene.svg", import.meta.url), svg);
console.log("home-scene.svg", (svg.length / 1024).toFixed(1), "KB");
