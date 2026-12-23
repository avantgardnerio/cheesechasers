'use strict';
/* Cheese Chasers — a tiny pixel-art downhill cheese-rolling race.
   Everything renders into a 320x180 buffer that CSS scales up with crisp pixels. */

const W = 320, H = 180;
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
ctx.imageSmoothingEnabled = false;

// ---------- Tuning ----------
const G = 0.25;              // gravity, px/frame²
const RUN_DRAG = 0.009;      // quadratic drag on runners
const CHEESE_DRAG = 0.0068;  // the cheese rolls a little freer than people run
const PUSH = 0.06;           // run-harder acceleration
const BRAKE = 0.12;          // dig-in-your-heels deceleration
const JUMP = 3.0;
const VMAX = 4.0;            // faster than this and you pitch forward
const VMIN = 1.5;            // slower than this on a steep bit and you topple back
const CHEESE_R = 4;

const HILL_START = 180;
const HILL_END = 12000;
const FINISH_X = 12450;
const WALL_X = 13350;        // hay bales at the very bottom
const WORLD_LEN = 13600;

const CHANT = ['ONE TO BE READY', 'TWO TO BE STEADY', 'THREE TO PREPARE', 'FOUR TO BE OFF!'];
const CHANT_STEP = 50;

// ---------- Helpers ----------
function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function hash(x) {
  x = Math.imul(x ^ 0x9e3779b9, 0x85ebca6b); x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35); x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const pick = (rnd, arr) => arr[(rnd() * arr.length) | 0];

// ---------- 3x5 pixel font ----------
const FONT = {
  A: '010101111101101', B: '110101110101110', C: '011100100100011', D: '110101101101110',
  E: '111100110100111', F: '111100110100100', G: '011100101101011', H: '101101111101101',
  I: '111010010010111', J: '001001001101010', K: '101101110101101', L: '100100100100111',
  M: '101111111101101', N: '110101101101101', O: '010101101101010', P: '110101110100100',
  Q: '010101101110011', R: '110101110101101', S: '011100010001110', T: '111010010010010',
  U: '101101101101111', V: '101101101101010', W: '101101111111101', X: '101101010101101',
  Y: '101101010010010', Z: '111001010100111',
  0: '111101101101111', 1: '010110010010111', 2: '110001010100111', 3: '110001010001110',
  4: '101101111001001', 5: '111100110001110', 6: '011100111101111', 7: '111001010010010',
  8: '111101111101111', 9: '111101111001110',
  '!': '010010010000010', '.': '000000000000010', ',': '000000000010100', ':': '000010000010000',
  '-': '000000111000000', '?': '110001010000010', "'": '010010000000000', '/': '001001010100100',
  '+': '000010111010000', '=': '000111000111000', '<': '001010100010001', '>': '100010001010100', ' ': '000000000000000',
};
function drawGlyphs(str, x, y, col, s) {
  ctx.fillStyle = col;
  for (let i = 0; i < str.length; i++) {
    const g = FONT[str[i]];
    if (!g) continue;
    for (let p = 0; p < 15; p++) {
      if (g.charCodeAt(p) === 49) ctx.fillRect(x + i * 4 * s + (p % 3) * s, y + ((p / 3) | 0) * s, s, s);
    }
  }
}
function drawText(str, x, y, col = '#fff', s = 1, align = 'left', shadow = '#000') {
  str = String(str).toUpperCase();
  const w = str.length * 4 * s - s;
  if (align === 'center') x -= Math.floor(w / 2);
  else if (align === 'right') x -= w;
  if (shadow) drawGlyphs(str, x + s, y + s, shadow, s);
  drawGlyphs(str, x, y, col, s);
}

// ---------- Sprites ----------
// h hair, s skin, S shirt, p pants, b shoes
const RUN_FRAMES = [
  ['...hh...',
   '..hhhh..',
   '..hsss..',
   '...ss...',
   '..SSSS..',
   '.sSSSS..',
   '.s.SSSs.',
   '...pp...',
   '..p..p..',
   '.p....p.',
   '.b.....b',
   '........'],
  ['...hh...',
   '..hhhh..',
   '..hsss..',
   '...ss...',
   '..SSSS..',
   '..SSSSs.',
   '..sSSS..',
   '...pp...',
   '...pp...',
   '...p.p..',
   '...b.b..',
   '........'],
  ['...hh...',
   '..hhhh..',
   '..hsss..',
   '...ss...',
   '..SSSS..',
   '..SSSSs.',
   '.sSSS.s.',
   '...pp...',
   '...p.p..',
   '..p..p..',
   '..b...b.',
   '........'],
];
const BALL = [
  '..hhh...',
  '.hsssS..',
  'hsSSSSS.',
  'hSSSSSSs',
  '.SSppSSs',
  '.ppppppb',
  '..pppbb.',
  '...bb...',
];
const TROPHY = [
  'yyyyyyyyy',
  'y.ywyyy.y',
  'y.ywyyy.y',
  '.yyyyyyy.',
  '..yyyyy..',
  '...yyy...',
  '....y....',
  '...yyy...',
  '..bbbbb..',
  '..bbbbb..',
];

function makeSprite(rows, pal) {
  const c = document.createElement('canvas');
  c.width = rows[0].length; c.height = rows.length;
  const g = c.getContext('2d');
  rows.forEach((row, y) => [...row].forEach((ch, x) => {
    if (pal[ch]) { g.fillStyle = pal[ch]; g.fillRect(x, y, 1, 1); }
  }));
  return c;
}
const trophySprite = makeSprite(TROPHY, { y: '#ffcc22', w: '#fff6b0', b: '#7a4a22' });

