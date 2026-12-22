// Particle pools (one draw call each): dust (alpha-blended) and glow (additive).
import * as THREE from 'three';
import { TEX } from './textures.js';

const VS = `attribute float size; attribute vec4 col; varying vec4 vC;
  void main(){ vC = col; vec4 mv = modelViewMatrix * vec4(position,1.); gl_PointSize = size * (520. / -mv.z); gl_Position = projectionMatrix * mv; }`;
const FS = `uniform sampler2D map; varying vec4 vC;
  void main(){ vec4 t = texture2D(map, gl_PointCoord); gl_FragColor = vec4(vC.rgb, vC.a * t.a); if (gl_FragColor.a < 0.004) discard; }`;

class Pool {
  constructor(scene, n, blending) {
    this.n = n; this.i = 0;
    this.pos = new Float32Array(n * 3); this.col = new Float32Array(n * 4); this.size = new Float32Array(n);
    this.p = Array.from({ length: n }, () => ({ life: 0, max: 1, vx: 0, vy: 0, vz: 0, g: 0, drag: 0, s0: 0, s1: 0, r: 1, gg: 1, b: 1, a: 1 }));
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('col', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    this.mat = new THREE.ShaderMaterial({ uniforms: { map: { value: TEX.dot() } }, vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, blending });
    this.mesh = new THREE.Points(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 5; scene.add(this.mesh);
    this.geo = g; this.alive = 0;
  }
  emit(x, y, z, o) {
    const k = this.i; this.i = (this.i + 1) % this.n; const p = this.p[k];
    this.pos[k * 3] = x; this.pos[k * 3 + 1] = y; this.pos[k * 3 + 2] = z;
    p.life = p.max = o.life ?? 1; p.vx = o.vx ?? 0; p.vy = o.vy ?? 0; p.vz = o.vz ?? 0; p.g = o.g ?? 0; p.drag = o.drag ?? 0;
    p.s0 = o.s0 ?? 0.3; p.s1 = o.s1 ?? p.s0; const c = o.c ?? [1, 1, 1]; p.r = c[0]; p.gg = c[1]; p.b = c[2]; p.a = o.a ?? 1;
  }
  update(dt) {
    let alive = 0;
    for (let k = 0; k < this.n; k++) {
      const p = this.p[k];
      if (p.life <= 0) { this.col[k * 4 + 3] = 0; this.size[k] = 0; continue; }
      alive++;
      p.life -= dt; const t = 1 - Math.max(0, p.life) / p.max;
      const dr = Math.exp(-p.drag * dt); p.vx *= dr; p.vy = p.vy * dr - p.g * dt; p.vz *= dr;
      this.pos[k * 3] += p.vx * dt; this.pos[k * 3 + 1] += p.vy * dt; this.pos[k * 3 + 2] += p.vz * dt;
      this.size[k] = p.s0 + (p.s1 - p.s0) * t;
      this.col[k * 4] = p.r; this.col[k * 4 + 1] = p.gg; this.col[k * 4 + 2] = p.b;
      this.col[k * 4 + 3] = p.a * Math.min(1, t * 8) * (1 - t);
    }
    this.alive = alive;
    if (alive || this._was) { for (const a of ['position', 'col', 'size']) this.geo.attributes[a].needsUpdate = true; }
    this._was = alive > 0;
  }
}

export class FX {
  constructor(scene) {
    this.dust = new Pool(scene, 1800, THREE.NormalBlending);
    this.glow = new Pool(scene, 1600, THREE.AdditiveBlending);
  }
  update(dt) { this.dust.update(dt); this.glow.update(dt); }
  landDust(p, speed, color = [0.75, 0.7, 0.62]) {
    const n = Math.min(26, 6 + speed * 1.2);
    for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, v = 1 + Math.random() * speed * 0.18;
      this.dust.emit(p.x + Math.cos(a) * 0.3, p.y + 0.05, p.z + Math.sin(a) * 0.3, { vx: Math.cos(a) * v, vy: 0.3 + Math.random() * 0.6, vz: Math.sin(a) * v, drag: 3, g: -0.2, life: 0.5 + Math.random() * 0.4, s0: 0.25, s1: 0.8, c: color, a: 0.55 }); }
  }
  puff(p, color = [0.75, 0.7, 0.62]) { this.dust.emit(p.x + (Math.random() - 0.5) * 0.3, p.y + 0.05, p.z + (Math.random() - 0.5) * 0.3, { vy: 0.4, vx: (Math.random() - 0.5) * 0.6, vz: (Math.random() - 0.5) * 0.6, drag: 2, life: 0.45, s0: 0.15, s1: 0.45, c: color, a: 0.35 }); }
  burst(p, color = [1, 0.8, 0.3], n = 40, speed = 4, life = 0.9) {
    for (let i = 0; i < n; i++) { const u = Math.random() * 2 - 1, a = Math.random() * 6.283, s = Math.sqrt(1 - u * u), v = speed * (0.4 + Math.random() * 0.6);
      this.glow.emit(p.x, p.y, p.z, { vx: s * Math.cos(a) * v, vy: u * v + 1, vz: s * Math.sin(a) * v, g: 4, drag: 1.5, life: life * (0.6 + Math.random() * 0.6), s0: 0.22, s1: 0.04, c: color }); }
  }
  steam(p) { this.dust.emit(p.x + (Math.random() - 0.5) * 0.8, p.y, p.z + (Math.random() - 0.5) * 0.8, { vy: 7 + Math.random() * 4, vx: (Math.random() - 0.5) * 0.8, vz: (Math.random() - 0.5) * 0.8, drag: 1.2, life: 0.9 + Math.random() * 0.5, s0: 0.5, s1: 2.2, c: [0.95, 0.95, 0.95], a: 0.4 }); }
  wisp(p) { this.dust.emit(p.x + (Math.random() - 0.5) * 0.6, p.y, p.z + (Math.random() - 0.5) * 0.6, { vy: 0.8, drag: 0.5, life: 1.2, s0: 0.3, s1: 1.0, c: [0.9, 0.9, 0.9], a: 0.18 }); }
  smoke(p) { this.dust.emit(p.x + (Math.random() - 0.5) * 2, p.y, p.z + (Math.random() - 0.5) * 2, { vy: 3 + Math.random(), vx: 1.5 + Math.random(), vz: 0.5, drag: 0.05, life: 14, s0: 10, s1: 45, c: [0.82, 0.8, 0.78], a: 0.22 }); }
  chips(p) { for (let i = 0; i < 18; i++) this.dust.emit(p.x + (Math.random() - 0.5) * 1.6, p.y, p.z + (Math.random() - 0.5) * 1.6, { vy: Math.random() * 2, vx: (Math.random() - 0.5) * 2, vz: (Math.random() - 0.5) * 2, g: 9, life: 1.0, s0: 0.12, s1: 0.1, c: [0.45, 0.33, 0.2], a: 0.9 }); }
  firework(p) {
    const c = [[1, 0.3, 0.2], [1, 0.85, 0.3], [0.4, 0.8, 1], [0.6, 1, 0.5], [1, 0.5, 0.9]][(Math.random() * 5) | 0];
    for (let i = 0; i < 90; i++) { const u = Math.random() * 2 - 1, a = Math.random() * 6.283, s = Math.sqrt(1 - u * u), v = 9 + Math.random() * 2;
      this.glow.emit(p.x, p.y, p.z, { vx: s * Math.cos(a) * v, vy: u * v, vz: s * Math.sin(a) * v, g: 3, drag: 1.2, life: 1.6 + Math.random() * 0.6, s0: 0.9, s1: 0.2, c }); }
  }
}
