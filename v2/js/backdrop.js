// Everything around the course: ground, yard, garage alley, construction site, city, landmarks.
import * as THREE from 'three';
import { Batch, boxGeo, mat4, houseGeo, facadeMat, gdoorMats } from './world.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Box } from './physics.js';
import { rng, TEX } from './textures.js';
import { FH } from './level.js';

export function buildBackdrop(scene, world, mats, inst, course) {
  const B = new Batch(), Far = new Batch(), R = rng(99);
  const box = (mat, x, y, z, w, h, d, yaw = 0, ts = 0.5, c, batch = B) => batch.add(mat, boxGeo(w, h, d, ts), mat4(x, y, z, yaw), c);
  const cyl = (mat, x, y, z, r, h, seg = 10, rot = [0, 0, 0], c, r2, batch = B) => batch.add(mat, new THREE.CylinderGeometry(r2 ?? r, r, h, seg), mat4(x, y, z, rot[1], rot[0], rot[2]), c);
  const col = (cx, cy, cz, hx, hy, hz, yaw = 0, opt) => world.add(new Box(cx, cy, cz, hx, hy, hz, yaw, opt));
  const out = { update: [] };

  // ── ground ──
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600), mats.grass);
  ground.material.map.repeat.set(200, 200); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  world.add(new Box(0, -1, -150, 800, 1, 800, 0, { kind: 'floor', surface: 'grass', cam: true }));
  // asphalt: yard + roads
  const flat = (mat, x, z, w, d, y = 0.01, yaw = 0) => B.add(mat, new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2).scale(1, 1, 1), mat4(x, y, z, yaw), undefined);
  const flatUV = (mat, x, z, w, d, ts, y = 0.012) => { const g = new THREE.PlaneGeometry(w, d); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w * ts, uv.getY(i) * d * ts); g.rotateX(-Math.PI / 2); B.add(mat, g, mat4(x, y, z)); };
  flatUV(mats.asphalt, 0, 0, 22, 34, 0.12);           // yard
  flatUV(mats.asphalt, 0, 30, 400, 8, 0.12, 0.015);   // street in front of the first house
  flatUV(mats.asphalt, 30, -100, 8, 300, 0.12, 0.014);// avenue along the course
  flatUV(mats.dirt, 5, -22, 22, 28, 0.15, 0.011);     // garage alley
  flatUV(mats.dirt, 2, -95, 30, 60, 0.12, 0.011);     // construction site
  // curbs of the yard
  for (const [x, z, w, d] of [[0, 17, 22, 0.25], [-11, 0, 0.25, 34], [11, 0, 0.25, 34]]) box(mats.concrete, x, 0.08, z, w, 0.16, d);

  // ── house behind the start: the hero comes out of his подъезд ──
  const Y1 = { x0: -14, x1: 14, z0: 26, z1: 14, floors: 9 };
  addHouse(scene, world, mats, B, Y1, 3, 0);
  // podъезд door + canopy facing the yard (-Z face is at z = 14)
  for (const x of [-7, 0, 7]) {
    box(mats.concrete, x, 2.5, 13.2, 2.6, 0.15, 1.6); box(mats.metal, x, 1.05, 13.98, 1.3, 2.1, 0.06, 0, 1);
    box(mats.concrete, x, 0.12, 13.0, 2.4, 0.24, 2.0);
    B.add(mats.light, new THREE.SphereGeometry(0.12, 8, 6), mat4(x, 2.35, 13.3));
  }
  // left / right houses framing the yard
  addHouse(scene, world, mats, B, { x0: -34, x1: -20, z0: 20, z1: -30, floors: 9 }, 4, 0);
  addHouse(scene, world, mats, B, { x0: 20, x1: 30, z0: 10, z1: -50, floors: 12 }, 5, 1);

  // ── yard props (GLB, instanced) ──
  const I = (n, x, y, z, yaw = 0, s = 1) => inst.add(n, mat4(x, y, z, yaw, 0, 0, s, s, s));
  I('bench', -6.5, 0, 6, Math.PI / 2); I('urn', -6.5, 0, 4.4); I('bench', -6.5, 0, 2.5, Math.PI / 2);
  col(-6.5, 0.45, 6, 0.29, 0.45, 0.95); col(-6.5, 0.45, 2.5, 0.29, 0.45, 0.95);
  I('bench', 6.5, 0, 8, -Math.PI / 2); col(6.5, 0.45, 8, 0.29, 0.45, 0.95);
  for (const [x, z, yw] of [[-9.5, 9, Math.PI / 2], [9.5, -3, -Math.PI / 2], [-9.5, -12, Math.PI / 2], [9.5, 12, -Math.PI / 2]]) { I('lamppost', x, 0, z, yw); col(x, 3, z, 0.08, 3, 0.08); }
  I('swing', -6, 0, -3, Math.PI / 2); I('slide', -6.5, 0, -8.5, 0); I('pullup', -2, 0, -12, 0);
  col(-6.5, 1.63, -8.5 + 1.2, 0.45, 0.03, 0.45, 0, { surface: 'metal' });
  for (const sx of [-0.9, 0.9]) col(-2 + sx, 1.3, -12, 0.05, 1.3, 0.05);
  // sandbox
  for (const [x, z, w, d] of [[-2.5, -5.2, 3, 0.15], [-2.5, -7.8, 3, 0.15], [-4, -6.5, 0.15, 2.75], [-1, -6.5, 0.15, 2.75]]) box(mats.wood, x, 0.15, z, w, 0.3, d, 0, 1);
  box(mats.sand, -2.5, 0.1, -6.5, 2.85, 0.2, 2.45);
  // carpet beater frame with a carpet
  for (const x of [-9, -6]) cyl(mats.metal, x, 1.1, 12.5, 0.04, 2.2, 6);
  cyl(mats.metal, -7.5, 2.2, 12.5, 0.035, 3.0, 6, [0, 0, Math.PI / 2]);
  const carpet = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 1.4), new THREE.MeshStandardMaterial({ map: (awaitCarpet()), side: THREE.DoubleSide, roughness: 1 }));
  carpet.position.set(-7.5, 1.5, 12.5); carpet.castShadow = true; scene.add(carpet);
  // dumpsters
  for (let i = 0; i < 3; i++) { box(mats.paint, 8 + i * 1.5, 0.6, 15.5, 1.3, 1.1, 1.0, 0, 0.5, 0x2f5a3b); box(mats.rust, 8 + i * 1.5, 1.17, 15.5, 1.35, 0.05, 1.05); }
  col(9.5, 0.6, 15.5, 2.15, 0.6, 0.5);
  // parked cars along the yard
  const carCols = [0xe2dccb, 0x2e4a7a, 0x6a7d3a, 0x9a2a22, 0xcfc9b0, 0x3a3a3a, 0x7a5a9a];
  for (const [x, z, yw] of [[-9, -1, 0], [-9, -7.5, 0.05], [9, 4, Math.PI], [9, -9, Math.PI], [-16, 30, Math.PI / 2], [-6, 30, Math.PI / 2], [12, 30, Math.PI / 2]]) parkedCar(B, mats, world, x, z, yw, carCols[(R() * carCols.length) | 0]);

  // ── garage alley: a second row facing the course row ──
  const gdm = gdoorMats();
  for (let i = 0; i < 9; i++) {
    const z = -9.5 - i * 3.4, x = 12.5;
    box(mats.gwall, x, 1.15, z, 5.9, 2.3, 3.3, 0, 0.35); box(mats.roof, x, 2.42, z, 6.2, 0.26, 3.42, 0, 0.4);
    B.add(gdm[i % 6], new THREE.PlaneGeometry(2.6, 2.0), mat4(x - 2.96, 1.0, z, -Math.PI / 2));
    col(x, 1.27, z, 3.1, 1.27, 1.71, 0, { surface: 'roof' });
  }
  // tyres, a rusty Moskvich shell
  for (let i = 0; i < 7; i++) cyl(mats.rubber, 7.5 + R() * 1.2, 0.12 + (i % 3) * 0.22, -14 - i * 0.2 - (i > 3 ? 6 : 0), 0.35, 0.22, 12);
  parkedCar(B, mats, world, 8.3, -24, 0.1, 0x6d4a35);

  // ── construction site: concrete fence, tower crane, mixer, sand ──
  const fenceRun = (x0, z0, x1, z1) => { const L = Math.hypot(x1 - x0, z1 - z0), n = Math.round(L / 4), yw = Math.atan2(x1 - x0, z1 - z0) + Math.PI / 2;
    for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t; box(mats.fence, x, 1.25, z, 3.95, 2.5, 0.16, yw, 0.25); } };
  fenceRun(-12, -74, 12, -74); fenceRun(12, -74, 12, -124); fenceRun(-12, -74, -12, -100);
  col(0, 1.25, -74, 12, 1.25, 0.08); col(12, 1.25, -99, 0.08, 1.25, 25); col(-12, 1.25, -87, 0.08, 1.25, 13);
  // tower crane: lattice mast + jib over the hanging slab
  const cx = 1.2, cz = -99.7, mastX = 9.5, top = 34;
  const yellow = 0xd8a520;
  for (let y = 0; y < top; y += 2) {
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) box(mats.paint, mastX + sx * 0.8, y + 1, cz + sz * 0.8, 0.1, 2, 0.1, 0, 1, yellow);
    for (const s of [-1, 1]) { B.add(mats.paint, new THREE.CylinderGeometry(0.03, 0.03, 2.3, 4), mat4(mastX + s * 0.8, y + 1, cz, 0, 0.7, 0), yellow); B.add(mats.paint, new THREE.CylinderGeometry(0.03, 0.03, 2.3, 4), mat4(mastX, y + 1, cz + s * 0.8, 0, 0, 0.7), yellow); }
  }
  box(mats.paint, mastX, top + 1.2, cz, 2.2, 2.4, 2.2, 0, 0.5, 0xc9c2a8);  // cab
  box(mats.glass, mastX - 1.11, top + 1.4, cz, 0.04, 1.2, 1.8);
  box(mats.paint, mastX - 10, top + 2.8, cz, 24, 0.9, 0.9, 0, 0.5, yellow);   // jib
  box(mats.paint, mastX + 6, top + 2.8, cz, 8, 0.9, 1.2, 0, 0.5, yellow);     // counter-jib
  box(mats.concrete, mastX + 9, top + 1.8, cz, 2.0, 1.6, 1.6);               // counterweight
  for (let x = -21; x < 0; x += 1.5) B.add(mats.paint, new THREE.CylinderGeometry(0.03, 0.03, 1.2, 4), mat4(mastX + x, top + 3.3, cz, 0, 0, 0.8), yellow);
  B.add(mats.paint, new THREE.CylinderGeometry(0.06, 0.06, 4.5, 6), mat4(mastX, top + 5.0, cz), yellow);
  // the jib runs along X but the slab moves along Z: trolley follows the slab
  const trolley = new THREE.Mesh(boxGeo(1.0, 0.4, 1.6), new THREE.MeshStandardMaterial({ color: 0x555555, roughness: 0.7 })); trolley.position.set(cx, top + 2.2, cz); scene.add(trolley);
  out.update.push(() => { if (course.crane) { trolley.position.x = course.crane.g.position.x; trolley.position.z = course.crane.g.position.z; } });
  box(mats.concrete, mastX, 0.3, cz, 4, 0.6, 4);
  // second jib arm (rail over the path) so the trolley has something to hang on
  box(mats.paint, cx, top + 2.8, cz, 0.6, 0.6, 9, 0, 0.5, yellow);
  box(mats.paint, (cx + mastX) / 2, top + 2.8, cz, mastX - cx, 0.4, 0.4, 0, 0.5, yellow);
  // mixer, sand, rebar
  cyl(mats.paint, -6, 1.2, -90, 0.9, 1.6, 14, [0.5, 0, 0], 0xd06a1e, 0.5); box(mats.metal, -6, 0.4, -90, 1.4, 0.8, 2.2);
  B.add(mats.sand, new THREE.ConeGeometry(3, 2.2, 14), mat4(7, 1.1, -86));
  for (let i = 0; i < 4; i++) { box(mats.wood, -7 + i * 1.4, 0.07, -110, 1.2, 0.14, 1.2, 0, 1); box(mats.brick, -7 + i * 1.4, 0.6, -110, 1.1, 0.9, 1.1, 0, 0.5); }
  for (let i = 0; i < 5; i++) box(mats.slab, 6, 0.12 + i * 0.24, -114 + (i % 2) * 0.1, 1.5, 0.22, 6, 0.02 * i, 0.4);
  // cabin of the foreman (бытовка)
  box(mats.paint, -8, 1.3, -80, 6, 2.6, 2.4, 0, 0.5, 0x3d6b8a); box(mats.glass, -8, 1.6, -78.79, 1.2, 0.8, 0.04); col(-8, 1.3, -80, 3, 1.3, 1.2);

  // ── decor balconies on house A (only far below the route / on the other faces) ──
  const A = course.houses.find(h => h.id === 'A'), Bh = course.houses.find(h => h.id === 'B');
  for (const h of [A, Bh]) if (h) {
    const n = Math.floor((h.z0 - h.z1 - 4) / 7);
    for (let f = 1; f < h.floors; f++) for (let i = 0; i < n; i++) {
      const z = h.z0 - 4 - i * 7 - (h.id === 'B' ? 2 : 0), top = f * FH;
      const eastOk = h.id === 'A' ? top <= 21.6 - 6 : f < 13;  // east face of A above the route and of B near the plank stay clean
      if (eastOk && R() < 0.9) decorBalcony(B, mats, world, h.x1, top, z, 1, R);
      if (R() < 0.85) decorBalcony(B, mats, world, h.x0, top, z - 3, -1, R);
    }
  }

  // ── trees (instanced birches & poplars) ──
  const treeSpots = [];
  for (let i = 0; i < 70; i++) { const x = (R() - 0.5) * 120, z = 30 - R() * 260; if (Math.abs(x - 1) < 14 && z < 12 && z > -200) continue; if (x > -42 && x < -4 && z < -120) continue; treeSpots.push([x, z]); }
  for (const [x, z] of [[-10, -20], [-12, 6], [10, -16], [-13, -40], [-10, -60], [14, -60], [16, -40]]) treeSpots.push([x, z]);
  const trunkG = new THREE.CylinderGeometry(0.12, 0.2, 1, 7).translate(0, 0.5, 0);
  const crownG = new THREE.IcosahedronGeometry(1, 1); { const p = crownG.attributes.position, Rr = rng(3); for (let i = 0; i < p.count; i++) { const s = 0.85 + Rr() * 0.3; p.setXYZ(i, p.getX(i) * s, p.getY(i) * s, p.getZ(i) * s); } crownG.computeVertexNormals(); }
  const trunks = new THREE.InstancedMesh(trunkG, mats.birch, treeSpots.length), crowns = new THREE.InstancedMesh(crownG, mats.leaves, treeSpots.length * 3);
  let ci = 0;
  treeSpots.forEach(([x, z], i) => {
    const h = 6 + R() * 7; trunks.setMatrixAt(i, mat4(x, 0, z, R() * 6, 0, 0, 1, h, 1));
    for (let k = 0; k < 3; k++) { const s = 1.6 + R() * 1.4; crowns.setMatrixAt(ci++, mat4(x + (R() - 0.5) * 1.5, h * (0.6 + k * 0.17), z + (R() - 0.5) * 1.5, R() * 6, 0, 0, s, s * 1.3, s)); }
    world.add(new Box(x, h / 2, z, 0.2, h / 2, 0.2, 0, { cam: false }));
  });
  trunks.castShadow = crowns.castShadow = true; trunks.receiveShadow = crowns.receiveShadow = true;
  scene.add(trunks, crowns);

  // ── city: rings of panel houses (merged per facade material) ──
  const cityGroups = new Map();
  const spots = [];
  for (let i = 0; i < 70; i++) {
    const a = R() * Math.PI * 2, rr = 75 + R() * 260, x = Math.cos(a) * rr + 0, z = Math.sin(a) * rr - 90;
    spots.push([x, z]);
  }
  for (let z = 40; z > -260; z -= 38) { spots.push([-62 - R() * 10, z]); spots.push([58 + R() * 12, z]); }
  for (let i = 0; i < 12; i++) spots.push([-120 + i * 22, -300 - R() * 30]);
  for (const [x, z] of spots) {
    if (x > -50 && x < 45 && z < 40 && z > -215) continue;
    const floors = [9, 9, 12, 16, 16, 5][(R() * 6) | 0], long = R() < 0.7;
    const w = long ? 12 : 14, d = long ? 40 + R() * 40 : 14, H = floors * FH, yaw = (R() < 0.5 ? 0 : Math.PI / 2) + (R() - 0.5) * 0.1;
    const seed = 1 + ((R() * 4) | 0), kind = R() < 0.3 ? 1 : 0;
    const m = facadeMat(seed, kind);
    if (!cityGroups.has(m)) cityGroups.set(m, []);
    const g = houseGeo(w, H, d).toNonIndexed(); g.applyMatrix4(mat4(x, 0, z, yaw)); cityGroups.get(m).push(g);
    Far.add(mats.roof, boxGeo(w, 0.4, d, 0.1), mat4(x, H + 0.2, z, yaw));
  }
  for (const [m, list] of cityGroups) {
    const g = mergeGeometries(list); const mesh = new THREE.Mesh(g, m); mesh.matrixAutoUpdate = false; scene.add(mesh);
  }
  // landmark: TV tower (Останкино-like) on the horizon behind the finish, ТЭЦ chimneys
  const tx = -70, tz = -360;
  Far.add(mats.concrete, new THREE.CylinderGeometry(4, 18, 60, 16), mat4(tx, 30, tz));
  Far.add(mats.concrete, new THREE.CylinderGeometry(2.6, 4, 200, 16), mat4(tx, 160, tz));
  Far.add(mats.paint, new THREE.CylinderGeometry(9, 9, 10, 20), mat4(tx, 200, tz), 0xb7b3a8);
  Far.add(mats.glass, new THREE.CylinderGeometry(9.2, 9.2, 4, 20), mat4(tx, 200, tz));
  for (let i = 0; i < 6; i++) Far.add(mats.paint, new THREE.CylinderGeometry(1.0 - i * 0.12, 1.1 - i * 0.12, 15, 8), mat4(tx, 267 + i * 15, tz), i % 2 ? 0xd8d4c8 : 0xb3261e);
  const blink = new THREE.Mesh(new THREE.SphereGeometry(1.4, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff2a1a, fog: false })); blink.position.set(tx, 352, tz); scene.add(blink);
  out.update.push((dt, t) => { blink.visible = Math.sin(t * 3) > 0.2; });
  const smokeSrc = [];
  for (const [x, z] of [[150, -240], [165, -228]]) {
    for (let i = 0; i < 10; i++) Far.add(mats.paint, new THREE.CylinderGeometry(3.2 - i * 0.12, 3.3 - i * 0.12, 9, 14), mat4(x, 4.5 + i * 9, z), i % 2 ? 0xe8e4da : 0xb3261e);
    smokeSrc.push(new THREE.Vector3(x, 92, z));
  }
  out.smokeSrc = smokeSrc;
  // power line pylons across the field
  for (let i = 0; i < 8; i++) { const x = -260 + i * 70, z = -230; for (const s of [-1, 1]) Far.add(mats.metal, new THREE.CylinderGeometry(0.2, 0.6, 30, 4), mat4(x + s * 2, 15, z, 0, 0, s * 0.08)); Far.add(mats.metal, boxGeo(12, 0.4, 0.4), mat4(x, 27, z)); }

  B.build(scene); Far.build(scene, { cast: false, receive: false });
  return out;
}

