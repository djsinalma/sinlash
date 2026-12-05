// Generates the sinlash character-select avatars as SVG (public/img/avatars/*.svg).
// Bold-outline, cel-shaded busts on a synthwave sunset disc, each in a typical Berlin club outfit.
// Run: node scripts/avatars.mjs
import fs from "node:fs";

const INK = "#121212";
const Ow = (w = 4) => `stroke="${INK}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"`;
const O = Ow();

export const AVATARS = [
  { id: "sin-alma", name: "Sin Alma", tag: "your idol's favorite dj. born to sin!", skin: "#f1c2a2", hair: "curly", hairColor: "#7a4a24", eyes: "smile", top: "#1f6b4a", acc: ["stubble", "mustache", "blush", "headphones-neck"], mouth: "bigsmile", bg: ["#fc048c", "#121212"] },
  { id: "fur-fifi", name: "Fur Fifi", tag: "Arrived Friday, leaves Tuesday", skin: "#f6d3bb", hair: "bob", hairColor: "#ff6ec7", eyes: "cat", top: "#ffffff", acc: ["fur", "glitter"], mouth: "kiss", bg: ["#ff9a3c", "#fc048c"] },
  { id: "latex-lana", name: "Latex Lana", tag: "Dress code is a lifestyle", skin: "#8a5a3c", hair: "bun", hairColor: "#111111", eyes: "lashes", top: "latex", acc: ["choker"], mouth: "smirk", bg: ["#fc048c", "#121212"] },
  { id: "tracksuit-tobi", name: "Tracksuit Tobi", tag: "Whistle at every drop", skin: "#e8b48f", hair: "mullet", hairColor: "#c98b3a", eyes: "round", top: "track", acc: ["whistle"], mouth: "open", bg: ["#3dffa2", "#00a6c8"] },
  { id: "afterhours-andy", name: "Afterhours Andy", tag: "Still going, somehow", skin: "#c58c63", hair: "messy", hairColor: "#3a2618", eyes: "tired", top: "#3b3b3b", acc: ["bottle"], mouth: "wobble", bg: ["#00e0ff", "#6a1b9a"] },
  { id: "wodka-willy", name: "Wodka Willy", tag: "Just one more round", skin: "#f2c09c", hair: "buzz", hairColor: "#a0522d", eyes: "dizzy", top: "#2a5bd7", acc: ["blush", "vodka"], mouth: "grin", bg: ["#00e0ff", "#2a5bd7"] },
  { id: "kinky-karo", name: "Kinky Karo", tag: "Knows every darkroom by name, position and taste.", skin: "#d9a07a", hair: "bob", hairColor: "#d7263d", eyes: "cat", top: "#141414", acc: ["harness", "ears", "spikes"], mouth: "smirk", bg: ["#d7263d", "#3b0a45"] },
  { id: "hinge-heidi", name: "Hinge Heidi", tag: "Swiping between sets", skin: "#f6d3bb", hair: "braids", hairColor: "#f3d36b", eyes: "lashes", top: "#ff9ad5", acc: ["phone", "hearts"], mouth: "grin", bg: ["#ff9ad5", "#9b6bff"] },
  { id: "poly-pascal", name: "Poly Pascal", tag: "Brought his partner, her partner and their partner", skin: "#b07850", hair: "twists", hairColor: "#1e1410", eyes: "round", top: "poly", acc: ["infinity", "earrings"], mouth: "grin", bg: ["#2a5bd7", "#d7263d"] },
  { id: "horny-hannah", name: "Horny Hannah", tag: "Already flirting with the bouncer", skin: "#f3c7a8", hair: "big", hairColor: "#b5122e", eyes: "lashes", top: "#d7263d", acc: ["horns", "earrings"], mouth: "kiss", bg: ["#ff4d6d", "#6a0d2b"] },
  { id: "sidequest-simon", name: "Sidequest Simon", tag: "Went for a lighter, came back with a band", skin: "#e6b08a", hair: "mullet", hairColor: "#2b2b2b", hat: "cap", eyes: "round", top: "#ff9a3c", acc: ["straps", "quest"], mouth: "open", bg: ["#ffd84a", "#3dffa2"] },
  { id: "promiscuous-phil", name: "Promiscuous Phil", tag: "Shirt off by the second drop", skin: "#e0a77f", hair: "slick", hairColor: "#2b1a12", eyes: "wink", top: "openshirt", acc: ["goldchain", "sweat"], mouth: "smirk", bg: ["#fc048c", "#ff9a3c"] },
  { id: "acrobatic-anna", name: "Acrobatic Anna", tag: "Best moves, right behind the decks", skin: "#c99272", hair: "ponytail", hairColor: "#1b1b1b", eyes: "round", top: "crop", acc: ["headband", "sparkles"], mouth: "grin", bg: ["#3dffa2", "#9b6bff"] },
  { id: "vesper", name: "Vesper", tag: "Only comes out after dark", species: "bat", skin: "#7a5c9e", hair: "none", hairColor: "#7a5c9e", eyes: "shades", top: "wings", acc: ["fangs"], mouth: "none", bg: ["#00e0ff", "#3b0a45"] },
  { id: "ursa", name: "Ursa", tag: "Free hugs, all night long", species: "bear", skin: "#a8703e", hair: "none", hairColor: "#a8703e", eyes: "round", top: "#ff9ad5", acc: ["bow", "patch"], mouth: "grin", bg: ["#ffd84a", "#ff9ad5"] },
  { id: "rambling-rosalie", name: "Rambling Rosalie", tag: "Long story short... it's not short", skin: "#e9b38f", hair: "bob", hairColor: "#9b6bff", eyes: "round", top: "sequins", acc: ["bubbles", "earrings"], mouth: "talk", bg: ["#9b6bff", "#00e0ff"] },
];

