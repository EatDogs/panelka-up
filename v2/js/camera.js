// Third-person orbit camera (Only Up style): mouse orbit, wheel zoom, never inside walls.
import * as THREE from 'three';
import { CONFIG } from './config.js';

export class OrbitCam {
  constructor(camera, world) {
    this.cam = camera; this.world = world;
    this.yaw = 0; this.pitch = CONFIG.camPitch; this.dist = CONFIG.camDist; this.cur = CONFIG.camDist;
    this.target = new THREE.Vector3(); this.shakeA = 0; this.t = 0;
    this.dir = new THREE.Vector3(); this.ready = false;
  }
  look(dx, dy) {
    this.yaw -= dx * CONFIG.mouseSens;
    this.pitch = THREE.MathUtils.clamp(this.pitch + dy * CONFIG.mouseSens, CONFIG.camPitchMin, CONFIG.camPitchMax);
  }
  zoom(d) { this.dist = THREE.MathUtils.clamp(this.dist + d * CONFIG.zoomStep, CONFIG.camMin, CONFIG.camMax); }
  shake(a) { this.shakeA = Math.min(0.6, this.shakeA + a); }
  snap(pos) { this.target.set(pos.x, pos.y + CONFIG.camHeight, pos.z); this.cur = this.dist; this.ready = true; }
  update(dt, pos) {
    const C = CONFIG, T = this.target; this.t += dt;
    if (!this.ready) this.snap(pos);
    const kx = 1 - Math.exp(-dt * C.camFollow), ky = 1 - Math.exp(-dt * C.camFollowY);
    T.x += (pos.x - T.x) * kx; T.z += (pos.z - T.z) * kx; T.y += (pos.y + C.camHeight - T.y) * ky;
    const cp = Math.cos(this.pitch);
    this.dir.set(Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp);
    // occlusion: ray from the look-at point towards the camera
    const hit = this.world.raycast(T, this.dir, this.dist + C.camPad);
    const allowed = Math.max(0.35, Math.min(this.dist, hit - C.camPad));
    if (allowed < this.cur) this.cur = allowed; else this.cur = Math.min(allowed, this.cur + C.camOutSpeed * dt);
    this.cam.position.copy(T).addScaledVector(this.dir, this.cur);
    this.cam.lookAt(T);
    if (this.shakeA > 0.001) {
      const a = this.shakeA * this.shakeA, t = this.t * 40;
      this.cam.rotation.z += Math.sin(t * 1.3) * a * 0.05; this.cam.position.y += Math.sin(t * 1.7 + 1) * a * 0.12; this.cam.position.x += Math.sin(t * 2.1 + 2) * a * 0.08;
      this.shakeA = Math.max(0, this.shakeA - C.shakeDecay * dt * this.shakeA - dt * 0.05);
    }
    return this.cur;
  }
}