// The cheese is drawn per-pixel so it stays crisp while rolling and being eaten.
const CHEESE_D = CHEESE_R * 2 + 1;
const cheeseCan = document.createElement('canvas');
cheeseCan.width = cheeseCan.height = CHEESE_D;
const cheeseCtx = cheeseCan.getContext('2d');
const cheeseImg = cheeseCtx.createImageData(CHEESE_D, CHEESE_D);
const CHEESE_HOLES = [[2.2, 0.4], [2.4, 2.6], [1.2, 4.4]];
function renderCheese(rot, bitten) {
  const d = cheeseImg.data;
  for (let y = 0; y < CHEESE_D; y++) {
    for (let x = 0; x < CHEESE_D; x++) {
      const i = (y * CHEESE_D + x) * 4;
      const dx = x - CHEESE_R, dy = y - CHEESE_R, dist = Math.hypot(dx, dy);
      d[i + 3] = 0;
      if (dist > CHEESE_R + 0.3) continue;
      const a = Math.atan2(dy, dx);
      if (bitten > 0 && ((a + Math.PI * 2.5) % (Math.PI * 2)) < bitten * Math.PI * 2) continue;
      let col = [255, 210, 63];
      if (dist > CHEESE_R - 0.9) col = [208, 138, 26];
      else {
        for (const [hr, ha] of CHEESE_HOLES) {
          const hx = Math.cos(ha + rot) * hr, hy = Math.sin(ha + rot) * hr;
          if (Math.hypot(dx - hx, dy - hy) < 0.75) col = [222, 160, 36];
        }
        if (dx + dy < -2.5 && dist > 1.5) col = [255, 240, 160];
      }
      d[i] = col[0]; d[i + 1] = col[1]; d[i + 2] = col[2]; d[i + 3] = 255;
    }
  }
  cheeseCtx.putImageData(cheeseImg, 0, 0);
  return cheeseCan;
}

// ---------- Terrain ----------
const ground = new Float32Array(WORLD_LEN + 1);
let spectators = [], crowd = [];
const SHIRTS = ['#e0332f', '#3a7bd5', '#f0c419', '#9b4fd1', '#2bb673', '#f08a24', '#ffffff', '#e85fa8', '#22c3d6'];
const HAIRS = ['#3b2a1a', '#d8b048', '#1a1a1a', '#8a3b1a', '#cccccc'];
const SKINS = ['#f2c19b', '#d9a066', '#8d5a3b', '#ffd9b8'];

function buildTerrain(seed) {
  const rnd = mulberry32(seed);
  const p1 = rnd() * 6.28, p2 = rnd() * 6.28;
  const base = x => clamp(0.48 + 0.14 * Math.sin(x / 700 + p1) + 0.08 * Math.sin(x / 260 + p2), 0.25, 0.8);
  let y = 0;
  for (let x = 0; x <= WORLD_LEN; x++) {
    let s = 0.03;
    if (x >= HILL_START && x < HILL_END) s = 0.03 + (base(x) - 0.03) * smooth((x - HILL_START) / 240);
    else if (x >= HILL_END) s = 0.03 + (base(x) - 0.03) * (1 - smooth((x - HILL_END) / 400));
    ground[x] = y;
    y += s;
  }
  // Procedural bumps (and the odd hollow) to launch runners and bounce the cheese.
  for (let c = 520; c < HILL_END - 250; c += 110 + rnd() * 300) {
    const big = rnd() < 0.2;
    let a = big ? 18 + rnd() * 12 : 5 + rnd() * 12;
    if (!big && rnd() < 0.2) a = -(4 + rnd() * 6);
    const w = 16 + rnd() * 26, reach = Math.ceil(w * 3);
    for (let x = Math.max(0, Math.floor(c - reach)); x <= Math.min(WORLD_LEN, c + reach); x++) {
      const u = (x - c) / w;
      ground[x] -= a * Math.exp(-u * u);
    }
  }
  spectators = [];
  for (let x = 300; x < HILL_END; x += 150 + rnd() * 350) {
    spectators.push({ x: x | 0, shirt: pick(rnd, SHIRTS), hair: pick(rnd, HAIRS), skin: pick(rnd, SKINS), phase: rnd() * 6 });
  }
  crowd = [];
  for (let row = 2; row >= 0; row--) {
    for (let x = FINISH_X + 50; x < WALL_X - 8; x += 4 + rnd() * 4) {
      crowd.push({ x: x | 0, row, shirt: pick(rnd, SHIRTS), hair: pick(rnd, HAIRS), skin: pick(rnd, SKINS), phase: rnd() * 6 });
    }
  }
}
function groundAt(x) {
  if (x <= 0) return ground[0];
  if (x >= WORLD_LEN) return ground[WORLD_LEN];
  const i = x | 0, f = x - i;
  return ground[i] * (1 - f) + ground[i + 1] * f;
}
function slopeAt(x) { return (groundAt(x + 1.5) - groundAt(x - 1.5)) / 3; }

