import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { LEVEL } from './level.js';

// ───────────────────────── CONFIG ─────────────────────────
const TEST = new URLSearchParams(location.search).has('test');
const CONFIG = {
  gravity: 25, jumpSpeed: 9.2, runSpeed: 6.2, walkSpeed: 2.4, airControl: 0.55,
  accelGround: 40, accelAir: 12, turnSpeed: 12,
  radius: 0.3, height: 1.8, stepUp: 0.32,
  fallY: -14, camDist: 5, camMin: 2, camMax: 10, camPitch: 0.25, mouseSens: 0.0025,
  heroScale: 1.0, maxDt: 0.05, subStep: 1 / 120,
};

// ───────────────────────── renderer / scene ─────────────────────────
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xc9d3dc, 60, 260);
const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.05, 600);
addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); });

// sky
{
  const g = new THREE.SphereGeometry(500, 32, 16);
  const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec3 vP; void main(){ float h = normalize(vP).y;
      vec3 top = vec3(0.36,0.55,0.80), hor = vec3(0.86,0.85,0.80), low = vec3(0.70,0.72,0.74);
      vec3 c = h > 0. ? mix(hor, top, pow(h, .55)) : mix(hor, low, min(-h*4.,1.));
      gl_FragColor = vec4(c,1.); }` });
  const sky = new THREE.Mesh(g, m); sky.renderOrder = -1; scene.add(sky); window._sky = sky;
}
scene.add(new THREE.HemisphereLight(0xdfe8f2, 0x6b6257, 1.1));
const sun = new THREE.DirectionalLight(0xfff1dc, 2.2);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -25, right: 25, top: 25, bottom: -25, near: 1, far: 120 });
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
scene.add(sun, sun.target);

// ───────────────────────── procedural textures ─────────────────────────
function canvasTex(w, h, draw, repeat = [1, 1]) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(...repeat); t.anisotropy = 8; return t;
}
const rnd = (a, b) => a + Math.random() * (b - a);
function noise(ctx, w, h, base, amp, n = 9000, size = 2) {
  ctx.fillStyle = base; ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < n; i++) { const v = rnd(-amp, amp); ctx.fillStyle = `rgba(${v > 0 ? 255 : 0},${v > 0 ? 255 : 0},${v > 0 ? 255 : 0},${Math.abs(v)})`; ctx.fillRect(rnd(0, w), rnd(0, h), size, size); }
}
const TEX = {
  asphalt: () => canvasTex(512, 512, (c, w, h) => { noise(c, w, h, '#4a4b4d', 0.18, 26000); c.strokeStyle = 'rgba(20,20,20,.5)'; c.lineWidth = 2;
    for (let i = 0; i < 6; i++) { c.beginPath(); let x = rnd(0, w), y = rnd(0, h); c.moveTo(x, y); for (let k = 0; k < 6; k++) { x += rnd(-40, 40); y += rnd(-40, 40); c.lineTo(x, y); } c.stroke(); } }),
  plate: () => canvasTex(512, 512, (c, w, h) => { noise(c, w, h, '#a9a69e', 0.12, 20000); c.strokeStyle = 'rgba(60,60,60,.55)'; c.lineWidth = 4; c.strokeRect(2, 2, w - 4, h - 4);
    c.fillStyle = 'rgba(80,70,60,.25)'; for (let i = 0; i < 4; i++) { c.beginPath(); c.arc(rnd(40, w - 40), rnd(40, h - 40), rnd(10, 40), 0, 7); c.fill(); } }),
  ground: () => canvasTex(512, 512, (c, w, h) => { noise(c, w, h, '#5d6b45', 0.15, 30000);
    c.fillStyle = 'rgba(70,70,70,.9)'; for (let i = 0; i < 5; i++) c.fillRect(rnd(0, w), 0, rnd(20, 50), h); }, [60, 60]),
};
function carpetTex(pal = 0) {
  const P = [['#7d1d22', '#c9a86a', '#1f2c4a', '#e7dcc0'], ['#23395d', '#b8483a', '#d9c18f', '#efe6d0'], ['#5b2a54', '#d18b3a', '#2d5b4a', '#efe3c8']][pal % 3];
  return canvasTex(512, 640, (c, w, h) => {
    c.fillStyle = P[0]; c.fillRect(0, 0, w, h);
    c.strokeStyle = P[1]; c.lineWidth = 18; c.strokeRect(22, 22, w - 44, h - 44);
    c.strokeStyle = P[2]; c.lineWidth = 8; c.strokeRect(48, 48, w - 96, h - 96);
    const cx = w / 2, cy = h / 2;
    for (let k = 3; k > 0; k--) { c.fillStyle = [P[3], P[2], P[1]][k - 1]; c.beginPath(); c.moveTo(cx, cy - 60 * k); c.lineTo(cx + 45 * k, cy); c.lineTo(cx, cy + 60 * k); c.lineTo(cx - 45 * k, cy); c.closePath(); c.fill(); }
    c.fillStyle = P[1];
    for (const [x, y] of [[110, 120], [w - 110, 120], [110, h - 120], [w - 110, h - 120]]) { c.beginPath(); c.moveTo(x, y - 36); c.lineTo(x + 26, y); c.lineTo(x, y + 36); c.lineTo(x - 26, y); c.fill(); }
    c.fillStyle = 'rgba(255,255,255,.05)'; for (let i = 0; i < 4000; i++) c.fillRect(rnd(0, w), rnd(0, h), 1, 3);
  });
}
function facadeTex(floors, bays, seed = 0) {
  const fw = 64, fh = 56;
  return canvasTex(bays * fw, floors * fh, (c, w, h) => {
    noise(c, w, h, ['#c9c2b3', '#b9bec2', '#d2c7b0'][seed % 3], 0.06, w * h / 40);
    c.strokeStyle = 'rgba(70,70,70,.35)'; c.lineWidth = 2;
    for (let y = 0; y <= h; y += fh) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); }
    for (let x = 0; x <= w; x += fw) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h); c.stroke(); }
    for (let f = 0; f < floors; f++) for (let b = 0; b < bays; b++) {
      const x = b * fw + 14, y = f * fh + 12, lit = Math.random() < 0.18;
      c.fillStyle = lit ? '#f3d28a' : (Math.random() < 0.5 ? '#2c3a44' : '#41525e'); c.fillRect(x, y, 36, 30);
      c.fillStyle = 'rgba(230,230,230,.8)'; c.fillRect(x + 17, y, 2, 30); c.fillRect(x, y + 12, 36, 2);
      if (Math.random() < 0.08) { c.fillStyle = '#d9d9d9'; c.fillRect(x - 6, y + 26, 48, 4); }
    }
  });
}

// ───────────────────────── colliders ─────────────────────────
// oriented boxes: centre c (Vector3), half extents h (Vector3), yaw (radians about Y)
const colliders = [];
function addBox(cx, cy, cz, hx, hy, hz, yaw = 0, tag) {
  colliders.push({ c: new THREE.Vector3(cx, cy, cz), h: new THREE.Vector3(hx, hy, hz), yaw, cos: Math.cos(yaw), sin: Math.sin(yaw), tag });
}
// a box given in the local space of an object placed at base p with yaw
function addLocalBox(p, yaw, x0, x1, y0, y1, z0, z1, s = 1) {
  const lx = (x0 + x1) / 2 * s, lz = (z0 + z1) / 2 * s, c = Math.cos(yaw), si = Math.sin(yaw);
  addBox(p[0] + lx * c + lz * si, p[1] + (y0 + y1) / 2 * s, p[2] - lx * si + lz * c, (x1 - x0) / 2 * s, (y1 - y0) / 2 * s, (z1 - z0) / 2 * s, yaw);
}

// ───────────────────────── loading ─────────────────────────
const manager = new THREE.LoadingManager();
const bar = document.getElementById('bar');
manager.onProgress = (u, a, b) => { bar.style.width = (a / b * 100).toFixed(0) + '%'; };
const loader = new GLTFLoader(manager);
const load = (u) => new Promise((res, rej) => loader.load(u, res, undefined, rej));
const PROP_NAMES = [...new Set(LEVEL.filter(e => e.t === 'prop').map(e => e.n).concat(['balcony']))];
const SIZES = await (await fetch('assets/props/sizes.json')).json();
const [heroGltf, ...propGltfs] = await Promise.all([load('assets/hero.glb'), ...PROP_NAMES.map(n => load(`assets/props/${n}.glb`))]);
const PROPS = Object.fromEntries(PROP_NAMES.map((n, i) => [n, propGltfs[i].scene]));
for (const s of Object.values(PROPS)) s.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });

function placeProp(n, p, yaw = 0, s = 1) {
  const o = PROPS[n].clone(true); o.position.set(...p); o.rotation.y = yaw; o.scale.setScalar(s); scene.add(o); return o;
}

// ───────────────────────── build the level ─────────────────────────
const sections = [], checkpoints = []; let finish = null;
const matCache = {};
const slabMat = (k, pal) => matCache[k + pal] ||= (k === 'carpet'
  ? new THREE.MeshStandardMaterial({ map: carpetTex(pal), roughness: 0.95 })
  : new THREE.MeshStandardMaterial({ map: TEX[k](), roughness: 0.9 }));

for (const e of LEVEL) {
  if (e.t === 'section') sections.push(e);
  else if (e.t === 'slab' || e.t === 'carpet') {
    const [w, h, d] = e.s, yaw = e.yaw || 0;
    const geo = new THREE.BoxGeometry(w, h, d);
    if (e.t === 'slab') { const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.max(1, w / 4), uv.getY(i) * Math.max(1, d / 4)); }
    const m = new THREE.Mesh(geo, slabMat(e.t === 'carpet' ? 'carpet' : e.mat, e.pal || 0));
    m.position.set(e.p[0], e.p[1] - h / 2, e.p[2]); m.rotation.y = yaw; m.castShadow = m.receiveShadow = true; scene.add(m);
    if (e.t === 'carpet') { // a carpet hangs off a rope like on a dacha line: two ropes up to nothing, Only Up style
      for (const sx of [-1, 1]) { const r = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 6), new THREE.MeshBasicMaterial({ color: 0x555555 }));
        r.position.set(e.p[0] + sx * Math.cos(yaw) * w / 2, e.p[1] + 3, e.p[2] - sx * Math.sin(yaw) * w / 2); scene.add(r); }
    }
    addBox(e.p[0], e.p[1] - h / 2, e.p[2], w / 2, h / 2, d / 2, yaw);
  } else if (e.t === 'prop') {
    const yaw = e.yaw || 0, s = e.s || 1; placeProp(e.n, e.p, yaw, s);
    const col = e.col || 'auto', S = SIZES[e.n];
    if (col === 'none') continue;
    if (col === 'pole') addLocalBox(e.p, yaw, -0.07, 0.07, 0, 6, -0.07, 0.07);
    else if (col === 'pole2') { addLocalBox(e.p, yaw, -0.95, -0.85, 0, 2.6, -0.05, 0.05); addLocalBox(e.p, yaw, 0.85, 0.95, 0, 2.6, -0.05, 0.05); }
    else if (col === 'deck') { addLocalBox(e.p, yaw, -0.45, 0.45, 1.6, 1.66, 0.75, 1.65); }
    else if (e.n === 'kiosk' && col === 'auto') {
      addLocalBox(e.p, yaw, -1.5, 1.5, 0, 2.5, -1.1, 1.1); addLocalBox(e.p, yaw, -1.7, 1.7, 2.5, 2.65, -1.3, 1.3);
      addLocalBox(e.p, yaw, -1.4, 1.4, 2.65, 3.15, 1.21, 1.29);
    } else if (e.n === 'garage' && col === 'auto') {
      addLocalBox(e.p, yaw, -1.6, 1.6, 0, 2.3, -3.0, 3.0); addLocalBox(e.p, yaw, -1.7, 1.7, 2.3, 2.55, -3.1, 3.1);
    } else if (e.n === 'car' && col === 'auto') {
      addLocalBox(e.p, yaw, -0.8, 0.8, 0, 0.95, -2.025, 2.025); addLocalBox(e.p, yaw, -0.725, 0.725, 0.95, 1.45, -1.25, 0.85);
    } else addLocalBox(e.p, yaw, S.min[0], S.max[0], S.min[1], S.max[1], S.min[2], S.max[2], s);
  } else if (e.t === 'balcony') {
    const yaw = Math.PI / 2, p = [e.p[0] + 0.6, e.p[1] - 0.15, e.p[2]];
    placeProp('balcony', p, yaw);
    addLocalBox(p, yaw, -1.5, 1.5, 0, 0.15, -0.6, 0.6);
    addLocalBox(p, yaw, -1.5, 1.5, 0.15, 1.15, 0.555, 0.605);
  } else if (e.t === 'building') {
    const w = e.x1 - e.x0, d = Math.abs(e.z1 - e.z0), hgt = e.y1 - e.y0, cz = (e.z0 + e.z1) / 2;
    const side = facadeTex(e.floors, Math.round(d / 3), 1), end = facadeTex(e.floors, Math.round(w / 3), 1);
    const roof = new THREE.MeshStandardMaterial({ map: TEX.plate(), roughness: 0.95, color: 0x8e8b86 });
    const sm = new THREE.MeshStandardMaterial({ map: side, roughness: 0.9 }), em = new THREE.MeshStandardMaterial({ map: end, roughness: 0.9 });
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, hgt, d), [sm, sm, roof, roof, em, em]);
    b.position.set((e.x0 + e.x1) / 2, (e.y0 + e.y1) / 2, cz); b.castShadow = b.receiveShadow = true; scene.add(b);
    addBox(b.position.x, b.position.y, cz, w / 2, hgt / 2, d / 2);
    // parapet
    const par = new THREE.MeshStandardMaterial({ color: 0x8f8b84, roughness: 0.95 });
    for (const [px, pz, pw, pd] of [[e.x0 + w / 2, e.z0 - 0.15, w, 0.3], [e.x0 + w / 2, e.z1 + 0.15, w, 0.3], [e.x0 + 0.15, cz, 0.3, d]]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(pw, 0.5, pd), par); m.position.set(px, e.y1 + 0.25, pz); m.castShadow = true; scene.add(m);
    }
  } else if (e.t === 'antenna') {
    const g = new THREE.Group(), mm = new THREE.MeshStandardMaterial({ color: 0x555555, metalness: 0.6, roughness: 0.5 });
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 3), mm); mast.position.y = 1.5; g.add(mast);
    for (let i = 0; i < 4; i++) { const r = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 1.4 - i * 0.25), mm); r.rotation.z = Math.PI / 2; r.position.y = 2.2 + i * 0.22; g.add(r); }
    g.position.set(...e.p); scene.add(g);
  } else if (e.t === 'checkpoint') {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.05, 8, 40), new THREE.MeshBasicMaterial({ color: 0xffd36b, transparent: true, opacity: 0.85 }));
    ring.rotation.x = -Math.PI / 2; ring.position.set(e.p[0], e.p[1] + 0.05, e.p[2]); scene.add(ring);
    checkpoints.push({ ...e, ring, reached: false });
  } else if (e.t === 'finish') {
    const g = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 3), new THREE.MeshStandardMaterial({ color: 0xdddddd, metalness: 0.7, roughness: 0.3 })); pole.position.y = 1.5; g.add(pole);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.9, 12, 4), new THREE.MeshStandardMaterial({ color: 0xc8241f, side: THREE.DoubleSide, roughness: 0.8 }));
    flag.position.set(0.7, 2.5, 0); g.add(flag); g.position.set(...e.p); scene.add(g);
    finish = { p: new THREE.Vector3(...e.p), flag };
  }
}

// backdrop: rows of panel blocks around the course, far ground
{
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1200, 1200), new THREE.MeshStandardMaterial({ map: TEX.ground(), roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -40; ground.receiveShadow = true; scene.add(ground);
  const texs = [0, 1, 2].map(i => facadeTex(16, 12, i));
  const roofM = new THREE.MeshStandardMaterial({ color: 0x77736d, roughness: 1 });
  const rows = [];
  for (let z = 40; z > -230; z -= 34) { rows.push([rnd(-70, -40), z]); rows.push([rnd(35, 60), z + rnd(-10, 10)]); }
  for (let i = 0; i < 10; i++) rows.push([rnd(-140, 140), rnd(-320, -250)]);
  for (const [x, z] of rows) {
    const tex = texs[Math.floor(Math.random() * 3)], h = rnd(28, 70), w = rnd(10, 14), d = rnd(30, 60);
    const sm = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 });
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), [sm, sm, roofM, roofM, sm, sm]);
    b.position.set(x, -40 + h / 2, z); b.rotation.y = rnd(-0.08, 0.08) + (Math.random() < 0.2 ? Math.PI / 2 : 0); scene.add(b);
  }
}

// ───────────────────────── hero ─────────────────────────
const hero = heroGltf.scene;
hero.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; } });
const heroRoot = new THREE.Group(); heroRoot.add(hero); scene.add(heroRoot);
{ const b = new THREE.Box3().setFromObject(hero); hero.position.y -= b.min.y; hero.scale.setScalar(CONFIG.heroScale); }
const mixer = new THREE.AnimationMixer(hero);
const clip = (n) => heroGltf.animations.find(a => a.name === n);
// strip root motion from the hips: keep the first frame's x/z (and y for the jump) so physics owns movement
for (const a of heroGltf.animations) for (const tr of a.tracks) {
  if (/hips\.position$/i.test(tr.name)) { const v = tr.values; const x0 = v[0], y0 = v[1], z0 = v[2];
    for (let i = 0; i < v.length; i += 3) { v[i] = x0; v[i + 2] = z0; if (a.name === 'Jump') v[i + 1] = y0; } }
}
const ACT = {};
for (const n of ['Idle', 'Walk', 'Run', 'Jump']) { ACT[n] = mixer.clipAction(clip(n)); }
ACT.Jump.setLoop(THREE.LoopOnce); ACT.Jump.clampWhenFinished = true;
let cur = ACT.Idle; cur.play();
function setAct(n, fade = 0.18) {
  const a = ACT[n]; if (a === cur) return;
  a.reset(); a.enabled = true; a.setEffectiveWeight(1); a.timeScale = 1; a.play(); cur.crossFadeTo(a, fade, false); cur = a;
}

// ───────────────────────── player state ─────────────────────────
const P = { pos: new THREE.Vector3(), vel: new THREE.Vector3(), grounded: false, heading: Math.PI, coyote: 0, jumpBuf: 0, airT: 0 };
let cpIndex = 0, falls = 0, tStart = 0, tNow = 0, running = false, finished = false;
function respawn() {
  const cp = checkpoints[cpIndex]; P.pos.set(...cp.p).add(new THREE.Vector3(0, 0.05, 0)); P.vel.set(0, 0, 0); P.heading = Math.PI; cam.yaw = 0;
}
const best = () => +localStorage.getItem('panelka_best') || 0;

// ───────────────────────── input ─────────────────────────
const keys = {};
addEventListener('keydown', e => { keys[e.code] = true; if (e.code === 'Space') { P.jumpBuf = 0.15; e.preventDefault(); } if (e.code === 'KeyR' && running) { respawn(); } });
addEventListener('keyup', e => { keys[e.code] = false; });
const cam = { yaw: 0, pitch: CONFIG.camPitch, dist: CONFIG.camDist };
canvas.addEventListener('click', () => { if (running) canvas.requestPointerLock(); });
addEventListener('mousemove', e => {
  if (document.pointerLockElement !== canvas) return;
  cam.yaw -= e.movementX * CONFIG.mouseSens; cam.pitch = THREE.MathUtils.clamp(cam.pitch + e.movementY * CONFIG.mouseSens, -0.6, 1.25);
});
addEventListener('wheel', e => { cam.dist = THREE.MathUtils.clamp(cam.dist + e.deltaY * 0.004, CONFIG.camMin, CONFIG.camMax); });

// ───────────────────────── physics ─────────────────────────
const tmp = new THREE.Vector3();
function collide(dt) {
  const r = CONFIG.radius, H = CONFIG.height; P.grounded = false;
  for (let iter = 0; iter < 2; iter++) for (const b of colliders) {
    const dx = P.pos.x - b.c.x, dz = P.pos.z - b.c.z;
    if (Math.abs(dx) > b.h.x + b.h.z + 2 || Math.abs(dz) > b.h.x + b.h.z + 2) continue;
    const lx = dx * b.cos - dz * b.sin, lz = dx * b.sin + dz * b.cos;   // into box space
    const ox = b.h.x + r - Math.abs(lx), oz = b.h.z + r - Math.abs(lz);
    const top = b.c.y + b.h.y, bot = b.c.y - b.h.y;
    const oTop = top - P.pos.y, oBot = P.pos.y + H - bot;
    if (ox <= 0 || oz <= 0 || oTop <= 0 || oBot <= 0) continue;
    const side = Math.min(ox, oz);
    if (oTop <= CONFIG.stepUp + Math.max(0, -P.vel.y * dt) && P.vel.y <= 0.5 && oTop < side + CONFIG.stepUp) {
      P.pos.y = top; if (P.vel.y < 0) P.vel.y = 0; P.grounded = true;
    } else if (oBot < side && P.vel.y > 0 && oBot < 0.4) {
      P.pos.y -= oBot; P.vel.y = 0;
    } else {
      let px = 0, pz = 0;
      if (ox < oz) px = Math.sign(lx) * ox; else pz = Math.sign(lz) * oz;
      // back to world
      P.pos.x += px * b.cos + pz * b.sin; P.pos.z += -px * b.sin + pz * b.cos;
    }
  }
}
function step(dt) {
  const fw = new THREE.Vector3(-Math.sin(cam.yaw), 0, -Math.cos(cam.yaw)), rt = new THREE.Vector3(-fw.z, 0, fw.x);
  const wish = new THREE.Vector3();
  if (keys.KeyW || keys.ArrowUp) wish.add(fw); if (keys.KeyS || keys.ArrowDown) wish.sub(fw);
  if (keys.KeyD || keys.ArrowRight) wish.add(rt); if (keys.KeyA || keys.ArrowLeft) wish.sub(rt);
  const walking = keys.ShiftLeft || keys.ShiftRight;
  const speed = walking ? CONFIG.walkSpeed : CONFIG.runSpeed;
  if (wish.lengthSq() > 0) wish.normalize().multiplyScalar(speed);
  const acc = P.grounded ? CONFIG.accelGround : CONFIG.accelAir;
  const hv = new THREE.Vector3(P.vel.x, 0, P.vel.z), diff = wish.clone().sub(hv);
  const maxd = acc * dt * (P.grounded ? 1 : CONFIG.airControl + 0.45);
  if (diff.length() > maxd) diff.setLength(maxd);
  P.vel.x += diff.x; P.vel.z += diff.z;
  if (wish.lengthSq() > 0.01) {
    const target = Math.atan2(wish.x, wish.z); let d = target - P.heading; d = Math.atan2(Math.sin(d), Math.cos(d));
    P.heading += d * Math.min(1, CONFIG.turnSpeed * dt);
  }
  P.coyote = P.grounded ? 0.1 : Math.max(0, P.coyote - dt);
  P.jumpBuf = Math.max(0, P.jumpBuf - dt);
  if (P.jumpBuf > 0 && P.coyote > 0) { P.vel.y = CONFIG.jumpSpeed; P.coyote = 0; P.jumpBuf = 0; P.grounded = false; jumpStarted(); }
  P.vel.y -= CONFIG.gravity * dt;
  P.pos.addScaledVector(P.vel, dt);
  collide(dt);
  if (P.pos.y < CONFIG.fallY) { falls++; respawn(); flash('Упал! Обратно на чекпоинт'); }
}

// jump animation: play the clip from take-off, freeze in the air, let it land
const JUMP = { from: 0.35, hold: 0.62 };
let jumpPhase = 0;
function jumpStarted() { setAct('Jump', 0.08); ACT.Jump.time = JUMP.from; ACT.Jump.timeScale = 1.6; jumpPhase = 1; }
function animate(dt) {
  const hs = Math.hypot(P.vel.x, P.vel.z);
  if (!P.grounded) {
    P.airT += dt;
    if (cur !== ACT.Jump && P.airT > 0.25) { setAct('Jump', 0.2); ACT.Jump.time = JUMP.hold; ACT.Jump.timeScale = 0; jumpPhase = 2; }
    if (cur === ACT.Jump && ACT.Jump.time >= JUMP.hold) ACT.Jump.timeScale = 0;
  } else {
    P.airT = 0;
    if (hs > 0.6) { const w = hs < (CONFIG.walkSpeed + CONFIG.runSpeed) / 2; setAct(w ? 'Walk' : 'Run'); cur.timeScale = w ? hs / CONFIG.walkSpeed * 0.9 : hs / CONFIG.runSpeed * 1.05; }
    else setAct('Idle', 0.25);
  }
  mixer.update(dt);
  heroRoot.position.copy(P.pos);
  heroRoot.rotation.y = P.heading;
}

// ───────────────────────── camera ─────────────────────────
function updateCamera(dt) {
  const target = P.pos.clone().add(new THREE.Vector3(0, 1.45, 0));
  const off = new THREE.Vector3(Math.sin(cam.yaw) * Math.cos(cam.pitch), Math.sin(cam.pitch), Math.cos(cam.yaw) * Math.cos(cam.pitch)).multiplyScalar(cam.dist);
  camera.position.lerp(target.clone().add(off), 1 - Math.exp(-dt * 18));
  camera.lookAt(target);
  sun.position.copy(P.pos).add(new THREE.Vector3(18, 30, 12)); sun.target.position.copy(P.pos);
  window._sky.position.copy(camera.position);
}

// ───────────────────────── HUD ─────────────────────────
const $ = id => document.getElementById(id);
let flashT = 0;
function flash(t) { $('msg').textContent = t; $('msg').style.opacity = 1; flashT = 2.2; }
const fmt = s => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;
function hud(dt) {
  const sec = [...sections].reverse().find(s => P.pos.z <= s.z) || sections[0];
  $('sec').textContent = sec.name; $('time').textContent = fmt(tNow); $('falls').textContent = 'Падений: ' + falls;
  if (flashT > 0) { flashT -= dt; if (flashT <= 0) $('msg').style.opacity = 0; }
  checkpoints.forEach((c, i) => {
    c.ring.rotation.z += dt; c.ring.material.color.set(i <= cpIndex ? 0x7dff9a : 0xffd36b);
    if (i > cpIndex && P.grounded && P.pos.distanceTo(tmp.set(...c.p)) < 2.2) { cpIndex = i; flash('Чекпоинт: ' + c.name); }
  });
  if (finish) {
    const t = performance.now() / 1000, pa = finish.flag.geometry.attributes.position;
    for (let i = 0; i < pa.count; i++) { const x = pa.getX(i) + 0.7; pa.setZ(i, Math.sin(x * 4 + t * 5) * 0.08 * x); } pa.needsUpdate = true;
    if (!finished && P.grounded && P.pos.distanceTo(finish.p) < 2.5) {
      finished = true; const b = best(); if (!b || tNow < b) localStorage.setItem('panelka_best', tNow);
      $('end').style.display = 'flex'; $('endTime').textContent = fmt(tNow); $('endBest').textContent = fmt(best()); $('endFalls').textContent = falls;
      document.exitPointerLock();
    }
  }
}

// ───────────────────────── loop ─────────────────────────
respawn();
const clock = new THREE.Clock();
function frame() {
  const dt = Math.min(clock.getDelta(), CONFIG.maxDt);
  if (running && !finished) {
    tNow = performance.now() / 1000 - tStart;
    let t = dt; while (t > 1e-6) { const h = Math.min(CONFIG.subStep, t); step(h); t -= h; }
  }
  animate(dt); updateCamera(dt); hud(dt);
  if (!TEST) renderer.render(scene, camera);
  if (!TEST) requestAnimationFrame(frame);
}
$('loading').style.display = 'none'; $('start').style.display = 'flex';
$('bestStart').textContent = best() ? 'Рекорд: ' + fmt(best()) : '';
$('start').addEventListener('click', () => { $('start').style.display = 'none'; running = true; tStart = performance.now() / 1000; canvas.requestPointerLock(); });
$('again').addEventListener('click', () => { $('end').style.display = 'none'; finished = false; cpIndex = 0; falls = 0; checkpoints.forEach(c => c.reached = false); respawn(); tStart = performance.now() / 1000; canvas.requestPointerLock(); });
frame();

// test hooks (used by automated checks)
window.__game = { render: () => { updateCamera(1); renderer.render(scene, camera); }, P, cam, keys, checkpoints, colliders, setCP: i => { cpIndex = i; respawn(); }, start: () => $('start').click(), stepN: (n, dt = 1 / 60) => { for (let i = 0; i < n; i++) { let t = dt; while (t > 1e-6) { const h = Math.min(CONFIG.subStep, t); step(h); t -= h; } animate(dt); } updateCamera(1); hud(dt); if (!TEST) renderer.render(scene, camera); } };
