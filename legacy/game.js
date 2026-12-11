
/* =========================================================
   زیر زمین — بازی ترسناک بقا
   همه‌چیز در همین فایل است: نقشه، هوش دشمن، صدا و رابط فارسی.
   ========================================================= */
'use strict';
(() => {
const TILE = 48;
const ZOOM = 1.18;
const TAU = Math.PI * 2;
const PLAYER_R = 11;
const INTERACT_R = 46;
const CHANNEL_TIME = 2.6;
const DARK_ALPHA = 0.965;

/* ---------- ابزارهای کوچک ---------- */
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a, b) => a + Math.random() * (b - a);
const randi = (a, b) => Math.floor(a + Math.random() * (b - a + 1));
const pick = arr => arr[(Math.random() * arr.length) | 0];
const distBetween = (x1, y1, x2, y2) => Math.hypot(x2 - x1, y2 - y1);
const fa = n => String(n).replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]);
const faClock = sec => {
  const s = Math.max(0, Math.floor(sec));
  return fa(Math.floor(s / 60)) + ':' + fa(String(s % 60).padStart(2, '0'));
};
function hash2(x, y) {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
function angLerp(a, b, t) {
  let d = ((b - a + Math.PI) % TAU + TAU) % TAU - Math.PI;
  return a + d * t;
}
function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = (Math.random() * (i + 1)) | 0;
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
const $ = id => document.getElementById(id);

/* ---------- عناصر صفحه ---------- */
const cvs = $('game');
const ctx = cvs.getContext('2d');
const lightCvs = document.createElement('canvas');
const lctx = lightCvs.getContext('2d');
const grainEl = $('grain');
const dangerEl = $('dangerFx');
const flashEl = $('flash');
const hud = $('hud');
const menuScreen = $('menu');
const deathScreen = $('deathScreen');
const winScreen = $('winScreen');
const pauseScreen = $('pauseScreen');
const noteModal = $('noteModal');
const toastEl = $('toast');
const promptEl = $('prompt');
const channelWrap = $('channelWrap');
const channelFill = $('channelFill');
const statusBadge = $('statusBadge');
const objectiveEl = $('objective');
const batteryFill = $('batteryFill');
const sanityFill = $('sanityFill');
const staminaFill = $('staminaFill');
const batteryPct = $('batteryPct');
const sanityPct = $('sanityPct');
const staminaPct = $('staminaPct');
const fuseCountEl = $('fuseCount');
const fuseDots = [...document.querySelectorAll('.fuse-dot')];
const meterBattery = $('meterBattery');
const meterSanity = $('meterSanity');
const minimapWrap = $('minimapWrap');
const minimap = $('minimap');
const mctx = minimap.getContext('2d');
const deathStatsEl = $('deathStats');
const winStatsEl = $('winStats');
const noteTitleEl = $('noteTitle');
const noteBodyEl = $('noteBody');
const noteSignEl = $('noteSign');

/* ---------- بوم و اندازهٔ صفحه ---------- */
let VW = 0, VH = 0, DPR = 1;
function resize() {
  DPR = Math.min(2, window.devicePixelRatio || 1);
  VW = window.innerWidth;
  VH = window.innerHeight;
  cvs.width = Math.max(1, Math.floor(VW * DPR));
  cvs.height = Math.max(1, Math.floor(VH * DPR));
  lightCvs.width = cvs.width;
  lightCvs.height = cvs.height;
  makeGrain();
}
window.addEventListener('resize', resize);

/* ---------- حالت بازی ---------- */
let mode = 'menu';              // menu | playing | paused | note | dead | win
let W = null;                   // دنیای ساخته‌شده
let player = null;
let entity = null;
let items = [];
let gate = null;
let breaker = null;
let explored = null;
let camX = 0, camY = 0;
let shakeX = 0, shakeY = 0, shakeAmp = 0;
let sanity = 100, battery = 100, stamina = 100;
let fusesHeld = 0, notesRead = 0;
let powerOn = false, rage = false;
let playTime = 0;
let channeling = false, channelT = 0;
let hallu = null;
let dust = [];
let flickerUntil = 0;
let lastFrame = 0;
let globalT = 0;
let toastTimer = 0;
let mapOpen = false;
let pendingNote = null;
const keys = Object.create(null);
const mouse = { x: 0, y: 0, active: false };
const timers = { heart: 0, whisper: 0, ambient: 0, hallu: 0, powerNoise: 0, step: 0, drag: 0, intro: 0 };
const INTRO_TOASTS = [];

/* ---------- صدا (همهٔ صداها به‌صورت زنده ساخته می‌شوند) ---------- */
const AudioFX = {
  ctx: null, master: null, ambient: null, danger: null, noiseBuf: null,
  muted: false, built: false, duck: 1,
  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    let ac;
    try { ac = new AC(); } catch (e) { return; }
    this.ctx = ac;
    const master = ac.createGain();
    master.gain.value = 0.85;
    const comp = ac.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.knee.value = 16;
    comp.ratio.value = 5;
    comp.attack.value = 0.004;
    comp.release.value = 0.25;
    master.connect(comp);
    comp.connect(ac.destination);
    this.master = master;

    const len = Math.floor(ac.sampleRate * 2);
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const ch = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      last = (last + 0.025 * w) / 1.025;
      ch[i] = last * 3.2;
    }
    this.noiseBuf = buf;

    const amb = ac.createGain();
    amb.gain.value = 0.5;
    amb.connect(master);
    this.ambient = amb;

    const o1 = ac.createOscillator(), o2 = ac.createOscillator();
    o1.type = 'sine'; o1.frequency.value = 43;
    o2.type = 'sine'; o2.frequency.value = 45.7;
    const og = ac.createGain(); og.gain.value = 0.024;
    o1.connect(og); o2.connect(og); og.connect(amb);
    o1.start(); o2.start();
    const lfo = ac.createOscillator(), lg = ac.createGain();
    lfo.frequency.value = 0.055; lg.gain.value = 0.013;
    lfo.connect(lg); lg.connect(og.gain); lfo.start();

    const air = ac.createBufferSource();
    air.buffer = buf; air.loop = true;
    const af = ac.createBiquadFilter(); af.type = 'lowpass'; af.frequency.value = 160; af.Q.value = 0.7;
    const ag = ac.createGain(); ag.gain.value = 0.04;
    air.connect(af); af.connect(ag); ag.connect(amb); air.start();

    const dg = ac.createGain(); dg.gain.value = 0;
    dg.connect(master);
    this.danger = dg;
    const d1 = ac.createOscillator(), d2 = ac.createOscillator();
    d1.type = 'sawtooth'; d1.frequency.value = 54;
    d2.type = 'sine'; d2.frequency.value = 81.5;
    const df = ac.createBiquadFilter(); df.type = 'lowpass'; df.frequency.value = 240; df.Q.value = 5;
    const d2g = ac.createGain(); d2g.gain.value = 0.4;
    d1.connect(df); d2.connect(d2g); d2g.connect(df); df.connect(dg);
    d1.start(); d2.start();
    this.built = true;
  },
  setDuck(v) {
    this.duck = v;
    if (this.master && !this.muted) {
      this.master.gain.setTargetAtTime(0.85 * v, this.ctx.currentTime, 0.22);
    }
  },
  toggleMute() {
    this.muted = !this.muted;
    if (this.master) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.85 * this.duck, this.ctx.currentTime, 0.08);
    }
    return this.muted;
  },
  setDanger(v) {
    if (!this.ctx || !this.danger) return;
    this.danger.gain.setTargetAtTime(clamp(v, 0, 1) * 0.16, this.ctx.currentTime, 0.5);
  },
  tone(freq, dur, vol, type = 'sine', delay = 0, slideTo = null) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + dur + 0.03);
  },
  noise(dur, type, freq, q, vol, rate = 1) {
    if (!this.ctx || !this.noiseBuf) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    src.playbackRate.value = rate;
    const f = this.ctx.createBiquadFilter();
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(t); src.stop(t + dur + 0.05);
  },
  heart(intensity) {
    if (!this.ctx) return;
    const thump = (delay, vol, freq) => {
      const t = this.ctx.currentTime + delay;
      const o = this.ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(freq, t);
      o.frequency.exponentialRampToValueAtTime(33, t + 0.14);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.014);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      o.connect(g); g.connect(this.master);
      o.start(t); o.stop(t + 0.24);
    };
    thump(0, 0.3 * intensity, 63);
    thump(0.16, 0.19 * intensity, 53);
  },
  step(vol, crouch) {
    this.noise(0.13, 'lowpass', crouch ? 380 : 560 + Math.random() * 260, 0.9, (crouch ? 0.028 : 0.1) * vol, 1.2 + Math.random() * 0.4);
  },
  drag(vol) {
    this.noise(0.32, 'bandpass', 240, 1.2, 0.05 * vol, 0.55 + Math.random() * 0.2);
  },
  whisper(vol = 0.5) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const dur = rand(0.5, 1.1);
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf; src.loop = true;
    src.playbackRate.value = rand(0.65, 1.25);
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass'; f.frequency.value = rand(850, 1700); f.Q.value = 9;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.05 * vol, t + 0.16);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f);
    if (this.ctx.createStereoPanner) {
      const p = this.ctx.createStereoPanner();
      p.pan.value = rand(-0.9, 0.9);
      f.connect(g); g.connect(p); p.connect(this.master);
    } else {
      f.connect(g); g.connect(this.master);
    }
    src.start(t); src.stop(t + dur + 0.1);
  },
  drip() {
    this.tone(rand(1150, 1600), 0.22, 0.035, 'sine', 0, rand(300, 430));
  },
  clank() {
    this.tone(rand(120, 180), 0.35, 0.03, 'triangle', 0, 70);
    this.noise(0.2, 'bandpass', rand(500, 900), 3, 0.02);
  },
  pickup() {
    this.tone(620, 0.16, 0.055, 'sine');
    this.tone(930, 0.32, 0.045, 'sine', 0.09);
  },
  click() {
    this.tone(1250, 0.045, 0.03, 'square');
  },
  sting() {
    this.tone(108, 0.7, 0.09, 'sawtooth', 0, 48);
    this.noise(0.5, 'bandpass', 700, 1.5, 0.05);
  },
  power() {
    this.tone(58, 2.4, 0.07, 'sawtooth', 0, 230);
    this.noise(2.3, 'bandpass', 520, 1.1, 0.04);
    this.tone(760, 0.9, 0.09, 'sine', 2.35);
    this.tone(1140, 1.2, 0.05, 'sine', 2.45);
  },
  death() {
    this.setDanger(0);
    this.tone(58, 1.4, 0.32, 'sine', 0, 26);
    this.noise(0.9, 'lowpass', 320, 0.9, 0.3, 0.5);
    this.tone(233, 1.2, 0.06, 'sawtooth', 0.05);
    this.tone(246, 1.2, 0.05, 'sawtooth', 0.08);
    if (this.ambient) this.ambient.gain.setTargetAtTime(0.12, this.ctx.currentTime, 0.8);
  },
  win() {
    this.setDanger(0);
    [220, 277.18, 329.63, 440].forEach((f, i) => this.tone(f, 3.4, 0.05, 'sine', i * 0.18));
    if (this.ambient) this.ambient.gain.setTargetAtTime(0.18, this.ctx.currentTime, 1.2);
  }
};

