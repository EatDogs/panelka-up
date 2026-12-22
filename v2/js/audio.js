// Procedural Web Audio: footsteps, jumps, landings, pickups, steam, wind and a small
// post-Soviet synth-pop loop (Am–F–C–G, drum machine, bass, arpeggio). No audio files.
import { CONFIG } from './config.js';

export class Audio {
  constructor() { this.ctx = null; this.musicOn = true; this.intensity = 0; }
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const c = this.ctx = new AC();
    this.master = c.createGain(); this.master.gain.value = CONFIG.volMaster;
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 4;
    this.master.connect(comp).connect(c.destination);
    this.sfx = c.createGain(); this.sfx.gain.value = CONFIG.volSfx; this.sfx.connect(this.master);
    this.music = c.createGain(); this.music.gain.value = this.musicOn ? CONFIG.volMusic : 0; this.music.connect(this.master);
    // noise buffer
    const len = c.sampleRate * 2, b = c.createBuffer(1, len, c.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noise = b;
    // simple echo for the music
    this.delay = c.createDelay(1); this.delay.delayTime.value = 0.45; const fb = c.createGain(); fb.gain.value = 0.28; const wet = c.createGain(); wet.gain.value = 0.25;
    this.delay.connect(fb).connect(this.delay); this.delay.connect(wet).connect(this.music);
    // wind
    const w = c.createBufferSource(); w.buffer = b; w.loop = true; const wf = c.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = 500; wf.Q.value = 0.6;
    this.windG = c.createGain(); this.windG.gain.value = 0; w.connect(wf).connect(this.windG).connect(this.sfx); w.start(); this.windF = wf;
    // steam hiss
    const s = c.createBufferSource(); s.buffer = b; s.loop = true; const sf = c.createBiquadFilter(); sf.type = 'highpass'; sf.frequency.value = 2500;
    this.steamG = c.createGain(); this.steamG.gain.value = 0; s.connect(sf).connect(this.steamG).connect(this.sfx); s.start();
    this.step16 = 0; this.nextT = c.currentTime + 0.1;
  }
  get t() { return this.ctx.currentTime; }
  env(g, t, a, peak, dcy) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + dcy); }
  noiseHit(t, { f = 1000, q = 1, type = 'bandpass', peak = 0.4, a = 0.002, d = 0.1, dest } = {}) {
    const c = this.ctx, s = c.createBufferSource(); s.buffer = this.noise; s.playbackRate.value = 0.8 + Math.random() * 0.4;
    const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const g = c.createGain();
    s.connect(fl).connect(g).connect(dest || this.sfx); this.env(g, t, a, peak, d); s.start(t, Math.random()); s.stop(t + a + d + 0.05);
  }
  tone(t, { f = 440, f2, type = 'sine', peak = 0.3, a = 0.005, d = 0.2, dest, detune = 0 } = {}) {
    const c = this.ctx, o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + a + d); o.detune.value = detune;
    const g = c.createGain(); o.connect(g).connect(dest || this.sfx); this.env(g, t, a, peak, d); o.start(t); o.stop(t + a + d + 0.05); return o;
  }
  // ── sfx ──
  step(surface = 'concrete', loud = 1) {
    if (!this.ctx) return; const t = this.t;
    const S = { concrete: [1400, 0.16], metal: [2600, 0.12], wood: [700, 0.2], roof: [900, 0.16], grass: [2200, 0.08], soft: [400, 0.12] }[surface] || [1200, 0.15];
    this.noiseHit(t, { f: S[0] * (0.85 + Math.random() * 0.3), q: 1.2, peak: S[1] * loud, d: 0.07 });
    if (surface === 'metal') this.tone(t, { f: 380 + Math.random() * 120, type: 'triangle', peak: 0.04 * loud, d: 0.12 });
    if (surface === 'wood') this.tone(t, { f: 160, type: 'sine', peak: 0.08 * loud, d: 0.06 });
  }
  jump() { if (!this.ctx) return; const t = this.t; this.noiseHit(t, { f: 900, f2: 0, q: 0.7, peak: 0.12, d: 0.12 }); this.tone(t, { f: 210, f2: 330, type: 'triangle', peak: 0.06, d: 0.1 }); }
  land(speed, surface) {
    if (!this.ctx) return; const t = this.t, k = Math.min(1, speed / 20);
    this.tone(t, { f: 120, f2: 45, peak: 0.25 + k * 0.4, d: 0.18 + k * 0.1 });
    this.noiseHit(t, { f: 600, q: 0.8, peak: 0.15 + k * 0.25, d: 0.12 }); this.step(surface, 1.2);
  }
  bounce() { if (!this.ctx) return; const t = this.t; this.tone(t, { f: 140, f2: 520, type: 'sine', peak: 0.35, d: 0.35 }); this.tone(t + 0.02, { f: 280, f2: 900, type: 'triangle', peak: 0.08, d: 0.3 }); }
  steamBlast() { if (!this.ctx) return; this.noiseHit(this.t, { f: 3000, type: 'highpass', peak: 0.35, a: 0.01, d: 0.7 }); }
  coin() { if (!this.ctx) return; const t = this.t; [988, 1319, 1976].forEach((f, i) => this.tone(t + i * 0.06, { f, type: 'square', peak: 0.06, d: 0.18 })); }
  checkpoint() { if (!this.ctx) return; const t = this.t; [523, 659, 784, 1047].forEach((f, i) => { this.tone(t + i * 0.09, { f, type: 'triangle', peak: 0.16, d: 0.5 }); this.tone(t + i * 0.09, { f: f * 2, type: 'sine', peak: 0.05, d: 0.4 }); }); }
  crack() { if (!this.ctx) return; const t = this.t; for (let i = 0; i < 4; i++) this.noiseHit(t + i * 0.05, { f: 500 + Math.random() * 600, q: 3, peak: 0.2, d: 0.05 }); }
  fall() { if (!this.ctx) return; this.tone(this.t, { f: 600, f2: 90, type: 'sawtooth', peak: 0.08, d: 0.7 }); }
  finish() { if (!this.ctx) return; const t = this.t; [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => this.tone(t + i * 0.12, { f, type: 'square', peak: 0.08, d: 0.35 })); }
  firework() { if (!this.ctx) return; const t = this.t; this.noiseHit(t, { f: 300, q: 0.5, type: 'lowpass', peak: 0.5, d: 0.6 }); for (let i = 0; i < 8; i++) this.noiseHit(t + 0.2 + Math.random() * 0.6, { f: 4000, q: 1, peak: 0.06, d: 0.04 }); }
  setAmbient(height, steamNear) {
    if (!this.ctx) return; const t = this.t;
    this.windG.gain.setTargetAtTime(Math.min(0.22, 0.02 + height / 45 * 0.2), t, 0.5); this.windF.frequency.setTargetAtTime(350 + height * 8 + Math.sin(t * 0.3) * 120, t, 0.8);
    this.steamG.gain.setTargetAtTime(steamNear * 0.12, t, 0.08);
  }
  toggleMusic() { this.musicOn = !this.musicOn; if (this.music) this.music.gain.setTargetAtTime(this.musicOn ? CONFIG.volMusic : 0, this.t, 0.2); return this.musicOn; }
  // ── music sequencer (called every frame; schedules ahead) ──
  tick(playing) {
    if (!this.ctx || !playing) return;
    const bpm = 104, s16 = 60 / bpm / 4, c = this.ctx;
    while (this.nextT < c.currentTime + 0.15) { this.playStep(this.step16, this.nextT, s16); this.step16 = (this.step16 + 1) % 256; this.nextT += s16; }
  }
  playStep(i, t, s16) {
    const M = this.music, bar = Math.floor(i / 16) % 4, st = i % 16, lvl = this.intensity;
    const chords = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]]; // Am F C G
    const hz = (n) => 440 * Math.pow(2, (n - 69) / 12), ch = chords[bar];
    // drums
    if (st % 4 === 0) this.tone(t, { f: 110, f2: 40, peak: 0.5, d: 0.22, dest: M });
    if (st === 4 || st === 12) { this.noiseHit(t, { f: 1800, q: 0.7, peak: 0.22, d: 0.13, dest: M }); this.tone(t, { f: 190, f2: 140, type: 'triangle', peak: 0.08, d: 0.08, dest: M }); }
    if (lvl >= 1 && st % 2 === 0) this.noiseHit(t, { f: 8000, type: 'highpass', peak: st % 4 === 2 ? 0.07 : 0.035, d: 0.035, dest: M });
    // bass: root eighths
    if (st % 2 === 0) { const n = ch[0] - 24 + (st % 8 === 6 ? 12 : 0); this.synth(t, hz(n), s16 * 1.7, 0.16, 'sawtooth', 500, M); }
    // pad on bar start
    if (st === 0) for (const n of ch) this.synth(t, hz(n), s16 * 15, 0.035, 'sawtooth', 1200, M, 0.25, 7);
    // arpeggio (from zone 2 on)
    if (lvl >= 2 && st % 2 === 1) { const n = ch[(st >> 1) % 3] + 12 + ((st >> 3) % 2) * 12; this.synth(t, hz(n), s16 * 0.9, 0.045, 'square', 2400, this.delay); this.synth(t, hz(n), s16 * 0.9, 0.035, 'square', 2400, M); }
    // lead hook (from zone 4 on)
    if (lvl >= 4) { const mel = [76, -1, 74, 72, -1, 71, 72, -1, 69, -1, -1, 72, 71, -1, 67, -1]; const n = mel[st]; if (n > 0 && bar % 2 === 0) this.synth(t, hz(n), s16 * 1.8, 0.05, 'triangle', 3000, this.delay, 0.01, -5); }
  }
  synth(t, f, dur, peak, type, cut, dest, att = 0.005, det = 0) {
    const c = this.ctx, o = c.createOscillator(), o2 = c.createOscillator(); o.type = o2.type = type; o.frequency.value = o2.frequency.value = f; o.detune.value = det; o2.detune.value = -det - 6;
    const fl = c.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.setValueAtTime(cut, t); fl.frequency.exponentialRampToValueAtTime(Math.max(200, cut * 0.3), t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + att); g.gain.setValueAtTime(peak, t + Math.max(att, dur * 0.6)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(fl); o2.connect(fl); fl.connect(g).connect(dest); o.start(t); o2.start(t); o.stop(t + dur + 0.05); o2.stop(t + dur + 0.05);
  }
}