// King or Queen title when this avatar leads the game.
const KINGS = new Set(["sin-alma", "tracksuit-tobi", "afterhours-andy", "wodka-willy", "poly-pascal", "sidequest-simon", "promiscuous-phil"]);

function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.max(0, Math.min(255, Math.round(f < 1 ? v * f : v + (255 - v) * (f - 1)))));
  return "#" + c.map((v) => v.toString(16).padStart(2, "0")).join("");
}

function background(a, id) {
  const [c1, c2] = a.bg;
  const stripes = [128, 140, 150, 158, 165].map((y, i) => `<rect x="0" y="${y}" width="200" height="${3 + i}" fill="${INK}" opacity="0.55"/>`).join("");
  return `
  <defs>
    <linearGradient id="sun-${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient>
    <clipPath id="disc-${id}"><circle cx="100" cy="100" r="96"/></clipPath>
  </defs>
  <circle cx="100" cy="100" r="96" fill="${INK}"/>
  <g clip-path="url(#disc-${id})">
    <circle cx="100" cy="92" r="70" fill="url(#sun-${id})"/>
    ${stripes}
    <path d="M0 150 L200 150 L200 200 L0 200Z" fill="${INK}" opacity="0.35"/>
    <g stroke="${c1}" stroke-width="1.2" opacity="0.5">
      <line x1="0" y1="160" x2="200" y2="160"/><line x1="0" y1="174" x2="200" y2="174"/><line x1="0" y1="190" x2="200" y2="190"/>
      <line x1="100" y1="150" x2="100" y2="200"/><line x1="100" y1="150" x2="40" y2="200"/><line x1="100" y1="150" x2="160" y2="200"/><line x1="100" y1="150" x2="-20" y2="200"/><line x1="100" y1="150" x2="220" y2="200"/>
    </g>
  </g>`;
}

function torso(a, id) {
  const base = { openshirt: "#1a1a1a", crop: "#3dffa2", wings: "#2a1f38", poly: "#2a5bd7", mesh: "#1a1a1a", latex: "#0d0d0d", track: "#3b2bd6", sequins: "#c9c9d6" }[a.top] ?? a.top;
  let extra = "";
  if (a.top === "mesh") {
    extra = `<g clip-path="url(#body-${id})" stroke="#555" stroke-width="1.4">${Array.from({ length: 16 }, (_, i) => `<line x1="${i * 14 - 20}" y1="130" x2="${i * 14 + 40}" y2="210"/><line x1="${i * 14 + 40}" y1="130" x2="${i * 14 - 20}" y2="210"/>`).join("")}</g>`;
  } else if (a.top === "latex") {
    extra = `<path d="M62 160 C70 150 82 146 92 150" stroke="#fff" stroke-width="4" fill="none" opacity="0.55" stroke-linecap="round"/><path d="M128 170 C138 162 146 162 152 168" stroke="#fff" stroke-width="3" fill="none" opacity="0.35" stroke-linecap="round"/>`;
  } else if (a.top === "track") {
    extra = `<g clip-path="url(#body-${id})"><rect x="34" y="140" width="9" height="70" fill="#fff" transform="rotate(14 38 170)"/><rect x="157" y="140" width="9" height="70" fill="#fff" transform="rotate(-14 162 170)"/><path d="M100 146 L100 210" stroke="${INK}" stroke-width="3"/><rect x="96" y="150" width="8" height="12" rx="2" fill="#ddd" stroke="${INK}" stroke-width="2"/></g>`;
  } else if (a.top === "openshirt") {
    extra = `<g clip-path="url(#body-${id})"><path d="M80 140 L100 210 L120 140Z" fill="${a.skin}"/><path d="M90 160 C96 166 104 166 110 160" stroke="${shade(a.skin, 0.75)}" stroke-width="2" fill="none"/><path d="M80 140 L100 210 M120 140 L100 210" stroke="${INK}" stroke-width="3"/>${[0, 1, 2, 3, 4, 5].map((i) => `<circle cx="${30 + i * 12}" cy="${158 + (i % 2) * 18}" r="5" fill="#ffd84a"/><circle cx="${118 + i * 12}" cy="${166 + (i % 2) * 16}" r="5" fill="#00e0ff"/>`).join("")}</g>`;
  } else if (a.top === "crop") {
    extra = `<g clip-path="url(#body-${id})"><rect x="0" y="182" width="200" height="30" fill="${a.skin}"/><path d="M0 182 L200 182" stroke="${INK}" stroke-width="3"/><path d="M0 160 L200 160" stroke="#fff" stroke-width="5" opacity="0.8"/><path d="M0 170 L200 170" stroke="#fc048c" stroke-width="5"/></g>`;
  } else if (a.top === "wings") {
    extra = `<path d="M18 210 C10 170 4 150 14 128 C24 140 34 140 40 132 C46 146 58 148 70 142 L100 150 L130 142 C142 148 154 146 160 132 C166 140 176 140 186 128 C196 150 190 170 182 210Z" fill="#1e1530" ${O}/><path d="M40 132 L56 192 M70 142 L78 200 M160 132 L144 192 M130 142 L122 200" stroke="#fc048c" stroke-width="2.5"/><path d="M70 150 C80 144 120 144 130 150 L132 210 L68 210Z" fill="${a.skin}" ${O}/>`;
  } else if (a.top === "poly") {
    extra = `<g clip-path="url(#body-${id})"><rect x="0" y="140" width="200" height="24" fill="#2a5bd7"/><rect x="0" y="164" width="200" height="22" fill="#d7263d"/><rect x="0" y="186" width="200" height="24" fill="#141414"/></g>`;
  } else if (a.top === "sequins") {
    extra = `<g clip-path="url(#body-${id})">${Array.from({ length: 70 }, (_, i) => { const x = 22 + (i % 14) * 12 + ((Math.floor(i / 14) % 2) * 6); const y = 146 + Math.floor(i / 14) * 11; return `<circle cx="${x}" cy="${y}" r="3.4" fill="${i % 3 ? "#ffffff" : i % 2 ? "#fc048c" : "#00e0ff"}" opacity="0.85"/>`; }).join("")}</g>`;
  }
  return `
  <defs><clipPath id="body-${id}"><path d="M18 210 C18 165 52 140 100 140 C148 140 182 165 182 210Z"/></clipPath></defs>
  <path d="M18 210 C18 165 52 140 100 140 C148 140 182 165 182 210Z" fill="${base}" ${O}/>
  <path d="M140 146 C166 156 182 176 182 210 L150 210 C150 186 146 164 140 146Z" fill="${INK}" opacity="0.22" clip-path="url(#body-${id})"/>
  ${extra}`;
}