/* ---------- ساخت نقشهٔ زیرزمینی ---------- */
function gridBFS(grid, cols, rows, sx, sy) {
  const dist = new Int32Array(cols * rows).fill(-1);
  const q = new Int32Array(cols * rows);
  let head = 0, tail = 0;
  const s = sy * cols + sx;
  dist[s] = 0;
  q[tail++] = s;
  while (head < tail) {
    const cur = q[head++];
    const x = cur % cols;
    const y = (cur / cols) | 0;
    const nd = dist[cur] + 1;
    if (x > 0) { const n = cur - 1; if (grid[n] === 1 && dist[n] < 0) { dist[n] = nd; q[tail++] = n; } }
    if (x < cols - 1) { const n = cur + 1; if (grid[n] === 1 && dist[n] < 0) { dist[n] = nd; q[tail++] = n; } }
    if (y > 0) { const n = cur - cols; if (grid[n] === 1 && dist[n] < 0) { dist[n] = nd; q[tail++] = n; } }
    if (y < rows - 1) { const n = cur + cols; if (grid[n] === 1 && dist[n] < 0) { dist[n] = nd; q[tail++] = n; } }
  }
  return dist;
}

function buildWorld() {
  const cols = 41, rows = 31;
  const idx = (x, y) => y * cols + x;
  const grid = new Uint8Array(cols * rows);

  /* 1) هزارتوی اصلی با عقب‌گرد بازگشتی */
  const stack = [[1, 1]];
  grid[idx(1, 1)] = 1;
  const dirs = [[0, -2], [0, 2], [-2, 0], [2, 0]];
  while (stack.length) {
    const [cx, cy] = stack[stack.length - 1];
    const opts = [];
    for (const [dx, dy] of dirs) {
      const nx = cx + dx, ny = cy + dy;
      if (nx > 0 && nx < cols - 1 && ny > 0 && ny < rows - 1 && grid[idx(nx, ny)] === 0) {
        opts.push([nx, ny, dx, dy]);
      }
    }
    if (opts.length) {
      const [nx, ny, dx, dy] = pick(opts);
      grid[idx(cx + dx / 2, cy + dy / 2)] = 1;
      grid[idx(nx, ny)] = 1;
      stack.push([nx, ny]);
    } else {
      stack.pop();
    }
  }

  /* 2) سوراخ‌هایی در دیوارها تا مسیرها حلقه بزنند */
  const wallCands = [];
  for (let y = 1; y < rows - 1; y++) {
    for (let x = 1; x < cols - 1; x++) {
      if (grid[idx(x, y)] !== 0) continue;
      const l = grid[idx(x - 1, y)], r = grid[idx(x + 1, y)];
      const u = grid[idx(x, y - 1)], d = grid[idx(x, y + 1)];
      if ((l === 1 && r === 1) || (u === 1 && d === 1)) wallCands.push([x, y]);
    }
  }
  shuffle(wallCands).slice(0, 34).forEach(([x, y]) => { grid[idx(x, y)] = 1; });

  /* 3) چند سالن و اتاق برای بازی‌های تعقیب و گریز */
  for (let r = 0; r < 7; r++) {
    const rw = randi(3, 7), rh = randi(3, 5);
    const rx = randi(2, cols - rw - 3), ry = randi(2, rows - rh - 3);
    for (let y = ry; y < ry + rh; y++) {
      for (let x = rx; x < rx + rw; x++) {
        if (x > 0 && x < cols - 1 && y > 0 && y < rows - 1) grid[idx(x, y)] = 1;
      }
    }
  }

  /* 4) نقطهٔ شروع، نزدیک گوشهٔ پایین-راست نقشه */
  let start = { x: 1, y: 1 };
  outer:
  for (let y = rows - 2; y > 0; y--) {
    for (let x = 1; x < cols - 1; x++) {
      if (grid[idx(x, y)] === 1) { start = { x, y }; break outer; }
    }
  }

  const startDist = gridBFS(grid, cols, rows, start.x, start.y);
  const floors = [];
  let maxD = 0;
  for (let y = 1; y < rows - 1; y++) {
    for (let x = 1; x < cols - 1; x++) {
      if (grid[idx(x, y)] !== 1) continue;
      const d = startDist[idx(x, y)];
      if (d < 0) continue;
      floors.push({ x, y, d });
      if (d > maxD) maxD = d;
    }
  }

  /* 5) دروازهٔ خروج: دورترین نقطه از شروع */
  let gateCell = floors[0];
  for (const f of floors) if (f.d > gateCell.d) gateCell = f;
  const gateDist = gridBFS(grid, cols, rows, gateCell.x, gateCell.y);

  /* 6) تابلو برق: نزدیک دروازه، اما نه چسبیده به آن */
  let breakerCell = null, bestScore = -1;
  for (const f of floors) {
    if (f.x === gateCell.x && f.y === gateCell.y) continue;
    const dg = gateDist[idx(f.x, f.y)];
    if (dg >= 6 && dg <= 12 && f.d > bestScore) { bestScore = f.d; breakerCell = f; }
  }
  if (!breakerCell) {
    for (const f of floors) {
      const dg = gateDist[idx(f.x, f.y)];
      if (dg >= 4 && dg <= 16) { breakerCell = f; break; }
    }
  }
  if (!breakerCell) breakerCell = floors[floors.length >> 1];

  /* 7) چیدن وسایل */
  const taken = new Set();
  const mark = c => taken.add(c.y * cols + c.x);
  mark(start); mark(gateCell); mark(breakerCell);

  const itemCells = type => {
    const out = [];
    const pool = shuffle(floors.filter(f =>
      !taken.has(f.y * cols + f.x) &&
      f.d > Math.max(7, maxD * 0.28) &&
      distBetween(f.x, f.y, start.x, start.y) > 8
    ));
    for (const c of pool) {
      if (out.length >= 3) break;
      if (out.every(o => distBetween(o.x, o.y, c.x, c.y) >= 5)) { out.push(c); mark(c); }
    }
    while (out.length < 3) {
      const c = pick(floors);
      if (!taken.has(c.y * cols + c.x)) { out.push(c); mark(c); }
    }
    return out.map(c => ({ type, cx: c.x, cy: c.y, x: c.x * TILE + TILE / 2, y: c.y * TILE + TILE / 2, taken: false, phase: rand(0, TAU) }));
  };

  const fuseItems = itemCells('fuse');
  const batteryItems = itemCells('battery');
  const noteItems = itemCells('note');
  noteItems.forEach((it, i) => { it.note = i; });

  /* 8) نقطهٔ شروع آن چیز: دور از بازیکن و دور از دروازه */
  const spawnCands = floors.filter(f =>
    f.d > Math.max(10, maxD * 0.45) &&
    gateDist[idx(f.x, f.y)] > 5 &&
    distBetween(f.x, f.y, start.x, start.y) > 11
  );
  const spawnCell = spawnCands.length ? pick(spawnCands) : floors[floors.length - 1];

  /* 9) جزئیات تصویری هر کف */
  const details = new Uint8Array(cols * rows);
  for (const f of floors) {
    const h = hash2(f.x, f.y);
    details[idx(f.x, f.y)] = h < 0.055 ? 1 : h < 0.105 ? 2 : h < 0.14 ? 3 : 0;
  }

  return {
    cols, rows, grid, floors, details,
    start, gate: { x: gateCell.x, y: gateCell.y },
    breaker: { x: breakerCell.x, y: breakerCell.y },
    items: [...fuseItems, ...batteryItems, ...noteItems],
    entityStart: { x: spawnCell.x, y: spawnCell.y },
    maxD
  };
}