// ---------- Physics ----------
// Shared by runners and the cheese: gravity, drag, optional push along the ground,
// and collision with the heightfield. Returns how hard we hit the ground.
function physStep(e, push, drag, rest) {
  e.vy += G;
  if (e.grounded && push) {
    const s = slopeAt(e.x), l = Math.hypot(1, s);
    e.vx += push / l; e.vy += push * s / l;
  }
  const sp = Math.hypot(e.vx, e.vy);
  e.vx -= drag * sp * e.vx; e.vy -= drag * sp * e.vy;
  e.x += e.vx; e.y += e.vy;
  if (e.x < 2) { e.x = 2; if (e.vx < 0) e.vx = 0; }
  if (e.x > WALL_X - 4) { e.x = WALL_X - 4; if (e.vx > 0) e.vx *= -0.3; }
  const floor = groundAt(e.x) - e.r;
  let impact = 0;
  if (e.y >= floor) {
    e.y = floor;
    const s = slopeAt(e.x), l = Math.hypot(1, s);
    const nx = s / l, ny = -1 / l;
    const vn = e.vx * nx + e.vy * ny;
    if (vn < 0) {
      impact = -vn;
      const k = impact > 1 ? 1 + rest : 1;
      e.vx -= k * vn * nx; e.vy -= k * vn * ny;
    }
  }
  e.grounded = e.y >= groundAt(e.x) - e.r - 1.5;
  return impact;
}
function alongSpeed(e) {
  const s = slopeAt(e.x);
  return (e.vx + e.vy * s) / Math.hypot(1, s);
}

// ---------- Particles ----------
let particles = [];
function puff(x, y, n, col, spread = 1, g = 0.08) {
  for (let i = 0; i < n; i++) {
    particles.push({
      x, y, vx: (Math.random() - 0.6) * spread * 1.5, vy: -Math.random() * spread * 1.5,
      life: 20 + Math.random() * 20, col: Array.isArray(col) ? pick(Math.random, col) : col, g,
    });
  }
}
function updateParticles() {
  for (const p of particles) { p.vy += p.g; p.x += p.vx; p.y += p.vy; p.life--; }
  particles = particles.filter(p => p.life > 0);
}

// ---------- Runners ----------
const PLAYER_DEF = { name: 'YOU', shirt: '#e0332f', hair: '#5a3a1a', pants: '#2d3550', skin: '#f2c19b' };
const RIVAL_DEFS = [
  { name: 'NIGEL', shirt: '#3a7bd5', hair: '#3b2a1a', pants: '#2d2d44', skin: '#ffd9b8', target: 3.8, caution: 0.55 },
  { name: 'BRENDA', shirt: '#9b4fd1', hair: '#d8b048', pants: '#3a2d2d', skin: '#f2c19b', target: 3.9, caution: 0.7 },
  { name: 'DAI', shirt: '#f08a24', hair: '#1a1a1a', pants: '#2d3a2d', skin: '#8d5a3b', target: 3.98, caution: 0.85 },
];

function makeRunner(def, x, isPlayer) {
  const pal = { h: def.hair, s: def.skin, S: def.shirt, p: def.pants, b: '#222' };
  return {
    name: def.name, isPlayer, x, y: groundAt(x), vx: 0, vy: 0, r: 0, grounded: true,
    lean: 0, state: 'ready', timer: 0, anim: 0, rot: 0, hasCheese: false, cooldown: 0,
    color: def.shirt,
    ai: isPlayer ? null : { ...def, target: def.target + (Math.random() - 0.5) * 0.1, phase: Math.random() * 6 },
    frames: RUN_FRAMES.map(f => makeSprite(f, pal)), ball: makeSprite(BALL, pal),
  };
}

function startTumble(r, dir) {
  r.state = dir > 0 ? 'tumbleF' : 'tumbleB';
  r.timer = dir > 0 ? 100 : 70;
  r.lean = 0;
  if (r.hasCheese) dropCheese(r);
  puff(r.x, r.y - 2, 10, ['#4f9b2c', '#93d957', '#7a5230'], 1.5);
  if (r.isPlayer) flash(dir > 0 ? 'FACEPLANT!' : 'BACKFLOP!', '#ff7b5c');
}

function updateRunner(r, input) {
  if (r.state === 'ready') return;
  r.cooldown = Math.max(0, r.cooldown - 1);
  const finished = r.x > FINISH_X;
  let push = 0, braking = false;

  if (r.state === 'run' && !finished) {
    if (input.run) push = PUSH * input.run;
    if (input.brake) { braking = input.brake; if (alongSpeed(r) > 0.2) push = -BRAKE * input.brake; }
    if (input.jump && r.grounded) {
      const s = slopeAt(r.x), l = Math.hypot(1, s);
      r.vx += s / l * JUMP; r.vy -= JUMP / l;
      r.grounded = false;
      puff(r.x, r.y, 4, '#93d957');
    }
  }

  const tumbling = r.state !== 'run';
  const impact = physStep(r, push, RUN_DRAG, tumbling ? 0.3 : 0);
  const v = alongSpeed(r);

  if (finished && r.grounded) { r.vx *= 0.96; r.vy *= 0.96; }

  if (r.state === 'run') {
    r.anim += Math.max(0.05, Math.abs(v)) * 0.08;
    if (!finished) {
      if (r.grounded) {
        let calm = true;
        if (v > VMAX) { r.lean += (v - VMAX) * 0.05; calm = false; }
        if (v < VMIN && slopeAt(r.x) > 0.2) { r.lean -= (VMIN - v) * 0.01; calm = false; }
        if (braking) { r.lean -= 0.012 * braking * Math.max(0.15, 1 - v / VMAX); calm = false; }
        if (impact > 3.2) r.lean += (impact - 3.2) * 0.3;
        if (calm) r.lean *= 0.96;
        if (v > 2.5 && Math.random() < 0.25) puff(r.x - 2, r.y, 1, '#b59a6a', 0.6, 0.05);
      } else {
        r.lean *= 0.99;
      }
      if (r.lean > 1) startTumble(r, 1);
      else if (r.lean < -1) startTumble(r, -1);
    }
  } else {
    r.timer--;
    if (r.state === 'tumbleF') {
      r.rot += Math.max(v, 1) * 0.12;
      if (r.grounded && Math.random() < 0.05) r.vy -= 1.5;
      if (r.grounded && Math.random() < 0.3) puff(r.x, r.y, 1, ['#4f9b2c', '#7a5230'], 1);
    } else {
      r.rot -= 0.06 * Math.max(0, r.timer - 30) / 40;
      if (r.grounded) { r.vx *= 0.94; r.vy *= 0.94; }
    }
    if (r.timer <= 0 && r.grounded) {
      if (r.state === 'tumbleF') { r.vx *= 0.6; r.vy *= 0.6; }
      r.state = 'run'; r.rot = 0; r.lean = 0;
    }
  }
}