function neck(a) {
  return `<path d="M86 118 L86 146 C92 152 108 152 114 146 L114 118Z" fill="${a.skin}" ${O}/><path d="M86 132 C94 138 106 138 114 132 L114 120 L86 120Z" fill="${INK}" opacity="0.18"/>`;
}

function head(a) {
  const s = a.skin;
  if (a.species === "bear") return `
  <circle cx="68" cy="56" r="17" fill="${s}" ${O}/><circle cx="132" cy="56" r="17" fill="${s}" ${O}/>
  <circle cx="68" cy="56" r="8" fill="#f2c79a"/><circle cx="132" cy="56" r="8" fill="#f2c79a"/>
  <path d="M64 88 C64 60 80 46 100 46 C120 46 136 60 136 88 L136 100 C136 122 120 136 100 136 C80 136 64 122 64 100Z" fill="${s}" ${O}/>
  <ellipse cx="100" cy="112" rx="22" ry="17" fill="#f2c79a" ${Ow(3)}/>
  <path d="M93 103 C93 98 107 98 107 103 C107 108 100 111 100 111 C100 111 93 108 93 103Z" fill="${INK}"/>
  <path d="M122 60 C132 70 136 84 136 100 C136 118 126 130 112 134 C124 120 128 104 126 86 C125 76 124 68 120 58Z" fill="${INK}" opacity="0.14"/>`;
  if (a.species === "bat") return `
  <path d="M70 76 L56 20 L94 52Z" fill="${s}" ${O}/><path d="M130 76 L144 20 L106 52Z" fill="${s}" ${O}/>
  <path d="M70 66 L62 34 L86 54Z M130 66 L138 34 L114 54Z" fill="#fc048c" opacity="0.7"/>
  <path d="M66 86 C66 60 82 48 100 48 C118 48 134 60 134 86 L134 100 C134 122 118 134 100 134 C82 134 66 122 66 100Z" fill="${s}" ${O}/>
  <path d="M84 50 L100 64 L116 50" fill="none" stroke="${shade(s, 0.7)}" stroke-width="3" stroke-linecap="round"/>
  <path d="M96 104 C98 108 102 108 104 104" stroke="${INK}" stroke-width="2.5" fill="none" stroke-linecap="round"/>`;
  return `
  <ellipse cx="66" cy="96" rx="7" ry="10" fill="${s}" ${O}/>
  <ellipse cx="134" cy="96" rx="7" ry="10" fill="${s}" ${O}/>
  <path d="M66 84 C66 58 82 46 100 46 C118 46 134 58 134 84 L134 100 C134 122 118 134 100 134 C82 134 66 122 66 100Z" fill="${s}" ${O}/>
  <path d="M122 60 C132 70 134 84 134 100 C134 118 124 130 110 133 C122 120 126 104 124 86 C123 76 122 68 118 58Z" fill="${INK}" opacity="0.16"/>
  <path d="M100 98 L96 110 L102 111" fill="none" stroke="${shade(s, 0.6)}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>`;
}