/* ---------- یادداشت‌های داستانی ---------- */
const NOTES = [
  {
    title: 'گزارش نگهبان — شب سوم',
    paras: [
      'ساعت ۲:۱۹ بامداد. آقای رضایی گفت فقط یک فیوز سوخته و تا صبح درستش می‌کند. اما رفت و برنگشت.',
      'از وقتی رفتم طبقهٔ منهای چهار، صدایی از توی دیوارها می‌آید. مثل نفس کشیدن. هرچه پایین‌تر می‌روم واضح‌تر می‌شود.',
      'چراغ‌قوه را روی دیوار گرفتم. سایهٔ من نبود.'
    ],
    sign: '— م. کاظمی، نگهبان شیفت شب'
  },
  {
    title: 'برگهٔ پاره — دستورالعمل تونل C',
    paras: [
      'در صورت قطع برق، روشن کردن چراغ‌قوه در راهروهای عمیق توصیه نمی‌شود.',
      'ما اشتباه فهمیده بودیم. او چراغ را نمی‌بیند. او صدا را می‌بیند. هر قدم، هر نفس، هر ضربان قلب.',
      'اگر می‌شنوی، ندو.'
    ],
    sign: '— امضا ناخوانا'
  },
  {
    title: 'روی دیوار، با زغال',
    paras: [
      'سه فیوز. تابلو کنار دروازه. وقتی برق برگردد، او هم بیدار می‌شود.',
      'ندو. نفس نکش. نگذار صدایت را بشنود.',
      'اگر این را می‌خوانی، شاید دیر شده. من دیگر پایین نمی‌مانم. ترجیح می‌دهم بمیرم تا اینکه دوباره صدایش را بشنوم.'
    ],
    sign: ''
  }
];

/* ---------- رابط کاربری ---------- */
let promptHTML = '';
function setPrompt(html) {
  if (html === promptHTML) return;
  promptHTML = html;
  if (html) {
    promptEl.innerHTML = html;
    promptEl.classList.add('show');
  } else {
    promptEl.classList.remove('show');
  }
}

function toast(msg, dur = 3300, cls = '') {
  toastEl.textContent = msg;
  toastEl.className = 'show ' + cls;
  toastTimer = dur / 1000;
}

function updateHUD() {
  const b = clamp(battery, 0, 100);
  batteryFill.style.width = b + '%';
  batteryPct.textContent = fa(Math.round(b)) + '٪';
  meterBattery.classList.toggle('low', b < 20);

  const s = clamp(sanity, 0, 100);
  sanityFill.style.width = s + '%';
  sanityPct.textContent = fa(Math.round(s)) + '٪';
  meterSanity.classList.toggle('low', s < 30);

  const st = clamp(stamina, 0, 100);
  staminaFill.style.width = st + '%';
  staminaPct.textContent = fa(Math.round(st)) + '٪';

  fuseCountEl.textContent = fa(fusesHeld) + ' / ' + fa(3);
  for (let i = 0; i < fuseDots.length; i++) {
    fuseDots[i].classList.toggle('lit', i < fusesHeld);
  }
}

function updateObjective() {
  if (powerOn) {
    objectiveEl.textContent = 'دروازه باز شد. از دروازه بیرون بزن.';
  } else if (fusesHeld >= 3) {
    objectiveEl.textContent = 'هر سه فیوز را داری. تابلو برق نزدیک دروازه است.';
  } else {
    objectiveEl.textContent = 'سه فیوز پیدا کن (' + fa(fusesHeld) + ' از ۳). برق دروازه را وصل کن.';
  }
}

function setStatus(text, danger) {
  if (statusBadge.textContent === text && statusBadge.classList.contains('danger') === !!danger) return;
  statusBadge.textContent = text;
  statusBadge.classList.toggle('danger', !!danger);
}

function hideAllScreens() {
  [menuScreen, deathScreen, winScreen, pauseScreen, noteModal].forEach(s => { s.hidden = true; });
}

function showDeathScreen() {
  if (mode !== 'dead') return;
  hud.hidden = true;
  deathStatsEl.innerHTML =
    '<div class="stat"><b>دوام</b>' + faClock(playTime) + '</div>' +
    '<div class="stat"><b>فیوزها</b>' + fa(fusesHeld) + ' از ۳</div>' +
    '<div class="stat"><b>یادداشت‌ها</b>' + fa(notesRead) + ' از ۳</div>';
  deathScreen.hidden = false;
}

function showWinScreen() {
  if (mode !== 'win') return;
  hud.hidden = true;
  winStatsEl.innerHTML =
    '<div class="stat"><b>زمان فرار</b>' + faClock(playTime) + '</div>' +
    '<div class="stat"><b>فیوزها</b>' + fa(fusesHeld) + ' از ۳</div>' +
    '<div class="stat"><b>یادداشت‌ها</b>' + fa(notesRead) + ' از ۳</div>';
  winScreen.hidden = false;
}

/* ---------- شروع و ریست ---------- */
let introQueue = [];
let introIdx = 0;

function resetRun() {
  W = buildWorld();
  const sx = W.start.x * TILE + TILE / 2;
  const sy = W.start.y * TILE + TILE / 2;

  player = {
    x: sx, y: sy, angle: -Math.PI / 2, aim: -Math.PI / 2,
    stepAcc: 0, flashOn: true
  };
  gate = { x: W.gate.x * TILE + TILE / 2, y: W.gate.y * TILE + TILE / 2 };
  breaker = { x: W.breaker.x * TILE + TILE / 2, y: W.breaker.y * TILE + TILE / 2 };
  items = W.items.map(it => ({ ...it }));
  explored = new Uint8Array(W.cols * W.rows);

  entity = {
    x: W.entityStart.x * TILE + TILE / 2,
    y: W.entityStart.y * TILE + TILE / 2,
    face: 0, state: 'wander',
    path: null, pathIdx: 0, targetCell: null,
    lastKnown: null, huntTimer: 0, searchTimer: 0,
    repath: 0, wanderTarget: null, wanderTimer: 0,
    moveAcc: 0, dragAcc: 0, alerted: false
  };

  sanity = 100;
  battery = 100;
  stamina = 100;
  fusesHeld = 0;
  notesRead = 0;
  powerOn = false;
  rage = false;
  playTime = 0;
  channeling = false;
  channelT = 0;
  mapOpen = false;
  hallu = null;
  pendingNote = null;
  introIdx = 0;
  camX = player.x;
  camY = player.y;

  dust = [];
  for (let i = 0; i < 70; i++) {
    dust.push({
      x: player.x + rand(-500, 500),
      y: player.y + rand(-380, 380),
      vx: rand(-3, 3), vy: rand(-2, 2),
      r: rand(0.5, 1.7), a: rand(0.04, 0.16)
    });
  }

  timers.heart = 0;
  timers.whisper = rand(8, 14);
  timers.ambient = rand(6, 12);
  timers.hallu = rand(8, 16);
  timers.powerNoise = 0;
  timers.drag = 0;
  timers.step = 0;
  toastTimer = 0;
  toastEl.className = '';
  shakeAmp = 0;
  shakeX = shakeY = 0;
  flickerUntil = 0;
  promptHTML = '';
  setPrompt('');
  channelWrap.hidden = true;
  minimapWrap.hidden = true;
  dangerEl.style.opacity = '0.25';
  vignetteEl.style.opacity = '1';

  introQueue = [
    { at: 0.9, msg: 'سه فیوز پیدا کن و برق دروازه را برگردان.' },
    { at: 5.4, msg: 'چراغ‌قوه با F روشن و خاموش می‌شود؛ باتری‌اش محدود است.', cls: '' },
    { at: 9.9, msg: 'آن چیز کور است؛ صدای قدم‌هایت را می‌شنود. خزیدن (Ctrl) بی‌صداست.', cls: 'danger' },
    { at: 14.6, msg: 'نقشه را با Tab ببین. راهروهای کاوش‌شده روی آن می‌مانند.', cls: '' }
  ];

  updateHUD();
  updateObjective();
  setStatus('سکوت', false);
  AudioFX.setDanger(0);
  AudioFX.setDuck(1);
  mode = 'playing';
}

function startGame() {
  AudioFX.init();
  AudioFX.setDanger(0);
  AudioFX.setDuck(1);
  hideAllScreens();
  hud.hidden = false;
  resetRun();
  lastFrame = performance.now();
}

function die() {
  if (mode !== 'playing') return;
  mode = 'dead';
  channeling = false;
  channelWrap.hidden = true;
  setPrompt('');
  AudioFX.death();
  AudioFX.setDanger(0);
  dangerEl.style.opacity = '1';
  flashEl.style.opacity = '0.8';
  setTimeout(() => { flashEl.style.opacity = '0'; }, 130);
  shakeAmp = 1.4;
  setTimeout(showDeathScreen, 1000);
}

function winGame() {
  if (mode !== 'playing') return;
  mode = 'win';
  setPrompt('');
  channelWrap.hidden = true;
  AudioFX.win();
  AudioFX.setDanger(0);
  dangerEl.style.opacity = '0';
  vignetteEl.style.opacity = '0.55';
  setTimeout(showWinScreen, 700);
}

function togglePause() {
  if (mode === 'playing') {
    mode = 'paused';
    pauseScreen.hidden = false;
    setPrompt('');
    AudioFX.setDuck(0.3);
    clearKeys();
  } else if (mode === 'paused') {
    mode = 'playing';
    pauseScreen.hidden = true;
    AudioFX.setDuck(1);
    clearKeys();
    lastFrame = performance.now();
  }
}

function openNote(item) {
  const note = NOTES[item.note] || NOTES[0];
  pendingNote = item;
  noteTitleEl.textContent = note.title;
  noteBodyEl.innerHTML = note.paras.map(p => '<p>' + p + '</p>').join('');
  noteSignEl.textContent = note.sign || '';
  noteModal.hidden = false;
  mode = 'note';
  setPrompt('');
  channelWrap.hidden = true;
  AudioFX.setDuck(0.25);
  clearKeys();
}

function closeNote() {
  if (mode !== 'note') return;
  noteModal.hidden = true;
  pendingNote = null;
  mode = 'playing';
  AudioFX.setDuck(1);
  clearKeys();
  lastFrame = performance.now();
}

/* ---------- ورودی و تعامل ---------- */
function clearKeys() {
  for (const k in keys) delete keys[k];
}