function aiInput(r) {
  const inp = { run: false, brake: false, jump: false };
  if (r.state !== 'run') return inp;
  const ai = r.ai, v = alongSpeed(r);
  if (!cheese.carrier && cheese.x < r.x - 12) { inp.brake = v > 2.2; return inp; } // overshot the cheese
  if (r.lean > ai.caution) return inp;                                               // ease off
  if (r.lean < -ai.caution * 0.6) { inp.run = v < VMAX; return inp; }
  const target = ai.target + 0.08 * Math.sin(frameCount * 0.01 + ai.phase);
  if (v < target) inp.run = true;
  else if (v > target + 0.4) inp.brake = true;
  return inp;
}

// ---------- Cheese ----------
let cheese;
function dropCheese(r) {
  r.hasCheese = false; r.cooldown = 60;
  cheese.carrier = null;
  cheese.x = r.x + 4; cheese.y = r.y - 12;
  cheese.vx = r.vx + 0.5; cheese.vy = r.vy - 2;
  if (r.isPlayer) flash('DROPPED IT!', '#ff7b5c');
}
function updateCheese() {
  const c = cheese;
  if (c.carrier) {
    c.x = c.carrier.x + 4; c.y = c.carrier.y - 8;
    c.vx = c.carrier.vx; c.vy = c.carrier.vy;
    return;
  }
  if (!c.released) return;
  const impact = physStep(c, 0, CHEESE_DRAG, 0.45);
  if (impact > 1.5) puff(c.x, c.y + c.r, 3, '#c9b27a');
  if (c.grounded) c.spin = alongSpeed(c) / c.r;
  c.rot += c.spin;
}
function tryCatch(r) {
  if (cheese.carrier || !cheese.released || r.state !== 'run' || r.cooldown > 0) return false;
  if (Math.abs(r.x - cheese.x) > 7 || Math.abs(r.y - 6 - cheese.y) > 10) return false;
  cheese.carrier = r; r.hasCheese = true;
  puff(cheese.x, cheese.y, 12, ['#ffd23f', '#fff0a0'], 1.2);
  return true;
}

// ---------- Game state ----------
let state = 'title';       // title | countdown | race | won | lost
let frameCount = 0, countdownT = 0, raceFrames = 0, endTimer = 0, eat = 0;
let runners = [], player;
let msg = { title: '', sub: '' };
let flashMsg = null;
const cam = { x: 0, y: 0 };

function flash(text, col = '#fff') { flashMsg = { text, col, t: 90 }; }

function reset() {
  buildTerrain((Math.random() * 1e9) | 0);
  player = makeRunner(PLAYER_DEF, 125, true);
  runners = [makeRunner(RIVAL_DEFS[0], 65), makeRunner(RIVAL_DEFS[1], 85), makeRunner(RIVAL_DEFS[2], 105), player];
  cheese = { x: 170, y: groundAt(170) - CHEESE_R, vx: 0, vy: 0, r: CHEESE_R, rot: 0, spin: 0, carrier: null, released: false, grounded: true };
  particles = [];
  countdownT = 0; raceFrames = 0; endTimer = 0; eat = 0; flashMsg = null;
  cam.x = player.x - 120; cam.y = player.y - 80;
}

function endGame(won, title, sub) {
  state = won ? 'won' : 'lost';
  msg = { title, sub };
  endTimer = 0;
}

// ---------- Input ----------
const keys = {};
let jumpQueued = false, startQueued = false;
const touch = { run: false, brake: false };
const GAME_KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space', 'KeyA', 'KeyD', 'KeyW', 'Enter'];
addEventListener('keydown', e => {
  if (GAME_KEYS.includes(e.code)) e.preventDefault();
  if (!keys[e.code]) {
    if (['Space', 'ArrowUp', 'KeyW'].includes(e.code)) jumpQueued = true;
    if (['Enter', 'Space'].includes(e.code)) startQueued = true;
  }
  keys[e.code] = true;
});
addEventListener('keyup', e => { keys[e.code] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });

// Tilt: hold the phone landscape and roll it right to run, left to dig in.
// The gravity vector comes from beta/gamma so it's the same on iOS and Android
// and stays continuous however upright the phone is held.
const IS_TOUCH = 'ontouchstart' in window;
const TILT_DEAD = 0.12, TILT_FULL = 0.45;   // sin of roughly 7° and 27°
const tilt = { active: false, x: 0, asked: false };
addEventListener('deviceorientation', e => {
  if (e.beta == null || e.gamma == null) return;
  const b = e.beta * Math.PI / 180, g = e.gamma * Math.PI / 180;
  const ux = -Math.cos(b) * Math.sin(g), uy = Math.sin(b);   // "up" in device coords
  const a = ((screen.orientation ? screen.orientation.angle : window.orientation) || 0) * Math.PI / 180;
  tilt.x = -(ux * Math.cos(a) - uy * Math.sin(a));            // + when the screen's right edge dips
  tilt.active = true;
});
function tiltAmount(sign) {
  return tilt.active ? clamp((tilt.x * sign - TILT_DEAD) / (TILT_FULL - TILT_DEAD), 0, 1) : 0;
}
// iOS only hands out orientation after a user gesture; also grab fullscreen + landscape where allowed.
function onFirstGesture() {
  if (tilt.asked) return;
  tilt.asked = true;
  if (typeof DeviceOrientationEvent !== 'undefined' && DeviceOrientationEvent.requestPermission) {
    DeviceOrientationEvent.requestPermission().catch(() => {});
  }
  const el = document.documentElement;
  if (el.requestFullscreen) {
    el.requestFullscreen().then(() => screen.orientation && screen.orientation.lock('landscape')).catch(() => {});
  }
}

