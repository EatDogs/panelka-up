// Builds the course (meshes + colliders) from LEVEL. Static geometry is merged per material
// (a handful of draw calls); repeated GLB props are instanced.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { TEX, rng } from './textures.js';
import { Box } from './physics.js';
import { LEVEL, FH } from './level.js';
import { CONFIG } from './config.js';

const V3 = THREE.Vector3;
export const tmpM = new THREE.Matrix4();
const Q = new THREE.Quaternion(), E = new THREE.Euler(), S = new V3(1, 1, 1), Pp = new V3();
export function mat4(x, y, z, yaw = 0, pitch = 0, roll = 0, sx = 1, sy = 1, sz = 1) {
  E.set(pitch, yaw, roll, 'YXZ'); Q.setFromEuler(E); Pp.set(x, y, z); S.set(sx, sy, sz);
  return new THREE.Matrix4().compose(Pp, Q, S);
}

// box with UVs proportional to its size (ts = texture repeats per metre)
export function boxGeo(w, h, d, ts = 0.5, tsy) {
  const g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv; tsy ??= ts;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) { const i = f * 4 + k; uv.setXY(i, uv.getX(i) * dims[f][0] * ts, uv.getY(i) * dims[f][1] * tsy); }
  return g;
}

// ── merged static geometry, one mesh per material ──
export class Batch {
  constructor() { this.lists = new Map(); }
  add(mat, geo, m, color) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
    if (m) g.applyMatrix4(m);
    if (mat.vertexColors) {
      const c = new THREE.Color(color ?? 0xffffff), n = g.attributes.position.count, a = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
      g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    } else if (g.attributes.color) g.deleteAttribute('color');
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (!this.lists.has(mat)) this.lists.set(mat, []);
    this.lists.get(mat).push(g);
  }
  build(parent, { cast = true, receive = true } = {}) {
    const out = [];
    for (const [mat, list] of this.lists) {
      const g = mergeGeometries(list, false); if (!g) { console.warn('merge failed', mat.name); continue; }
      g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, mat); mesh.castShadow = cast; mesh.receiveShadow = receive; mesh.matrixAutoUpdate = false;
      parent.add(mesh); out.push(mesh);
    }
    this.lists.clear(); return out;
  }
}

// ── materials ──
function M(opts) { return new THREE.MeshStandardMaterial(opts); }
export function makeMaterials() {
  const t = TEX;
  return {
    asphalt: M({ map: t.asphalt(), roughness: 0.95 }),
    concrete: M({ map: t.concrete(), roughness: 0.92 }),
    slab: M({ map: t.slab(), roughness: 0.92 }),
    wood: M({ map: t.wood(), roughness: 0.85 }),
    woodDark: M({ map: t.wood(), roughness: 0.9, color: 0x7a6a58 }),
    rust: M({ map: t.rust(), roughness: 0.8, metalness: 0.3 }),
    metal: M({ map: t.metal(), roughness: 0.55, metalness: 0.6 }),
    foil: M({ map: t.foil(), roughness: 0.42, metalness: 0.55, color: 0xd8dcdf }),
    roof: M({ map: t.ruberoid(), roughness: 0.97 }),
    grass: M({ map: t.grass(), roughness: 1 }),
    dirt: M({ map: t.dirt(), roughness: 1 }),
    brick: M({ map: t.brick(), roughness: 0.92 }),
    gwall: M({ map: t.garageWall(), roughness: 0.95 }),
    fence: M({ map: t.fence(), roughness: 0.95 }),
    paint: M({ vertexColors: true, roughness: 0.55, metalness: 0.15 }),
    paintMatte: M({ vertexColors: true, roughness: 0.9 }),
    glass: M({ color: 0x1d2a33, roughness: 0.08, metalness: 0.6 }),
    rubber: M({ color: 0x151515, roughness: 0.9 }),
    chrome: M({ color: 0xcfd3d6, roughness: 0.25, metalness: 0.9 }),
    light: M({ color: 0xfff3c4, emissive: 0xffe9a8, emissiveIntensity: 3 }),
    sand: M({ color: 0xcdb98a, roughness: 1 }),
    paper: M({ color: 0xcbb995, roughness: 0.95 }),
    leaves: M({ color: 0x5b7a34, roughness: 0.9, flatShading: true }),
    leavesY: M({ color: 0x8a8a2e, roughness: 0.9, flatShading: true }),
    birch: M({ color: 0xe9e5dc, roughness: 0.8 }),
  };
}

let _gdm;
export function gdoorMats() { return _gdm ||= [0, 1, 2, 3, 4, 5].map(v => M({ map: TEX.garageDoor(v), roughness: 0.75, metalness: 0.3 })); }