function eyes(a) {
  switch (a.eyes) {
    case "visor":
      return `<path d="M70 84 L130 84 L127 98 C118 102 108 100 100 96 C92 100 82 102 73 98Z" fill="${INK}" ${O}/><path d="M78 87 L92 87" stroke="#00e0ff" stroke-width="3" stroke-linecap="round"/><path d="M108 87 L118 87" stroke="#fc048c" stroke-width="3" stroke-linecap="round"/>`;
    case "cat":
      return `<path d="M68 82 C76 76 92 78 98 86 C96 96 80 98 72 94 C68 92 66 86 68 82Z" fill="#fc048c" ${O}/><path d="M132 82 C124 76 108 78 102 86 C104 96 120 98 128 94 C132 92 134 86 132 82Z" fill="#fc048c" ${O}/><path d="M98 86 L102 86" ${O}/><path d="M76 84 L86 82" stroke="#fff" stroke-width="2.5" stroke-linecap="round" opacity="0.8"/>`;
    case "lashes":
      return `<path d="M78 90 C82 84 90 84 94 90" fill="none" ${O}/><path d="M106 90 C110 84 118 84 122 90" fill="none" ${O}/><path d="M78 89 L74 85 M82 86 L80 81 M94 89 L98 85" ${Ow(2.5)}/><path d="M106 89 L102 85 M118 86 L120 81 M122 89 L126 85" ${Ow(2.5)}/><path d="M76 80 C82 76 90 76 95 79" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round"/><path d="M105 79 C110 76 118 76 124 80" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>`;
    case "closed":
      return `<path d="M78 90 C82 94 90 94 94 90" fill="none" ${O}/><path d="M106 90 C110 94 118 94 122 90" fill="none" ${O}/><path d="M76 80 L94 82 M106 82 L124 80" stroke="${INK}" stroke-width="3.5" stroke-linecap="round"/>`;
    case "tired":
      return `<circle cx="86" cy="89" r="5" fill="#fff" ${Ow(3)}/><circle cx="114" cy="89" r="5" fill="#fff" ${Ow(3)}/><circle cx="87" cy="90" r="2.2" fill="${INK}"/><circle cx="113" cy="90" r="2.2" fill="${INK}"/><path d="M78 86 L94 86 M106 86 L122 86" stroke="${INK}" stroke-width="3.5" stroke-linecap="round"/><path d="M79 97 C84 101 90 101 94 98 M106 98 C110 101 116 101 121 97" stroke="#6a1b9a" stroke-width="2.5" fill="none" stroke-linecap="round" opacity="0.7"/><path d="M80 94 L76 104 M120 94 L124 102" stroke="${INK}" stroke-width="2" opacity="0.6" stroke-linecap="round"/>`;
    case "wink":
      return `<path d="M79 90 C83 94 89 94 93 90" fill="none" ${O}/><circle cx="114" cy="89" r="4" fill="${INK}"/><circle cx="115.4" cy="87.6" r="1.3" fill="#fff"/><path d="M78 80 C82 78 90 79 94 82 M106 78 C110 75 118 75 122 78" stroke="${INK}" stroke-width="3.5" fill="none" stroke-linecap="round"/>`;
    case "shades":
      return `<path d="M68 82 L132 82 L130 90 C126 100 110 100 104 90 L96 90 C90 100 74 100 70 90Z" fill="${INK}" ${Ow(3)}/><path d="M76 86 L88 86 M110 86 L122 86" stroke="#9b6bff" stroke-width="3" stroke-linecap="round"/>`;
    case "smile":
      return `<path d="M79 91 C82 85 90 85 93 91" fill="none" ${O}/><path d="M107 91 C110 85 118 85 121 91" fill="none" ${O}/><circle cx="86" cy="88.5" r="2.6" fill="#4a2a14"/><circle cx="114" cy="88.5" r="2.6" fill="#4a2a14"/><path d="M76 79 C82 75 90 75 95 78 M105 78 C110 75 118 75 124 79" stroke="#6a3c1c" stroke-width="4" fill="none" stroke-linecap="round"/><path d="M74 94 L70 96 M126 94 L130 96" stroke="${INK}" stroke-width="2" stroke-linecap="round" opacity="0.6"/>`;
    case "dizzy":
      return `<g fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round"><path d="M82 85 C88 82 91 90 86 92 C82 93 81 88 85 87"/><path d="M110 85 C116 82 119 90 114 92 C110 93 109 88 113 87"/></g><path d="M78 79 C82 77 90 78 94 81 M106 81 C110 78 118 77 122 79" stroke="${INK}" stroke-width="3.5" fill="none" stroke-linecap="round"/>`;
    default:
      return `<circle cx="86" cy="89" r="4" fill="${INK}"/><circle cx="114" cy="89" r="4" fill="${INK}"/><circle cx="87.4" cy="87.6" r="1.3" fill="#fff"/><circle cx="115.4" cy="87.6" r="1.3" fill="#fff"/><path d="M78 80 C82 77 90 77 94 79 M106 79 C110 77 118 77 122 80" stroke="${INK}" stroke-width="3.5" fill="none" stroke-linecap="round"/>`;
  }
}

function mouth(a) {
  switch (a.mouth) {
    case "none": return "";
    case "grin": return `<path d="M86 116 C92 124 108 124 114 116 Z" fill="#fff" ${Ow(3)}/>`;
    case "bigsmile": return `<path d="M82 112 C88 128 112 128 118 112 C106 116 94 116 82 112Z" fill="#fff" ${Ow(3)}/><path d="M86 114 C96 116 104 116 114 114" stroke="#c7c7c7" stroke-width="1.5" fill="none"/>`;
    case "talk": return `<path d="M88 113 C92 128 108 128 112 113 C104 116 96 116 88 113Z" fill="#5a1430" ${Ow(3)}/><path d="M93 121 C97 118 103 118 107 121" fill="#ff6b8b"/>`;
    case "kiss": return `<path d="M92 117 C95 112 99 114 100 115 C101 114 105 112 108 117 C105 122 95 122 92 117Z" fill="#fc048c" ${Ow(3)}/>`;
    case "smirk": return `<path d="M90 118 C98 121 106 119 112 113" fill="none" ${O}/>`;
    case "open": return `<ellipse cx="100" cy="118" rx="7" ry="6" fill="#5a1430" ${Ow(3)}/>`;
    case "wobble": return `<path d="M88 119 C92 116 96 121 100 118 C104 115 108 120 112 117" fill="none" ${Ow(3)}/>`;
    default: return `<path d="M90 118 L110 118" ${O}/>`;
  }
}