function awaitCarpet() { // reuse the textures module lazily (avoid circular import order issues)
  return TEX.carpet(1);
}

function decorBalcony(B, mats, world, xFace, top, z, side, R) {
  const D = 1.2, L = 3.0, x = xFace + side * D / 2;
  world.add(new Box(x, top - 0.09, z, D / 2, 0.09, L / 2, 0, { surface: 'concrete', cam: false }));
  B.add(mats.concrete, boxGeo(D, 0.18, L, 0.6), mat4(x, top - 0.09, z));
  const glazed = R() < 0.55, c = [0xc7c0ae, 0x8f9da6, 0xa7836a, 0xd2cdb8][(R() * 4) | 0];
  B.add(mats.paintMatte, boxGeo(0.08, 1.0, L, 0.6), mat4(xFace + side * (D - 0.04), top + 0.5, z), c);
  for (const s of [-1, 1]) B.add(mats.paintMatte, boxGeo(D, 1.0, 0.08, 0.6), mat4(x, top + 0.5, z + s * (L / 2 - 0.04)), c);
  if (glazed) { B.add(mats.glass, boxGeo(0.03, 1.3, L - 0.1), mat4(xFace + side * (D - 0.06), top + 1.7, z)); B.add(mats.metal, boxGeo(D + 0.1, 0.05, L + 0.1, 1), mat4(x, top + 2.4, z)); }
  if (R() < 0.25) B.add(mats.metal, new THREE.CylinderGeometry(0.35, 0.35, 0.06, 14), mat4(xFace + side * (D + 0.2), top + 1.6, z + 1, 0, 0, side * 1.3)); // satellite dish
}

