// Procedural canvas textures (no downloads). Deterministic: seeded RNG.
import * as THREE from 'three';

export function rng(seed = 1) {
  let a = seed >>> 0;
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

let ANISO = 8;
export const setAniso = (a) => { ANISO = a; };

function make(w, h, draw, { srgb = true, repeat = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  draw(ctx, w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = ANISO;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

function speckle(ctx, w, h, R, n, amp, size = [1, 3]) {
  for (let i = 0; i < n; i++) {
    const v = (R() * 2 - 1) * amp, s = size[0] + R() * (size[1] - size[0]);
    ctx.fillStyle = v > 0 ? `rgba(255,255,255,${v})` : `rgba(0,0,0,${-v})`;
    ctx.fillRect(R() * w, R() * h, s, s);
  }
}
function blotches(ctx, w, h, R, n, color, rmin, rmax) {
  for (let i = 0; i < n; i++) {
    const x = R() * w, y = R() * h, r = rmin + R() * (rmax - rmin);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
}
function crack(ctx, R, x, y, len, col = 'rgba(15,15,15,.55)', wdt = 1.5) {
  ctx.strokeStyle = col; ctx.lineWidth = wdt; ctx.beginPath(); ctx.moveTo(x, y);
  let a = R() * 6.28;
  for (let k = 0; k < len; k++) { a += (R() - 0.5) * 1.2; x += Math.cos(a) * 9; y += Math.sin(a) * 9; ctx.lineTo(x, y); }
  ctx.stroke();
}
// wraps drawing so things near the edges also appear on the opposite side (tileable)
function tiled(ctx, w, h, fn) { for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) { ctx.save(); ctx.translate(dx, dy); fn(); ctx.restore(); } }

const cache = {};
const memo = (k, f) => cache[k] ||= f();

export const TEX = {
  asphalt: () => memo('asphalt', () => make(512, 512, (c, w, h) => {
    const R = rng(11); c.fillStyle = '#4b4c4f'; c.fillRect(0, 0, w, h);
    speckle(c, w, h, R, 40000, 0.16, [1, 2.5]);
    blotches(c, w, h, R, 14, 'rgba(30,30,32,.35)', 30, 90);
    blotches(c, w, h, R, 6, 'rgba(120,118,110,.18)', 40, 110);
    c.fillStyle = 'rgba(36,36,38,.35)'; c.fillRect(R() * w, R() * h, 90, 60); // patch
    for (let i = 0; i < 7; i++) crack(c, R, R() * w, R() * h, 10 + R() * 14);
  })),
  concrete: () => memo('concrete', () => make(512, 512, (c, w, h) => {
    const R = rng(21); c.fillStyle = '#a19d95'; c.fillRect(0, 0, w, h);
    speckle(c, w, h, R, 30000, 0.1, [1, 2]);
    blotches(c, w, h, R, 20, 'rgba(70,66,60,.18)', 20, 80);
    blotches(c, w, h, R, 8, 'rgba(90,80,60,.25)', 10, 40);
    // rain streaks
    for (let i = 0; i < 40; i++) { const x = R() * w, y = R() * h * 0.6; const g = c.createLinearGradient(0, y, 0, y + 160); g.addColorStop(0, 'rgba(50,48,45,.18)'); g.addColorStop(1, 'rgba(50,48,45,0)'); c.fillStyle = g; c.fillRect(x, y, 2 + R() * 5, 160); }
    for (let i = 0; i < 3; i++) crack(c, R, R() * w, R() * h, 6 + R() * 8, 'rgba(40,40,40,.4)', 1);
  })),
  slab: () => memo('slab', () => make(512, 512, (c, w, h) => { // precast concrete slab with seams
    const R = rng(31); c.fillStyle = '#9d9a92'; c.fillRect(0, 0, w, h);
    speckle(c, w, h, R, 26000, 0.1, [1, 2]);
    blotches(c, w, h, R, 16, 'rgba(60,58,52,.2)', 20, 70);
    c.strokeStyle = 'rgba(40,40,40,.65)'; c.lineWidth = 5; c.strokeRect(2, 2, w - 4, h - 4);
    c.strokeStyle = 'rgba(255,255,255,.12)'; c.lineWidth = 2; c.strokeRect(7, 7, w - 14, h - 14);
    c.fillStyle = 'rgba(80,60,40,.35)'; for (let i = 0; i < 4; i++) c.fillRect(20 + R() * (w - 40), 20 + R() * (h - 40), 3, 3);
  })),
  wood: () => memo('wood', () => make(256, 512, (c, w, h) => {
    const R = rng(41); const boards = 4, bw = w / boards;
    for (let b = 0; b < boards; b++) {
      const l = 95 + R() * 40; c.fillStyle = `rgb(${l + 30},${l + 5},${l - 35})`; c.fillRect(b * bw, 0, bw, h);
      for (let i = 0; i < 60; i++) { c.strokeStyle = `rgba(60,40,20,${0.08 + R() * 0.15})`; c.lineWidth = 1; c.beginPath(); const x = b * bw + R() * bw; c.moveTo(x, 0); c.bezierCurveTo(x + R() * 6 - 3, h * 0.3, x + R() * 6 - 3, h * 0.6, x, h); c.stroke(); }
      c.fillStyle = 'rgba(30,20,10,.7)'; c.fillRect(b * bw, 0, 2, h);
      c.fillStyle = 'rgba(40,40,40,.8)'; c.fillRect(b * bw + bw / 2 - 2, 30, 4, 4); c.fillRect(b * bw + bw / 2 - 2, h - 34, 4, 4);
    }
    c.fillStyle = 'rgba(60,70,80,.25)'; c.fillRect(0, 0, w, h); // weathered grey
    speckle(c, w, h, R, 4000, 0.08);
  })),
  rust: () => memo('rust', () => make(512, 512, (c, w, h) => {
    const R = rng(51); c.fillStyle = '#6d4a35'; c.fillRect(0, 0, w, h);
    blotches(c, w, h, R, 50, 'rgba(150,80,40,.35)', 10, 60);
    blotches(c, w, h, R, 30, 'rgba(40,25,20,.35)', 10, 50);
    speckle(c, w, h, R, 20000, 0.15);
  })),
  metal: () => memo('metal', () => make(256, 256, (c, w, h) => {
    const R = rng(61); c.fillStyle = '#7e8287'; c.fillRect(0, 0, w, h);
    speckle(c, w, h, R, 8000, 0.08); blotches(c, w, h, R, 12, 'rgba(120,70,40,.3)', 6, 30);
  })),
  foil: () => memo('foil', () => make(256, 256, (c, w, h) => { // pipe insulation: crinkled foil, wrapped bands
    const R = rng(71); c.fillStyle = '#b9bcbd'; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) { const v = R(); c.fillStyle = v > 0.5 ? `rgba(255,255,255,${(v - 0.5) * 0.5})` : `rgba(40,40,40,${(0.5 - v) * 0.35})`; c.beginPath(); const x = R() * w, y = R() * h; c.moveTo(x, y); c.lineTo(x + R() * 16 - 8, y + R() * 16 - 8); c.lineTo(x + R() * 16 - 8, y + R() * 16 - 8); c.fill(); }
    c.fillStyle = 'rgba(60,60,60,.45)'; for (let y = 0; y < h; y += 64) c.fillRect(0, y, w, 3);
    blotches(c, w, h, R, 6, 'rgba(90,70,40,.3)', 10, 40);
  })),
  ruberoid: () => memo('ruberoid', () => make(512, 512, (c, w, h) => { // roof
    const R = rng(81); c.fillStyle = '#3d3c3b'; c.fillRect(0, 0, w, h);
    speckle(c, w, h, R, 40000, 0.12, [1, 2]);
    c.strokeStyle = 'rgba(15,15,15,.6)'; c.lineWidth = 3; for (let y = 0; y < h; y += 128) { c.beginPath(); c.moveTo(0, y + R() * 6); c.lineTo(w, y + R() * 6); c.stroke(); }
    blotches(c, w, h, R, 12, 'rgba(110,105,95,.25)', 30, 100);
    blotches(c, w, h, R, 6, 'rgba(20,25,30,.4)', 30, 80); // puddle stains
  })),
  grass: () => memo('grass', () => make(512, 512, (c, w, h) => {
    const R = rng(91); c.fillStyle = '#56643a'; c.fillRect(0, 0, w, h);
    blotches(c, w, h, R, 40, 'rgba(110,100,60,.35)', 20, 80);
    blotches(c, w, h, R, 30, 'rgba(40,60,25,.4)', 20, 70);
    for (let i = 0; i < 9000; i++) { c.strokeStyle = `rgba(${R() > 0.5 ? '140,160,80' : '40,60,20'},${0.3 + R() * 0.4})`; c.lineWidth = 1; c.beginPath(); const x = R() * w, y = R() * h; c.moveTo(x, y); c.lineTo(x + R() * 4 - 2, y - 3 - R() * 6); c.stroke(); }
  })),
  dirt: () => memo('dirt', () => make(512, 512, (c, w, h) => {
    const R = rng(95); c.fillStyle = '#6b5f4c'; c.fillRect(0, 0, w, h);
    blotches(c, w, h, R, 40, 'rgba(40,34,26,.35)', 20, 70); blotches(c, w, h, R, 20, 'rgba(150,140,120,.25)', 20, 60);
    speckle(c, w, h, R, 30000, 0.18, [1, 3]);
  })),
  brick: () => memo('brick', () => make(512, 512, (c, w, h) => {
    const R = rng(101); c.fillStyle = '#c9c3b6'; c.fillRect(0, 0, w, h);
    const bw = 64, bh = 22;
    for (let y = 0, row = 0; y < h; y += bh, row++) for (let x = -(row % 2) * bw / 2; x < w; x += bw) {
      const l = 0.85 + R() * 0.3; c.fillStyle = `rgb(${150 * l | 0},${70 * l | 0},${52 * l | 0})`; c.fillRect(x + 2, y + 2, bw - 4, bh - 4);
    }
    speckle(c, w, h, R, 12000, 0.12); blotches(c, w, h, R, 10, 'rgba(230,230,220,.25)', 20, 70);
  })),
  garageWall: () => memo('garageWall', () => make(512, 512, (c, w, h) => { // white-washed plaster over brick
    const R = rng(111); c.fillStyle = '#bdb6a8'; c.fillRect(0, 0, w, h);
    speckle(c, w, h, R, 20000, 0.1);
    blotches(c, w, h, R, 14, 'rgba(150,75,55,.35)', 15, 50); // plaster fallen off → brick
    for (let i = 0; i < 30; i++) { const x = R() * w; const g = c.createLinearGradient(0, h * 0.6, 0, h); g.addColorStop(0, 'rgba(60,55,45,0)'); g.addColorStop(1, 'rgba(60,55,45,.35)'); c.fillStyle = g; c.fillRect(x, h * 0.6, 4 + R() * 20, h * 0.4); }
    // graffiti scribbles
    c.lineWidth = 5; for (let i = 0; i < 3; i++) { c.strokeStyle = ['#2a4a9a', '#a02525', '#222'][i]; c.beginPath(); let x = 40 + R() * 380, y = 250 + R() * 150; c.moveTo(x, y); for (let k = 0; k < 8; k++) { x += R() * 30; y += R() * 40 - 20; c.lineTo(x, y); } c.stroke(); }
  })),
  fence: () => memo('fence', () => make(512, 256, (c, w, h) => { // ПО-2 concrete fence panel with diamond relief
    const R = rng(121); c.fillStyle = '#a8a59c'; c.fillRect(0, 0, w, h);
    speckle(c, w, h, R, 15000, 0.1);
    for (let y = 0; y < h; y += 32) for (let x = 0; x < w; x += 32) {
      c.fillStyle = 'rgba(60,60,55,.35)'; c.beginPath(); c.moveTo(x + 16, y + 2); c.lineTo(x + 30, y + 16); c.lineTo(x + 16, y + 30); c.lineTo(x + 2, y + 16); c.fill();
      c.fillStyle = 'rgba(255,255,255,.15)'; c.beginPath(); c.moveTo(x + 16, y + 6); c.lineTo(x + 26, y + 16); c.lineTo(x + 16, y + 26); c.lineTo(x + 6, y + 16); c.fill();
    }
    blotches(c, w, h, R, 8, 'rgba(50,45,40,.3)', 20, 60);
  })),
  carpet: (pal = 0) => memo('carpet' + pal, () => make(256, 384, (c, w, h) => {
    const P = [['#7d1d22', '#c9a86a', '#1f2c4a', '#e7dcc0'], ['#23395d', '#b8483a', '#d9c18f', '#efe6d0'], ['#5b2a54', '#d18b3a', '#2d5b4a', '#efe3c8']][pal % 3];
    const R = rng(131 + pal);
    c.fillStyle = P[0]; c.fillRect(0, 0, w, h);
    c.strokeStyle = P[1]; c.lineWidth = 10; c.strokeRect(12, 12, w - 24, h - 24);
    c.strokeStyle = P[2]; c.lineWidth = 5; c.strokeRect(26, 26, w - 52, h - 52);
    const cx = w / 2, cy = h / 2;
    for (let k = 3; k > 0; k--) { c.fillStyle = [P[3], P[2], P[1]][k - 1]; c.beginPath(); c.moveTo(cx, cy - 36 * k); c.lineTo(cx + 26 * k, cy); c.lineTo(cx, cy + 36 * k); c.lineTo(cx - 26 * k, cy); c.closePath(); c.fill(); }
    c.fillStyle = P[1]; for (const [x, y] of [[60, 70], [w - 60, 70], [60, h - 70], [w - 60, h - 70]]) { c.beginPath(); c.moveTo(x, y - 20); c.lineTo(x + 14, y); c.lineTo(x, y + 20); c.lineTo(x - 14, y); c.fill(); }
    speckle(c, w, h, R, 3000, 0.08);
  }, { repeat: false })),
  // facade of a 9/16-storey panel house: colour + emissive (lit windows) maps that match
  facade: (floors, bays, seed = 1, kind = 0) => memo(`facade${floors}_${bays}_${seed}_${kind}`, () => {
    const fw = 64, fh = 48, R = rng(seed * 977 + floors * 13 + bays);   // one bay = 3.6 m, one floor = 2.7 m
    const W = bays * fw, H = floors * fh;
    const cells = [], base = ['#cfc8b8', '#bfc5c8', '#d4c9ae', '#c2b8a8', '#c9c9c0'][seed % 5];
    const col = make(W, H, (c) => {
      c.fillStyle = base; c.fillRect(0, 0, W, H);
      speckle(c, W, H, R, W * H / 25, 0.07);
      blotches(c, W, H, R, 12, 'rgba(90,85,75,.12)', 20, 60);
      // panel seams (each panel = 1 bay x 1 floor), dark joint sealant
      c.strokeStyle = 'rgba(55,55,55,.5)'; c.lineWidth = 2;
      for (let y = 0; y <= H; y += fh) { c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); }
      for (let x = 0; x <= W; x += fw) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H); c.stroke(); }
      if (kind === 1) { c.fillStyle = 'rgba(60,100,145,.5)'; for (let y = fh - 6; y < H; y += fh) c.fillRect(0, y, W, 5); }
      for (let f = 0; f < floors; f++) for (let b = 0; b < bays; b++) {
        const door = b % 4 === 1;                 // balcony door + window pair
        const x = b * fw + (door ? 14 : 20), y = f * fh + (door ? 8 : 12), w = door ? 36 : 24, h = door ? 34 : 22;
        const on = R() < 0.22; cells.push([x, y, w, h, on, door]);
        c.fillStyle = 'rgba(0,0,0,.25)'; c.fillRect(x - 1, y - 1, w + 3, h + 3);
        c.fillStyle = R() < 0.5 ? '#25313a' : '#33434e'; c.fillRect(x, y, w, h);
        c.fillStyle = 'rgba(160,180,200,.35)'; c.fillRect(x + 2, y + 2, w * 0.4, h * 0.4);
        c.fillStyle = R() < 0.3 ? '#b9a88a' : '#ece8de'; // old wooden vs new pvc frames
        c.fillRect(x + w / 2 - 1, y, 2, h); c.fillRect(x, y + 7, w, 2); c.strokeStyle = c.fillStyle; c.lineWidth = 2; c.strokeRect(x, y, w, h);
        if (door) { c.fillRect(x + 22, y, 2, h); }
        if (R() < 0.18) { c.fillStyle = ['#7a3b2e', '#c9b48a', '#2e5a3a', '#6a5a8a'][(R() * 4) | 0]; c.fillRect(x + 2, y + 10, w / 2 - 3, h - 12); }
        c.fillStyle = 'rgba(120,120,115,.5)'; c.fillRect(x - 2, y + h + 1, w + 4, 2); // sill
      }
      for (let i = 0; i < bays; i++) if (R() < 0.4) { const g = c.createLinearGradient(0, 0, 0, fh * 3); g.addColorStop(0, 'rgba(40,40,35,.3)'); g.addColorStop(1, 'rgba(40,40,35,0)'); c.fillStyle = g; c.fillRect(i * fw + R() * fw, 0, 5, fh * 3); }
    }, { repeat: false });
    const emi = make(W, H, (c) => {
      c.fillStyle = '#000'; c.fillRect(0, 0, W, H);
      for (const [x, y, w, h, on] of cells) if (on) {
        c.fillStyle = R() < 0.7 ? '#ffcf7a' : '#cfe3ff'; c.fillRect(x, y, w, h); c.fillStyle = '#000'; c.fillRect(x + w / 2 - 1, y, 2, h); c.fillRect(x, y + 7, w, 2);
      }
    }, { repeat: false });
    return { col, emi };
  }),
  sign: (text, bg = '#1d4f8f', fg = '#f4f1e6', w = 512, h = 128) => memo('sign' + text + bg, () => make(w, h, (c) => {
    c.fillStyle = bg; c.fillRect(0, 0, w, h);
    c.strokeStyle = 'rgba(255,255,255,.5)'; c.lineWidth = 4; c.strokeRect(6, 6, w - 12, h - 12);
    c.fillStyle = fg; c.font = `bold ${h * 0.55}px "Arial Narrow", Arial, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(text, w / 2, h / 2 + 4);
    const R = rng(text.length * 7); speckle(c, w, h, R, 3000, 0.12);
  }, { repeat: false })),
  garageDoor: (variant = 0) => memo('gdoor' + variant, () => make(256, 256, (c, w, h) => {
    const R = rng(141 + variant); const cols = ['#3f6b4f', '#4a5f7a', '#7a4a32', '#5f6a6e', '#8a7a3a', '#3a4a5a'];
    c.fillStyle = cols[variant % cols.length]; c.fillRect(0, 0, w, h);
    blotches(c, w, h, R, 25, 'rgba(120,60,30,.55)', 5, 30); speckle(c, w, h, R, 6000, 0.12);
    c.fillStyle = 'rgba(20,20,20,.7)'; c.fillRect(w / 2 - 2, 0, 4, h);
    c.strokeStyle = 'rgba(20,20,20,.6)'; c.lineWidth = 6; c.strokeRect(3, 3, w - 6, h - 6);
    c.fillStyle = '#222'; c.fillRect(w / 2 + 10, h / 2 - 6, 18, 12); // padlock plate
    c.fillStyle = '#eee'; c.font = 'bold 34px Arial'; c.fillText(String(10 + ((R() * 89) | 0)), 20, 50);
  }, { repeat: false })),
  label: () => memo('cassette', () => make(256, 160, (c, w, h) => {
    c.fillStyle = '#1b1b1d'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#e9e2cf'; c.fillRect(14, 12, w - 28, 92);
    c.fillStyle = '#c8241f'; c.fillRect(14, 12, w - 28, 22); c.fillStyle = '#e6a91f'; c.fillRect(14, 34, w - 28, 8);
    c.fillStyle = '#222'; c.font = 'bold 18px Arial'; c.fillText('МК-60', 22, 30);
    c.fillStyle = '#333'; c.fillRect(60, 52, w - 120, 38); c.fillStyle = '#fff'; for (const x of [88, w - 88]) { c.beginPath(); c.arc(x, 71, 13, 0, 7); c.fill(); c.fillStyle = '#333'; c.beginPath(); c.arc(x, 71, 6, 0, 7); c.fill(); c.fillStyle = '#fff'; }
    c.fillStyle = '#444'; c.fillRect(70, 118, w - 140, 30);
  }, { repeat: false })),
  blob: () => memo('blob', () => make(128, 128, (c, w, h) => {
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, 'rgba(0,0,0,0.75)'); g.addColorStop(0.5, 'rgba(0,0,0,0.45)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
  }, { repeat: false, srgb: false })),
  dot: () => memo('dot', () => make(64, 64, (c, w, h) => {
    const g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.4, 'rgba(255,255,255,.6)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
  }, { repeat: false, srgb: false })),
};
