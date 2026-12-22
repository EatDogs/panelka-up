// Hero: the Meshy-rigged GLB (geometry & textures untouched) + animation state blending.
import * as THREE from 'three';
import { CONFIG } from './config.js';

const ANIM = {
  walkRef: 1.55,  // m/s the Walk clip was authored for (timeScale = speed / ref)
  runRef: 5.3,
  jumpUp: [10, 19], fall: [19, 22], land: [26, 44], fps: 24,
};

export class Hero {
  constructor(gltf) {
    this.root = new THREE.Group();
    this.model = gltf.scene;
    this.model.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; } });
    this.root.add(this.model);
    const bb = new THREE.Box3().setFromObject(this.model); this.model.position.y -= bb.min.y;
    this.height = bb.max.y - bb.min.y;

    // root motion off: physics owns the movement. Hips keep their bind x/z; the jump's hips lift is flattened.
    const hips = this.model.getObjectByName('Hips'), bx = hips.position.x, bz = hips.position.z;
    const clips = {};
    for (const a of gltf.animations) {
      for (const tr of a.tracks) if (/Hips\.position$/.test(tr.name)) {
        const v = tr.values; for (let i = 0; i < v.length; i += 3) { v[i] = bx; v[i + 2] = bz; if (a.name === 'Jump') v[i + 1] = Math.min(v[i + 1], 101); }
      }
      clips[a.name] = a;
    }
    const sub = (n, [f0, f1]) => THREE.AnimationUtils.subclip(clips.Jump, n, f0, f1, ANIM.fps);
    this.mixer = new THREE.AnimationMixer(this.model);
    const mk = (clip, loop = true) => { const a = this.mixer.clipAction(clip); a.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce); a.clampWhenFinished = !loop; a.enabled = true; a.setEffectiveWeight(0); a.play(); return a; };
    this.A = {
      idle: mk(clips.Idle), walk: mk(clips.Walk), run: mk(clips.Run),
      up: mk(sub('JumpUp', ANIM.jumpUp), false), fall: mk(sub('Fall', ANIM.fall)), land: mk(sub('Land', ANIM.land), false),
    };
    this.A.fall.setLoop(THREE.LoopPingPong); this.A.fall.timeScale = 0.35;
    this.w = { idle: 1, walk: 0, run: 0, up: 0, fall: 0, land: 0 };
    this.mode = 'ground'; this.landT = 0; this.squash = 0; this.lean = 0;
  }
  trigger(ev, data) {
    if (ev === 'jump' || ev === 'bounce' || ev === 'steam') { const a = this.A.up; a.reset(); a.timeScale = ev === 'jump' ? 1.5 : 1.1; a.play(); this.mode = 'up'; this.fadeFast = 0.07; }
    if (ev === 'land') {
      this.squash = Math.min(1, data.speed / 18);
      if (data.speed > CONFIG.hardLand && data.hs < 2) { const a = this.A.land; a.reset(); a.timeScale = 1.5; a.play(); this.mode = 'land'; this.landT = 0.55; }
      else this.mode = 'ground';
      this.fadeFast = 0.1;
    }
  }
  update(dt, body) {
    const hs = Math.hypot(body.vel.x, body.vel.z), A = this.A, tgt = { idle: 0, walk: 0, run: 0, up: 0, fall: 0, land: 0 };
    if (!body.grounded) {
      if (this.mode !== 'up' && this.mode !== 'fall') this.mode = body.airTime > 0.12 ? 'fall' : this.mode;
      if (this.mode === 'up' && (body.vel.y < -3 || !A.up.isRunning())) this.mode = 'fall';
      tgt[this.mode === 'up' ? 'up' : 'fall'] = 1;
    } else if (this.mode === 'land' && (this.landT -= dt) > 0 && hs < 2.5) {
      tgt.land = 1;
    } else {
      this.mode = 'ground';
      if (hs < 0.25) tgt.idle = 1;
      else if (hs < CONFIG.walkSpeed) { const k = hs / CONFIG.walkSpeed; tgt.idle = 1 - k; tgt.walk = k; }
      else { const k = Math.min(1, (hs - CONFIG.walkSpeed) / (CONFIG.runSpeed - CONFIG.walkSpeed)); tgt.walk = 1 - k; tgt.run = k; }
      A.walk.timeScale = THREE.MathUtils.clamp(hs / ANIM.walkRef, 0.7, 1.6);
      A.run.timeScale = THREE.MathUtils.clamp(hs / ANIM.runRef, 0.7, 1.35);
    }
    // move weights towards targets, then normalise (sum = 1 → no bind-pose bleed)
    const rate = 1 / (this.fadeFast || 0.16); this.fadeFast = Math.max(0, (this.fadeFast || 0) - dt) || 0;
    let sum = 0;
    for (const k in this.w) { const d = tgt[k] - this.w[k], m = rate * dt; this.w[k] += Math.abs(d) < m ? d : Math.sign(d) * m; sum += this.w[k]; }
    for (const k in this.w) A[k].setEffectiveWeight(sum > 0 ? this.w[k] / sum : (k === 'idle' ? 1 : 0));
    this.mixer.update(dt);

    // body transform + a bit of juice: squash on landing, lean into acceleration
    this.root.position.copy(body.pos);
    this.root.rotation.y = body.heading;
    this.squash = Math.max(0, this.squash - dt * 4);
    const s = Math.sin(Math.min(1, this.squash) * Math.PI) * 0.09;
    this.root.scale.set(1 + s * 0.5, 1 - s, 1 + s * 0.5);
    const leanT = body.grounded ? THREE.MathUtils.clamp(hs / CONFIG.runSpeed, 0, 1) * 0.06 : 0;
    this.lean += (leanT - this.lean) * Math.min(1, dt * 8);
    this.model.rotation.x = this.lean;
  }
}

// Instanced GLB props: one InstancedMesh per sub-mesh of each prop.
export class Instancer {
  constructor() { this.items = new Map(); }
  add(name, m) { if (!this.items.has(name)) this.items.set(name, []); this.items.get(name).push(m); }
  names() { return [...this.items.keys()]; }
  build(scene, scenes) {
    for (const [name, list] of this.items) {
      const src = scenes[name]; if (!src) { console.warn('missing prop', name); continue; }
      src.updateMatrixWorld(true);
      src.traverse(o => {
        if (!o.isMesh) return;
        const im = new THREE.InstancedMesh(o.geometry, o.material, list.length);
        list.forEach((m, i) => im.setMatrixAt(i, new THREE.Matrix4().multiplyMatrices(m, o.matrixWorld)));
        im.castShadow = true; im.receiveShadow = true; im.computeBoundingSphere(); scene.add(im);
      });
    }
  }
}