function hairBack(a) {
  const c = a.hairColor;
  if (a.hair === "bob") return `<path d="M58 92 C54 54 76 38 100 38 C124 38 146 54 142 92 L146 126 C130 132 120 128 116 120 L84 120 C80 128 70 132 54 126Z" fill="${c}" ${O}/>`;
  if (a.hair === "big") return `<path d="M100 18 C150 14 174 52 166 96 C162 120 150 132 136 128 L64 128 C50 132 38 120 34 96 C26 52 50 14 100 18Z" fill="${c}" ${O}/><path d="M60 40 C70 30 84 26 96 28" stroke="#fff" stroke-width="4" fill="none" opacity="0.6" stroke-linecap="round"/>`;
  if (a.hair === "mullet") return `<path d="M66 92 L60 132 C72 134 80 128 84 120 L116 120 C120 128 128 134 140 132 L134 92Z" fill="${c}" ${O}/>`;
  if (a.hair === "bun") return `<circle cx="100" cy="34" r="16" fill="${c}" ${O}/>`;
  return "";
}

function hairFront(a) {
  const c = a.hairColor;
  switch (a.hair) {
    case "buzz": return `<path d="M66 84 C64 58 80 44 100 44 C120 44 136 58 134 84 C126 70 112 64 100 64 C88 64 74 70 66 84Z" fill="${c}" ${O}/><path d="M74 66 L78 62 M86 58 L90 55 M110 56 L114 58 M122 62 L126 66" stroke="#555" stroke-width="2" stroke-linecap="round"/>`;
    case "bob": return `<path d="M64 88 C62 56 80 42 100 42 C120 42 138 56 136 88 C126 80 120 66 116 60 C104 72 84 76 64 88Z" fill="${c}" ${O}/>`;
    case "mullet": return `<path d="M64 84 C62 54 80 40 100 40 C120 40 138 54 136 84 C130 74 128 62 122 58 C116 66 106 62 100 56 C94 64 82 66 76 60 C70 66 68 76 64 84Z" fill="${c}" ${O}/>`;
    case "bun": return `<path d="M66 82 C64 56 80 44 100 44 C120 44 136 56 134 82 C122 66 112 60 100 60 C88 60 78 66 66 82Z" fill="${c}" ${O}/><path d="M80 52 C88 48 96 47 104 48" stroke="#555" stroke-width="2.5" fill="none" stroke-linecap="round"/>`;
    case "twists": return Array.from({ length: 9 }, (_, i) => { const x = 66 + i * 8.5; const h = 16 + ((i * 7) % 9); return `<rect x="${x - 4}" y="${50 - h + Math.abs(4 - i) * 2}" width="9" height="${h + 14}" rx="4.5" fill="${c}" ${Ow(3)}/>`; }).join("");
    case "big": return `<path d="M64 86 C60 52 84 38 104 40 C124 42 140 58 136 86 C126 70 108 60 96 56 C86 66 74 74 64 86Z" fill="${c}" ${O}/>`;
    case "quiff": return `<path d="M66 84 C62 60 74 42 96 38 C104 30 122 30 130 40 C122 40 116 44 114 48 C128 52 136 66 134 84 C128 72 118 62 104 60 C90 60 76 68 66 84Z" fill="${c}" ${O}/><path d="M100 40 C108 36 118 36 124 40" stroke="#555" stroke-width="2.5" fill="none" stroke-linecap="round"/>`;
    case "slick": return `<path d="M66 84 C62 56 80 42 102 42 C120 42 136 54 134 84 C130 70 122 60 108 58 C96 60 80 66 66 84Z" fill="${c}" ${O}/><path d="M86 52 C98 46 114 48 124 56" stroke="#7a5a4a" stroke-width="2.5" fill="none" stroke-linecap="round"/><path d="M110 60 C104 66 104 72 108 78" stroke="${c}" stroke-width="4" fill="none" stroke-linecap="round"/>`;
    case "ponytail": return `<path d="M66 84 C64 56 80 44 100 44 C120 44 136 56 134 84 C124 68 112 62 100 62 C88 62 76 68 66 84Z" fill="${c}" ${O}/><path d="M118 46 C140 30 162 40 160 64 C158 80 150 92 156 106 C140 98 138 80 142 66 C144 56 134 50 126 54Z" fill="${c}" ${O}/>`;
    case "curly": return `<path d="M64 88 C56 74 60 58 70 52 C68 42 80 36 88 40 C92 32 106 30 112 38 C120 34 132 40 132 50 C142 56 142 72 136 88 C132 78 126 70 120 66 C116 72 108 72 104 66 C98 72 88 72 84 66 C78 70 70 78 64 88Z" fill="${c}" ${O}/><g fill="none" stroke="${shade(c, 0.6)}" stroke-width="2.5" stroke-linecap="round"><path d="M76 54 C80 50 86 52 86 56"/><path d="M96 44 C100 40 106 42 106 46"/><path d="M116 50 C120 48 124 50 124 54"/><path d="M70 66 C72 62 76 62 78 64"/></g><path d="M66 86 C64 94 66 100 68 104" stroke="${c}" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M134 86 C136 94 134 100 132 104" stroke="${c}" stroke-width="5" fill="none" stroke-linecap="round"/>`;
    case "braids": return `<path d="M64 86 C62 56 80 42 100 42 C120 42 138 56 136 86 C126 70 114 62 100 62 C86 62 74 70 64 86Z" fill="${c}" ${O}/><path d="M100 44 L100 62" stroke="${shade(c, 0.7)}" stroke-width="2.5"/>${[0,1,2,3].map((i) => `<ellipse cx="62" cy="${100 + i * 13}" rx="7" ry="8" fill="${c}" ${Ow(3)}/><ellipse cx="138" cy="${100 + i * 13}" rx="7" ry="8" fill="${c}" ${Ow(3)}/>`).join("")}<rect x="56" y="148" width="12" height="5" rx="2" fill="#fc048c"/><rect x="132" y="148" width="12" height="5" rx="2" fill="#fc048c"/>`;
    case "messy": return `<path d="M64 86 C58 70 62 56 70 50 L68 40 L80 46 L84 34 L94 44 L102 32 L108 44 L120 36 L120 48 L132 46 L130 58 C138 66 138 76 136 86 C128 74 120 66 110 64 L104 72 L96 62 L86 72 L82 62 C74 68 68 76 64 86Z" fill="${c}" ${O}/>`;
    default: return "";
  }
}