// Touch: with tilt, tap anywhere to jump. Without it, left third brakes, right third runs, middle jumps.
function readTouches(e) {
  e.preventDefault();
  const rect = canvas.getBoundingClientRect();
  touch.run = touch.brake = false;
  if (tilt.active) return;
  for (const t of e.touches) {
    const f = (t.clientX - rect.left) / rect.width;
    if (f < 1 / 3) touch.brake = true;
    else if (f > 2 / 3) touch.run = true;
  }
}
canvas.addEventListener('touchstart', e => {
  const rect = canvas.getBoundingClientRect();
  for (const t of e.changedTouches) {
    const f = (t.clientX - rect.left) / rect.width;
    if (tilt.active || (f >= 1 / 3 && f <= 2 / 3)) jumpQueued = true;
  }
  startQueued = true;
  readTouches(e);
}, { passive: false });
canvas.addEventListener('touchmove', readTouches, { passive: false });
canvas.addEventListener('touchend', e => { onFirstGesture(); readTouches(e); }, { passive: false });
canvas.addEventListener('touchcancel', readTouches, { passive: false });
canvas.addEventListener('mousedown', () => { startQueued = true; });

// run/brake are 0..1 so tilt can be analog; keys and touch zones are all-or-nothing.
function playerInput() {
  return {
    run: Math.max(+!!(keys.ArrowRight || keys.KeyD || touch.run), tiltAmount(1)),
    brake: Math.max(+!!(keys.ArrowLeft || keys.KeyA || touch.brake), tiltAmount(-1)),
    jump: jumpQueued,
  };
}
const NO_INPUT = { run: false, brake: false, jump: false };

// ---------- Update ----------
function update() {
  frameCount++;

  if (state === 'title') {
    if (startQueued) { reset(); state = 'countdown'; }
  } else if (state === 'countdown') {
    countdownT++;
    if (countdownT === CHANT_STEP * 2) { cheese.released = true; cheese.vx = 2.5; } // cheese gets a head start
    if (countdownT === CHANT_STEP * 3) {
      for (const r of runners) r.state = 'run';
      state = 'race';
    }
  } else if (state === 'won' || state === 'lost') {
    endTimer++;
    if (startQueued && endTimer > 60) { reset(); state = 'countdown'; }
  }

  if (state === 'race') raceFrames++;

  const pin = (state === 'race' || state === 'lost') ? playerInput() : NO_INPUT;
  for (const r of runners) updateRunner(r, r.isPlayer ? pin : aiInput(r));
  updateCheese();

  if (state === 'race') {
    for (const r of [...runners].sort(() => Math.random() - 0.5)) {
      if (!tryCatch(r)) continue;
      if (r.isPlayer) flash('GOT THE CHEESE!', '#ffd23f');
      else endGame(false, `${r.name} GOT THE CHEESE!`, 'YOU LOSE');
      break;
    }
  }
  if (state === 'race') {
    if (player.x > FINISH_X) {
      if (player.hasCheese) { endGame(true, 'CHEESE CHAMPION!', ''); flash('NOM NOM NOM', '#ffd23f'); }
      else endGame(false, 'NO CHEESE, NO GLORY', 'YOU LOSE');
    } else if (!cheese.carrier && cheese.x > FINISH_X) {
      endGame(false, 'THE CHEESE GOT AWAY!', 'YOU LOSE');
    }
  }

  if (state === 'won') {
    if (Math.hypot(player.vx, player.vy) < 0.35 || endTimer > 150) {
      if (eat < 1) {
        eat = Math.min(1, eat + 1 / 150);
        if (frameCount % 6 === 0) puff(player.x + 4, player.y - 9, 2, ['#ffd23f', '#d08a1a'], 0.6);
      } else if (frameCount % 2 === 0) {
        particles.push({
          x: cam.x + Math.random() * W, y: cam.y - 4, vx: (Math.random() - 0.5) * 0.6, vy: Math.random(),
          life: 200, col: pick(Math.random, SHIRTS), g: 0.01,
        });
      }
    }
  }

  if (flashMsg && --flashMsg.t <= 0) flashMsg = null;
  updateParticles();
  updateCamera();
  jumpQueued = startQueued = false;
}

function updateCamera() {
  const tx = player.x - 120 + player.vx * 12;
  const ty = player.y - 80 + player.vy * 8;
  cam.x += (tx - cam.x) * 0.1;
  cam.y += (ty - cam.y) * 0.1;
}

// ---------- Drawing ----------
let camX = 0, camY = 0;
const CLOUDS = Array.from({ length: 7 }, (_, i) => ({ x: i * 61 + (i * 37) % 23, y: 10 + (i * 29) % 40, w: 14 + (i * 13) % 18 }));