function toggleFlash() {
  if (battery <= 0) {
    player.flashOn = false;
    toast('باتری تمام شده. باتری یدکی پیدا کن.', 2600, 'danger');
    return;
  }
  player.flashOn = !player.flashOn;
  AudioFX.click();
  makeNoise(player.x, player.y, 0.16);
  if (!player.flashOn) toast('چراغ خاموش شد. تاریکی آرامشت را می‌خورد.', 2200);
}

function toggleMap() {
  mapOpen = !mapOpen;
  minimapWrap.hidden = !mapOpen;
}

function nearestItem(maxD) {
  let best = null, bd = maxD;
  for (const it of items) {
    if (it.taken) continue;
    const d = distBetween(player.x, player.y, it.x, it.y);
    if (d < bd) { bd = d; best = it; }
  }
  return best;
}

function pickup(it) {
  it.taken = true;
  AudioFX.pickup();
  makeNoise(player.x, player.y, 0.25);
  if (it.type === 'fuse') {
    fusesHeld++;
    updateHUD();
    updateObjective();
    if (fusesHeld >= 3) {
      toast('هر سه فیوز را جمع کردی. تابلو برق کنار دروازه است.', 3800, 'good');
    } else {
      toast('فیوز برداشته شد — ' + fa(3 - fusesHeld) + ' فیوز دیگر.', 2600, 'good');
    }
  } else if (it.type === 'battery') {
    battery = Math.min(100, battery + 45);
    updateHUD();
    toast('باتری یدکی برداشتی.', 2200, 'good');
  } else if (it.type === 'note') {
    notesRead++;
    sanity = Math.min(100, sanity + 6);
    updateHUD();
    openNote(it);
  }
}

function startChannel() {
  if (channeling || powerOn) return;
  channeling = true;
  channelT = 0;
  channelWrap.hidden = false;
  channelFill.style.width = '0%';
  timers.powerNoise = 0;
  setPrompt('');
  AudioFX.click();
  AudioFX.tone(145, 0.4, 0.05, 'square', 0, 90);
}

function completePower() {
  channeling = false;
  channelWrap.hidden = true;
  powerOn = true;
  rage = true;
  entity.state = 'hunt';
  entity.lastKnown = { x: player.x, y: player.y };
  entity.huntTimer = 9999;
  entity.repath = 0;
  entity.path = null;
  entity.alerted = true;
  AudioFX.power();
  AudioFX.sting();
  shakeAmp = 1.2;
  sanity = Math.min(100, sanity + 8);
  updateObjective();
  toast('برق وصل شد. دروازه باز است — فرار کن!', 4200, 'danger');
}

function interact() {
  if (mode !== 'playing' || channeling) return;
  const it = nearestItem(INTERACT_R);
  const dg = distBetween(player.x, player.y, gate.x, gate.y);
  const db = distBetween(player.x, player.y, breaker.x, breaker.y);
  let kind = null, best = Infinity;
  if (it) { kind = 'item'; best = distBetween(player.x, player.y, it.x, it.y); }
  if (dg < INTERACT_R && dg < best) { kind = 'gate'; best = dg; }
  if (db < INTERACT_R && db < best) { kind = 'breaker'; best = db; }

  if (kind === 'item') { pickup(it); return; }
  if (kind === 'gate') {
    if (powerOn) {
      /* خودِ عبور از دروازه بازی را تمام می‌کند */
    } else {
      AudioFX.click();
      toast('دروازه برق ندارد. اول تابلو برق را وصل کن.', 2600);
    }
    return;
  }
  if (kind === 'breaker') {
    if (powerOn) {
      toast('برق قبلاً وصل شده. فرار کن!', 2000);
      AudioFX.click();
    } else if (fusesHeld >= 3) {
      startChannel();
    } else {
      AudioFX.click();
      toast('این تابلو سه فیوز می‌خواهد. (' + fa(fusesHeld) + ' از ۳)', 2600, 'danger');
    }
  }
}

function makeNoise(x, y, intensity) {
  if (!entity || mode !== 'playing') return;
  const d = distBetween(entity.x, entity.y, x, y);
  const hear = 640 * intensity;
  const wasHunt = entity.state === 'hunt';
  if (d < hear) {
    entity.state = 'hunt';
    entity.lastKnown = { x, y };
    entity.huntTimer = 4 + (intensity >= 0.9 ? 2.5 : 0);
    entity.repath = 0;
    if (!wasHunt) { entity.alerted = true; AudioFX.sting(); }
  } else if (d < 240 && !wasHunt && intensity > 0.2) {
    entity.state = 'search';
    entity.lastKnown = { x, y };
    entity.searchTarget = { x: Math.floor(x / TILE), y: Math.floor(y / TILE) };
    entity.searchTimer = rand(3, 5);
    entity.repath = 0;
  }
}

/* ---------- شنونده‌های ورودی ---------- */
window.addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  if (k === 'tab' || k === ' ' || k.startsWith('arrow')) e.preventDefault();
  if (e.repeat) return;
  if (k === 'm') {
    const muted = AudioFX.toggleMute();
    if (mode === 'playing') toast(muted ? 'صدا خاموش شد.' : 'صدا روشن شد.', 1800);
    return;
  }
  if (k === 'escape') {
    if (mode === 'note') closeNote();
    else togglePause();
    return;
  }
  if (k === 'tab') {
    if (mode === 'playing') toggleMap();
    return;
  }
  if (mode !== 'playing') return;
  if (k === 'f') { toggleFlash(); return; }
  if (k === 'e') { interact(); return; }
  keys[k] = true;
});

window.addEventListener('keyup', e => {
  delete keys[e.key.toLowerCase()];
});

window.addEventListener('blur', () => {
  clearKeys();
  if (mode === 'playing') togglePause();
});

window.addEventListener('pointermove', e => {
  mouse.x = e.clientX;
  mouse.y = e.clientY;
  mouse.active = true;
});

/* ---------- ناوبری و هوش «آن چیز» ---------- */
function cellOf(o) {
  return { x: Math.floor(o.x / TILE), y: Math.floor(o.y / TILE) };
}
function isWallCell(x, y) {
  if (x < 0 || y < 0 || x >= W.cols || y >= W.rows) return true;
  return W.grid[y * W.cols + x] === 0;
}
function circleHitsWall(x, y, r) {
  const minX = Math.floor((x - r) / TILE), maxX = Math.floor((x + r) / TILE);
  const minY = Math.floor((y - r) / TILE), maxY = Math.floor((y + r) / TILE);
  for (let cy = minY; cy <= maxY; cy++) {
    for (let cx = minX; cx <= maxX; cx++) {
      if (!isWallCell(cx, cy)) continue;
      const nx = clamp(x, cx * TILE, cx * TILE + TILE);
      const ny = clamp(y, cy * TILE, cy * TILE + TILE);
      const dx = x - nx, dy = y - ny;
      if (dx * dx + dy * dy < r * r) return true;
    }
  }
  return false;
}

function bfsPath(sx, sy, tx, ty) {
  const { cols, rows, grid } = W;
  if (tx < 0 || ty < 0 || tx >= cols || ty >= rows) return null;
  const si = sy * cols + sx, ti = ty * cols + tx;
  if (grid[si] !== 1 || grid[ti] !== 1) return null;
  if (si === ti) return [];
  const prev = new Int32Array(cols * rows).fill(-1);
  const q = new Int32Array(cols * rows);
  let head = 0, tail = 0;
  prev[si] = si;
  q[tail++] = si;
  while (head < tail) {
    const cur = q[head++];
    if (cur === ti) break;
    const x = cur % cols, y = (cur / cols) | 0;
    if (x > 0) { const n = cur - 1; if (grid[n] === 1 && prev[n] < 0) { prev[n] = cur; q[tail++] = n; } }
    if (x < cols - 1) { const n = cur + 1; if (grid[n] === 1 && prev[n] < 0) { prev[n] = cur; q[tail++] = n; } }
    if (y > 0) { const n = cur - cols; if (grid[n] === 1 && prev[n] < 0) { prev[n] = cur; q[tail++] = n; } }
    if (y < rows - 1) { const n = cur + cols; if (grid[n] === 1 && prev[n] < 0) { prev[n] = cur; q[tail++] = n; } }
  }
  if (prev[ti] < 0) return null;
  const path = [];
  let cur = ti;
  while (cur !== si) {
    path.push({ x: cur % cols, y: (cur / cols) | 0 });
    cur = prev[cur];
  }
  path.reverse();
  return path;
}

function pickNearCell(cx, cy, radius) {
  for (let i = 0; i < 30; i++) {
    const nx = cx + randi(-radius, radius);
    const ny = cy + randi(-radius, radius);
    if (nx > 0 && ny > 0 && nx < W.cols - 1 && ny < W.rows - 1 && W.grid[ny * W.cols + nx] === 1) {
      return { x: nx, y: ny };
    }
  }
  return { x: cx, y: cy };
}

