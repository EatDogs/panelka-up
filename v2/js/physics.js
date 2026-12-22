// Character physics: a vertical cylinder against yaw-rotated boxes (OBB).
// Fixed sub-steps, swept landing test (no tunnelling through thin slabs),
// coyote time, jump buffer, variable jump height, moving / crumbling / bouncy platforms.
import * as THREE from 'three';
import { CONFIG } from './config.js';

export class Box {
  // centre (cx,cy,cz), half extents (hx,hy,hz), yaw about Y
  constructor(cx, cy, cz, hx, hy, hz, yaw = 0, opt = {}) {
    this.c = new THREE.Vector3(cx, cy, cz); this.h = new THREE.Vector3(hx, hy, hz);
    this.setYaw(yaw);
    this.kind = opt.kind || 'solid';      // solid | bounce | steam | crumble | floor
    this.surface = opt.surface || 'concrete'; // footstep sound
    this.active = true;
    this.delta = new THREE.Vector3();     // movement during the current sub-step (movers)
    this.cam = opt.cam !== false;         // blocks the camera
    this.id = -1; this.tag = opt.tag;
    this.rad = Math.hypot(hx, hz);
  }
  setYaw(y) { this.yaw = y; this.cos = Math.cos(y); this.sin = Math.sin(y); }
  get top() { return this.c.y + this.h.y; }
  get bottom() { return this.c.y - this.h.y; }
  // world xz → local
  local(x, z, out) { const dx = x - this.c.x, dz = z - this.c.z; out.x = dx * this.cos - dz * this.sin; out.z = dx * this.sin + dz * this.cos; return out; }
  toWorld(lx, lz, out) { out.x = this.c.x + lx * this.cos + lz * this.sin; out.z = this.c.z - lx * this.sin + lz * this.cos; return out; }
  // is the point (x,z) over the top face (optionally shrunk/grown by m)
  over(x, z, m = 0) { const l = this.local(x, z, _l); return Math.abs(l.x) <= this.h.x + m && Math.abs(l.z) <= this.h.z + m; }
  // ray (origin o, unit dir d) → distance or Infinity
  ray(o, d, maxT) {
    const ox = o.x - this.c.x, oz = o.z - this.c.z;
    const lox = ox * this.cos - oz * this.sin, loz = ox * this.sin + oz * this.cos, loy = o.y - this.c.y;
    const ldx = d.x * this.cos - d.z * this.sin, ldz = d.x * this.sin + d.z * this.cos, ldy = d.y;
    let t0 = 0, t1 = maxT;
    for (const [p, v, hh] of [[lox, ldx, this.h.x], [loy, ldy, this.h.y], [loz, ldz, this.h.z]]) {
      if (Math.abs(v) < 1e-9) { if (p < -hh || p > hh) return Infinity; continue; }
      let a = (-hh - p) / v, b = (hh - p) / v; if (a > b) { const t = a; a = b; b = t; }
      if (a > t0) t0 = a; if (b < t1) t1 = b; if (t0 > t1) return Infinity;
    }
    return t0 > 0 ? t0 : Infinity; // ignore if the ray starts inside
  }
}
const _l = { x: 0, z: 0 };