function drawPerson(x, y, p, cheer) {
  const hop = cheer ? Math.round(Math.max(0, Math.sin(frameCount * 0.25 + p.phase)) * 3) : 0;
  y -= hop;
  const armsUp = cheer ? hop > 0 : Math.sin(frameCount * 0.15 + p.phase) > 0.6;
  ctx.fillStyle = '#2a2a3a'; ctx.fillRect(x - 1, y - 3, 1, 3); ctx.fillRect(x + 1, y - 3, 1, 3);
  ctx.fillStyle = p.shirt; ctx.fillRect(x - 1, y - 7, 3, 4);
  ctx.fillStyle = p.skin; ctx.fillRect(x - 1, y - 10, 3, 3);
  if (armsUp) { ctx.fillRect(x - 2, y - 10, 1, 3); ctx.fillRect(x + 2, y - 10, 1, 3); }
  else { ctx.fillRect(x - 2, y - 7, 1, 3); ctx.fillRect(x + 2, y - 7, 1, 3); }
  ctx.fillStyle = p.hair; ctx.fillRect(x - 1, y - 10, 3, 1);
}

function drawBackground() {
  const SKY = ['#4fb8ea', '#62c2ee', '#78ccf0', '#8fd6f2', '#a8def0', '#c2e8ee'];
  SKY.forEach((c, i) => { ctx.fillStyle = c; ctx.fillRect(0, i * 16, W, i === SKY.length - 1 ? H : 16); });
  // sun
  ctx.fillStyle = '#fff4b0';
  for (let dy = -9; dy <= 9; dy++) {
    const hw = Math.floor(Math.sqrt(81 - dy * dy));
    ctx.fillRect(268 - hw, 26 + dy, hw * 2 + 1, 1);
  }
  // clouds
  ctx.fillStyle = '#ffffff';
  for (const c of CLOUDS) {
    const span = W + 80;
    const x = ((c.x * 3 - camX * 0.05 - frameCount * 0.05) % span + span) % span - 40;
    ctx.fillRect(Math.round(x), c.y, c.w, 4);
    ctx.fillRect(Math.round(x) + 3, c.y - 3, c.w - 8, 3);
  }
  // far hills, then hedgerows and trees
  for (let sx = 0; sx < W; sx++) {
    const fx = sx + camX * 0.08;
    const fy = Math.round(100 + 10 * Math.sin(fx / 37) + 6 * Math.sin(fx / 13.3));
    ctx.fillStyle = '#86b8a4'; ctx.fillRect(sx, fy, 1, H - fy);
    const mx = sx + camX * 0.2;
    const tree = ((mx % 31) + 31) % 31, d = tree - 6;
    const bump = Math.abs(d) < 6 && hash(Math.floor(mx / 31)) < 0.6 ? Math.sqrt(36 - d * d) : 0;
    const my = Math.round(124 + 6 * Math.sin(mx / 23) + 3 * Math.sin(mx / 9) - bump);
    ctx.fillStyle = '#5c9a6a'; ctx.fillRect(sx, my, 1, H - my);
    ctx.fillStyle = '#4b8a5a'; ctx.fillRect(sx, my + 12, 1, H - my);
  }
}

function drawTerrain() {
  for (let sx = 0; sx < W; sx++) {
    const wx = camX + sx;
    const gy = Math.round(groundAt(wx) - camY);
    if (gy >= H) continue;
    const top = Math.max(gy, 0);
    ctx.fillStyle = (Math.floor(wx / 24) & 1) ? '#58a632' : '#4f9b2c';
    ctx.fillRect(sx, top, 1, H - top);
    ctx.fillStyle = '#438a26'; ctx.fillRect(sx, Math.max(gy + 28, 0), 1, H);
    ctx.fillStyle = '#397720'; ctx.fillRect(sx, Math.max(gy + 64, 0), 1, H);
    const mud = Math.sin(wx / 53) * Math.sin(wx / 17.3) > 0.8;
    ctx.fillStyle = mud ? '#7a5230' : '#93d957'; ctx.fillRect(sx, gy, 1, 1);
    ctx.fillStyle = mud ? '#6a4626' : '#74c043'; ctx.fillRect(sx, gy + 1, 1, 1);
    const h = hash(wx);
    if (h < 0.18 && !mud) { ctx.fillStyle = '#93d957'; ctx.fillRect(sx, gy - 1, 1, 1); }
    if (h > 0.9) { ctx.fillStyle = '#3d7d22'; ctx.fillRect(sx, gy + 4 + ((h * 997) % 40 | 0), 1, 1); }
    if (h > 0.985) { ctx.fillStyle = '#ffffff'; ctx.fillRect(sx, gy - 1, 1, 1); } // daisies
  }
}