function addHouse(scene, world, mats, B, h, seed, kind) {
  const w = h.x1 - h.x0, d = h.z0 - h.z1, H = h.floors * FH, cx = (h.x0 + h.x1) / 2, cz = (h.z0 + h.z1) / 2;
  const m = new THREE.Mesh(houseGeo(w, H, d), facadeMat(seed, kind)); m.position.set(cx, 0, cz); m.receiveShadow = true; m.castShadow = true; scene.add(m);
  B.add(mats.roof, boxGeo(w, 0.4, d, 0.2), mat4(cx, H + 0.2, cz));
  world.add(new Box(cx, H / 2, cz, w / 2, H / 2, d / 2, 0, { surface: 'concrete' }));
}

function parkedCar(B, mats, world, x, z, yaw, c) {
  const L = (lx, ly, lz) => [x + lx * Math.cos(yaw) + lz * Math.sin(yaw), ly, z - lx * Math.sin(yaw) + lz * Math.cos(yaw)];
  let q = L(0, 0.62, 0); B.add(mats.paint, boxGeo(1.62, 0.5, 4.1), mat4(...q, yaw), c);
  q = L(0, 0.31, 0); B.add(mats.rubber, boxGeo(1.5, 0.18, 3.7), mat4(...q, yaw));
  q = L(0, 1.15, 0.25); B.add(mats.glass, boxGeo(1.44, 0.46, 1.9), mat4(...q, yaw));
  q = L(0, 1.4, 0.3); B.add(mats.paint, boxGeo(1.42, 0.06, 1.75), mat4(...q, yaw), c);
  for (const [lx, lz] of [[0.72, -1.3], [-0.72, -1.3], [0.72, 1.3], [-0.72, 1.3]]) { q = L(lx, 0.31, lz); B.add(mats.rubber, new THREE.CylinderGeometry(0.31, 0.31, 0.2, 12), mat4(...q, yaw, 0, Math.PI / 2)); }
  world.add(new Box(x, 0.72, z, 0.81, 0.72, 2.05, yaw, { surface: 'metal' }));
}