export class World {
  constructor() { this.boxes = []; this.movers = []; this.t = 0; }
  add(b) { b.id = this.boxes.length; this.boxes.push(b); return b; }
  // a box given in the local frame of an object at p with yaw: [x0,x1,y0,y1,z0,z1]
  addLocal(p, yaw, x0, x1, y0, y1, z0, z1, opt) {
    const lx = (x0 + x1) / 2, lz = (z0 + z1) / 2, c = Math.cos(yaw), s = Math.sin(yaw);
    return this.add(new Box(p[0] + lx * c + lz * s, p[1] + (y0 + y1) / 2, p[2] - lx * s + lz * c, (x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2, yaw, opt));
  }
  // movers: fn(t) → [x,y,z] centre of the box; updates box.delta each sub-step
  addMover(box, fn, onMove) { const m = { box, fn, onMove }; this.movers.push(m); return m; }
  update(dt) {
    this.t += dt;
    for (const m of this.movers) {
      const p = m.fn(this.t);
      m.box.delta.set(p[0] - m.box.c.x, p[1] - m.box.c.y, p[2] - m.box.c.z);
      m.box.c.set(p[0], p[1], p[2]);
      if (m.onMove) m.onMove(m.box);
    }
  }
  // highest top under (x,z) at or below y (for blob shadow / ground probes)
  groundBelow(x, z, y, r = 0) {
    let best = null, by = -Infinity;
    for (const b of this.boxes) {
      if (!b.active) continue;
      const t = b.top; if (t > y + 0.01 || t <= by) continue;
      if (Math.abs(x - b.c.x) > b.rad + r + 0.1 || Math.abs(z - b.c.z) > b.rad + r + 0.1) continue;
      if (b.over(x, z, r)) { best = b; by = t; }
    }
    return best ? { box: best, y: by } : null;
  }
  raycast(o, d, maxT, filter) {
    let best = maxT;
    for (const b of this.boxes) {
      if (!b.active || !b.cam) continue;
      if (filter && !filter(b)) continue;
      const t = b.ray(o, d, best); if (t < best) best = t;
    }
    return best;
  }
}

// ───────────────────────────── the hero's body ─────────────────────────────
export class Body {
  constructor(world) {
    this.w = world;
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3();
    this.grounded = false; this.ground = null; this.heading = Math.PI;
    this.coyote = 0; this.jumpBuf = 0; this.jumpHeld = false; this.cut = false;
    this.lastGroundY = 0; this.airTime = 0; this.events = [];
    this.wish = new THREE.Vector3(); this.walk = false;
    this.standT = 0;
  }
  teleport(p, heading = Math.PI) { this.pos.copy(p); this.vel.set(0, 0, 0); this.heading = heading; this.grounded = false; this.ground = null; this.lastGroundY = p.y; this.airTime = 0; this.jumpBuf = 0; }
  pressJump() { this.jumpBuf = CONFIG.jumpBuffer; this.jumpHeld = true; }
  releaseJump() { this.jumpHeld = false; }