function drawDecor(front) {
  const toS = (x, y) => [Math.round(x - camX), Math.round(y - camY)];
  if (!front) {
    for (const p of spectators) {
      const [sx, sy] = toS(p.x, groundAt(p.x));
      if (sx > -8 && sx < W + 8 && sy > -4 && sy < H + 12) drawPerson(sx, sy, p, false);
    }
    // finish arch back pole + crowd + bales
    const [fx, fy] = toS(FINISH_X + 6, groundAt(FINISH_X + 6) - 4);
    if (fx > -60 && fx < W + 60) {
      ctx.fillStyle = '#ddd'; ctx.fillRect(fx, fy - 44, 2, 44);
    }
    const cheer = state === 'won' || frameCount % 240 < 160;
    for (const p of crowd) {
      const [sx, sy] = toS(p.x, groundAt(p.x) - 11 - p.row * 5);
      if (sx > -8 && sx < W + 8) drawPerson(sx, sy, p, cheer);
    }
    for (let x = FINISH_X + 44; x < WALL_X; x += 16) {
      const [sx, sy] = toS(x, groundAt(x));
      if (sx < -16 || sx > W) continue;
      ctx.fillStyle = '#e4c260'; ctx.fillRect(sx, sy - 11, 15, 11);
      ctx.fillStyle = '#b8963c';
      ctx.fillRect(sx, sy - 6, 15, 1); ctx.fillRect(sx + 4, sy - 11, 1, 11); ctx.fillRect(sx + 10, sy - 11, 1, 11);
    }
    const [wx, wy] = toS(WALL_X, groundAt(WALL_X));
    if (wx > -20 && wx < W + 20) {
      for (let i = 0; i < 4; i++) {
        ctx.fillStyle = '#e4c260'; ctx.fillRect(wx, wy - 8 * (i + 1), 15, 8);
        ctx.fillStyle = '#b8963c'; ctx.fillRect(wx, wy - 8 * (i + 1), 15, 1);
      }
    }
  } else {
    const [fx, fy] = toS(FINISH_X, groundAt(FINISH_X));
    if (fx > -60 && fx < W + 60) {
      ctx.fillStyle = '#ddd'; ctx.fillRect(fx - 1, fy - 44, 2, 44);
      for (let i = 0; i < 6; i++) {
        ctx.fillStyle = i % 2 ? '#111' : '#fff'; ctx.fillRect(fx - 1, fy + i, 2, 1);
      }
      ctx.fillStyle = '#c0282d'; ctx.fillRect(fx - 26, fy - 56, 56, 12);
      for (let i = 0; i < 28; i++) {
        ctx.fillStyle = i % 2 ? '#111' : '#fff'; ctx.fillRect(fx - 26 + i * 2, fy - 56, 2, 1);
        ctx.fillStyle = i % 2 ? '#fff' : '#111'; ctx.fillRect(fx - 26 + i * 2, fy - 45, 2, 1);
      }
      drawText('FINISH', fx + 2, fy - 53, '#fff', 1, 'center', '#600');
    }
  }
}

function drawRunner(r) {
  const sx = Math.round(r.x - camX), sy = Math.round(r.y - camY);
  if (sx < -20 || sx > W + 20 || sy < -30 || sy > H + 30) return;
  ctx.save();
  ctx.translate(sx, sy);
  if (r.state === 'run' || r.state === 'ready') {
    ctx.rotate(Math.atan(slopeAt(r.x)) * 0.5 + r.lean * 0.45);
    const still = r.state === 'ready' || (r.x > FINISH_X && Math.hypot(r.vx, r.vy) < 0.4);
    const f = still ? 1 : !r.grounded ? 0 : [0, 1, 2, 1][Math.floor(r.anim) % 4];
    ctx.drawImage(r.frames[f], -4, -11);
  } else {
    ctx.translate(0, -4);
    ctx.rotate(r.rot);
    ctx.drawImage(r.ball, -4, -4);
  }
  ctx.restore();
  if (r.isPlayer && state !== 'won') {
    const my = sy - (r.state === 'run' || r.state === 'ready' ? 16 : 12);
    ctx.fillStyle = '#fff'; ctx.fillRect(sx - 1, my, 3, 1); ctx.fillRect(sx, my + 1, 1, 1);
  }
}

function drawCheese() {
  if (state === 'won' && eat >= 1) return;
  const bitten = state === 'won' ? eat : 0;
  const img = renderCheese(cheese.rot, bitten);
  const sx = Math.round(cheese.x - camX), sy = Math.round(cheese.y - camY);
  ctx.drawImage(img, sx - CHEESE_R, sy - CHEESE_R);
  // Off screen? Pin a blinking cheese to the nearest edge so you know where to chase.
  const ex = clamp(sx, 8, W - 8), ey = clamp(sy, 24, H - 8);
  if ((ex !== sx || ey !== sy) && frameCount % 30 < 20) {
    ctx.drawImage(img, ex - CHEESE_R, ey - CHEESE_R);
    ctx.fillStyle = '#fff';
    if (sx > ex) { ctx.fillRect(ex + 6, ey - 1, 1, 3); ctx.fillRect(ex + 7, ey, 1, 1); }
    if (sy > ey) { ctx.fillRect(ex - 1, ey + 6, 3, 1); ctx.fillRect(ex, ey + 7, 1, 1); }
    if (sx < ex) { ctx.fillRect(ex - 7, ey - 1, 1, 3); ctx.fillRect(ex - 8, ey, 1, 1); }
  }
}