function updateEntity(dt) {
  const e = entity;
  if (!e) return;

  if (rage) {
    e.state = 'hunt';
    e.lastKnown = { x: player.x, y: player.y };
    e.huntTimer = 9999;
  }

  if (e.state === 'hunt') {
    e.huntTimer -= dt;
    if (e.huntTimer <= 0) {
      e.state = 'search';
      e.searchTimer = rand(3.5, 6);
      e.searchTarget = e.lastKnown ? cellOf(e.lastKnown) : cellOf(e);
      e.path = null;
      e.targetCell = null;
      e.repath = 0;
    }
  } else if (e.state === 'search') {
    e.searchTimer -= dt;
    if (e.searchTimer <= 0) {
      e.state = 'wander';
      e.path = null;
      e.targetCell = null;
      e.repath = 0;
      e.wanderTimer = 0;
    }
  }

  e.repath -= dt;
  if (e.repath <= 0) {
    e.repath = e.state === 'hunt' ? rand(0.28, 0.42) : rand(0.6, 1.0);
    let target = null;
    if (e.state === 'hunt' && e.lastKnown) {
      target = cellOf(e.lastKnown);
    } else if (e.state === 'search') {
      if (!e.searchTarget) e.searchTarget = cellOf(e);
      target = e.searchTarget;
    } else {
      if (e.wanderTimer <= 0) {
        const f = pick(W.floors);
        e.wanderTarget = { x: f.x, y: f.y };
        e.wanderTimer = rand(5, 9);
      }
      target = e.wanderTarget;
    }
    if (target) {
      const sameTarget = e.targetCell && e.targetCell.x === target.x && e.targetCell.y === target.y;
      if (!sameTarget || !e.path) {
        const here = cellOf(e);
        const p = bfsPath(here.x, here.y, target.x, target.y);
        if (p && p.length > 0) {
          e.path = p;
          e.pathIdx = 0;
          e.targetCell = target;
        } else {
          e.path = null;
          e.targetCell = null;
          if (e.state === 'search') e.searchTarget = pickNearCell(here.x, here.y, 6);
          if (e.state === 'wander') e.wanderTimer = 0;
        }
      }
    }
  }

  if (e.state === 'search' && e.targetCell && (!e.path || e.path.length === 0)) {
    e.searchTarget = pickNearCell(e.targetCell.x, e.targetCell.y, 6);
    e.path = null;
    e.targetCell = null;
  }

  const speed = rage ? 168 : e.state === 'hunt' ? 150 : e.state === 'search' ? 78 : 51;
  if (e.path && e.pathIdx < e.path.length) {
    const node = e.path[e.pathIdx];
    const wx = node.x * TILE + TILE / 2;
    const wy = node.y * TILE + TILE / 2;
    const dx = wx - e.x, dy = wy - e.y;
    const d = Math.hypot(dx, dy);
    const stepAmt = speed * dt;
    if (d <= Math.max(2, stepAmt)) {
      e.x = wx;
      e.y = wy;
      e.pathIdx++;
      if (e.pathIdx >= e.path.length) {
        e.path = null;
        e.targetCell = null;
      }
    } else {
      e.x += dx / d * stepAmt;
      e.y += dy / d * stepAmt;
      e.face = Math.atan2(dy, dx);
    }
    e.moveAcc += stepAmt;
    e.dragAcc += stepAmt;
    const ed = distBetween(e.x, e.y, player.x, player.y);
    if (e.dragAcc > 74 && ed < 520) {
      e.dragAcc = 0;
      AudioFX.drag(clamp(1 - ed / 560, 0, 1));
    }
  }

  const ed = distBetween(e.x, e.y, player.x, player.y);
  if (ed < 24) die();
}

/* ---------- به‌روزرسانی بازیکن ---------- */
function entityDistance() {
  return entity ? distBetween(player.x, player.y, entity.x, entity.y) : 9999;
}

function updateCamera(dt) {
  const k = 1 - Math.pow(0.0008, dt);
  camX = lerp(camX, player.x, k);
  camY = lerp(camY, player.y, k);
  const halfW = VW / (2 * ZOOM), halfH = VH / (2 * ZOOM);
  const mw = W.cols * TILE, mh = W.rows * TILE;
  if (mw > halfW * 2) camX = clamp(camX, halfW, mw - halfW); else camX = mw / 2;
  if (mh > halfH * 2) camY = clamp(camY, halfH, mh - halfH); else camY = mh / 2;
}

function updatePlayer(dt) {
  if (channeling) {
    channelT += dt;
    channelFill.style.width = Math.min(100, (channelT / CHANNEL_TIME) * 100) + '%';
    timers.powerNoise -= dt;
    if (timers.powerNoise <= 0) {
      timers.powerNoise = 0.55;
      makeNoise(player.x, player.y, 1.4);
    }
    if (channelT >= CHANNEL_TIME) completePower();
    return;
  }

  let ix = 0, iy = 0;
  if (keys['w'] || keys['arrowup']) iy -= 1;
  if (keys['s'] || keys['arrowdown']) iy += 1;
  if (keys['a'] || keys['arrowleft']) ix -= 1;
  if (keys['d'] || keys['arrowright']) ix += 1;
  const moving = ix !== 0 || iy !== 0;
  if (moving) {
    const m = Math.hypot(ix, iy);
    ix /= m; iy /= m;
  }

  const crouch = !!keys['control'];
  const sprint = !!keys['shift'] && moving && !crouch && stamina > 0.5;
  const speed = crouch ? 84 : sprint ? 248 : 154;

  if (sprint) stamina = Math.max(0, stamina - 24 * dt);
  else stamina = Math.min(100, stamina + 13 * dt);

  const prevX = player.x, prevY = player.y;
  if (moving) {
    const nx = player.x + ix * speed * dt;
    if (!circleHitsWall(nx, player.y, PLAYER_R)) player.x = nx;
    const ny = player.y + iy * speed * dt;
    if (!circleHitsWall(player.x, ny, PLAYER_R)) player.y = ny;
    if (!mouse.active) player.aim = Math.atan2(iy, ix);
  }

  if (mouse.active) {
    const wx = (mouse.x - VW / 2) / ZOOM + camX;
    const wy = (mouse.y - VH / 2) / ZOOM + camY;
    const dx = wx - player.x, dy = wy - player.y;
    if (dx * dx + dy * dy > 36) player.aim = Math.atan2(dy, dx);
  }
  player.angle = angLerp(player.angle, player.aim, 1 - Math.exp(-16 * dt));

  const moved = Math.hypot(player.x - prevX, player.y - prevY);
  player.stepAcc += moved;
  const stepLen = sprint ? 46 : crouch ? 62 : 46;
  if (player.stepAcc > stepLen) {
    player.stepAcc = 0;
    AudioFX.step(sprint ? 0.95 : crouch ? 0.18 : 0.5, crouch);
    makeNoise(player.x, player.y, sprint ? 1.0 : crouch ? 0.12 : 0.5);
  }

  if (player.flashOn && battery > 0) {
    battery = Math.max(0, battery - 1.15 * dt);
    if (battery <= 0) {
      player.flashOn = false;
      toast('باتری تمام شد.', 2600, 'danger');
    }
  }

  const ed = entityDistance();
  let ds = 0;
  if (player.flashOn && battery > 0) ds += 0.9;
  else ds -= 1.25;
  ds -= clamp(1 - ed / 380, 0, 1) * 6.5;
  if (entity.state === 'hunt' || rage) ds -= 1.2;
  sanity = clamp(sanity + ds * dt, 5, 100);

  updateCamera(dt);
}

/* ---------- افکت‌ها، صداهای محیطی و وضعیت ---------- */
function threatLevel() {
  const ed = entityDistance();
  let f = clamp(1 - ed / 650, 0, 1) * 0.55;
  if (entity.state === 'hunt') f = Math.max(f, 0.82);
  if (rage) f = Math.max(f, 0.96);
  f = Math.max(f, (1 - sanity / 100) * 0.35);
  return clamp(f, 0, 1);
}

function spawnHallucination() {
  if (hallu) return;
  const a = rand(0, TAU);
  const r = rand(170, 300);
  hallu = {
    x: player.x + Math.cos(a) * r,
    y: player.y + Math.sin(a) * r,
    angle: a + Math.PI,
    life: 0.5,
    max: 0.5
  };
  AudioFX.whisper(0.7 + (1 - sanity / 100) * 0.4);
}

function updateEffects(dt) {
  if (introIdx < introQueue.length && playTime >= introQueue[introIdx].at) {
    const o = introQueue[introIdx++];
    toast(o.msg, 4400, o.cls || '');
  }
  if (toastTimer > 0) {
    toastTimer -= dt;
    if (toastTimer <= 0) toastEl.classList.remove('show');
  }

  const ed = entityDistance();
  const fear = threatLevel();
  AudioFX.setDanger(fear);

  timers.heart -= dt;
  const hbInterval = lerp(1.02, 0.34, fear);
  if (timers.heart <= 0) {
    timers.heart = hbInterval;
    AudioFX.heart(0.4 + fear * 0.6);
  }

  timers.whisper -= dt;
  if (timers.whisper <= 0) {
    timers.whisper = sanity < 35 ? rand(2.5, 6.5) : rand(9, 21);
    AudioFX.whisper(0.35 + (1 - sanity / 100) * 0.65);
    if (sanity < 40) spawnHallucination();
  }

  timers.ambient -= dt;
  if (timers.ambient <= 0) {
    timers.ambient = rand(7, 16);
    if (Math.random() < 0.5) AudioFX.drip();
    else AudioFX.clank();
  }

  timers.hallu -= dt;
  if (timers.hallu <= 0) {
    timers.hallu = rand(8, 16);
    if (sanity < 40) spawnHallucination();
  }
  if (hallu) {
    hallu.life -= dt;
    if (hallu.life <= 0) hallu = null;
  }

  for (const p of dust) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (Math.abs(p.x - player.x) > 560) p.x = player.x + rand(-520, 520);
    if (Math.abs(p.y - player.y) > 430) p.y = player.y + rand(-390, 390);
  }

  shakeAmp = Math.max(shakeAmp * Math.pow(0.25, dt), 0);
  let base = (1 - sanity / 100) * 0.5;
  if (entity.state === 'hunt') base = Math.max(base, 0.55);
  if (rage) base = Math.max(base, 0.8);
  if (mode !== 'playing') base = 0;
  const amp = (shakeAmp + base) * 1.5;
  shakeX = (Math.sin(globalT * 37.7) + Math.sin(globalT * 23.3)) * amp;
  shakeY = (Math.cos(globalT * 31.1) + Math.sin(globalT * 41.7)) * amp;

  const dangerTarget = mode === 'playing'
    ? clamp((fear - 0.35) * 1.35, 0, 0.95)
    : dangerEl.style.opacity;
  if (typeof dangerTarget === 'number') dangerEl.style.opacity = String(dangerTarget);

  grainEl.style.opacity = String(0.045 + (1 - sanity / 100) * 0.1);
  vignetteEl.style.opacity = String(0.85 + (1 - sanity / 100) * 0.15);
}