function hat(a) {
  if (a.hat === "cap") return `<path d="M68 74 C66 50 82 40 100 40 C118 40 134 50 132 74 C120 66 80 66 68 74Z" fill="#00a6c8" ${O}/><path d="M118 64 C134 62 152 64 158 70 C154 76 140 76 128 72Z" fill="#00a6c8" ${O}/><circle cx="100" cy="42" r="4" fill="#00a6c8" ${Ow(3)}/><path d="M84 56 L94 50" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity="0.6"/>`;
  if (a.hat !== "bucket") return "";
  return `<path d="M70 70 C70 48 84 38 100 38 C116 38 130 48 130 70Z" fill="#f2f2f2" ${O}/><path d="M54 76 C70 64 130 64 146 76 C150 82 144 86 136 84 C118 78 82 78 64 84 C56 86 50 82 54 76Z" fill="#f2f2f2" ${O}/><path d="M74 60 L126 60" stroke="#fc048c" stroke-width="5"/>`;
}

function accessories(a) {
  let out = "";
  for (const x of a.acc) {
    if (x === "harness") out += `<path d="M58 150 L100 186 L142 150 M100 186 L100 212" stroke="#2b2b2b" stroke-width="9" fill="none"/><path d="M58 150 L100 186 L142 150 M100 186 L100 212" stroke="#555" stroke-width="2" fill="none"/><circle cx="100" cy="186" r="9" fill="none" stroke="#d9d9d9" stroke-width="4"/>`;
    if (x === "chains") out += `<path d="M78 146 C84 170 116 170 122 146" fill="none" stroke="#e6c24a" stroke-width="4" stroke-dasharray="5 3"/><path d="M72 146 C78 184 122 184 128 146" fill="none" stroke="#d9d9d9" stroke-width="4" stroke-dasharray="6 3"/><circle cx="100" cy="176" r="5" fill="#e6c24a" ${Ow(2)}/>`;
    if (x === "fur") out += Array.from({ length: 14 }, (_, i) => { const t = i / 13; const xx = 30 + t * 140; const yy = 160 - Math.sin(t * Math.PI) * 18; return `<circle cx="${xx}" cy="${yy + 14}" r="17" fill="#ff9ad5" ${Ow(3)}/>`; }).join("") + `<path d="M60 170 C70 166 78 168 84 174 M116 172 C124 166 134 166 142 170" stroke="#fff" stroke-width="3" fill="none" opacity="0.6" stroke-linecap="round"/>`;
    if (x === "glitter") out += `<g fill="#00e0ff"><path d="M72 104 l2 -5 l2 5 l5 2 l-5 2 l-2 5 l-2 -5 l-5 -2z"/><path d="M126 102 l1.5 -4 l1.5 4 l4 1.5 l-4 1.5 l-1.5 4 l-1.5 -4 l-4 -1.5z"/></g><g fill="#fff"><circle cx="80" cy="108" r="1.6"/><circle cx="120" cy="110" r="1.6"/></g>`;
    if (x === "choker") out += `<path d="M86 132 C94 138 106 138 114 132" stroke="${INK}" stroke-width="7" fill="none"/><circle cx="100" cy="139" r="5" fill="none" stroke="#d9d9d9" stroke-width="3"/>`;
    if (x === "whistle") out += `<path d="M84 146 C88 164 96 172 104 176" stroke="#fc048c" stroke-width="3" fill="none"/><rect x="100" y="172" width="20" height="11" rx="5" fill="#ffd84a" ${Ow(3)}/><circle cx="117" cy="177" r="2.5" fill="${INK}"/>`;
    if (x === "headphones") out += `<path d="M62 92 C58 50 142 50 138 92" fill="none" stroke="${INK}" stroke-width="9"/><path d="M62 92 C58 50 142 50 138 92" fill="none" stroke="#3a3a3a" stroke-width="3"/><rect x="50" y="84" width="20" height="28" rx="8" fill="#2a2a2a" ${O}/><rect x="130" y="84" width="20" height="28" rx="8" fill="#2a2a2a" ${O}/><rect x="54" y="90" width="5" height="16" rx="2" fill="#fc048c"/><rect x="141" y="90" width="5" height="16" rx="2" fill="#fc048c"/>`;
    if (x === "sweat") out += `<g fill="#9be8ff" ${Ow(2.5)}><path d="M74 66 C71 72 70 76 74 78 C78 76 77 72 74 66Z"/><path d="M130 72 C127 78 126 82 130 84 C134 82 133 78 130 72Z"/></g>`;
    if (x === "earrings") out += `<circle cx="64" cy="112" r="6" fill="none" stroke="#ffd84a" stroke-width="3.5"/><circle cx="136" cy="112" r="6" fill="none" stroke="#ffd84a" stroke-width="3.5"/>`;
    if (x === "headphones-neck") out += `<path d="M70 140 C76 160 124 160 130 140" fill="none" stroke="${INK}" stroke-width="8"/><path d="M70 140 C76 160 124 160 130 140" fill="none" stroke="#3a3a3a" stroke-width="2.5"/><rect x="56" y="134" width="22" height="18" rx="7" fill="#2a2a2a" ${O} transform="rotate(-20 67 143)"/><rect x="122" y="134" width="22" height="18" rx="7" fill="#2a2a2a" ${O} transform="rotate(20 133 143)"/><rect x="62" y="138" width="10" height="4" rx="2" fill="#fc048c" transform="rotate(-20 67 143)"/><rect x="128" y="138" width="10" height="4" rx="2" fill="#fc048c" transform="rotate(20 133 143)"/>`;
    if (x === "stamp") out += `<g transform="translate(86 168) skewX(-12)"><path d="M6 0 L14 0 L8 14 L0 14Z M16 0 L24 0 L18 14 L10 14Z" fill="#fc048c"/><path d="M14 16 L22 16 L28 4 L32 4 L24 22 L12 22Z" fill="#fc048c"/></g>`;
    if (x === "blush") out += `<ellipse cx="78" cy="104" rx="8" ry="5" fill="#ff4d6d" opacity="0.55"/><ellipse cx="122" cy="104" rx="8" ry="5" fill="#ff4d6d" opacity="0.55"/>`;
    if (x === "vodka") out += `<g transform="rotate(16 52 170)"><rect x="40" y="146" width="22" height="46" rx="6" fill="#dff6ff" fill-opacity="0.85" ${Ow(3)}/><rect x="46" y="132" width="10" height="16" rx="2" fill="#dff6ff" ${Ow(3)}/><rect x="45" y="128" width="12" height="6" rx="1" fill="#d7263d" ${Ow(2)}/><rect x="40" y="160" width="22" height="14" fill="#d7263d"/><path d="M45 152 L45 186" stroke="#fff" stroke-width="2.5" opacity="0.8"/></g>`;
    if (x === "ears") out += `<path d="M70 62 L74 34 L92 52Z" fill="#141414" ${O}/><path d="M130 62 L126 34 L108 52Z" fill="#141414" ${O}/><path d="M76 52 L77 42 L84 50Z M124 52 L123 42 L116 50Z" fill="#fc048c"/><path d="M68 64 C80 50 120 50 132 64" stroke="#141414" stroke-width="5" fill="none"/>`;
    if (x === "spikes") out += `<path d="M86 134 C94 140 106 140 114 134" stroke="${INK}" stroke-width="8" fill="none"/>${[88, 95, 102, 109].map((xx) => `<path d="M${xx} 140 L${xx + 2.5} 146 L${xx + 5} 140Z" fill="#d9d9d9" ${Ow(1.5)}/>`).join("")}`;
    if (x === "phone") out += `<g transform="rotate(-12 148 172)"><rect x="134" y="146" width="30" height="50" rx="6" fill="#1a1a1a" ${Ow(3)}/><rect x="138" y="152" width="22" height="36" rx="2" fill="#fc048c"/><path d="M149 176 C141 170 142 162 147 163 C148 163 149 164 149 165 C149 164 150 163 151 163 C156 162 157 170 149 176Z" fill="#fff"/></g><ellipse cx="146" cy="196" rx="12" ry="8" fill="${a.skin}" ${Ow(3)}/>`;
    if (x === "hearts") out += `<g fill="#fc048c" ${Ow(2)}><path d="M40 70 C30 62 32 54 38 55 C40 55 41 57 41 58 C41 57 42 55 44 55 C50 54 51 62 40 70Z"/><path d="M164 56 C157 50 158 44 163 45 C164 45 165 46 165 47 C165 46 166 45 167 45 C172 44 172 50 164 56Z"/></g>`;
    if (x === "stubble") out += `<path d="M72 106 C76 124 88 134 100 134 C112 134 124 124 128 106 C122 120 112 126 100 126 C88 126 78 120 72 106Z" fill="#7a4a24" opacity="0.28"/><g fill="#7a4a24" opacity="0.45">${Array.from({ length: 22 }, (_, i) => `<circle cx="${80 + (i * 37) % 40}" cy="${120 + (i * 13) % 12}" r="0.9"/>`).join("")}</g>`;
    if (x === "mustache") out += `<path d="M82 112 C86 104 94 104 100 108 C106 104 114 104 118 112 C112 110 106 112 100 112 C94 112 88 110 82 112Z" fill="#a0602c" ${Ow(2.5)}/>`;
    if (x === "infinity") out += `<g transform="translate(132 168)"><circle r="12" fill="#ffd84a" ${Ow(3)}/><path d="M-7 0 C-7 -6 -1 -4 0 0 C1 4 7 6 7 0 C7 -6 1 -4 0 0 C-1 4 -7 6 -7 0Z" fill="none" stroke="#d7263d" stroke-width="2.6"/></g>`;
    if (x === "horns") out += `<path d="M74 58 C66 46 66 34 72 26 C74 38 82 46 88 50Z" fill="#fc048c" ${O}/><path d="M126 58 C134 46 134 34 128 26 C126 38 118 46 112 50Z" fill="#fc048c" ${O}/>`;
    if (x === "straps") out += `<path d="M66 150 L74 212 M134 150 L126 212" stroke="#2b2b2b" stroke-width="9"/><path d="M66 150 L74 212 M134 150 L126 212" stroke="#555" stroke-width="2"/><rect x="66" y="180" width="12" height="8" rx="2" fill="#ffd84a" ${Ow(2)}/><rect x="122" y="180" width="12" height="8" rx="2" fill="#ffd84a" ${Ow(2)}/>`;
    if (x === "quest") out += `<g transform="translate(146 34)"><path d="M0 -20 L10 -10 L0 0 L-10 -10Z" fill="#ffd84a" ${Ow(3)} transform="translate(0 6) scale(1.3)"/><path d="M0 -12 L0 -2" stroke="${INK}" stroke-width="3.5" stroke-linecap="round"/><circle cx="0" cy="4" r="1.8" fill="${INK}"/></g>`;
    if (x === "bubbles") out += `<g transform="translate(142 42) scale(0.8)"><path d="M-22 -14 L22 -14 C28 -14 30 -12 30 -6 L30 6 C30 12 28 14 22 14 L-6 14 L-14 22 L-12 14 L-22 14 C-28 14 -30 12 -30 6 L-30 -6 C-30 -12 -28 -14 -22 -14Z" fill="#fff" ${Ow(3)}/><circle cx="-12" cy="0" r="3.2" fill="${INK}"/><circle cx="0" cy="0" r="3.2" fill="${INK}"/><circle cx="12" cy="0" r="3.2" fill="${INK}"/></g><g transform="translate(56 46) scale(0.5)"><path d="M-22 -14 L22 -14 C28 -14 30 -12 30 -6 L30 6 C30 12 28 14 22 14 L12 14 L18 22 L2 14 L-22 14 C-28 14 -30 12 -30 6 L-30 -6 C-30 -12 -28 -14 -22 -14Z" fill="#fc048c" ${Ow(4)}/></g>`;
    if (x === "goldchain") out += `<path d="M84 146 C90 168 110 168 116 146" fill="none" stroke="#e6c24a" stroke-width="4" stroke-dasharray="5 3"/><circle cx="100" cy="166" r="5" fill="#e6c24a" ${Ow(2)}/>`;
    if (x === "headband") out += `<path d="M66 72 C80 62 120 62 134 72 L134 80 C120 70 80 70 66 80Z" fill="#fc048c" ${Ow(3)}/>`;
    if (x === "sparkles") out += `<g fill="#ffd84a" ${Ow(2)}><path d="M40 60 l3 -8 l3 8 l8 3 l-8 3 l-3 8 l-3 -8 l-8 -3z"/><path d="M156 110 l2 -6 l2 6 l6 2 l-6 2 l-2 6 l-2 -6 l-6 -2z"/><path d="M48 128 l2 -5 l2 5 l5 2 l-5 2 l-2 5 l-2 -5 l-5 -2z"/></g>`;
    if (x === "fangs") out += `<path d="M90 116 C96 120 104 120 110 116" fill="none" ${Ow(3)}/><path d="M93 117 L95 125 L97 118Z M103 118 L105 125 L107 117Z" fill="#fff" ${Ow(1.5)}/>`;
    if (x === "bow") out += `<g transform="translate(124 50) rotate(15)"><path d="M0 0 L-16 -10 L-16 10Z M0 0 L16 -10 L16 10Z" fill="#fc048c" ${Ow(3)}/><circle r="5" fill="#fc048c" ${Ow(3)}/></g>`;
    if (x === "patch") out += `<rect x="54" y="170" width="20" height="18" rx="3" fill="#ffd84a" ${Ow(2.5)} transform="rotate(-10 64 179)"/><path d="M58 172 L70 186 M70 172 L58 186" stroke="${INK}" stroke-width="1.5" stroke-dasharray="2 2" transform="rotate(-10 64 179)"/><path d="M90 160 C96 164 104 164 110 160" stroke="${shade(a.skin, 0.7)}" stroke-width="2" fill="none" stroke-dasharray="3 3"/>`;
    if (x === "bottle") out += `<g transform="rotate(-18 150 170)"><rect x="140" y="146" width="20" height="44" rx="6" fill="#f2b632" ${Ow(3)}/><rect x="145" y="134" width="10" height="14" rx="2" fill="#f2b632" ${Ow(3)}/><rect x="140" y="160" width="20" height="14" fill="#1a3a8a"/><path d="M145 152 L145 184" stroke="#fff" stroke-width="2.5" opacity="0.6"/></g>`;
  }
  return out;
}