function fmtTime(frames) {
  const s = frames / 60;
  return `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;
}

function drawHUD() {
  drawText(fmtTime(raceFrames), 4, 4, '#fff');

  // Balance meter: needle drifts toward FACE when too fast, BACK when too slow.
  const bx = 120, by = 11, bw = 80;
  drawText('BALANCE', 160, 3, '#fff', 1, 'center');
  ctx.fillStyle = '#000'; ctx.fillRect(bx - 1, by - 1, bw + 2, 7);
  ctx.fillStyle = '#d33'; ctx.fillRect(bx, by, bw, 5);
  ctx.fillStyle = '#eb3'; ctx.fillRect(bx + 10, by, bw - 20, 5);
  ctx.fillStyle = '#4c4'; ctx.fillRect(bx + 24, by, bw - 48, 5);
  const nx = Math.round(160 + clamp(player.lean, -1, 1) * bw / 2);
  ctx.fillStyle = '#fff'; ctx.fillRect(nx, by - 2, 1, 9);
  drawText('BACK', bx - 4, by, '#fff', 1, 'right');
  drawText('FACE', bx + bw + 4, by, '#fff');

  // Speed meter with the safe band marked.
  const v = Math.max(0, alongSpeed(player)), sx = 4, sy = H - 9, sw = 70, vmaxShown = 5.5;
  drawText('SPEED', sx, sy - 7, '#fff');
  ctx.fillStyle = '#000'; ctx.fillRect(sx - 1, sy - 1, sw + 2, 6);
  ctx.fillStyle = '#333'; ctx.fillRect(sx, sy, sw, 4);
  ctx.fillStyle = v > VMAX ? '#e44' : v < VMIN ? '#eb3' : '#4c4';
  ctx.fillRect(sx, sy, Math.round(clamp(v / vmaxShown, 0, 1) * sw), 4);
  ctx.fillStyle = '#fff';
  ctx.fillRect(sx + Math.round(VMIN / vmaxShown * sw), sy - 2, 1, 8);
  ctx.fillRect(sx + Math.round(VMAX / vmaxShown * sw), sy - 2, 1, 8);

  // Hill progress
  const px = 236, pw = 78, py = 6;
  ctx.fillStyle = '#000'; ctx.fillRect(px - 1, py - 1, pw + 2, 3);
  ctx.fillStyle = '#9ad'; ctx.fillRect(px, py, pw, 1);
  const mark = x => px + Math.round(clamp(x / FINISH_X, 0, 1) * pw);
  ctx.fillStyle = '#fff'; ctx.fillRect(px + pw, py - 4, 1, 6);
  ctx.fillStyle = '#c0282d'; ctx.fillRect(px + pw + 1, py - 4, 3, 2);
  for (const r of runners) { if (!r.isPlayer) { ctx.fillStyle = r.color; ctx.fillRect(mark(r.x), py - 2, 1, 4); } }
  ctx.fillStyle = '#ffd23f'; ctx.fillRect(mark(cheese.x) - 1, py + 2, 3, 2);
  ctx.fillStyle = '#fff'; ctx.fillRect(mark(player.x) - 1, py - 3, 3, 1);
  ctx.fillStyle = player.color; ctx.fillRect(mark(player.x), py - 2, 1, 4);

  if (flashMsg && (flashMsg.t > 30 || flashMsg.t % 8 < 5)) drawText(flashMsg.text, 160, 34, flashMsg.col, 2, 'center');
}

function panel(y, h) {
  ctx.fillStyle = 'rgba(20,12,30,0.72)';
  ctx.fillRect(0, y, W, h);
}

function drawOverlay() {
  if (state === 'title') {
    panel(28, 124);
    drawText('CHEESE CHASERS', 160, 38, '#ffd23f', 3, 'center', '#7a4a10');
    drawText('THE CHEESE IS LOOSE. CHASE IT DOWN THE HILL!', 160, 64, '#fff', 1, 'center');
    if (IS_TOUCH) {
      drawText('TILT RIGHT: RUN HARDER   TILT LEFT: DIG IN', 160, 80, '#9de', 1, 'center');
      drawText('TAP: JUMP', 160, 88, '#9de', 1, 'center');
    } else {
      drawText('RIGHT: RUN HARDER   LEFT: DIG IN HEELS', 160, 80, '#9de', 1, 'center');
      drawText('UP / SPACE: JUMP', 160, 88, '#9de', 1, 'center');
    }
    drawText('TOO FAST = FACEPLANT   TOO SLOW = BACKFLOP', 160, 100, '#ff9a7a', 1, 'center');
    drawText('IF A RIVAL CATCHES IT, YOU LOSE.', 160, 108, '#fff', 1, 'center');
    drawText('REACH THE BOTTOM WITH IT TO WIN.', 160, 116, '#fff', 1, 'center');
    if (frameCount % 60 < 40) drawText('PRESS ENTER OR TAP', 160, 134, '#ffd23f', 1, 'center');
    return;
  }
  if (state === 'countdown' || (state === 'race' && raceFrames < CHANT_STEP)) {
    const step = state === 'race' ? 3 : Math.min(3, Math.floor(countdownT / CHANT_STEP));
    drawText(CHANT[step], 160, 50, step === 3 ? '#ffd23f' : '#fff', 2, 'center');
  }
  if (state === 'won') {
    if (eat >= 1) {
      const sx = Math.round(player.x - camX), sy = Math.round(player.y - camY);
      ctx.drawImage(trophySprite, sx - 4, sy - 24 - Math.round(Math.abs(Math.sin(frameCount * 0.1)) * 3));
      panel(104, 44);
      drawText(msg.title, 160, 110, '#ffd23f', 2, 'center', '#7a4a10');
      drawText(`TIME ${fmtTime(raceFrames)}`, 160, 126, '#fff', 1, 'center');
      if (endTimer > 60) drawText('PRESS ENTER OR TAP TO RACE AGAIN', 160, 138, '#9de', 1, 'center');
    }
  }
  if (state === 'lost') {
    panel(104, 44);
    drawText(msg.title, 160, 110, '#ff7b5c', 2, 'center');
    drawText(msg.sub, 160, 126, '#fff', 1, 'center');
    if (endTimer > 60) drawText('PRESS ENTER OR TAP TO RACE AGAIN', 160, 138, '#9de', 1, 'center');
  }
}

function draw() {
  camX = Math.round(cam.x); camY = Math.round(cam.y);
  drawBackground();
  drawTerrain();
  drawDecor(false);
  for (const r of runners) if (!r.isPlayer) drawRunner(r);
  drawRunner(player);
  drawCheese();
  drawDecor(true);
  for (const p of particles) {
    ctx.fillStyle = p.col;
    ctx.fillRect(Math.round(p.x - camX), Math.round(p.y - camY), 1, 1);
  }
  if (state !== 'title') drawHUD();
  drawOverlay();
}

// ---------- Main loop ----------
reset();
let last = performance.now(), acc = 0;
const STEP = 1000 / 60;
const portrait = matchMedia('(orientation: portrait) and (pointer: coarse)');   // matches the rotate prompt
function frame(now) {
  acc += portrait.matches ? 0 : Math.min(100, now - last);
  last = now;
  while (acc >= STEP) { update(); acc -= STEP; }
  draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