  step(dt) {
    const C = CONFIG, P = this.pos, V = this.vel;
    // carried by a moving platform
    if (this.grounded && this.ground) P.add(this.ground.delta);

    // horizontal control
    const target = this.wish.clone().multiplyScalar(this.walk ? C.walkSpeed : C.runSpeed);
    const acc = this.grounded ? C.accelGround : C.accelAir;
    const dx = target.x - V.x, dz = target.z - V.z, dl = Math.hypot(dx, dz), mx = acc * dt;
    if (dl > mx) { V.x += dx / dl * mx; V.z += dz / dl * mx; } else { V.x = target.x; V.z = target.z; }
    if (this.wish.lengthSq() > 0.01) {
      const ty = Math.atan2(this.wish.x, this.wish.z); let d = ty - this.heading; d = Math.atan2(Math.sin(d), Math.cos(d));
      this.heading += d * Math.min(1, C.turnSpeed * dt);
    }

    // jump: buffer + coyote
    this.coyote = this.grounded ? C.coyoteTime : Math.max(0, this.coyote - dt);
    this.jumpBuf = Math.max(0, this.jumpBuf - dt);
    if (this.jumpBuf > 0 && this.coyote > 0) {
      V.y = C.jumpSpeed; if (this.ground) V.y += Math.max(0, this.ground.delta.y / dt);
      this.coyote = 0; this.jumpBuf = 0; this.grounded = false; this.ground = null; this.cut = false;
      this.events.push({ t: 'jump' });
    }
    if (!this.grounded && V.y > 0 && !this.jumpHeld && !this.cut) { V.y *= C.jumpCut; this.cut = true; }

    // gravity
    V.y -= (V.y > 0 ? C.gravityUp : C.gravityDown) * dt;
    if (V.y < -C.maxFall) V.y = -C.maxFall;

    const prevFeet = P.y, prevHead = P.y + C.height, wasGrounded = this.grounded;
    const fallSpeed = -V.y;
    P.addScaledVector(V, dt);
    this.grounded = false; let ground = null;

    const r = C.radius, H = C.height, l = { x: 0, z: 0 };
    for (let iter = 0; iter < 3; iter++) {
      let moved = false;
      for (const b of this.w.boxes) {
        if (!b.active) continue;
        if (Math.abs(P.x - b.c.x) > b.rad + r + 0.05 || Math.abs(P.z - b.c.z) > b.rad + r + 0.05) continue;
        const top = b.top, bot = b.bottom;
        if (P.y >= top || P.y + H <= bot) continue;
        b.local(P.x, P.z, l);
        const qx = Math.max(-b.h.x, Math.min(b.h.x, l.x)), qz = Math.max(-b.h.z, Math.min(b.h.z, l.z));
        const ex = l.x - qx, ez = l.z - qz, d2 = ex * ex + ez * ez;
        if (d2 >= r * r) continue;
        const below = top - P.y;
        const pf = prevFeet + b.delta.y; // compare with where the top was before this sub-step
        // land on top: we were above it, or it is a small step while walking, or a ledge assist when falling
        if (V.y <= 0.01 && (pf >= top - 0.03 || (wasGrounded && below <= C.stepUp) || (below <= C.ledgeAssist))) {
          P.y = top; if (V.y < 0) V.y = 0; this.grounded = true; ground = b; moved = true; continue;
        }
        // head bump
        if (V.y > 0 && prevHead <= bot + 0.05) { P.y = bot - H; V.y = 0; moved = true; continue; }
        // push out sideways (rounded corners)
        let nx, nz, push;
        if (d2 > 1e-10) { const d = Math.sqrt(d2); nx = ex / d; nz = ez / d; push = r - d; }
        else { const px = b.h.x - Math.abs(l.x), pz = b.h.z - Math.abs(l.z);
          if (px < pz) { nx = Math.sign(l.x) || 1; nz = 0; push = px + r; } else { nx = 0; nz = Math.sign(l.z) || 1; push = pz + r; } }
        const wx = nx * b.cos + nz * b.sin, wz = -nx * b.sin + nz * b.cos;
        P.x += wx * push; P.z += wz * push;
        const vn = V.x * wx + V.z * wz; if (vn < 0) { V.x -= vn * wx; V.z -= vn * wz; }
        moved = true;
      }
      if (!moved) break;
    }
    // snap down small steps when walking off a ledge downward (keeps us glued to stairs)
    if (!this.grounded && wasGrounded && V.y <= 0) {
      const g = this.w.groundBelow(P.x, P.z, P.y + 0.01, r * 0.5);
      if (g && P.y - g.y <= C.snapDown) { P.y = g.y; V.y = 0; this.grounded = true; ground = g.box; }
    }

    if (this.grounded) {
      if (!wasGrounded) this.events.push({ t: 'land', speed: fallSpeed, box: ground, drop: this.lastGroundY - P.y });
      if (!wasGrounded || ground !== this.ground) this.lastLand = ground;
      this.lastGroundY = P.y; this.airTime = 0;
      if (ground !== this.ground) this.standT = 0; else this.standT += dt;
      this.ground = ground;
      if (ground.kind === 'bounce') { V.y = CONFIG.bounceSpeed; this.grounded = false; this.ground = null; this.cut = true; this.events.push({ t: 'bounce', box: ground }); }
      else if (ground.kind === 'steam' && ground.blowing) { V.y = CONFIG.steamSpeed; this.grounded = false; this.ground = null; this.cut = true; this.events.push({ t: 'steam', box: ground }); }
    } else { this.ground = null; this.airTime += dt; this.standT = 0; }
  }
}