function updatePromptUI() {
  if (mode !== 'playing' || channeling) {
    if (!channeling) setPrompt('');
    return;
  }
  const it = nearestItem(INTERACT_R);
  const dg = distBetween(player.x, player.y, gate.x, gate.y);
  const db = distBetween(player.x, player.y, breaker.x, breaker.y);
  let best = Infinity, html = '';

  if (it) {
    best = distBetween(player.x, player.y, it.x, it.y);
    const label = it.type === 'fuse' ? 'برداشتن فیوز'
      : it.type === 'battery' ? 'برداشتن باتری' : 'خواندن یادداشت';
    html = '<kbd>E</kbd> ' + label;
  }
  if (db < INTERACT_R && db < best) {
    best = db;
    if (powerOn) html = '';
    else if (fusesHeld >= 3) html = '<kbd>E</kbd> وصل کردن برق';
    else html = 'تابلو برق — ' + fa(fusesHeld) + ' از ۳ فیوز';
  }
  if (dg < INTERACT_R && dg < best) {
    html = powerOn ? 'دروازه باز است — داخل شو' : 'دروازه بدون برق است';
  }
  setPrompt(html);
}

function updateStatusUI() {
  if (channeling) setStatus('وصل کردن برق…', true);
  else if (powerOn) setStatus('دروازه باز است — فرار کن', true);
  else if (entity.state === 'hunt' || rage) setStatus('تحت تعقیب', true);
  else if (entityDistance() < 250) setStatus('چیزی نزدیک است', true);
  else setStatus('سکوت', false);
}

function markExplored() {
  const pc = cellOf(player);
  for (let y = pc.y - 3; y <= pc.y + 3; y++) {
    for (let x = pc.x - 3; x <= pc.x + 3; x++) {
      if (x < 0 || y < 0 || x >= W.cols || y >= W.rows) continue;
      if ((x - pc.x) * (x - pc.x) + (y - pc.y) * (y - pc.y) <= 12) {
        explored[y * W.cols + x] = 1;
      }
    }
  }
}

function update(dt) {
  playTime += dt;
  globalT += dt;

  updatePlayer(dt);
  if (mode !== 'playing') return;
  updateEntity(dt);
  if (mode !== 'playing') return;

  updateEffects(dt);
  updatePromptUI();
  updateStatusUI();
  updateHUD();
  markExplored();

  if (powerOn && distBetween(player.x, player.y, gate.x, gate.y) < 28) {
    winGame();
  }
}

/* ---------- تصویرسازی ---------- */
function makeGrain() {
  if (grainEl.dataset.ready) {
    return;
  }
  const c = document.createElement('canvas');
  c.width = 180; c.height = 180;
  const g = c.getContext('2d');
  const img = g.createImageData(180, 180);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 120 + (Math.random() * 135 | 0);
    img.data[i] = v;
    img.data[i + 1] = v;
    img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  grainEl.style.backgroundImage = 'url(' + c.toDataURL('image/png') + ')';
  grainEl.dataset.ready = '1';
}

function isFloorAt(x, y) {
  if (x < 0 || y < 0 || x >= W.cols || y >= W.rows) return false;
  return W.grid[y * W.cols + x] === 1;
}