// ─────────────────────────────────────────────────────────────────────────────
export function buildCourse(scene, world, mats, inst) {
  const B = new Batch(), out = { route: [], checkpoints: [], coins: [], finish: null, update: [], vents: [], crumbles: [], movers: [], houses: [], start: null };
  const R = rng(7);
  const gdm = gdoorMats();
  const add = (mat, geo, m, col) => B.add(mat, geo, m, col);
  const box = (mat, x, y, z, w, h, d, yaw = 0, ts = 0.5, col) => add(mat, boxGeo(w, h, d, ts), mat4(x, y, z, yaw), col);
  const cyl = (mat, x, y, z, r, h, seg = 12, rot = [0, 0, 0], col, r2) => add(mat, new THREE.CylinderGeometry(r2 ?? r, r, h, seg), mat4(x, y, z, rot[1], rot[0], rot[2]), col);
  const col = (cx, cy, cz, hx, hy, hz, yaw = 0, opt) => world.add(new Box(cx, cy, cz, hx, hy, hz, yaw, opt));
  const local = (p, yaw, x0, x1, y0, y1, z0, z1, opt) => world.addLocal(p, yaw, x0, x1, y0, y1, z0, z1, opt);
  const route = (b, e) => { if (e.r) out.route.push({ box: b, e }); return b; };
  // point in local frame of (p, yaw) → world
  const lw = (p, yaw, x, y, z) => [p[0] + x * Math.cos(yaw) + z * Math.sin(yaw), p[1] + y, p[2] - x * Math.sin(yaw) + z * Math.cos(yaw)];
  const scaffoldPole = (x, z, y0, y1) => cyl(mats.metal, x, (y0 + y1) / 2, z, 0.04, y1 - y0, 6);

  for (const e of LEVEL) {
    const p = e.p, yaw = e.yaw || 0;
    switch (e.t) {
      case 'start': out.start = new V3(...p); break;
      case 'cp': out.checkpoints.push({ p: new V3(...p), yaw: e.yaw ?? Math.PI, zone: e.zone }); break;
      case 'coin': out.coins.push({ p: new V3(...p) }); break;
      case 'finish': out.finish = { p: new V3(...p) }; break;

      case 'car': { // Жигули-ish sedan, front towards local -Z
        const c = e.color ?? 0xb8402e;
        const L = (x, y, z) => lw(p, yaw, x, y, z);
        let q = L(0, 0.62, 0); box(mats.paint, q[0], q[1], q[2], 1.62, 0.5, 4.1, yaw, 0.5, c);
        q = L(0, 0.31, 0); box(mats.rubber, q[0], q[1], q[2], 1.5, 0.18, 3.7, yaw);
        // cabin: glass box + roof cap
        q = L(0, 1.15, 0.25); box(mats.glass, q[0], q[1], q[2], 1.44, 0.46, 1.9, yaw);
        q = L(0, 1.4, 0.3); box(mats.paint, q[0], q[1], q[2], 1.42, 0.06, 1.75, yaw, 0.5, c);
        for (const [x, z] of [[0.7, -0.62], [-0.7, -0.62], [0.7, 1.15], [-0.7, 1.15]]) { q = L(x, 1.15, z); box(mats.paint, q[0], q[1], q[2], 0.06, 0.46, 0.08, yaw, 0.5, c); }
        for (const [x, z] of [[0.72, -1.3], [-0.72, -1.3], [0.72, 1.3], [-0.72, 1.3]]) { q = L(x, 0.31, z); cyl(mats.rubber, q[0], q[1], q[2], 0.31, 0.2, 14, [0, yaw, Math.PI / 2]); q = L(x * 1.02, 0.31, z); cyl(mats.chrome, q[0], q[1], q[2], 0.16, 0.21, 10, [0, yaw, Math.PI / 2]); }
        for (const z of [-2.07, 2.07]) { q = L(0, 0.45, z); box(mats.chrome, q[0], q[1], q[2], 1.66, 0.1, 0.08, yaw); }
        for (const x of [-0.55, 0.55]) { q = L(x, 0.72, -2.06); cyl(mats.light, q[0], q[1], q[2], 0.1, 0.04, 10, [Math.PI / 2, yaw, 0]); q = L(x, 0.72, 2.06); box(mats.paint, q[0], q[1], q[2], 0.3, 0.12, 0.03, yaw, 0.5, 0xaa1111); }
        const b0 = local(p, yaw, -0.81, 0.81, 0, 0.87, -2.05, 2.05, { surface: 'metal' });
        const b1 = local(p, yaw, -0.72, 0.72, 0.87, 1.43, -0.62, 1.2, { surface: 'metal' });
        route(b1, e); break;
      }
      case 'kiosk': {
        const L = (x, y, z) => lw(p, yaw, x, y, z);
        let q = L(0, 1.25, 0); box(mats.paint, q[0], q[1], q[2], 3.0, 2.5, 2.4, yaw, 0.5, 0x8fb4c4);
        q = L(0, 1.45, -1.21); box(mats.glass, q[0], q[1], q[2], 2.6, 1.1, 0.04, yaw);
        q = L(0, 0.45, -1.22); box(mats.paint, q[0], q[1], q[2], 3.0, 0.9, 0.04, yaw, 0.5, 0xd9d2bf);
        q = L(0, 2.58, 0); box(mats.metal, q[0], q[1], q[2], 3.4, 0.15, 2.8, yaw);
        // sign on the front
        const sm = M({ map: TEX.sign(e.sign || 'ТАБАК', '#a3261f'), roughness: 0.6, emissive: 0x331010 });
        const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 0.55), sm); q = L(0, 2.25, -1.45);
        sign.position.set(...q); sign.rotation.y = yaw + Math.PI; scene.add(sign);
        const side = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.45), M({ map: TEX.sign('ПРЕССА', '#1d4f8f'), roughness: 0.6 }));
        q = L(1.52, 1.9, 0); side.position.set(...q); side.rotation.y = yaw + Math.PI / 2; scene.add(side);
        local(p, yaw, -1.5, 1.5, 0, 2.5, -1.2, 1.2);
        route(local(p, yaw, -1.7, 1.7, 2.5, 2.65, -1.4, 1.4, { surface: 'metal' }), e);
        break;
      }
      case 'garage': { // brick box garage, door on +X, roof slab overhang; raised ones sit on a plinth
        const base = p[1];
        if (base > 0) box(mats.concrete, p[0], base / 2, p[2], 6.0, base, 3.4, 0, 0.5);
        box(mats.gwall, p[0], base + 1.15, p[2], 5.9, 2.3, 3.3, 0, 0.35);
        box(mats.roof, p[0], base + 2.42, p[2], 6.2, 0.26, 3.42, 0, 0.4);
        const dm = gdm[e.v % gdm.length];
        add(dm, new THREE.PlaneGeometry(2.6, 2.0), mat4(p[0] + 2.96, base + 1.0, p[2], Math.PI / 2));
        if (R() < 0.6) box(mats.rust, p[0] + 3.0, base + 2.2, p[2], 0.2, 0.05, 2.9, 0);
        col(p[0], base / 2 + 1.15, p[2], 2.95, base / 2 + 1.15, 1.65, 0, { surface: 'concrete' });
        const b = col(p[0], base + 2.42, p[2], 3.1, 0.13, 1.71, 0, { surface: 'roof' });
        route(b, e); break;
      }
      case 'mattress': { // old striped mattress = trampoline
        const g = boxGeo(1.9, 0.22, 1.0, 1);
        const m = new THREE.Mesh(g, M({ map: mattressTex(), roughness: 0.95 }));
        m.position.set(p[0], p[1] + 0.11, p[2]); m.castShadow = m.receiveShadow = true; scene.add(m);
        const b = col(p[0], p[1] + 0.11, p[2], 0.95, 0.11, 0.5, 0, { kind: 'bounce', surface: 'soft' });
        out.update.push((dt, t, game) => { const k = game?.bounceT?.(b) ?? 0; m.scale.set(1 + k * 0.08, 1 - k * 0.45, 1 + k * 0.08); m.position.y = p[1] + 0.11 * (1 - k * 0.45); });
        route(b, e); break;
      }
      case 'pipe': { // two insulated pipes on П-supports
        const len = e.len, top = p[1], rr = 0.32, cy = top - rr;
        for (const dx of [-0.33, 0.33]) cyl(mats.foil, p[0] + dx, cy, p[2], rr, len, 16, [Math.PI / 2, 0, 0]);
        for (const dz of [-len / 2, len / 2]) for (const dx of [-0.33, 0.33]) cyl(mats.rust, p[0] + dx, cy, p[2] + dz, rr + 0.03, 0.12, 16, [Math.PI / 2, 0, 0]);
        for (let z = -len / 2 + 1; z <= len / 2 - 0.9; z += 3) {
          const y0 = cy - rr; box(mats.concrete, p[0], y0 - 0.15, p[2] + z, 1.7, 0.3, 0.4);
          for (const dx of [-0.75, 0.75]) box(mats.concrete, p[0] + dx, (y0 - 0.3) / 2, p[2] + z, 0.3, y0 - 0.3, 0.3);
        }
        route(col(p[0], top - 0.32, p[2], 0.66, 0.32, len / 2, 0, { surface: 'metal' }), e); break;
      }
      case 'steam': {
        box(mats.rust, p[0], p[1] - 0.02, p[2], 1.35, 0.12, 1.2);
        const grate = new THREE.Mesh(boxGeo(1.1, 0.08, 1.0, 2), mats.metal); grate.position.set(p[0], p[1] + 0.05, p[2]); grate.receiveShadow = true; scene.add(grate);
        const b = col(p[0], p[1] + 0.045, p[2], 0.6, 0.055, 0.55, 0, { kind: 'steam', surface: 'metal' });
        b.blowing = false; out.vents.push({ box: b, p: new V3(p[0], p[1] + 0.1, p[2]) });
        route(b, e); break;
      }
      case 'loop': { // П-shaped expansion loop of the heat main
        const len = e.len, top = e.top, rr = 0.32, cy = top - rr, y0 = p[1] - 0.64;
        for (const dx of [-0.33, 0.33]) {
          cyl(mats.foil, p[0] + dx, cy, p[2], rr, len, 16, [Math.PI / 2, 0, 0]);
          for (const dz of [-len / 2 + rr, len / 2 - rr]) cyl(mats.foil, p[0] + dx, (y0 + cy) / 2, p[2] + dz, rr, cy - y0, 16);
        }
        for (const dz of [-len / 2 + rr, len / 2 - rr]) { box(mats.concrete, p[0], (y0 - 0.2) / 2, p[2] + dz, 1.5, y0 - 0.2, 0.5); }
        for (const dz of [-len / 2 + 0.3, len / 2 - 0.3]) col(p[0], (y0 + top) / 2, p[2] + dz, 0.66, (top - y0) / 2, 0.3, 0, { surface: 'metal' });
        route(col(p[0], top - 0.32, p[2], 0.66, 0.32, len / 2, 0, { surface: 'metal' }), e); break;
      }
      case 'deck': { // scaffolding tower with a plank deck
        const [w, h, d] = e.s; box(mats.wood, p[0], p[1] - h / 2, p[2], w, h, d, 0, 0.6);
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) scaffoldPole(p[0] + sx * (w / 2 - 0.1), p[2] + sz * (d / 2 - 0.1), 0, p[1] - h);
        for (let y = 2; y < p[1] - 0.5; y += 2) {
          for (const sz of [-1, 1]) cyl(mats.metal, p[0], y, p[2] + sz * (d / 2 - 0.1), 0.03, w - 0.2, 5, [0, 0, Math.PI / 2]);
          for (const sx of [-1, 1]) cyl(mats.metal, p[0] + sx * (w / 2 - 0.1), y + 1, p[2], 0.03, Math.hypot(d - 0.2, 2), 5, [Math.atan2(d - 0.2, 2), 0, 0]);
        }
        route(col(p[0], p[1] - h / 2, p[2], w / 2, h / 2, d / 2, 0, { surface: 'wood' }), e); break;
      }
      case 'crumble': { // rotten plank on two poles: breaks after you stand on it
        const [w, h, d] = e.s;
        const g = new THREE.Group(); g.position.set(p[0], p[1] - h / 2, p[2]); scene.add(g);
        for (let i = 0; i < 4; i++) { const pl = new THREE.Mesh(boxGeo(w, h, d / 4 - 0.03, 1), mats.woodDark); pl.position.z = -d / 2 + d / 8 + i * d / 4; pl.rotation.y = (R() - 0.5) * 0.05; pl.castShadow = pl.receiveShadow = true; g.add(pl); }
        for (const sx of [-1, 1]) scaffoldPole(p[0] + sx * (w / 2 - 0.1), p[2], 0, p[1] - h);
        const b = col(p[0], p[1] - h / 2, p[2], w / 2, h / 2, d / 2, 0, { kind: 'crumble', surface: 'wood' });
        out.crumbles.push({ box: b, mesh: g, home: g.position.clone(), t: 0, state: 'ok' });
        route(b, e); break;
      }
      case 'mover': {
        const [w, h, d] = e.s, a = new V3(...e.a), bb = new V3(...e.b);
        const g = new THREE.Group(); scene.add(g);
        if (e.kind === 'crane') {
          const s = new THREE.Mesh(boxGeo(w, h, d, 0.5), mats.slab); s.position.y = -h / 2; s.castShadow = s.receiveShadow = true; g.add(s);
          for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 3.2), mats.metal); c.position.set(sx * w * 0.35, 1.5, sz * d * 0.35); c.rotation.set(-sz * 0.22, 0, sx * 0.2); g.add(c); }
          const hook = new THREE.Mesh(boxGeo(0.4, 0.5, 0.3), M({ color: 0xd6a21c, roughness: 0.6 })); hook.position.y = 3.2; g.add(hook);
          const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1), mats.metal); scene.add(cable);
          out.update.push(() => { const y0 = g.position.y + 3.4, y1 = 33.5; cable.scale.y = y1 - y0; cable.position.set(g.position.x, (y0 + y1) / 2, g.position.z); });
          out.crane = { g };
        } else { // window-cleaning cradle
          const s = new THREE.Mesh(boxGeo(w, h, d, 1), mats.metal); s.position.y = -h / 2; s.castShadow = s.receiveShadow = true; g.add(s);
          const rail = new THREE.Mesh(boxGeo(0.06, 1.0, d, 1), M({ color: 0xe0b020, roughness: 0.6, metalness: 0.4 })); rail.position.set(w / 2 - 0.03, 0.5, 0); g.add(rail);
          for (const sz of [-1, 1]) { const post = new THREE.Mesh(boxGeo(0.06, 1.0, 0.06), rail.material); post.position.set(w / 2 - 0.03, 0.5, sz * (d / 2 - 0.03)); g.add(post); }
          const ropes = [];
          for (const sz of [-1, 1]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1), mats.rubber); scene.add(c); ropes.push([c, sz]); }
          out.update.push(() => { for (const [c, sz] of ropes) { const y0 = g.position.y + 1.0, y1 = 15 * FH + 1.2; c.scale.y = y1 - y0; c.position.set(g.position.x + w / 2 - 0.05, (y0 + y1) / 2, g.position.z + sz * (d / 2 - 0.05)); } });
          // davit on the roof
          box(mats.metal, a.x - 0.4, 15 * FH + 0.9, a.z, 2.0, 0.12, 0.12); box(mats.metal, a.x - 1.3, 15 * FH + 0.45, a.z, 0.12, 0.9, 0.12);
        }
        const b = col(a.x, a.y - h / 2, a.z, w / 2, h / 2, d / 2, 0, { surface: 'metal' });
        if (e.kind === 'cradle') col(a.x + w / 2 - 0.03, a.y + 0.5, a.z, 0.03, 0.5, d / 2, 0, { surface: 'metal' });
        const rail = e.kind === 'cradle' ? world.boxes[world.boxes.length - 1] : null;
        const T = e.period;
        const f = (t) => { const k = 0.5 - 0.5 * Math.cos(2 * Math.PI * t / T); return [a.x + (bb.x - a.x) * k, a.y + (bb.y - a.y) * k - h / 2, a.z + (bb.z - a.z) * k]; };
        world.addMover(b, f, (bx) => { g.position.set(bx.c.x, bx.c.y + h / 2, bx.c.z); if (rail) { rail.delta.copy(bx.delta); rail.c.set(bx.c.x + w / 2 - 0.03, bx.c.y + h / 2 + 0.5, bx.c.z); } });
        out.movers.push({ box: b, a, b: bb, period: T, kind: e.kind, f });
        route(b, e); break;
      }
      case 'floor': { // unfinished concrete floor with columns
        const [w, h, d] = e.s; box(mats.slab, p[0], p[1] - h / 2, p[2], w, h, d, 0, 0.4);
        for (let i = 0; i < 6; i++) { const x = p[0] + (R() - 0.5) * w, z = p[2] + (R() < 0.5 ? -1 : 1) * d / 2; cyl(mats.rust, x, p[1] + 0.3, z, 0.012, 0.6, 4, [R() * 0.4, 0, R() * 0.4]); }
        if (e.cols) for (const [x, z] of [[p[0] + w / 2 - 0.25, p[2] + d / 2 - 0.25], [p[0] - w / 2 + 0.25, p[2] + d / 2 - 0.25], [p[0] + w / 2 - 0.25, p[2] - d / 2 + 0.25]]) {
          box(mats.concrete, x, (p[1] + e.cols) / 2, z, 0.4, e.cols - p[1], 0.4); col(x, (p[1] + e.cols) / 2, z, 0.2, (e.cols - p[1]) / 2, 0.2);
        }
        // columns down to the ground
        for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const x = p[0] + sx * (w / 2 - 0.25), z = p[2] + sz * (d / 2 - 0.25); box(mats.concrete, x, (p[1] - h) / 2, z, 0.4, p[1] - h, 0.4); }
        route(col(p[0], p[1] - h / 2, p[2], w / 2, h / 2, d / 2, 0, { surface: 'concrete' }), e); break;
      }
      case 'pallet': { // stacks of brick pallets, nx pallets side by side along X
        const hh = e.h, n = Math.round(hh / 1.0), nx = e.nx || 1;
        for (let k = 0; k < nx; k++) for (let i = 0; i < n; i++) {
          const x = p[0] + (k - (nx - 1) / 2) * 1.2, y = p[1] + i * 1.0; box(mats.wood, x, y + 0.07, p[2], 1.18, 0.14, 1.2, 0, 1);
          box(mats.brick, x, y + 0.14 + 0.43, p[2], 1.1, 0.86, 1.1, (R() - 0.5) * 0.04, 0.5);
        }
        route(col(p[0], p[1] + hh / 2, p[2], 0.6 * nx, hh / 2, 0.6, 0, { surface: 'concrete' }), e); break;
      }
      case 'bags': {
        for (let i = 0; i < 6; i++) { const y = p[1] + 0.1 + i * 0.2; box(mats.paper, p[0] + (R() - 0.5) * 0.06, y, p[2] + (R() - 0.5) * 0.06, 1.18, 0.19, 1.18, (R() - 0.5) * 0.1, 1); }
        box(mats.wood, p[0], p[1] + 0.0, p[2], 1.2, 0.02, 1.2);
        route(col(p[0], p[1] + e.h / 2, p[2], 0.6, e.h / 2, 0.6, 0, { surface: 'soft' }), e); break;
      }
      case 'balcony': { // floor slab + front parapet only (side rails would block jumps — v1 lesson)
        const x0 = p[0], top = p[1], zc = p[2], L = 3.0, D = 1.5;
        box(mats.concrete, x0 + D / 2, top - 0.1, zc, D, 0.2, L, 0, 0.6);
        const pc = [0xc7c0ae, 0x8f9da6, 0xa7836a][(R() * 3) | 0];
        box(mats.paintMatte, x0 + D - 0.04, top + 0.5, zc, 0.08, 1.0, L, 0, 0.6, pc);
        for (let k = -2; k <= 2; k++) box(mats.paintMatte, x0 + D - 0.1, top + 0.5, zc + k * 0.6, 0.04, 1.0, 0.04, 0, 1, 0x5c5c5c);
        if (e.glazed) { box(mats.wood, x0 + D - 0.04, top + 1.05, zc, 0.1, 0.1, L, 0, 1); box(mats.glass, x0 + D - 0.06, top + 1.75, zc, 0.03, 1.3, L - 0.1); for (let k = -1; k <= 1; k++) box(mats.wood, x0 + D - 0.05, top + 1.75, zc + k * 1.0, 0.07, 1.3, 0.06); box(mats.metal, x0 + D / 2, top + 2.45, zc, D + 0.1, 0.06, L + 0.1); }
        if (e.carpet !== undefined) { const cm = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 2.0), M({ map: TEX.carpet(e.carpet), roughness: 1, side: THREE.DoubleSide })); cm.position.set(x0 + D + 0.03, top + 0.1, zc + 0.4); cm.rotation.y = Math.PI / 2; cm.castShadow = true; scene.add(cm); }
        // small stuff: jars, a sled
        box(mats.glass, x0 + 0.3, top + 0.15, zc - 1.1, 0.12, 0.3, 0.12);
        col(x0 + D / 2, top - 0.1, zc, D / 2, 0.1, L / 2, 0, { surface: 'concrete' });
        col(x0 + D - 0.04, top + 0.5, zc, 0.04, 0.5, L / 2, 0, { surface: 'metal' });
        route(world.boxes[world.boxes.length - 2], e); break;
      }
      case 'canopy': { // corrugated metal canopy over a window (козырёк)
        const x0 = p[0], top = p[1], zc = p[2], L = 1.7, D = 1.5;
        for (let k = 0; k < 9; k++) cyl(mats.metal, x0 + D / 2, top - 0.04, zc - L / 2 + 0.1 + k * (L - 0.2) / 8, 0.05, D, 6, [0, 0, Math.PI / 2], undefined);
        box(mats.metal, x0 + D / 2, top - 0.06, zc, D, 0.04, L, 0, 1);
        for (const sz of [-1, 1]) cyl(mats.metal, x0 + D * 0.5, top - 0.5, zc + sz * (L / 2 - 0.1), 0.025, Math.hypot(D, 0.9), 5, [0, 0, Math.atan2(D, 0.9)]);
        route(col(x0 + D / 2, top - 0.05, zc, D / 2, 0.05, L / 2, 0, { surface: 'metal' }), e); break;
      }
      case 'house': out.houses.push(e); route(buildHouse(e, scene, world, mats, B, add, box, col, cyl), e); break;
      case 'crate': { const [w, h, d] = e.s; box(mats.concrete, p[0], p[1] + h / 2, p[2], w, h, d, 0, 0.6); box(mats.metal, p[0], p[1] + h + 0.03, p[2], w + 0.1, 0.06, d + 0.1);
        for (const sx of [-1, 1]) box(mats.rust, p[0] + sx * (w / 2 + 0.01), p[1] + h * 0.6, p[2], 0.02, 0.3, d * 0.6);
        route(col(p[0], p[1] + h / 2, p[2], w / 2, h / 2, d / 2, 0, { surface: 'concrete' }), e); break; }
      case 'room': { const [w, h, d] = e.s; box(mats.brick, p[0], p[1] + h / 2, p[2], w, h, d, 0, 0.5); box(mats.roof, p[0], p[1] + h - 0.05, p[2], w + 0.2, 0.1, d + 0.2, 0, 0.5);
        add(mats.rust, new THREE.PlaneGeometry(0.9, 1.9), mat4(p[0] + w / 2 + 0.01, p[1] + 0.95, p[2], Math.PI / 2));
        route(col(p[0], p[1] + h / 2, p[2], w / 2 + 0.1, h / 2, d / 2 + 0.1, 0, { surface: 'roof' }), e); break; }
      case 'plank': { const [w, h, d] = e.s; box(mats.wood, p[0], p[1] - h / 2, p[2], w, h, d, 0, 0.8);
        route(col(p[0], p[1] - h / 2, p[2], w / 2, h / 2, d / 2, 0, { surface: 'wood' }), e); break; }
      case 'tank': { cyl(mats.rust, p[0], p[1] + e.h / 2 + 0.4, p[2], e.d / 2, e.h, 20); for (const [x, z] of [[-0.7, -0.7], [0.7, -0.7], [-0.7, 0.7], [0.7, 0.7]]) box(mats.metal, p[0] + x, p[1] + 0.2, p[2] + z, 0.12, 0.4, 0.12);
        col(p[0], p[1] + (e.h + 0.4) / 2, p[2], 0.9, (e.h + 0.4) / 2, 0.9, 0, { surface: 'metal' }); break; }
      case 'catwalk': { // steel catwalk under a giant rooftop slogan
        const [w, h, d] = e.s; box(mats.metal, p[0], p[1] - h / 2, p[2], w, h, d, 0, 1.2);
        for (let x = -w / 2 + 0.3; x <= w / 2 - 0.2; x += 2.2) for (const sz of [-1, 1]) cyl(mats.metal, p[0] + x, (p[1] - h + 16 * FH) / 2, p[2] + sz * (d / 2 - 0.08), 0.05, p[1] - h - 16 * FH, 6);
        // letters frame
        const ty = p[1] + 1.6, tz = p[2] - d / 2 - 0.25;
        for (let x = -w / 2 + 0.3; x <= w / 2; x += 2.2) cyl(mats.metal, p[0] + x, (ty + 16 * FH) / 2 + 0.6, tz, 0.06, ty - 16 * FH + 2.4, 6);
        box(mats.metal, p[0], ty - 1.15, tz, w, 0.08, 0.08); box(mats.metal, p[0], ty + 1.25, tz, w, 0.08, 0.08);
        const sm = new THREE.MeshStandardMaterial({ map: sloganTex(e.text), transparent: true, emissive: 0xff2a1a, emissiveMap: sloganTex(e.text), emissiveIntensity: 0.4, side: THREE.DoubleSide, roughness: 0.6, alphaTest: 0.3 });
        const sg = new THREE.Mesh(new THREE.PlaneGeometry(w + 2, 2.2), sm); sg.position.set(p[0], ty, tz - 0.05); sg.castShadow = true; scene.add(sg);
        out.slogan = sm;
        route(col(p[0], p[1] - h / 2, p[2], w / 2, h / 2, d / 2, 0, { surface: 'metal' }), e); break;
      }
    }
  }
  out.batch = B;
  return out;
}

