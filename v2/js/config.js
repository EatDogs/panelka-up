// Every tunable number of the game lives here.
export const TEST = new URLSearchParams(location.search).has('test');

export const CONFIG = {
  // ── loop ──
  maxDt: 0.05,            // clamp of the frame delta, seconds
  subStep: 1 / 120,       // fixed physics sub-step, seconds

  // ── hero movement ──
  runSpeed: 6.0,          // m/s, default movement
  walkSpeed: 2.3,         // m/s, with Shift (precise steps)
  accelGround: 48,        // m/s² towards the wished velocity on the ground
  accelAir: 16,           // m/s² in the air (air control)
  turnSpeed: 14,          // rad/s-ish smoothing of the hero yaw
  jumpSpeed: 9.4,         // m/s initial vertical speed → apex ≈ 1.84 m
  gravityUp: 24,          // m/s² while rising
  gravityDown: 32,        // m/s² while falling (snappier landings)
  jumpCut: 0.55,          // vy multiplier when Space released early (variable jump height)
  maxFall: 30,            // terminal fall speed, m/s
  coyoteTime: 0.12,       // s after leaving an edge when a jump still works
  jumpBuffer: 0.15,       // s a jump press is remembered before landing
  radius: 0.3,            // collision cylinder radius, m
  height: 1.8,            // collision cylinder height, m
  stepUp: 0.36,           // max ledge climbed by walking, m
  ledgeAssist: 0.18,      // falling feet this far below a top still land on it, m
  snapDown: 0.3,          // ground snap when walking down small steps, m
  fallLimit: 9,           // falling this far below the last ground = fall → checkpoint
  killY: -12,             // absolute floor of the world

  // ── special platforms ──
  bounceSpeed: 15,        // mattress launch speed, m/s (apex ≈ 4.7 m)
  steamSpeed: 12.5,       // steam vent launch speed, m/s
  steamPeriod: 2.6,       // s, vent cycle
  steamOn: 1.1,           // s of the cycle the vent blows
  crumbleDelay: 0.75,     // s standing before a rotten plank breaks
  crumbleRespawn: 3.5,    // s until it is back

  // ── camera ──
  fov: 62,
  camDist: 5.6, camMin: 1.8, camMax: 12,
  camPitch: 0.32, camPitchMin: -0.75, camPitchMax: 1.35,
  camHeight: 1.45,        // look-at point above the feet
  mouseSens: 0.0024,
  zoomStep: 0.0045,
  camFollow: 16,          // horizontal follow sharpness
  camFollowY: 7,          // vertical follow sharpness (less bobbing on jumps)
  camPad: 0.28,           // keep this far in front of walls
  camOutSpeed: 4,         // m/s the camera slides back out after an occlusion

  // ── juice ──
  shakeLandMin: 11,       // landing speed (m/s) that starts the shake
  shakeLand: 0.22,        // shake amount per hard landing
  shakeDecay: 3.5,
  hardLand: 14,           // landing speed that plays the landing clip

  // ── render ──
  shadowMap: 2048,
  shadowExtent: 26,
  pixelRatioMax: 2,
  bloom: { strength: 0.32, radius: 0.55, threshold: 0.82 },
  exposure: 0.5,          // low because the physical sky is very bright; lights are scaled up instead
  sunIntensity: [5.2, 3.0],   // afternoon → sunset
  hemiIntensity: [2.0, 1.7],
  envIntensity: 0.5,
  fogNear: 70, fogFar: 420,
  // time of day goes from afternoon to sunset as the hero climbs
  sunStart: { elev: 34, azim: 205 },
  sunEnd: { elev: 2.5, azim: 248 },

  // ── audio ──
  volMaster: 0.8, volMusic: 0.32, volSfx: 0.75,

  storageKey: 'panelkaUp2',
};
