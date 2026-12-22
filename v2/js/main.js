// Панелька Up v2 — main: renderer, loading, game states, loop, HUD, saves, test hooks.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { Sky } from 'three/addons/objects/Sky.js';
import { CONFIG, TEST } from './config.js';
import { LEVEL, ZONES } from './level.js';
import { World, Body } from './physics.js';
import { makeMaterials, buildCourse, boxGeo } from './world.js';
import { buildBackdrop } from './backdrop.js';
import { Hero, Instancer } from './hero.js';
import { OrbitCam } from './camera.js';
import { FX } from './fx.js';
import { Audio } from './audio.js';
import { TEX, setAniso } from './textures.js';

const $ = (id) => document.getElementById(id);
const fmt = (s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;
const store = {
  get() { try { return JSON.parse(localStorage.getItem(CONFIG.storageKey)) || {}; } catch { return {}; } },
  set(patch) { const v = { ...store.get(), ...patch }; localStorage.setItem(CONFIG.storageKey, JSON.stringify(v)); return v; },
};

// ───────────────────────── renderer / scene ─────────────────────────
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: TEST });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = CONFIG.exposure;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
setAniso(Math.min(8, renderer.capabilities.getMaxAnisotropy()));
const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0xc9d3dc, 0.0032);
const camera = new THREE.PerspectiveCamera(CONFIG.fov, innerWidth / innerHeight, 0.05, 1500);

let quality = store.get().quality || 'high';
function applySize() {
  const pr = quality === 'high' ? Math.min(devicePixelRatio, CONFIG.pixelRatioMax) : Math.min(devicePixelRatio, 1);
  renderer.setPixelRatio(pr); renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  if (composer) { composer.setPixelRatio(pr); composer.setSize(innerWidth, innerHeight); }
}
addEventListener('resize', applySize);

// sky + lights
const sky = new Sky(); sky.scale.setScalar(1200); scene.add(sky);
const U = sky.material.uniforms; U.turbidity.value = 5; U.rayleigh.value = 1.4; U.mieCoefficient.value = 0.006; U.mieDirectionalG.value = 0.82;
const hemi = new THREE.HemisphereLight(0xdfe8f2, 0x5d5448, 1.0); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff1dc, 2.4);
sun.castShadow = true; sun.shadow.mapSize.set(CONFIG.shadowMap, CONFIG.shadowMap);
const SE = CONFIG.shadowExtent; Object.assign(sun.shadow.camera, { left: -SE, right: SE, top: SE, bottom: -SE, near: 1, far: 160 });
sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.04;
scene.add(sun, sun.target);
const sunDir = new THREE.Vector3();
const pmrem = new THREE.PMREMGenerator(renderer);
let envRT = null, envK = -1;
const skyScene = new THREE.Scene(); const sky2 = new Sky(); sky2.scale.setScalar(100); skyScene.add(sky2);