function mattressTex() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128; const x = c.getContext('2d');
  x.fillStyle = '#d9d0bd'; x.fillRect(0, 0, 256, 128);
  for (let i = 0; i < 256; i += 16) { x.fillStyle = 'rgba(70,90,140,.75)'; x.fillRect(i, 0, 5, 128); x.fillStyle = 'rgba(160,60,60,.4)'; x.fillRect(i + 8, 0, 2, 128); }
  const R = rng(5); for (let i = 0; i < 6; i++) { const g = x.createRadialGradient(R() * 256, R() * 128, 0, R() * 256, R() * 128, 30); g.addColorStop(0, 'rgba(140,110,60,.4)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 256, 128); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
const _slogans = {};
function sloganTex(text) {
  return _slogans[text] ||= (() => {
    const c = document.createElement('canvas'); c.width = 1024; c.height = 256; const x = c.getContext('2d');
    x.clearRect(0, 0, 1024, 256); x.font = 'bold 190px "Arial Black", Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.lineWidth = 10; x.strokeStyle = '#5a0d08'; x.strokeText(text, 512, 135); x.fillStyle = '#e0281c'; x.fillText(text, 512, 135);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
}

// ── panel house: facade texture tiles by floor/bay, roof with parapet, decor balconies off-route ──
function buildHouse(e, scene, world, mats, B, add, box, col, cyl) {
  const w = e.x1 - e.x0, d = e.z0 - e.z1, H = e.floors * FH, cx = (e.x0 + e.x1) / 2, cz = (e.z0 + e.z1) / 2;
  const fac = facadeMat(e.seed, e.kind || 0);
  const walls = new THREE.Mesh(houseGeo(w, H, d), fac);
  walls.position.set(cx, 0, cz); walls.castShadow = true; walls.receiveShadow = true; scene.add(walls);
  box(mats.roof, cx, H - 0.05, cz, w, 0.1, d, 0, 0.3);
  const top = col(cx, H / 2, cz, w / 2, H / 2, d / 2, 0, { surface: 'roof' });
  // parapet
  const ph = 0.3, pt = 0.4;
  for (const [x, z, ww, dd] of [[cx, e.z0 - pt / 2, w, pt], [cx, e.z1 + pt / 2, w, pt], [e.x0 + pt / 2, cz, pt, d], [e.x1 - pt / 2, cz, pt, d]]) {
    box(mats.concrete, x, H + ph / 2, z, ww, ph, dd, 0, 0.6); col(x, H + ph / 2, z, ww / 2, ph / 2, dd / 2, 0, { surface: 'concrete' });
  }
  // antennas, vent stacks
  const R = rng(e.seed * 31);
  for (let i = 0; i < 6; i++) {
    const x = e.x0 + 2 + R() * (w - 4), z = e.z1 + 2 + R() * (d - 4); if (Math.abs(x - (e.x1 - 1.5)) < 2) continue;
    cyl(mats.metal, x, H + 1.5, z, 0.03, 3, 5);
    for (let k = 0; k < 4; k++) cyl(mats.metal, x, H + 2.2 + k * 0.25, z, 0.012, 1.4 - k * 0.25, 4, [0, R() * 3, Math.PI / 2]);
  }
  // entrances (подъезды) on the west / long side
  for (let z = e.z1 + 6; z < e.z0 - 4; z += 14) {
    box(mats.concrete, e.x0 - 0.8, 2.6, z, 1.6, 0.15, 2.4); box(mats.rust, e.x0 - 0.02, 1.1, z, 0.06, 2.2, 1.2);
  }
  return top;
}

const _fac = {};
function facadeMat(seed, kind) {
  return _fac[seed + '_' + kind] ||= (() => {
    const { col, emi } = TEX.facade(8, 8, seed, kind);
    col.wrapS = col.wrapT = emi.wrapS = emi.wrapT = THREE.RepeatWrapping;
    const m = new THREE.MeshStandardMaterial({ map: col, emissiveMap: emi, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.9 });
    (window.__facadeMats ||= []).push(m); return m;
  })();
}
// open box (4 walls) with UVs in units of 8 floors x 8 bays (3.6 m)
export function houseGeo(w, H, d) {
  const pos = [], uv = [], nor = [], idx = [];
  const tu = 1 / (8 * 3.6), tv = 1 / (8 * FH);
  const wall = (ax, az, bx, bz, nx, nz, len) => {
    const i = pos.length / 3;
    pos.push(ax, 0, az, bx, 0, bz, bx, H, bz, ax, H, az);
    uv.push(0, 0, len * tu, 0, len * tu, H * tv, 0, H * tv);
    for (let k = 0; k < 4; k++) nor.push(nx, 0, nz);
    idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  };
  const x0 = -w / 2, x1 = w / 2, z0 = d / 2, z1 = -d / 2;
  wall(x0, z0, x1, z0, 0, 1, w); wall(x1, z1, x0, z1, 0, -1, w); wall(x1, z0, x1, z1, 1, 0, d); wall(x0, z1, x0, z0, -1, 0, d);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  return g;
}
export { facadeMat };