export function avatarSvg(a) {
  const id = a.id;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" role="img" aria-label="${a.name}">
  ${background(a, id)}
  <g clip-path="url(#disc-${id})">
    ${hairBack(a)}
    ${torso(a, id)}
    ${neck(a)}
    ${head(a)}
    ${eyes(a)}
    ${mouth(a)}
    ${hairFront(a)}
    ${hat(a)}
    ${accessories(a)}
  </g>
  <circle cx="100" cy="100" r="96" fill="none" stroke="${a.bg[0]}" stroke-width="4"/>
</svg>
`;
}

const outDir = new URL("../public/img/avatars/", import.meta.url);
fs.mkdirSync(outDir, { recursive: true });
for (const a of AVATARS) fs.writeFileSync(new URL(`${a.id}.svg`, outDir), avatarSvg(a));
fs.writeFileSync(new URL("../src/avatars.ts", import.meta.url),
  "// Generated by scripts/avatars.mjs. Character-select roster.\nexport const AVATARS = " +
  JSON.stringify(AVATARS.map(({ id, name, tag }) => ({ id, name, tag, crown: KINGS.has(id) ? "king" : "queen" })), null, 2) + ";\nexport const AVATAR_IDS = new Set(AVATARS.map((a) => a.id));\n");
console.log("wrote", AVATARS.length, "avatars");