// post-processing
let composer = null, bloom = null, grade = null;
function makeComposer() {
  const rt = new THREE.WebGLRenderTarget(innerWidth, innerHeight, { type: THREE.HalfFloatType, samples: 4 });
  composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), CONFIG.bloom.strength, CONFIG.bloom.radius, CONFIG.bloom.threshold);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  grade = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uWarm: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime, uWarm; varying vec2 vUv;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
      void main(){ vec4 c = texture2D(tDiffuse, vUv);
        c.rgb = mix(c.rgb, c.rgb * vec3(1.06, 0.99, 0.9), uWarm);
        c.rgb = mix(vec3(dot(c.rgb, vec3(.299,.587,.114))), c.rgb, 1.06);
        float v = smoothstep(0.95, 0.35, length(vUv - 0.5)); c.rgb *= mix(0.72, 1.0, v);
        c.rgb += (h(vUv * 913.7 + uTime) - 0.5) * 0.025;
        gl_FragColor = c; }`,
  });
  composer.addPass(grade);
}
if (quality === 'high') makeComposer();
applySize();

// ───────────────────────── loading ─────────────────────────
const manager = new THREE.LoadingManager();
const loader = new GLTFLoader(manager);
let heroBytes = [0, 31e6];
const load = (u, onp) => new Promise((res, rej) => loader.load(u, res, onp, rej));
const mats = makeMaterials();
const world = new World();
const inst = new Instancer();
const course = buildCourse(scene, world, mats, inst);
const backdrop = buildBackdrop(scene, world, mats, inst, course);
course.batch.build(scene);
const t0load = performance.now();
const propNames = inst.names();
const [heroGltf, ...propG] = await Promise.all([
  load('assets/hero.glb', (e) => { heroBytes = [e.loaded, e.total || 31e6]; $('bar').style.width = (heroBytes[0] / heroBytes[1] * 100).toFixed(0) + '%'; $('loadTxt').textContent = `Загрузка героя… ${(heroBytes[0] / 1e6).toFixed(0)} / ${(heroBytes[1] / 1e6).toFixed(0)} МБ`; }),
  ...propNames.map(n => load(`assets/props/${n}.glb`)),
]);
inst.build(scene, Object.fromEntries(propNames.map((n, i) => [n, propG[i].scene])));
const loadSeconds = (performance.now() - t0load) / 1000;

// ───────────────────────── hero & game objects ─────────────────────────
const hero = new Hero(heroGltf); scene.add(hero.root);
const body = new Body(world);
const cam = new OrbitCam(camera, world);
const fx = new FX(scene);
const audio = new Audio();

// blob shadow (helps to judge landings)
const blob = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: TEX.blob(), transparent: true, depthWrite: false, opacity: 0.6 }));
blob.renderOrder = 2; scene.add(blob);

// checkpoint markers: ring + light beam
const CPS = course.checkpoints.map((c, i) => {
  const g = new THREE.Group(); g.position.copy(c.p);
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xffcf5a, transparent: true, opacity: 0.9, toneMapped: false });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.05, 8, 40), ringMat); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.04; g.add(ring);
  const beamMat = new THREE.MeshBasicMaterial({ color: 0xffcf5a, transparent: true, opacity: 0.08, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.6, 5, 20, 1, true), beamMat); beam.position.y = 2.5; g.add(beam);
  if (i === 0) g.visible = false;
  scene.add(g); return { ...c, g, ring, ringMat, beamMat };
});
// cassettes
const cassetteGeo = boxGeo(0.46, 0.29, 0.07, 1);
{ const uv = cassetteGeo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, Math.min(1, uv.getX(i) / 0.46), Math.min(1, uv.getY(i) / 0.29)); }
const cassetteMat = new THREE.MeshStandardMaterial({ map: TEX.label(), roughness: 0.4, emissive: 0x332200, emissiveIntensity: 1.5 });
const COINS = course.coins.map((c, i) => { const m = new THREE.Mesh(cassetteGeo, cassetteMat); m.position.copy(c.p); m.castShadow = true; scene.add(m); return { ...c, m, got: false, i }; });
// finish flag
const FIN = course.finish;
{
  const g = new THREE.Group(); g.position.copy(FIN.p);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 3.4), mats.chrome); pole.position.y = 1.7; g.add(pole);
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.0, 16, 4), new THREE.MeshStandardMaterial({ color: 0xc8241f, side: THREE.DoubleSide, roughness: 0.8, emissive: 0x330000 }));
  flag.position.set(0.8, 2.85, 0); g.add(flag); FIN.flag = flag;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.06, 8, 48), new THREE.MeshBasicMaterial({ color: 0xff5a3a, toneMapped: false })); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.06; g.add(ring);
  scene.add(g);
}

// ───────────────────────── game state ─────────────────────────
const G = {
  state: 'menu', cp: 0, time: 0, falls: 0, coins: new Set(), zone: -1, finished: false,
  bounces: new Map(), fadeT: 0, pendingRespawn: false, steamNear: 0, stepDist: 0, toastT: 0, titleT: 0,
  fpsAcc: 0, fpsN: 0, fpsChecked: false, celebrateT: 0, fireT: 0, k: 0,
};
const keys = {};
const zonesN = ZONES.length;
$('dots').innerHTML = ZONES.map(() => '<i></i>').join('');

function toast(t, dur = 2.2) { $('toast').textContent = t; $('toast').style.opacity = 1; G.toastT = dur; }
function zoneTitle(i) { $('titleNo').textContent = `ЗОНА ${i + 1} / ${zonesN}`; $('titleName').textContent = ZONES[i]; $('title').style.opacity = 1; G.titleT = 2.6; }
function setZone(i, announce = true) {
  if (i === G.zone) return; G.zone = i; $('zoneName').textContent = ZONES[i];
  [...$('dots').children].forEach((d, k) => d.classList.toggle('on', k <= i));
  audio.intensity = i; if (announce) zoneTitle(i);
}
function respawn() {
  const c = CPS[G.cp]; body.teleport(c.p.clone().add(new THREE.Vector3(0, 0.02, 0)), c.yaw);
  cam.yaw = c.yaw + Math.PI; cam.pitch = CONFIG.camPitch; cam.snap(body.pos);
  for (const cr of course.crumbles) resetCrumble(cr);
}
function fade(then) { $('fade').style.opacity = 1; G.fadeT = 0.32; G.afterFade = then; }
function fall(reason) {
  if (G.pendingRespawn) return; G.pendingRespawn = true; G.falls++; audio.fall(); toast('Упал! Обратно на чекпоинт', 1.6);
  fade(() => { respawn(); G.pendingRespawn = false; });
}
function reachCheckpoint(i) {
  G.cp = i; const c = CPS[i]; c.ringMat.color.set(0x7dff9a); c.beamMat.color.set(0x7dff9a);
  fx.burst(c.p.clone().add(new THREE.Vector3(0, 1, 0)), [0.5, 1, 0.6], 50, 5); audio.checkpoint();
  setZone(c.zone); save();
}
function save() { if (TEST) return; store.set({ save: { cp: G.cp, time: G.time, falls: G.falls, coins: [...G.coins] } }); }
function resetCrumble(c) { c.state = 'ok'; c.t = 0; c.box.active = true; c.mesh.position.copy(c.home); c.mesh.rotation.set(0, 0, 0); c.mesh.visible = true; }

function newGame(fromSave) {
  const s = store.get().save;
  G.cp = 0; G.time = 0; G.falls = 0; G.coins = new Set(); G.finished = false; G.zone = -1; G.celebrateT = 0;
  if (fromSave && s) { G.cp = s.cp; G.time = s.time; G.falls = s.falls; G.coins = new Set(s.coins); }
  CPS.forEach((c, i) => { const on = i <= G.cp; c.ringMat.color.set(on ? 0x7dff9a : 0xffcf5a); c.beamMat.color.set(on ? 0x7dff9a : 0xffcf5a); });
  COINS.forEach(c => { c.got = G.coins.has(c.i); c.m.visible = !c.got; });
  respawn(); setZone(CPS[G.cp].zone);
  $('end').style.display = 'none'; $('menu').style.display = 'none'; $('pause').style.display = 'none';
  G.state = 'play'; audio.init(); lock();
  for (const id of ['zone', 'stats', 'hint']) $(id).style.display = '';
  setTimeout(() => { if (G.state === 'play') $('hint').style.opacity = 0.35; }, 12000);
}
function finish() {
  G.finished = true; G.state = 'end'; unlock();
  const st = store.get(), best = st.best || 0, isRec = !best || G.time < best;
  const bestCoins = Math.max(st.bestCoins || 0, G.coins.size);
  store.set({ best: isRec ? G.time : best, bestCoins, save: null });
  $('eTime').textContent = fmt(G.time); $('eBest').textContent = fmt(isRec ? G.time : best); $('eFalls').textContent = G.falls;
  $('eCoins').textContent = `${G.coins.size} / ${COINS.length}`; $('newrec').textContent = isRec ? 'Новый рекорд!' : '';
  audio.finish(); G.celebrateT = 0.01; G.fireT = 0;
  setTimeout(() => { if (G.state === 'end') $('end').style.display = 'flex'; }, TEST ? 0 : 1800);
}
function showMenu() {
  G.state = 'menu'; unlock();
  for (const id of ['zone', 'stats', 'hint', 'lockHint']) $(id).style.display = 'none';
  $('pause').style.display = 'none'; $('end').style.display = 'none'; $('menu').style.display = 'flex';
  const st = store.get();
  $('bContinue').style.display = st.save ? '' : 'none';
  if (st.save) $('bContinue').textContent = `Продолжить: ${ZONES[CPS[st.save.cp].zone]} · ${fmt(st.save.time)}`;
  $('records').innerHTML = st.best ? `Рекорд: <b>${fmt(st.best)}</b> · кассет: <b>${st.bestCoins || 0}/${COINS.length}</b>` : '';
  // menu pose: hero at the start, camera in front of him
  G.cp = 0; respawn(); setZone(0, false);
}
function pause() { if (G.state !== 'play') return; G.state = 'pause'; $('pause').style.display = 'flex'; $('pauseInfo').textContent = `${ZONES[G.zone]} · ${fmt(G.time)} · падений: ${G.falls}`; }
function resume() { if (G.state !== 'pause') return; $('pause').style.display = 'none'; G.state = 'play'; lock(); }

// pointer lock
function lock() { if (TEST) return; try { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch { } }
function unlock() { if (document.pointerLockElement) document.exitPointerLock(); }
document.addEventListener('pointerlockchange', () => {
  const locked = document.pointerLockElement === canvas;
  $('lockHint').style.display = (!locked && G.state === 'play') ? 'block' : 'none';
  if (!locked && G.state === 'play' && !G.justClicked) pause();
});
canvas.addEventListener('click', () => { if (G.state === 'play' && document.pointerLockElement !== canvas) lock(); });
addEventListener('mousemove', (e) => { if (document.pointerLockElement === canvas && G.state === 'play') cam.look(e.movementX, e.movementY); });
addEventListener('wheel', (e) => { if (G.state === 'play') cam.zoom(e.deltaY); }, { passive: true });
addEventListener('keydown', (e) => {
  if (e.repeat) { if (e.code === 'Space') e.preventDefault(); return; }
  keys[e.code] = true;
  if (e.code === 'Space') { e.preventDefault(); if (G.state === 'play') body.pressJump(); }
  if (e.code === 'KeyR' && (G.state === 'play' || G.state === 'pause')) { if (G.state === 'pause') resume(); fade(respawn); }
  if (e.code === 'KeyM') { const on = audio.toggleMusic(); toast(on ? 'Музыка: вкл' : 'Музыка: выкл', 1); $('bMusic').textContent = 'Музыка: ' + (on ? 'вкл' : 'выкл'); }
  if (e.code === 'KeyP' || (e.code === 'Escape' && G.state === 'pause')) { G.state === 'play' ? (unlock(), pause()) : resume(); }
});
addEventListener('keyup', (e) => { keys[e.code] = false; if (e.code === 'Space') body.releaseJump(); });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; body.releaseJump(); });

$('bNew').onclick = () => { store.set({ save: null }); newGame(false); };
$('bContinue').onclick = () => newGame(true);
$('bResume').onclick = resume;
$('bCp').onclick = () => { resume(); fade(respawn); };
$('bMenu').onclick = showMenu; $('bEndMenu').onclick = showMenu;
$('bAgain').onclick = () => newGame(false);
$('bMusic').onclick = () => { audio.init(); const on = audio.toggleMusic(); $('bMusic').textContent = 'Музыка: ' + (on ? 'вкл' : 'выкл'); store.set({ music: on }); };
function setQuality(q) {
  quality = q; store.set({ quality: q }); $('bQuality').textContent = 'Графика: ' + (q === 'high' ? 'высокая' : 'быстрая');
  if (q === 'high' && !composer) makeComposer();
  sun.shadow.mapSize.set(q === 'high' ? CONFIG.shadowMap : 1024, q === 'high' ? CONFIG.shadowMap : 1024); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
  hero.model.traverse(o => { if (o.isMesh) o.castShadow = q === 'high'; });
  applySize();
}
$('bQuality').onclick = () => setQuality(quality === 'high' ? 'low' : 'high');
if (store.get().music === false) { audio.musicOn = false; $('bMusic').textContent = 'Музыка: выкл'; }
setQuality(quality);

// ───────────────────────── time of day ─────────────────────────
function updateSky(k) {
  const a = CONFIG.sunStart, b = CONFIG.sunEnd;
  const elev = THREE.MathUtils.degToRad(a.elev + (b.elev - a.elev) * k), az = THREE.MathUtils.degToRad(a.azim + (b.azim - a.azim) * k);
  sunDir.setFromSphericalCoords(1, Math.PI / 2 - elev, az);
  U.sunPosition.value.copy(sunDir); U.turbidity.value = 4 + k * 6; U.rayleigh.value = 1.2 + k * 1.8;
  const warm = new THREE.Color(0xffb070), day = new THREE.Color(0xfff1dc);
  sun.color.copy(day).lerp(warm, k); sun.intensity = CONFIG.sunIntensity[0] + (CONFIG.sunIntensity[1] - CONFIG.sunIntensity[0]) * k;
  hemi.color.set(0xdfe8f2).lerp(new THREE.Color(0xf0b890), k * 0.6); hemi.groundColor.set(0x5d5448).lerp(new THREE.Color(0x3a2e3a), k);
  hemi.intensity = CONFIG.hemiIntensity[0] + (CONFIG.hemiIntensity[1] - CONFIG.hemiIntensity[0]) * k;
  scene.fog.color.set(0xc2cdd6).lerp(new THREE.Color(0xd99a78), k);
  for (const m of (window.__facadeMats || [])) m.emissiveIntensity = Math.max(0, k - 0.25) * 2.2;
  if (course.slogan) course.slogan.emissiveIntensity = 0.8 + k * 4;
  if (grade) grade.uniforms.uWarm.value = k;
  // re-bake environment lighting from the sky now and then
  if (!TEST && Math.abs(k - envK) > 0.08) {
    envK = k; Object.assign(sky2.material.uniforms.sunPosition.value, sunDir);
    for (const n of ['turbidity', 'rayleigh', 'mieCoefficient', 'mieDirectionalG']) sky2.material.uniforms[n].value = U[n].value;
    if (envRT) envRT.dispose(); envRT = pmrem.fromScene(skyScene, 0.02); scene.environment = envRT.texture; scene.environmentIntensity = CONFIG.envIntensity;
  }
}

// ───────────────────────── simulation ─────────────────────────
const tmpV = new THREE.Vector3();
G.bounceT = (b) => { const t = G.bounces.get(b) || 0; return t > 0 ? Math.sin(t / 0.25 * Math.PI) : 0; };
course.bounceT = G.bounceT;

function simStep(h) {
  world.update(h);
  const t = world.t;
  for (const v of course.vents) { const ph = t % CONFIG.steamPeriod; const was = v.box.blowing; v.box.blowing = ph < CONFIG.steamOn; v.phase = ph; if (v.box.blowing && !was) v.started = true; }
  // input → wish direction (relative to camera)
  body.wish.set(0, 0, 0);
  if (G.state === 'play' && !G.pendingRespawn) {
    const fw = tmpV.set(-Math.sin(cam.yaw), 0, -Math.cos(cam.yaw));
    if (keys.KeyW || keys.ArrowUp) body.wish.add(fw); if (keys.KeyS || keys.ArrowDown) body.wish.sub(fw);
    if (keys.KeyD || keys.ArrowRight) body.wish.add(new THREE.Vector3(-fw.z, 0, fw.x)); if (keys.KeyA || keys.ArrowLeft) body.wish.add(new THREE.Vector3(fw.z, 0, -fw.x));
    if (body.wish.lengthSq() > 0) body.wish.normalize();
  }
  body.walk = !!(keys.ShiftLeft || keys.ShiftRight);
  body.step(h);
  // crumbling planks
  for (const c of course.crumbles) {
    if (c.state === 'ok' && body.grounded && body.ground === c.box) { c.state = 'shake'; c.t = 0; audio.crack(); }
    if (c.state === 'shake') { c.t += h; c.mesh.position.set(c.home.x + (Math.random() - 0.5) * 0.06, c.home.y, c.home.z + (Math.random() - 0.5) * 0.06);
      if (c.t > CONFIG.crumbleDelay) { c.state = 'fall'; c.t = 0; c.box.active = false; c.vy = 0; fx.chips(c.home); audio.crack(); } }
    else if (c.state === 'fall') { c.t += h; c.vy -= 20 * h; c.mesh.position.y += c.vy * h; c.mesh.rotation.x += h * 1.5; c.mesh.rotation.z += h * 0.7;
      if (c.t > 1.2) c.mesh.visible = false; if (c.t > CONFIG.crumbleRespawn) { resetCrumble(c); } }
  }
  // events
  for (const ev of body.events) {
    if (ev.t === 'jump') { audio.jump(); hero.trigger('jump'); fx.puff(body.pos); }
    else if (ev.t === 'land') {
      const hs = Math.hypot(body.vel.x, body.vel.z);
      hero.trigger('land', { speed: ev.speed, hs });
      if (ev.speed > 4) { audio.land(ev.speed, ev.box.surface); fx.landDust(body.pos, ev.speed, ev.box.surface === 'grass' ? [0.5, 0.55, 0.35] : [0.75, 0.7, 0.62]); }
      if (ev.speed > CONFIG.shakeLandMin) cam.shake(CONFIG.shakeLand * (ev.speed / CONFIG.shakeLandMin));
      // fell well below the current checkpoint → back to it
      if (G.state === 'play' && body.pos.y < CPS[G.cp].p.y - 4) fall('below');
    }
    else if (ev.t === 'bounce') { audio.bounce(); hero.trigger('bounce'); G.bounces.set(ev.box, 0.25); cam.shake(0.15); fx.landDust(body.pos, 10, [0.9, 0.85, 0.7]); }
    else if (ev.t === 'steam') { audio.steamBlast(); hero.trigger('steam'); }
  }
  body.events.length = 0;
  if (G.state === 'play' && !G.pendingRespawn) {
    if (!body.grounded && body.lastGroundY - body.pos.y > CONFIG.fallLimit) fall('air');
    if (body.pos.y < CONFIG.killY) fall('kill');
  }
}

function gameLogic(dt) {
  const P = body.pos;
  // checkpoints
  for (let i = G.cp + 1; i < CPS.length; i++) {
    const c = CPS[i]; if (body.grounded && Math.abs(P.y - c.p.y) < 0.6 && Math.hypot(P.x - c.p.x, P.z - c.p.z) < 2.2) reachCheckpoint(i);
  }
  // cassettes
  tmpV.set(P.x, P.y + 0.9, P.z);
  for (const c of COINS) if (!c.got && tmpV.distanceTo(c.p) < 1.2) {
    c.got = true; c.m.visible = false; G.coins.add(c.i); audio.coin(); fx.burst(c.p, [1, 0.85, 0.35], 30, 3.5, 0.7); toast(`Кассета ${G.coins.size} / ${COINS.length}`, 1.3); save();
  }
  // finish
  if (!G.finished && body.grounded && Math.hypot(P.x - FIN.p.x, P.z - FIN.p.z) < 1.6 && Math.abs(P.y - FIN.p.y) < 0.5) finish();
  // footsteps
  if (body.grounded) {
    const hs = Math.hypot(body.vel.x, body.vel.z); G.stepDist += hs * dt;
    const stride = hs > 4 ? 1.55 : 0.8;
    if (G.stepDist > stride) { G.stepDist = 0; audio.step(body.ground?.surface, hs > 4 ? 0.9 : 0.5); if (hs > 5 && Math.random() < 0.5) fx.puff(P); }
  }
}

// visual-only per frame updates
function visuals(dt, t) {
  for (const u of course.update) u(dt, t, G); for (const u of backdrop.update) u(dt, t);
  for (const [b, v] of G.bounces) { const n = v - dt; if (n <= 0) G.bounces.delete(b); else G.bounces.set(b, n); }
  G.steamNear = 0;
  for (const v of course.vents) {
    const d = body.pos.distanceTo(v.p);
    if (v.box.blowing) { for (let i = 0; i < 3; i++) fx.steam(v.p); G.steamNear = Math.max(G.steamNear, Math.max(0, 1 - d / 14)); }
    else if (v.phase > CONFIG.steamPeriod - 0.6) { if (Math.random() < 0.5) fx.wisp(v.p); } else if (Math.random() < 0.15) fx.wisp(v.p);
  }
  if (Math.random() < dt * 3) for (const s of backdrop.smokeSrc) fx.smoke(s);
  for (const c of COINS) if (!c.got) { c.m.rotation.y = t * 2 + c.i; c.m.position.y = c.p.y + Math.sin(t * 2.5 + c.i) * 0.08; }
  CPS.forEach(c => { c.ring.rotation.z += dt * 0.8; });
  const pa = FIN.flag.geometry.attributes.position;
  for (let i = 0; i < pa.count; i++) { const x = pa.getX(i) + 0.8; pa.setZ(i, Math.sin(x * 4 - t * 6) * 0.1 * x); } pa.needsUpdate = true;
  // blob shadow
  const g = world.groundBelow(body.pos.x, body.pos.z, body.pos.y + 0.05, 0);
  if (g) { const hgt = body.pos.y - g.y; blob.visible = true; blob.position.set(body.pos.x, g.y + 0.02, body.pos.z); const s = 0.9 + Math.min(1.2, hgt * 0.12); blob.scale.set(s, 1, s); blob.material.opacity = Math.max(0.15, 0.55 - hgt * 0.04); } else blob.visible = false;
  fx.update(dt);
}

function hudUpdate(dt) {
  $('time').textContent = fmt(G.time);
  $('falls').textContent = `Падений: ${G.falls}`;
  $('coins').textContent = `Кассеты: ${G.coins.size} / ${COINS.length}`;
  if (G.toastT > 0 && (G.toastT -= dt) <= 0) $('toast').style.opacity = 0;
  if (G.titleT > 0 && (G.titleT -= dt) <= 0) $('title').style.opacity = 0;
  if (G.fadeT > 0 && (G.fadeT -= dt) <= 0) { const f = G.afterFade; G.afterFade = null; if (f) f(); $('fade').style.opacity = 0; }
}

// progress of the day: afternoon at the yard → sunset on the roofs
function progressK() { return THREE.MathUtils.clamp((-body.pos.z - 5) / 180, 0, 1); }

function update(dt) {
  const t = performance.now() / 1000;
  if (G.state === 'play' || G.state === 'end') {
    if (G.state === 'play' && !G.finished) G.time += dt;
    let rest = dt; while (rest > 1e-6) { const h = Math.min(CONFIG.subStep, rest); simStep(h); rest -= h; }
    if (G.state === 'play') gameLogic(dt);
  } else if (G.state === 'menu') { let rest = dt; while (rest > 1e-6) { const h = Math.min(CONFIG.subStep, rest); simStep(h); rest -= h; } }
  hero.update(dt, body);
  visuals(dt, t);
  // camera
  if (G.state === 'menu') {
    camera.position.set(body.pos.x + 1.15 + Math.sin(t * 0.15) * 0.5, body.pos.y + 1.3, body.pos.z - 3.4);
    camera.lookAt(body.pos.x + 1.15, body.pos.y + 1.05, body.pos.z);
  } else if (G.state === 'end') {
    G.celebrateT += dt; cam.yaw += dt * 0.35; cam.pitch += (0.2 - cam.pitch) * dt; cam.update(dt, body.pos);
    if ((G.fireT -= dt) <= 0) { G.fireT = 0.5 + Math.random() * 0.6; fx.firework(body.pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 30, 12 + Math.random() * 10, -10 - Math.random() * 20))); audio.firework(); }
    if (body.grounded && G.celebrateT > 0.8 && Math.random() < dt * 1.2) body.pressJump(), setTimeout(() => body.releaseJump(), 120);
  } else {
    const d = cam.update(dt, body.pos);
    hero.root.visible = d > 0.6;
  }
  const k = progressK(); G.k += (k - G.k) * Math.min(1, dt * 0.5);
  updateSky(G.k);
  sun.position.copy(body.pos).addScaledVector(sunDir, 80); sun.target.position.copy(body.pos);
  sky.position.copy(camera.position);
  audio.setAmbient(body.pos.y, G.steamNear); audio.tick(G.state === 'play' || G.state === 'end' || G.state === 'pause');
  hudUpdate(dt);
  // adaptive quality: if the first seconds of play are slow, switch to the fast mode
  if (G.state === 'play' && !G.fpsChecked && !TEST) { G.fpsAcc += dt; G.fpsN++; if (G.fpsAcc > 6) { G.fpsChecked = true; const fps = G.fpsN / G.fpsAcc; if (fps < 40 && quality === 'high') { setQuality('low'); toast('Графика переключена на «быструю» для плавности', 3); } } }
}

function render() {
  if (quality === 'high' && composer) { grade.uniforms.uTime.value = performance.now() % 1000; composer.render(); }
  else renderer.render(scene, camera);
}

// ───────────────────────── loop ─────────────────────────
let last = performance.now();
function frame(now) {
  const dt = Math.min((now - last) / 1000, CONFIG.maxDt); last = now;
  update(dt); render();
  requestAnimationFrame(frame);
}
$('loading').style.display = 'none';
showMenu();
updateSky(0);
if (!TEST) requestAnimationFrame((n) => { last = n; frame(n); });

// ───────────────────────── test hooks (?test=1) ─────────────────────────
window.__game = {
  CONFIG, G, body, world, cam, keys, course, CPS, COINS, FIN, hero, loadSeconds, LEVEL,
  start: () => newGame(false),
  setCP: (i) => { G.cp = i; respawn(); setZone(CPS[i].zone, false); },
  stepN: (n, dt = 1 / 60) => { for (let i = 0; i < n; i++) update(dt); },
  render: () => { render(); },
  renderStats: () => { renderer.info.autoReset = false; renderer.info.reset(); render(); const r = { ...renderer.info.render }; renderer.info.autoReset = true; return r; },
  info: () => ({ renderer: renderer.info.render, mem: renderer.info.memory, programs: renderer.info.programs?.length }),
  setQuality, showMenu, update, progressK,
};
window.__ready = true;