function drawFloorTile(x, y) {
  const px = x * TILE, py = y * TILE;
  const h = hash2(x * 3 + 1, y * 5 + 2);
  ctx.fillStyle = h < 0.33 ? '#23261f' : h < 0.66 ? '#262920' : '#1f221c';
  ctx.fillRect(px, py, TILE, TILE);
  ctx.fillStyle = 'rgba(0,0,0,0.16)';
  ctx.fillRect(px, py + TILE - 1, TILE, 1);
  ctx.fillRect(px + TILE - 1, py, 1, TILE);
  if ((x + y) % 3 === 0) {
    ctx.fillStyle = 'rgba(0,0,0,0.1)';
    ctx.fillRect(px, py, TILE, 1);
  }

  const det = W.details[y * W.cols + x];
  if (det === 1) {
    ctx.fillStyle = 'rgba(9,11,8,0.5)';
    ctx.beginPath();
    ctx.ellipse(px + TILE * 0.34, py + TILE * 0.62, TILE * 0.27, TILE * 0.16, h * 3, 0, TAU);
    ctx.fill();
  } else if (det === 2) {
    ctx.strokeStyle = 'rgba(7,9,7,0.6)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(px + 7, py + 5);
    ctx.lineTo(px + 17 + h * 8, py + 20);
    ctx.lineTo(px + 12, py + 41);
    ctx.stroke();
  } else if (det === 3) {
    ctx.fillStyle = 'rgba(42,62,56,0.2)';
    ctx.beginPath();
    ctx.ellipse(px + TILE * 0.55, py + TILE * 0.45, TILE * 0.3, TILE * 0.2, h * 5, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(130,160,150,0.06)';
    ctx.beginPath();
    ctx.ellipse(px + TILE * 0.48, py + TILE * 0.38, TILE * 0.16, TILE * 0.09, h * 5, 0, TAU);
    ctx.fill();
  }
  if (h > 0.86) {
    ctx.fillStyle = 'rgba(170,160,130,0.09)';
    ctx.fillRect(px + (h * 41 | 0), py + (h * 33 | 0), 2, 2);
  }
}

function drawWallTile(x, y) {
  const px = x * TILE, py = y * TILE;
  const h = hash2(x + 7, y + 3);
  ctx.fillStyle = '#11130e';
  ctx.fillRect(px, py, TILE, TILE);
  ctx.fillStyle = h < 0.33 ? '#1a1d16' : h < 0.66 ? '#171a13' : '#1c1f18';
  ctx.fillRect(px + 2, py + 2, TILE - 4, TILE - 4);

  if (isFloorAt(x, y + 1)) {
    ctx.fillStyle = 'rgba(180,195,165,0.06)';
    ctx.fillRect(px + 2, py + TILE - 8, TILE - 4, 6);
  }
  if (isFloorAt(x + 1, y)) {
    ctx.fillStyle = 'rgba(160,175,150,0.035)';
    ctx.fillRect(px + TILE - 7, py + 2, 5, TILE - 4);
  }
  if (h < 0.1) {
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    ctx.fillRect(px + 7, py + 7, TILE - 14, TILE - 14);
  }
  if (h > 0.93) {
    ctx.fillStyle = 'rgba(8,10,8,0.75)';
    ctx.fillRect(px + TILE * 0.42, py + 4, 4, TILE - 8);
  }
}

function drawGate(t) {
  const gx = gate.x, gy = gate.y;
  ctx.save();
  ctx.translate(gx, gy);

  const halo = ctx.createRadialGradient(0, 0, 4, 0, 0, 46);
  halo.addColorStop(0, powerOn ? 'rgba(120,235,165,0.24)' : 'rgba(210,70,52,0.18)');
  halo.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = halo;
  ctx.beginPath(); ctx.arc(0, 0, 46, 0, TAU); ctx.fill();

  ctx.fillStyle = '#0a0d09';
  ctx.fillRect(-25, -25, 50, 50);
  ctx.strokeStyle = powerOn ? 'rgba(130,240,170,0.9)' : 'rgba(220,90,70,0.55)';
  ctx.lineWidth = 2;
  ctx.strokeRect(-24, -24, 48, 48);

  ctx.fillStyle = '#191d16';
  ctx.fillRect(-19, -19, 16, 38);
  ctx.fillRect(3, -19, 16, 38);
  ctx.strokeStyle = 'rgba(0,0,0,0.65)';
  ctx.lineWidth = 1;
  ctx.strokeRect(-19, -19, 16, 38);
  ctx.strokeRect(3, -19, 16, 38);

  const pulse = 0.6 + 0.4 * Math.sin(t * (powerOn ? 4.2 : 2.1));
  ctx.fillStyle = powerOn
    ? 'rgba(150,245,180,' + (0.55 + pulse * 0.4) + ')'
    : 'rgba(230,80,60,' + (0.4 + pulse * 0.35) + ')';
  ctx.fillRect(-17, -23, 34, 3);

  ctx.fillStyle = powerOn ? 'rgba(150,245,180,0.22)' : 'rgba(230,80,60,0.12)';
  ctx.fillRect(-22, 22, 44, 3);

  ctx.restore();
}

function drawBreaker(t) {
  ctx.save();
  ctx.translate(breaker.x, breaker.y);
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.beginPath(); ctx.ellipse(0, 12, 18, 6, 0, 0, TAU); ctx.fill();

  ctx.fillStyle = '#141710';
  ctx.fillRect(-17, -14, 34, 28);
  ctx.strokeStyle = 'rgba(140,150,125,0.28)';
  ctx.lineWidth = 1;
  ctx.strokeRect(-16, -13, 32, 26);
  ctx.fillStyle = '#1d2119';
  ctx.fillRect(-13, -10, 26, 15);

  for (let i = 0; i < 3; i++) {
    const lit = i < fusesHeld;
    ctx.beginPath();
    ctx.arc(-7 + i * 7, -3, 2.6, 0, TAU);
    ctx.fillStyle = lit ? '#e7b567' : 'rgba(255,255,255,0.07)';
    if (lit) {
      ctx.shadowColor = 'rgba(231,181,103,0.9)';
      ctx.shadowBlur = 8;
    }
    ctx.fill();
    ctx.shadowBlur = 0;
  }

  const blink = powerOn ? 1 : (Math.sin(t * 3.1) > 0 ? 0.9 : 0.25);
  ctx.fillStyle = powerOn ? 'rgba(140,240,170,' + blink + ')' : 'rgba(225,70,50,' + blink + ')';
  ctx.beginPath(); ctx.arc(0, 9, 1.7, 0, TAU); ctx.fill();
  ctx.restore();
}

function drawItems(t) {
  for (const it of items) {
    if (it.taken) continue;
    const bob = Math.sin(t * 2.2 + it.phase) * 1.6;
    ctx.save();
    ctx.translate(it.x, it.y + bob);

    const halo = ctx.createRadialGradient(0, 0, 1, 0, 0, 24);
    halo.addColorStop(0, it.type === 'battery' ? 'rgba(140,220,160,0.16)'
      : it.type === 'note' ? 'rgba(230,215,170,0.14)' : 'rgba(240,190,110,0.18)');
    halo.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = halo;
    ctx.beginPath(); ctx.arc(0, 0, 24, 0, TAU); ctx.fill();

    if (it.type === 'fuse') {
      ctx.fillStyle = '#b5503c';
      ctx.fillRect(-8, -5, 16, 10);
      ctx.fillStyle = '#d8c9ad';
      ctx.fillRect(-10, -5, 3, 10);
      ctx.fillRect(7, -5, 3, 10);
      ctx.fillStyle = 'rgba(255,235,190,0.7)';
      ctx.fillRect(-5, -2, 10, 2);
    } else if (it.type === 'battery') {
      ctx.fillStyle = '#2f3a2e';
      ctx.fillRect(-5, -9, 10, 18);
      ctx.fillStyle = '#6f9a6d';
      ctx.fillRect(-4, -7, 8, 6);
      ctx.fillStyle = '#b9c9a8';
      ctx.fillRect(-2, -11, 4, 2);
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.fillRect(-3, 5, 6, 1);
    } else {
      ctx.rotate(-0.12);
      ctx.fillStyle = '#d9cfb4';
      ctx.fillRect(-7, -9, 14, 18);
      ctx.fillStyle = 'rgba(70,58,35,0.5)';
      for (let i = 0; i < 4; i++) ctx.fillRect(-5, -6 + i * 4, 10, 1);
    }
    ctx.restore();
  }
}

function drawSilhouette(x, y, face, alpha) {
  const sway = Math.sin(globalT * 4.5 + x * 0.02) * 1.4;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(face);
  ctx.globalAlpha = alpha;

  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.beginPath(); ctx.ellipse(0, 3, 16, 11, 0, 0, TAU); ctx.fill();

  ctx.fillStyle = 'rgba(9,12,10,0.95)';
  ctx.beginPath(); ctx.ellipse(0, 0, 17, 10, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(15,19,16,0.95)';
  ctx.beginPath(); ctx.ellipse(-3, 0, 12, 8, 0, 0, TAU); ctx.fill();

  ctx.strokeStyle = 'rgba(10,13,11,0.95)';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(2, -6); ctx.lineTo(15 + sway, -12); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(2, 6); ctx.lineTo(14 - sway, 12); ctx.stroke();

  ctx.fillStyle = 'rgba(125,132,116,0.72)';
  ctx.beginPath(); ctx.arc(14, 0, 5.4, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(25,30,24,0.9)';
  ctx.beginPath(); ctx.arc(15.6, -2, 1.3, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.arc(15.6, 2, 1.3, 0, TAU); ctx.fill();
  ctx.restore();
}

function drawPlayer(t) {
  ctx.save();
  ctx.translate(player.x, player.y);
  ctx.rotate(player.angle);

  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.beginPath(); ctx.ellipse(-1, 2, 14, 10, 0, 0, TAU); ctx.fill();

  ctx.fillStyle = '#262b23';
  ctx.beginPath(); ctx.ellipse(0, 0, 12, 9, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#353b2e';
  ctx.beginPath(); ctx.ellipse(2, 0, 8, 6, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#22271f';
  ctx.beginPath(); ctx.ellipse(-8, 0, 5, 5, 0, 0, TAU); ctx.fill();

  ctx.fillStyle = '#c8b391';
  ctx.beginPath(); ctx.arc(4, 0, 4.4, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(40,35,25,0.8)';
  ctx.fillRect(2, -4.4, 3, 8.8);

  ctx.fillStyle = '#141713';
  ctx.fillRect(9, -2.6, 12, 5.2);
  if (player.flashOn && battery > 0) {
    const lens = ctx.createRadialGradient(22, 0, 0, 22, 0, 15);
    lens.addColorStop(0, 'rgba(255,240,195,0.85)');
    lens.addColorStop(1, 'rgba(255,240,195,0)');
    ctx.fillStyle = lens;
    ctx.beginPath(); ctx.arc(22, 0, 15, 0, TAU); ctx.fill();
  }
  ctx.restore();
}

function drawWorld(t) {
  const ox = VW / 2 - camX * ZOOM + shakeX;
  const oy = VH / 2 - camY * ZOOM + shakeY;

  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.fillStyle = '#040605';
  ctx.fillRect(0, 0, VW, VH);

  ctx.save();
  ctx.translate(ox, oy);
  ctx.scale(ZOOM, ZOOM);

  const x0 = Math.max(0, Math.floor((-ox / ZOOM) / TILE) - 1);
  const y0 = Math.max(0, Math.floor((-oy / ZOOM) / TILE) - 1);
  const x1 = Math.min(W.cols - 1, Math.ceil((VW - ox) / ZOOM / TILE) + 1);
  const y1 = Math.min(W.rows - 1, Math.ceil((VH - oy) / ZOOM / TILE) + 1);

  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if (W.grid[y * W.cols + x] === 0) drawWallTile(x, y);
      else drawFloorTile(x, y);
    }
  }

  drawGate(t);
  drawBreaker(t);
  drawItems(t);
  if (entity) drawSilhouette(entity.x, entity.y, entity.face, 1);
  drawPlayer(t);

  for (const p of dust) {
    ctx.globalAlpha = p.a;
    ctx.fillStyle = '#d8d2bd';
    ctx.fillRect(p.x, p.y, p.r, p.r);
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}

/* ---------- نور، تاریکی و دید ---------- */
function castRay(ox, oy, angle, maxD) {
  const dx = Math.cos(angle), dy = Math.sin(angle);
  let mapX = Math.floor(ox / TILE), mapY = Math.floor(oy / TILE);
  const deltaX = dx === 0 ? 1e9 : Math.abs(TILE / dx);
  const deltaY = dy === 0 ? 1e9 : Math.abs(TILE / dy);
  let stepX, stepY, sideX, sideY;
  if (dx < 0) { stepX = -1; sideX = (ox - mapX * TILE) / Math.abs(dx); }
  else { stepX = 1; sideX = ((mapX + 1) * TILE - ox) / Math.abs(dx); }
  if (dy < 0) { stepY = -1; sideY = (oy - mapY * TILE) / Math.abs(dy); }
  else { stepY = 1; sideY = ((mapY + 1) * TILE - oy) / Math.abs(dy); }
  if (!isFinite(sideX)) sideX = 1e9;
  if (!isFinite(sideY)) sideY = 1e9;
  let d = 0;
  for (let i = 0; i < 90; i++) {
    if (sideX < sideY) { mapX += stepX; d = sideX; sideX += deltaX; }
    else { mapY += stepY; d = sideY; sideY += deltaY; }
    if (d >= maxD) return maxD;
    if (isWallCell(mapX, mapY)) return d;
  }
  return maxD;
}

function renderLight() {
  const ox = VW / 2 - camX * ZOOM + shakeX;
  const oy = VH / 2 - camY * ZOOM + shakeY;
  const psx = player.x * ZOOM + ox;
  const psy = player.y * ZOOM + oy;

  lctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  lctx.globalCompositeOperation = 'source-over';
  lctx.clearRect(0, 0, VW, VH);
  lctx.fillStyle = 'rgba(2,4,3,' + DARK_ALPHA + ')';
  lctx.fillRect(0, 0, VW, VH);
  lctx.globalCompositeOperation = 'destination-out';

  const lightOn = player.flashOn && battery > 0;
  let mul = 1;
  if (lightOn) {
    if (battery < 22) mul *= 0.82 + 0.18 * Math.sin(globalT * 17.3) + (Math.random() < 0.015 ? -0.45 : 0);
    if (sanity < 35) mul *= 0.9 + 0.1 * Math.sin(globalT * 8.1);
    mul = clamp(mul, 0.28, 1.05);
  }

  if (lightOn) {
    const reach = 470 * ZOOM * mul;
    const half = 0.4 + (1 - sanity / 100) * 0.06;
    const a0 = player.angle - half;
    const a1 = player.angle + half;
    const N = 72;
    lctx.beginPath();
    lctx.moveTo(psx, psy);
    for (let i = 0; i <= N; i++) {
      const a = a0 + (a1 - a0) * (i / N);
      const d = castRay(player.x, player.y, a, 470) * ZOOM * mul;
      lctx.lineTo(psx + Math.cos(a) * d, psy + Math.sin(a) * d);
    }
    lctx.closePath();
    const grad = lctx.createRadialGradient(psx, psy, 6, psx, psy, reach);
    grad.addColorStop(0, 'rgba(255,242,208,0.98)');
    grad.addColorStop(0.4, 'rgba(255,236,193,0.86)');
    grad.addColorStop(0.78, 'rgba(236,214,172,0.42)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    lctx.fillStyle = grad;
    lctx.fill();
  }

  const ambR = (lightOn ? 152 : 122) * ZOOM;
  const amb = lctx.createRadialGradient(psx, psy, 2, psx, psy, ambR);
  amb.addColorStop(0, 'rgba(195,208,188,0.52)');
  amb.addColorStop(0.55, 'rgba(150,165,150,0.2)');
  amb.addColorStop(1, 'rgba(0,0,0,0)');
  lctx.fillStyle = amb;
  lctx.beginPath();
  lctx.arc(psx, psy, ambR, 0, TAU);
  lctx.fill();

  const faint = 350 * ZOOM;
  const wide = lctx.createRadialGradient(psx, psy, ambR * 0.55, psx, psy, faint);
  wide.addColorStop(0, 'rgba(120,132,120,0.07)');
  wide.addColorStop(1, 'rgba(0,0,0,0)');
  lctx.fillStyle = wide;
  lctx.beginPath();
  lctx.arc(psx, psy, faint, 0, TAU);
  lctx.fill();

  lctx.globalCompositeOperation = 'source-over';

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(lightCvs, 0, 0);
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
}

function hasLOS(x1, y1, x2, y2) {
  const d = Math.hypot(x2 - x1, y2 - y1);
  const steps = Math.max(1, Math.ceil(d / 9));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const x = x1 + (x2 - x1) * t;
    const y = y1 + (y2 - y1) * t;
    if (isWallCell(Math.floor(x / TILE), Math.floor(y / TILE))) return false;
  }
  return true;
}

function postGlow(sx, sy, r, inner, outer) {
  const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, r);
  g.addColorStop(0, inner);
  g.addColorStop(1, outer);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(sx, sy, r, 0, TAU);
  ctx.fill();
}

function drawAfterDark() {
  if (!W) return;
  const ox = VW / 2 - camX * ZOOM + shakeX;
  const oy = VH / 2 - camY * ZOOM + shakeY;
  const sx = wx => wx * ZOOM + ox;
  const sy = wy => wy * ZOOM + oy;

  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.globalCompositeOperation = 'source-over';

  /* چشم‌های آن چیز، حتی در تاریکی مطلق */
  if (entity && hasLOS(player.x, player.y, entity.x, entity.y)) {
    const ed = entityDistance();
    if (ed < 600) {
      const dirx = Math.cos(entity.face), diry = Math.sin(entity.face);
      const pxn = -diry, pyn = dirx;
      const alpha = clamp(1 - ed / 620, 0.05, 1) * (entity.state === 'hunt' ? 0.95 : 0.55);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const side of [-1, 1]) {
        const wx = entity.x + dirx * 13 + pxn * 3.1 * side;
        const wy = entity.y + diry * 13 + pyn * 3.1 * side;
        const gx = sx(wx), gy = sy(wy);
        postGlow(gx, gy, 7 * ZOOM, 'rgba(200,225,175,' + (alpha * 0.55) + ')', 'rgba(0,0,0,0)');
        ctx.fillStyle = 'rgba(228,242,208,' + alpha + ')';
        ctx.beginPath();
        ctx.arc(gx, gy, 1.5 * ZOOM, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  /* درخشش وسایل نزدیک */
  for (const it of items) {
    if (it.taken) continue;
    const d = distBetween(player.x, player.y, it.x, it.y);
    if (d > 235) continue;
    if (!hasLOS(player.x, player.y, it.x, it.y)) continue;
    const a = clamp(1 - d / 235, 0, 1);
    const inner = it.type === 'battery' ? 'rgba(140,225,160,' + (0.17 * a) + ')'
      : it.type === 'note' ? 'rgba(235,220,175,' + (0.14 * a) + ')'
      : 'rgba(245,195,115,' + (0.22 * a) + ')';
    postGlow(sx(it.x), sy(it.y - 1), 12 * ZOOM, inner, 'rgba(0,0,0,0)');
  }

  /* چراغ تابلو برق */
  const bd = distBetween(player.x, player.y, breaker.x, breaker.y);
  if (bd < 340 && hasLOS(player.x, player.y, breaker.x, breaker.y)) {
    const a = clamp(1 - bd / 340, 0, 1);
    const col = powerOn ? 'rgba(140,240,170,' : 'rgba(230,80,60,';
    postGlow(sx(breaker.x), sy(breaker.y + 9), 10 * ZOOM, col + (0.38 * a) + ')', 'rgba(0,0,0,0)');
  }

  /* چراغ اضطراری دروازه */
  const gd = distBetween(player.x, player.y, gate.x, gate.y);
  if (gd < 640 && hasLOS(player.x, player.y, gate.x, gate.y)) {
    const a = clamp(1 - gd / 640, 0, 1);
    const col = powerOn ? 'rgba(140,240,170,' : 'rgba(230,80,60,';
    postGlow(sx(gate.x), sy(gate.y), 20 * ZOOM, col + (0.32 * a) + ')', 'rgba(0,0,0,0)');
  }

  /* توهمِ آن چیز */
  if (hallu && hasLOS(player.x, player.y, hallu.x, hallu.y)) {
    const a = (hallu.life / hallu.max) * 0.4;
    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(ZOOM, ZOOM);
    drawSilhouette(hallu.x, hallu.y, hallu.angle, a);
    ctx.restore();
  }

  ctx.globalCompositeOperation = 'source-over';
}

/* ---------- نقشهٔ دستی ---------- */
function drawMinimap() {
  if (!W) return;
  const w = minimap.width, h = minimap.height;
  mctx.setTransform(1, 0, 0, 1, 0, 0);
  mctx.clearRect(0, 0, w, h);
  mctx.fillStyle = '#040705';
  mctx.fillRect(0, 0, w, h);

  const pad = 12;
  const s = Math.min((w - pad * 2) / W.cols, (h - pad * 2) / W.rows);
  const offX = (w - W.cols * s) / 2;
  const offY = (h - W.rows * s) / 2;

  for (let y = 0; y < W.rows; y++) {
    for (let x = 0; x < W.cols; x++) {
      const i = y * W.cols + x;
      if (!explored[i] || W.grid[i] !== 1) continue;
      mctx.fillStyle = hash2(x, y) < 0.5 ? '#22382a' : '#1a2c21';
      mctx.fillRect(offX + x * s, offY + y * s, Math.ceil(s) + 0.4, Math.ceil(s) + 0.4);
    }
  }

  mctx.strokeStyle = 'rgba(231,181,103,0.16)';
  mctx.lineWidth = 1.5;
  mctx.strokeRect(offX - 3, offY - 3, W.cols * s + 6, W.rows * s + 6);

  const gi = W.gate.y * W.cols + W.gate.x;
  if (explored[gi]) {
    const gx = offX + gate.x / TILE * s;
    const gy = offY + gate.y / TILE * s;
    mctx.fillStyle = powerOn ? '#8fe0a4' : '#cf6a55';
    mctx.beginPath(); mctx.arc(gx, gy, s * 0.38, 0, TAU); mctx.fill();
    mctx.strokeStyle = powerOn ? 'rgba(143,224,164,0.3)' : 'rgba(207,106,85,0.25)';
    mctx.lineWidth = 1.5;
    mctx.beginPath(); mctx.arc(gx, gy, s * 0.7, 0, TAU); mctx.stroke();
  }

  const bi = W.breaker.y * W.cols + W.breaker.x;
  if (explored[bi]) {
    const bx = offX + breaker.x / TILE * s;
    const by = offY + breaker.y / TILE * s;
    mctx.strokeStyle = powerOn ? 'rgba(143,224,164,0.95)' : 'rgba(231,181,103,0.95)';
    mctx.lineWidth = 2;
    mctx.beginPath(); mctx.arc(bx, by, s * 0.3, 0, TAU); mctx.stroke();
  }

  const px = offX + (player.x / TILE) * s;
  const py = offY + (player.y / TILE) * s;
  mctx.save();
  mctx.translate(px, py);
  mctx.rotate(player.angle + Math.PI / 2);
  mctx.fillStyle = '#f0d9a8';
  mctx.beginPath();
  mctx.moveTo(0, -s * 0.62);
  mctx.lineTo(-s * 0.34, s * 0.3);
  mctx.lineTo(s * 0.34, s * 0.3);
  mctx.closePath();
  mctx.fill();
  mctx.restore();

  const pr = s * 0.55 + Math.sin(globalT * 3) * s * 0.12;
  mctx.strokeStyle = 'rgba(240,217,168,0.3)';
  mctx.lineWidth = 1;
  mctx.beginPath();
  mctx.arc(px, py, pr, 0, TAU);
  mctx.stroke();
}

/* ---------- حلقهٔ اصلی ---------- */
let grainClock = 0;

function render() {
  if (!W) {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.fillStyle = '#040605';
    ctx.fillRect(0, 0, VW, VH);
    return;
  }
  drawWorld(globalT);
  renderLight();
  drawAfterDark();
  if (mapOpen) drawMinimap();
  if (globalT > grainClock) {
    grainClock = globalT + 0.09;
    grainEl.style.transform = 'translate(' + rand(-60, 0) + 'px,' + rand(-60, 0) + 'px)';
  }
}

function frame(now) {
  const dt = clamp((now - lastFrame) / 1000, 0, 0.05);
  lastFrame = now;
  if (mode === 'playing') update(dt);
  render();
  requestAnimationFrame(frame);
}

/* ---------- راه‌اندازی ---------- */
function bindUI() {
  $('startBtn').addEventListener('click', startGame);
  $('retryBtn').addEventListener('click', startGame);
  $('againBtn').addEventListener('click', startGame);
  $('resumeBtn').addEventListener('click', togglePause);
  $('pauseRestartBtn').addEventListener('click', startGame);
  $('noteClose').addEventListener('click', closeNote);

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && mode === 'playing') togglePause();
  });
  window.addEventListener('contextmenu', e => {
    if (mode === 'playing') e.preventDefault();
  });
}

resize();
bindUI();
lastFrame = performance.now();
requestAnimationFrame(frame);
})();
