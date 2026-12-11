/* =========================================================
   زیر زمین — موتور بازی
   هزارتوی زنده، شنوندهٔ کور، نور، صدا و بقا
   ========================================================= */
'use strict';
(function (Z) {
  const TILE = Z.TILE;
  const TAU = Math.PI * 2;
  const PLAYER_R = 11;
  const INTERACT_R = 48;
  const CHANNEL_TIME = 2.6;
  const DARK_ALPHA = 0.965;
  const U = Z.U;
  const { clamp, lerp, rand, randi, pick, dist, fa, faClock } = U;

  /* ---------- وضعیت داخلی ---------- */
  let refs = null;
  let cvs, ctx, lightCvs, lctx, mctx;
  let VW = 0, VH = 0, DPR = 1, ZOOM = 1.18;
  let grainClock = 0, lastFrame = 0, globalT = 0;
  let mode = 'menu';                    // menu | playing | paused | note | chest | dead | win
  let running = false;
  let run = null;
  let world = null;
  let player = null;
  let entities = [];
  let items = [];
  let chests = [];
  let checkpoint = null;
  let gate = null;
  let breaker = null;
  let explored = null;
  let camX = 0, camY = 0, shakeX = 0, shakeY = 0, shakeAmp = 0;
  let sanity = 100, battery = 100, stamina = 100;
  let fusesHeld = 0, notesRead = 0, powerOn = false, rage = false;
  let stones = 0, coinsRun = 0, usedSprint = false, reportedTime = 0;
  let playTime = 0, channeling = false, channelT = 0;
  let hallu = null, dust = [], projectiles = [], flareT = 0;
  let flickerUntil = 0, saveTimer = 0, themeClock = 0, currentTheme = '';
  let pendingNoteItem = null, pendingChest = null;
  let keys = Object.create(null);
  let touchMove = { x: 0, y: 0, active: false };
  let mouse = { x: 0, y: 0, active: false };
  let fuseDots = [];
  let promptHTML = '';
  const timers = {
    heart: 0, whisper: 0, ambient: 0, hallu: 0, powerNoise: 0,
    step: 0, drag: 0, intro: 0, spawn: 0, batterySpawn: 0, save: 0, music: 0
  };
  let introQueue = [];
  let introIdx = 0;

  const settings = () => (Z.data && Z.data.settings) || {};

  /* ---------- چهرهٔ بازمانده و موجود ---------- */
  const avatarCache = Object.create(null);
  function avatarImage(file) {
    if (!file) return null;
    let img = avatarCache[file];
    if (!img) {
      img = new Image();
      img.decoding = 'async';
      img.src = file;
      avatarCache[file] = img;
    }
    return img.complete && img.naturalWidth ? img : null;
  }

  function playerAvatar() {
    const c = Z.currentCharacter ? Z.currentCharacter() : null;
    return c ? { img: avatarImage(c.file), accent: c.accent } : { img: null, accent: '#6fe0c0' };
  }

  function creatureAvatar() {
    const c = Z.CREATURE || null;
    return c ? { img: avatarImage(c.file), accent: c.accent || '#ff7a70' } : { img: null, accent: '#ff7a70' };
  }

  /* ---------- ارجاع عناصر ---------- */
  function bindDOM() {
    const $ = Z.$;
    refs = {
      game: $('game'), grain: $('grain'), vignette: $('vignette'),
      danger: $('dangerFx'), flash: $('flash'), hud: $('hud'),
      runMode: $('runMode'), runTimer: $('runTimer'), runCoins: $('runCoins'),
      stonesHud: $('stonesHud'), objective: $('objective'), status: $('statusBadge'),
      fuseWrap: $('fuseWrap'), fuseCount: $('fuseCount'), fuseDots: $('fuseDots'),
      batteryFill: $('batteryFill'), batteryPct: $('batteryPct'),
      sanityFill: $('sanityFill'), sanityPct: $('sanityPct'),
      staminaFill: $('staminaFill'), staminaPct: $('staminaPct'),
      meterBattery: $('meterBattery'), meterSanity: $('meterSanity'), meterStamina: $('meterStamina'),
      minimapWrap: $('minimapWrap'), minimap: $('minimap'),
      channelWrap: $('channelWrap'), channelFill: $('channelFill'),
      prompt: $('prompt'), touch: $('touchControls'), joy: $('joy'), joyKnob: $('joyKnob')
    };
    cvs = refs.game;
    ctx = cvs.getContext('2d');
    lightCvs = document.createElement('canvas');
    lctx = lightCvs.getContext('2d');
    mctx = refs.minimap.getContext('2d');
  }

  /* ---------- اندازه و بافت ---------- */
  function resize() {
    if (!refs) return;
    const low = settings().quality === 'low';
    DPR = Math.min(low ? 1 : 2, window.devicePixelRatio || 1);
    VW = window.innerWidth;
    VH = window.innerHeight;
    ZOOM = VW < 620 ? 0.92 : VW < 900 ? 1.02 : VW < 1280 ? 1.1 : 1.18;
    cvs.width = Math.max(1, Math.floor(VW * DPR));
    cvs.height = Math.max(1, Math.floor(VH * DPR));
    lightCvs.width = cvs.width;
    lightCvs.height = cvs.height;
    makeGrain();
  }

  function makeGrain() {
    if (!refs || !refs.grain) return;
    if (refs.grain.dataset.ready) return;
    const c = document.createElement('canvas');
    c.width = 180; c.height = 180;
    const g = c.getContext('2d');
    const img = g.createImageData(180, 180);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = 120 + (Math.random() * 135 | 0);
      img.data[i] = v; img.data[i + 1] = v; img.data[i + 2] = v; img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    refs.grain.style.backgroundImage = 'url(' + c.toDataURL('image/png') + ')';
    refs.grain.dataset.ready = '1';
  }

  /* ---------- کمکی ---------- */
  function emitToast(msg, type, dur, title) {
    Z.bus.emit('toast', { msg, type: type || 'info', dur: dur || 2800, title });
  }

  function mods() { return Z.modifiers(); }

  function sourceStats() { return Z.data.stats; }

  function nearestEntity() {
    let best = null, bd = Infinity;
    for (const e of entities) {
      const d = dist(player.x, player.y, e.x, e.y);
      if (d < bd) { bd = d; best = e; }
    }
    return { entity: best, d: bd };
  }

  function exploredPct() {
    if (!world || !explored) return 0;
    let seen = 0;
    for (const f of world.floors) if (explored[f.y * world.cols + f.x]) seen++;
    return Math.round((seen / Math.max(1, world.floors.length)) * 100);
  }

  /* ---------- پیکربندی اجرا ---------- */
  function makeRunConfig(modeId, chapterId, seed) {
    const level = Z.data.profile.level || 1;
    const bonus = Math.min(0.12, Math.max(0, level - 1) * 0.008);
    let cfg, duration = 0, label = '', chapter = null;
    if (modeId === 'story') {
      chapter = Z.chapterById(chapterId || Z.data.story.current || 1) || Z.CHAPTERS[0];
      cfg = Object.assign({ chapterId: chapter.id }, chapter.config);
      cfg.enemySpeed = (cfg.enemySpeed || 1) + bonus;
      cfg.batteryDrain = (cfg.batteryDrain || 1) + bonus * 0.6;
      label = chapter.title;
      duration = 0;
    } else if (modeId === 'survival') {
      cfg = {
        chapterId: 1, fuses: 0, batteries: 4, notes: 4, enemies: 1,
        enemySpeed: 1.02 + bonus, hearing: 1.06, batteryDrain: 1.08 + bonus * 0.6,
        chests: 3, map: true, relics: 2
      };
      duration = 300;
      label = 'پنج دقیقه سکوت';
    } else if (modeId === 'challenge') {
      cfg = {
        chapterId: 2, fuses: 3, batteries: 2, notes: 2, enemies: 1,
        enemySpeed: 1.16 + bonus, hearing: 1.12, batteryDrain: 1.2 + bonus * 0.6,
        chests: 1, map: false, relics: 1
      };
      duration = 210;
      label = 'سه دقیقه و نیم';
    } else if (modeId === 'nightmare') {
      cfg = {
        chapterId: 6, fuses: 5, batteries: 1, notes: 4, enemies: 2,
        enemySpeed: 1.34 + bonus, hearing: 1.35, batteryDrain: 1.45 + bonus * 0.5,
        chests: 3, map: false, relics: 2
      };
      duration = 0;
      label = 'کابوس زنده';
    } else {
      cfg = {
        chapterId: 1, fuses: 0, batteries: 4, notes: 6, enemies: 0,
        enemySpeed: 1, hearing: 1, batteryDrain: 1, chests: 4, map: true, relics: 4
      };
      duration = 0;
      label = 'کاوش آزاد';
    }
    return {
      mode: modeId || 'story', chapterId: chapter ? chapter.id : (chapterId || 1),
      chapter, cfg, duration, label,
      seed: (seed >>> 0) || ((Math.random() * 4294967296) >>> 0) || 1
    };
  }

  /* ---------- ساخت موجود ---------- */
  function makeEntity(x, y, variant) {
    return {
      x, y, face: rand(0, TAU), variant: variant || 0,
      state: 'wander', path: null, pathIdx: 0, targetCell: null,
      lastKnown: null, huntTimer: 0, searchTimer: 0,
      repath: 0, wanderTarget: null, wanderTimer: 0,
      moveAcc: 0, dragAcc: 0, alerted: false, searchTarget: null
    };
  }

  function placeEntities(count) {
    const cells = world.floors.filter(f =>
      f.d > Math.max(10, world.maxD * 0.4) &&
      dist(f.x, f.y, world.start.x, world.start.y) > 10
    );
    for (let i = 0; i < count; i++) {
      const c = cells.length ? pick(cells) : pick(world.floors);
      entities.push(makeEntity(c.x * TILE + TILE / 2, c.y * TILE + TILE / 2, entities.length % 3));
    }
  }

  /* ---------- شروع بازی ---------- */
  function start(modeId, opts) {
    opts = opts || {};
    if (modeId !== 'story' && modeId !== 'survival' && modeId !== 'challenge' && modeId !== 'free' && modeId !== 'nightmare') {
      modeId = 'story';
    }
    const cfgRun = makeRunConfig(modeId, opts.chapterId, opts.seed);
    run = cfgRun;
    world = Z.buildWorld(cfgRun.cfg, cfgRun.seed);
    running = true;

    const sx = world.start.x * TILE + TILE / 2;
    const sy = world.start.y * TILE + TILE / 2;
    player = { x: sx, y: sy, angle: -Math.PI / 2, aim: -Math.PI / 2, stepAcc: 0, flashOn: true };
    gate = { x: world.gate.x * TILE + TILE / 2, y: world.gate.y * TILE + TILE / 2 };
    breaker = { x: world.breaker.x * TILE + TILE / 2, y: world.breaker.y * TILE + TILE / 2 };
    items = world.items.map(it => Object.assign({}, it));
    chests = world.chests.map(c => Object.assign({}, c));
    checkpoint = world.checkpoint ? Object.assign({}, world.checkpoint) : null;
    explored = new Uint8Array(world.cols * world.rows);
    entities = [];

    sanity = 100; battery = 100; stamina = 100;
    fusesHeld = 0; notesRead = 0; powerOn = false; rage = false;
    playTime = 0; reportedTime = 0; channeling = false; channelT = 0;
    stones = 0; coinsRun = 0; usedSprint = false;
    projectiles = []; flareT = 0; hallu = null; shakeAmp = 0;
    echoCd = 0; echoPulse = 0;
    pendingNoteItem = null; pendingChest = null;
    camX = player.x; camY = player.y;
    saveTimer = 0; themeClock = 0; currentTheme = '';
    mapOpen = false; particles = []; hudClock = 0; autoSaveClock = 0;
    lastPromptKind = ''; channeling = false; channelT = 0;
    hideOverlays();

    if (modeId !== 'free') {
      const baseCount = Math.max(0, cfgRun.cfg.enemies || 0);
      for (let i = 0; i < baseCount; i++) {
        const ent = world.entities[i];
        if (ent) entities.push(makeEntity(ent.x, ent.y, ent.variant != null ? ent.variant : i % 3));
      }
      if (modeId === 'survival' && opts.snapshot) {
        const waves = Math.floor((opts.snapshot.playTime || 0) / 60);
        if (waves > 0) placeEntities(waves);
      }
    } else {
      powerOn = true;
    }

    if (opts.snapshot) applySnapshot(opts.snapshot);
    else Z.recordRunStart();

    dust = [];
    for (let i = 0; i < 70; i++) {
      dust.push({
        x: player.x + rand(-500, 500), y: player.y + rand(-380, 380),
        vx: rand(-3, 3), vy: rand(-2, 2), r: rand(0.5, 1.7), a: rand(0.04, 0.16)
      });
    }

    resetTimers();
    Z.Audio.init();
    Z.Audio.applyVolumes();
    Z.Audio.setDanger(0);
    Z.Audio.setDuck(1);
    Z.Music.play(modeId === 'free' ? 'explore' : 'story');
    currentTheme = modeId === 'free' ? 'explore' : 'story';

    document.body.classList.add('in-game');
    document.body.classList.toggle('touch-mode', 'ontouchstart' in window);
    refs.hud.hidden = false;
    refs.minimapWrap.hidden = true;
    refs.channelWrap.hidden = true;
    refs.flash.style.opacity = '0';
    refs.grain.style.opacity = '0.06';
    document.body.classList.toggle('reduce-fx', !!settings().reduceFx);

    buildFuseDots(cfgRun.cfg.fuses || 0);
    updateHUD();
    updateObjective();
    setStatus('سکوت', false);
    setPrompt('');
    introQueue = buildIntroQueue();
    introIdx = 0;

    mode = 'playing';
    lastFrame = performance.now();
    Z.bus.emit('run-start', {
      mode: modeId, chapterId: run.chapterId, label: run.label,
      resumed: !!opts.snapshot, duration: run.duration
    });
    if (opts.snapshot) emitToast('ادامهٔ بازی از آخرین نقطه', 'good', 2600);
    else if (modeId === 'free') emitToast('کاوش آزاد آغاز شد. عجله‌ای نیست.', 'info', 3000);
    else emitToast('چراغ‌قوه با F روشن و خاموش می‌شود. صدای قدم‌هایت را کنترل کن.', 'info', 3800);
  }

  function buildIntroQueue() {
    if (!run) return [];
    if (run.mode === 'survival') return [
      { at: 0.8, msg: 'پنج دقیقه زنده بمان. هر دقیقه یک موجود بیدار می‌شود.' },
      { at: 5.4, msg: 'باتری‌ها دوباره ظاهر می‌شوند؛ از صندوق‌ها غنیمت بگیر.' },
      { at: 10, msg: 'سنگ (Q) صدا ایجاد می‌کند؛ موجود را جای دیگری بفرست.', cls: 'good' }
    ];
    if (run.mode === 'challenge') return [
      { at: 0.8, msg: 'سه دقیقه و نیم وقت داری. سه فیوز پیدا کن و از دروازه فرار کن.' },
      { at: 5.4, msg: 'نقشه‌ای در کار نیست. به صدای پمپ‌ها گوش بده.' },
      { at: 10, msg: 'او سریع‌تر از داستان است. دویدن زیاد او را جذب می‌کند.', cls: 'danger' }
    ];
    if (run.mode === 'nightmare') return [
      { at: 0.8, msg: 'کابوس شروع شد. نقشه‌ای در کار نیست و هر صدا خطرناک است.', cls: 'danger' },
      { at: 5.5, msg: 'دو موجود گرسنه در تاریکی هستند. سنگ و سکوت بهترین دوستت‌اند.', cls: 'danger' },
      { at: 10.5, msg: 'با R می‌توانی پژواک صوتی بفرستی؛ اطراف را می‌بینی اما صدا هم می‌سازی.', cls: 'good' }
    ];
    if (run.mode === 'free') return [
      { at: 0.8, msg: 'کاوش کن، صندوق‌ها را باز کن و یادداشت‌ها را بخوان.' },
      { at: 5.4, msg: 'هیچ موجودی این‌جا نیست. برای پایان کاوش به دروازه برو.' }
    ];
    return [
      { at: 0.9, msg: 'فیوزها را پیدا کن و برق دروازه را برگردان.' },
      { at: 5.6, msg: 'چراغ‌قوه باتری مصرف می‌کند؛ در تاریکی آرامشت را از دست می‌دهی.' },
      { at: 10.4, msg: 'آن چیز کور است؛ صدای قدم‌هایت را می‌شنود. خزیدن (Ctrl) بی‌صداست.', cls: 'danger' },
      { at: 15, msg: 'سنگ (Q) صدای فریبنده ایجاد می‌کند. از آن استفاده کن.', cls: 'good' }
    ];
  }

  function resetTimers() {
    timers.heart = 0;
    timers.whisper = rand(8, 14);
    timers.ambient = rand(6, 12);
    timers.hallu = rand(9, 16);
    timers.powerNoise = 0;
    timers.step = 0;
    timers.drag = 0;
    timers.spawn = 60;
    timers.batterySpawn = 42;
    timers.save = 20;
    timers.music = 0;
  }

  /* ---------- اسنپ‌شات ---------- */
  function packBits(arr) {
    let out = '';
    for (let i = 0; i < arr.length; i++) out += arr[i] ? '1' : '0';
    return out;
  }

  function readBits(str, length) {
    const arr = new Uint8Array(length);
    if (typeof str !== 'string') return arr;
    for (let i = 0; i < length && i < str.length; i++) arr[i] = str.charCodeAt(i) === 49 ? 1 : 0;
    return arr;
  }

  function applySnapshot(snap) {
    if (!snap) return;
    try {
      if (snap.player) {
        player.x = clamp(snap.player.x, PLAYER_R, world.pixelW - PLAYER_R);
        player.y = clamp(snap.player.y, PLAYER_R, world.pixelH - PLAYER_R);
        player.angle = snap.player.angle || player.angle;
        player.aim = snap.player.aim || player.angle;
      }
      battery = clamp(snap.battery != null ? snap.battery : 100, 0, 100);
      sanity = clamp(snap.sanity != null ? snap.sanity : 100, 5, 100);
      stamina = clamp(snap.stamina != null ? snap.stamina : 100, 0, 100);
      fusesHeld = Math.min(snap.fusesHeld || 0, run.cfg.fuses || 0);
      notesRead = snap.notesRead || 0;
      powerOn = run.mode === 'free' ? true : !!snap.powerOn;
      playTime = snap.playTime || 0;
      reportedTime = snap.reportedTime || 0;
      stones = snap.stones || 0;
      coinsRun = snap.coinsRun || 0;
      usedSprint = !!snap.usedSprint;
      if (snap.explored) explored = readBits(snap.explored, world.cols * world.rows);
      if (Array.isArray(snap.itemsTaken)) {
        snap.itemsTaken.forEach((v, i) => { if (items[i]) items[i].taken = !!v; });
      }
      if (Array.isArray(snap.chestsTaken)) {
        snap.chestsTaken.forEach((v, i) => { if (chests[i]) chests[i].taken = !!v; });
      }
      if (snap.checkpointUsed && checkpoint) checkpoint.used = true;
      if (Array.isArray(snap.entities) && snap.entities.length) {
        entities = snap.entities.map(e => {
          const ent = makeEntity(e.x, e.y, e.variant);
          ent.face = e.face || ent.face;
          ent.state = e.state === 'hunt' ? 'search' : (e.state || 'wander');
          ent.huntTimer = 0;
          ent.searchTimer = rand(2, 4);
          return ent;
        });
      }
      camX = player.x; camY = player.y;
      if (powerOn && run.mode !== 'free') rage = true;
    } catch (e) {
      console.warn('checkpoint apply failed', e);
    }
  }

  function saveRun() {
    if (!run || !world || !player) return;
    if (mode === 'dead' || mode === 'win' || mode === 'menu') return;
    const snap = {
      v: 1,
      mode: run.mode,
      chapterId: run.chapterId,
      seed: run.seed,
      savedAt: Date.now(),
      player: { x: player.x, y: player.y, angle: player.angle, aim: player.aim },
      battery, sanity, stamina, fusesHeld, notesRead, powerOn,
      playTime, reportedTime, stones, coinsRun, usedSprint,
      explored: packBits(explored),
      itemsTaken: items.map(i => i.taken ? 1 : 0),
      chestsTaken: chests.map(c => c.taken ? 1 : 0),
      checkpointUsed: checkpoint ? !!checkpoint.used : false,
      entities: entities.slice(0, 8).map(e => ({ x: e.x, y: e.y, face: e.face, state: e.state, variant: e.variant }))
    };
    Z.saveCheckpoint(snap);
    saveTimer = 20;
  }

  function resume() {
    const snap = Z.data.lastRun;
    if (!snap || !snap.mode) {
      emitToast('نقطهٔ ذخیره‌ای پیدا نشد.', 'danger');
      return false;
    }
    start(snap.mode, { chapterId: snap.chapterId, seed: snap.seed, snapshot: snap });
    return true;
  }

  function restart() {
    if (!run) return;
    const m = run.mode, c = run.chapterId;
    Z.clearCheckpoint();
    Z.bus.emit('engine-overlay-close');
    start(m, { chapterId: c });
  }

  function nextChapterRun() {
    if (!run) return false;
    if (run.mode !== 'story') return false;
    const next = run.chapterId + 1;
    if (!Z.chapterById(next) || !Z.isChapterUnlocked(next)) return false;
    Z.clearCheckpoint();
    start('story', { chapterId: next });
    return true;
  }

  function quitToMenu(save) {
    if (save !== false && run && (mode === 'playing' || mode === 'paused' || mode === 'note' || mode === 'chest')) {
      saveRun();
    }
    running = false;
    mode = 'menu';
    run = null;
    world = null;
    player = null;
    entities = [];
    items = [];
    chests = [];
    channeling = false;
    Z.Audio.setDuck(1);
    Z.Audio.setDanger(0);
    Z.Music.play('menu');
    currentTheme = 'menu';
    document.body.classList.remove('in-game');
    if (refs) {
      refs.hud.hidden = true;
      refs.minimapWrap.hidden = true;
      refs.channelWrap.hidden = true;
      refs.danger.style.opacity = '0';
      refs.flash.style.opacity = '0';
      setPrompt('');
    }
    clearKeys();
    hideOverlays();
    Z.bus.emit('engine-quit');
  }

  /* ---------- HUD ---------- */
  function buildFuseDots(total) {
    if (!refs) return;
    refs.fuseWrap.hidden = !total;
    refs.fuseDots.innerHTML = '';
    fuseDots = [];
    for (let i = 0; i < total; i++) {
      const dot = document.createElement('i');
      dot.className = 'fuse-dot';
      refs.fuseDots.appendChild(dot);
      fuseDots.push(dot);
    }
    if (refs.fuseCount) refs.fuseCount.textContent = fa(fusesHeld) + ' / ' + fa(total);
  }

  function updateHUD() {
    if (!refs) return;
    const b = clamp(battery, 0, 100);
    refs.batteryFill.style.width = b + '%';
    refs.batteryPct.textContent = fa(Math.round(b)) + '٪';
    refs.meterBattery.classList.toggle('low', b < 20);

    const s = clamp(sanity, 0, 100);
    refs.sanityFill.style.width = s + '%';
    refs.sanityPct.textContent = fa(Math.round(s)) + '٪';
    refs.meterSanity.classList.toggle('low', s < 30);

    const st = clamp(stamina, 0, 100);
    refs.staminaFill.style.width = st + '%';
    refs.staminaPct.textContent = fa(Math.round(st)) + '٪';
    refs.meterStamina.classList.toggle('low', st < 18);

    if (refs.fuseCount) refs.fuseCount.textContent = fa(fusesHeld) + ' / ' + fa(run ? (run.cfg.fuses || 0) : 0);
    fuseDots.forEach((d, i) => d.classList.toggle('lit', i < fusesHeld));
    if (refs.runCoins) refs.runCoins.textContent = fa(coinsRun);
    if (refs.stonesHud) refs.stonesHud.textContent = fa(stones + Z.itemCount('stone'));
    if (refs.runMode && run) refs.runMode.textContent = (Z.MODES[run.mode] || {}).short || 'بازی';
    if (refs.runTimer && run) refs.runTimer.textContent = timerText();
    if (refs.runTimer) refs.runTimer.parentElement.classList.toggle('urgent', !!(run && run.duration && timeLeft() <= 30));
  }

  function timeLeft() {
    if (!run || !run.duration) return 0;
    return Math.max(0, run.duration - playTime);
  }

  function timerText() {
    if (!run) return '۰:۰۰';
    if (run.duration) return faClock(timeLeft());
    return faClock(playTime);
  }

  function updateObjective() {
    if (!refs || !run) return;
    let text = '';
    if (run.mode === 'survival') {
      const wave = Math.floor(playTime / 60) + 1;
      text = 'زنده بمان — موج ' + fa(wave) + ' تا ' + faClock(timeLeft());
    } else if (run.mode === 'free') {
      text = 'کاوش: ' + fa(exploredPct()) + '٪ — صندوق‌ها و یادگارها را پیدا کن؛ برای پایان به دروازه برو.';
    } else if (powerOn) {
      text = 'دروازه باز شد — فرار کن!';
    } else if (fusesHeld >= (run.cfg.fuses || 0)) {
      text = 'همهٔ فیوزها را داری. تابلو برق نزدیک دروازه است.';
    } else {
      text = 'فیوز پیدا کن (' + fa(fusesHeld) + ' از ' + fa(run.cfg.fuses || 0) + '). برق دروازه را وصل کن.';
    }
    if (refs.objective.textContent !== text) refs.objective.textContent = text;
  }

  function setStatus(text, danger) {
    if (!refs) return;
    if (refs.status.textContent === text && refs.status.classList.contains('danger') === !!danger) return;
    refs.status.textContent = text;
    refs.status.classList.toggle('danger', !!danger);
  }

  function setPrompt(html) {
    if (!refs) return;
    if (html === promptHTML) return;
    promptHTML = html;
    if (html) {
      refs.prompt.innerHTML = html;
      refs.prompt.classList.add('show');
    } else {
      refs.prompt.classList.remove('show');
    }
  }

  function clearKeys() {
    for (const k in keys) delete keys[k];
    touchMove.x = 0; touchMove.y = 0; touchMove.active = false;
    if (refs && refs.joyKnob) refs.joyKnob.style.transform = '';
  }

  /* ---------- پخش موسیقی صحنه ---------- */
  function updateMusic(dt) {
    if (!run || !Z.Music) return;
    timers.music -= dt;
    if (timers.music > 0) return;
    timers.music = 1.4;
    const near = nearestEntity();
    let target;
    if (rage || (near.entity && near.entity.state === 'hunt')) target = 'chase';
    else if (near.d < 380 || sanity < 36) target = 'tension';
    else target = run.mode === 'free' ? 'explore' : 'story';
    if (target !== currentTheme) {
      currentTheme = target;
      Z.Music.play(target);
    }
  }

  /* ---------- دروازه و تابلو ---------- */
  function startChannel() {
    if (channeling || powerOn) return;
    channeling = true;
    channelT = 0;
    refs.channelWrap.hidden = false;
    refs.channelFill.style.width = '0%';
    timers.powerNoise = 0;
    setPrompt('');
    Z.Audio.click();
    Z.Audio.tone(145, 0.4, 0.05, 'square', 0, 90);
  }

  function completePower() {
    channeling = false;
    refs.channelWrap.hidden = true;
    powerOn = true;
    rage = run.mode === 'free' ? false : true;
    for (const e of entities) {
      e.state = 'hunt';
      e.lastKnown = { x: player.x, y: player.y };
      e.huntTimer = 9999;
      e.repath = 0;
      e.path = null;
      e.alerted = true;
    }
    Z.Audio.power();
    Z.Audio.sting();
    shakeAmp = 1.2;
    sanity = Math.min(100, sanity + 8);
    updateObjective();
    emitToast('برق وصل شد. دروازه باز است — فرار کن!', 'danger', 4200);
    saveRun();
  }

  /* ---------- نقطهٔ امن ---------- */
  function restAtCheckpoint() {
    if (!checkpoint) return;
    checkpoint.used = true;
    battery = Math.min(100, battery + 28);
    sanity = Math.min(100, sanity + 30);
    stamina = 100;
    Z.Audio.checkpoint();
    updateHUD();
    saveRun();
    emitToast('نقطهٔ امن ثبت شد. باتری و آرامش بازیابی شد.', 'good', 3200, 'ذخیره شد');
  }

  /* =========================================================
     ادامهٔ موتور: ورودی، هوش موجود، بازی‌گردانی و تصویرسازی
     ========================================================= */

  let mapOpen = false;
  let particles = [];
  let echoCd = 0;
  let echoPulse = 0;
  let echoPulseX = 0;
  let echoPulseY = 0;
  let bound = false;
  let hudClock = 0;
  let autoSaveClock = 0;
  let touchPointer = null;
  let lastPromptKind = '';

  /* ---------- کمکی‌های هندسی ---------- */
  function angLerp(a, b, t) {
    let d = (b - a + Math.PI) % TAU - Math.PI;
    if (d < -Math.PI) d += TAU;
    return a + d * t;
  }

  function hash2(x, y) {
    let h = (x * 374761393 + y * 668265263) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  }

  function cellOf(o) {
    return { x: Math.floor(o.x / TILE), y: Math.floor(o.y / TILE) };
  }

  function isWallCell(x, y) {
    if (!world || x < 0 || y < 0 || x >= world.cols || y >= world.rows) return true;
    return world.grid[y * world.cols + x] === 0;
  }

  function isFloorAt(x, y) {
    return !isWallCell(x, y);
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

  function hasLOS(x1, y1, x2, y2) {
    const d = Math.hypot(x2 - x1, y2 - y1);
    const steps = Math.max(1, Math.ceil(d / 9));
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      if (isWallCell(Math.floor((x1 + (x2 - x1) * t) / TILE), Math.floor((y1 + (y2 - y1) * t) / TILE))) return false;
    }
    return true;
  }

  function bfsPath(sx, sy, tx, ty) {
    if (!world) return null;
    const { cols, rows, grid } = world;
    if (tx < 0 || ty < 0 || tx >= cols || ty >= rows) return null;
    const si = sy * cols + sx, ti = ty * cols + tx;
    if (si < 0 || ti < 0 || si >= grid.length || ti >= grid.length) return null;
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
    let cur = ti, guard = 0;
    while (cur !== si && guard++ < cols * rows) {
      path.push({ x: cur % cols, y: (cur / cols) | 0 });
      cur = prev[cur];
    }
    path.reverse();
    return path;
  }

  function pickNearCell(cx, cy, radius) {
    for (let i = 0; i < 36; i++) {
      const nx = cx + randi(-radius, radius);
      const ny = cy + randi(-radius, radius);
      if (nx > 0 && ny > 0 && nx < world.cols - 1 && ny < world.rows - 1 && world.grid[ny * world.cols + nx] === 1) {
        return { x: nx, y: ny };
      }
    }
    return { x: cx, y: cy };
  }

  function nearestUncollectedItem(maxD) {
    let best = null, bd = maxD;
    for (const it of items) {
      if (it.taken) continue;
      const d = dist(player.x, player.y, it.x, it.y);
      if (d < bd) { bd = d; best = it; }
    }
    return best;
  }

  function nearestChest(maxD) {
    let best = null, bd = maxD;
    for (const c of chests) {
      if (c.taken) continue;
      const d = dist(player.x, player.y, c.x, c.y);
      if (d < bd) { bd = d; best = c; }
    }
    return best;
  }

  /* ---------- ورودی ---------- */
  function isTypingTarget(el) {
    return el && el.tagName && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName);
  }

  function wakeAudio() {
    if (Z.Audio) {
      Z.Audio.init();
      Z.Audio.applyVolumes();
    }
  }

  function onKeyDown(e) {
    if (isTypingTarget(e.target)) return;
    const k = e.key.toLowerCase();
    const code = e.code || '';
    if (['tab', ' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) e.preventDefault();
    if (e.repeat) return;
    wakeAudio();

    if (k === 'escape') {
      if (mode === 'note') { closeNote(); return; }
      if (mode === 'paused') { togglePause(); return; }
      if (mode === 'playing') { togglePause(); return; }
      return;
    }
    if (mode !== 'playing') return;

    if (k === 'tab') { toggleMap(); return; }
    if (k === 'f') { toggleFlash(); return; }
    if (k === 'e') { interact(); return; }
    if (k === 'q' || k === ' ') { throwStone(); return; }
    if (k === 'r') { doEchoPing(); return; }
    if (k === 'm') {
      const muted = Z.Audio.toggleMute();
      if (Z.data && Z.data.settings) Z.data.settings.muted = muted;
      Z.persist();
      Z.bus.emit('mute-changed', muted);
      emitToast(muted ? 'صدا خاموش شد.' : 'صدا روشن شد.', 'info', 1400);
      return;
    }
    if (k === 'shift' || k === 'control' || k === 'alt') { keys[k] = true; return; }
    if (code === 'ShiftLeft' || code === 'ShiftRight') { keys.shift = true; return; }
    if (code === 'ControlLeft' || code === 'ControlRight') { keys.control = true; return; }
    keys[k] = true;
  }

  function onKeyUp(e) {
    const k = e.key.toLowerCase();
    delete keys[k];
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') delete keys.shift;
    if (e.code === 'ControlLeft' || e.code === 'ControlRight') delete keys.control;
  }

  function onPointerMove(e) {
    if (e.pointerType === 'touch') return;
    mouse.x = e.clientX;
    mouse.y = e.clientY;
    mouse.active = true;
  }

  function onPointerDown(e) {
    wakeAudio();
    if (e.target === cvs) {
      mouse.x = e.clientX;
      mouse.y = e.clientY;
      mouse.active = true;
    }
  }

  function bindTouch() {
    const joy = refs.joy;
    if (joy) {
      const moveJoy = e => {
        if (touchPointer == null || e.pointerId !== touchPointer) return;
        const r = joy.getBoundingClientRect();
        const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        let dx = e.clientX - cx, dy = e.clientY - cy;
        const max = r.width * 0.34;
        const m = Math.hypot(dx, dy);
        if (m > max) { dx = dx / m * max; dy = dy / m * max; }
        touchMove.x = dx / max;
        touchMove.y = dy / max;
        touchMove.active = Math.hypot(touchMove.x, touchMove.y) > 0.12;
        if (refs.joyKnob) refs.joyKnob.style.transform = 'translate(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px)';
      };
      const endJoy = e => {
        if (e.pointerId !== touchPointer) return;
        touchPointer = null;
        touchMove.x = 0; touchMove.y = 0; touchMove.active = false;
        if (refs.joyKnob) refs.joyKnob.style.transform = '';
      };
      joy.addEventListener('pointerdown', e => {
        if (mode !== 'playing') return;
        e.preventDefault();
        touchPointer = e.pointerId;
        try { joy.setPointerCapture(e.pointerId); } catch (err) { }
        moveJoy(e);
      });
      joy.addEventListener('pointermove', moveJoy);
      joy.addEventListener('pointerup', endJoy);
      joy.addEventListener('pointercancel', endJoy);
    }

    if (refs.touch) {
      refs.touch.addEventListener('click', e => {
        const btn = e.target.closest('[data-touch]');
        if (!btn) return;
        e.preventDefault();
        wakeAudio();
        const action = btn.dataset.touch;
        if (action === 'flash') toggleFlash();
        else if (action === 'interact') interact();
        else if (action === 'stone') throwStone();
        else if (action === 'map') toggleMap();
        else if (action === 'pause') togglePause();
      });
    }
  }

  function clearKeys() {
    for (const k in keys) delete keys[k];
    touchMove.x = 0; touchMove.y = 0; touchMove.active = false;
    if (refs && refs.joyKnob) refs.joyKnob.style.transform = '';
  }

  function toggleMap() {
    if (mode !== 'playing' && mode !== 'paused') return;
    mapOpen = !mapOpen;
    if (refs.minimapWrap) refs.minimapWrap.hidden = !mapOpen;
    Z.Audio.click();
  }

  function toggleFlash() {
    if (!player) return;
    if (battery <= 0) {
      player.flashOn = false;
      emitToast('باتری تمام شده. باتری یدکی پیدا کن.', 'danger', 2400);
      return;
    }
    player.flashOn = !player.flashOn;
    Z.Audio.click();
    makeNoise(player.x, player.y, 0.12);
    if (!player.flashOn) emitToast('چراغ خاموش شد. تاریکی آرامشت را می‌خورد.', 'info', 2000);
  }

  /* ---------- صدا و فریب ---------- */
  function makeNoise(x, y, intensity) {
    if (!entities.length || mode !== 'playing') return;
    const hmod = 1 + mods().hearing;
    const hear = 640 * intensity * (run.cfg.hearing || 1) * hmod;
    const soft = 260 * (run.cfg.hearing || 1) * hmod;
    for (const e of entities) {
      const d = dist(e.x, e.y, x, y);
      const wasHunt = e.state === 'hunt';
      if (d < hear) {
        e.state = 'hunt';
        e.lastKnown = { x, y };
        e.huntTimer = 4 + (intensity >= 0.9 ? 3.2 : 0);
        e.repath = 0;
        if (!wasHunt) {
          e.alerted = true;
          Z.Audio.sting();
          setStatus('او صدای تو را شنید', true);
          shakeAmp = Math.max(shakeAmp, 0.5);
        }
      } else if (d < soft && !wasHunt && intensity > 0.18) {
        e.state = 'search';
        e.lastKnown = { x, y };
        e.searchTarget = { x: Math.floor(x / TILE), y: Math.floor(y / TILE) };
        e.searchTimer = rand(3, 5.5);
        e.repath = 0;
      }
    }
  }

  function throwStone() {
    if (mode !== 'playing' || channeling) return;
    let usedRunStone = false;
    if (stones > 0) { stones--; usedRunStone = true; }
    else if (Z.itemCount('stone') > 0) {
      Z.removeItem('stone', 1);
      usedRunStone = true;
    }
    if (!usedRunStone) {
      Z.Audio.error();
      emitToast('سنگی نداری. در طبقه سنگ پیدا کن یا از کوله بردار.', 'info', 2300);
      return;
    }
    const a = player.aim;
    projectiles.push({
      x: player.x + Math.cos(a) * 17,
      y: player.y + Math.sin(a) * 17,
      vx: Math.cos(a) * 620,
      vy: Math.sin(a) * 620,
      life: 1.25,
      trail: 0
    });
    Z.Audio.throwStone();
    Z.data.stats.stonesThrown = (Z.data.stats.stonesThrown || 0) + 1;
    Z.track('stone', 1);
    Z.persist();
    updateHUD();
    makeNoise(player.x, player.y, 0.1);
  }

  function doEchoPing() {
    if (mode !== 'playing' || !player) return;
    if (echoCd > 0) {
      emitToast('پژواک هنوز آماده نیست... (' + fa(Math.ceil(echoCd)) + 'ث)', 'info', 900);
      Z.Audio.error();
      return;
    }
    echoCd = 18;
    echoPulse = 1;
    echoPulseX = player.x;
    echoPulseY = player.y;
    // reveal nearby area
    const cr = 7;
    const pc = Math.floor(player.x / TILE), pr = Math.floor(player.y / TILE);
    for (let dy = -cr; dy <= cr; dy++) {
      for (let dx = -cr; dx <= cr; dx++) {
        if (dx*dx + dy*dy > cr*cr) continue;
        const tx = pc + dx, ty = pr + dy;
        if (tx < 0 || ty < 0 || tx >= world.cols || ty >= world.rows) continue;
        explored[ty * world.cols + tx] = 1;
      }
    }
    mapOpen = true;
    if (refs.minimapWrap) refs.minimapWrap.hidden = false;
    Z.Audio.sting();
    Z.Audio.noise(0.5, 'bandpass', 900, 1.4, 0.08, 0.8);
    makeNoise(player.x, player.y, 1.25);
    shakeAmp = Math.max(shakeAmp, 0.35);
    spawnBurst(player.x, player.y, '#8bdac1', 18, 140);
    emitToast('پژواک صوتی فرستادی! اطراف نمایان شد... اما او هم شنید.', 'danger', 2200);
    updateHUD();
  }

  function stoneImpact(p) {
    Z.Audio.impact();
    makeNoise(p.x, p.y, 1.65);
    spawnBurst(p.x, p.y, '#d9c9a4', 7, 90);
    shakeAmp = Math.max(shakeAmp, 0.18);
    Z.bus.emit('stone-impact', { x: p.x, y: p.y });
  }

  function updateProjectiles(dt) {
    for (let i = projectiles.length - 1; i >= 0; i--) {
      const p = projectiles[i];
      p.life -= dt;
      p.trail -= dt;
      const nx = p.x + p.vx * dt;
      const ny = p.y + p.vy * dt;
      let hit = false;
      if (isWallCell(Math.floor(nx / TILE), Math.floor(p.y / TILE)) || isWallCell(Math.floor(p.x / TILE), Math.floor(ny / TILE))) {
        hit = true;
      } else {
        p.x = nx; p.y = ny;
      }
      if (p.trail <= 0) {
        p.trail = 0.035;
        particles.push({ x: p.x, y: p.y, vx: rand(-8, 8), vy: rand(-8, 8), life: 0.25, max: 0.25, r: rand(1, 2.2), color: '#cbbd9b' });
      }
      if (hit || p.life <= 0) {
        if (hit) stoneImpact(p);
        projectiles.splice(i, 1);
      }
    }
  }

  function spawnBurst(x, y, color, count, speed) {
    const n = settings().reduceFx ? Math.ceil(count * 0.35) : count;
    for (let i = 0; i < n; i++) {
      const a = rand(0, TAU), v = rand(speed * 0.2, speed);
      particles.push({
        x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
        life: rand(0.3, 0.75), max: 0.75, r: rand(1.1, 2.7), color
      });
    }
  }

  function updateParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) { particles.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.vx *= Math.pow(0.12, dt); p.vy *= Math.pow(0.12, dt);
    }
  }

  function triggerFlare() {
    flareT = 8;
    sanity = Math.min(100, sanity + 12);
    Z.Audio.flare();
    refs.flash.style.opacity = '0.55';
    setTimeout(() => { if (refs) refs.flash.style.opacity = '0'; }, 130);
    spawnBurst(player.x, player.y, '#ffe1a0', 22, 170);
    for (const e of entities) {
      const d = dist(e.x, e.y, player.x, player.y);
      if (d < 280) {
        e.state = 'search';
        e.huntTimer = 0;
        e.searchTimer = rand(4, 7);
        e.lastKnown = { x: e.x + rand(-240, 240), y: e.y + rand(-240, 240) };
        e.repath = 0;
        e.path = null;
      }
    }
    makeNoise(player.x, player.y, 0.8);
    updateHUD();
    emitToast('منور روشن شد. برای چند ثانیه همه‌جا روشن است.', 'good', 2400);
  }

  /* ---------- بازیکن ---------- */
  function updateCamera(dt) {
    if (!player) return;
    const k = 1 - Math.pow(0.0009, dt);
    camX = lerp(camX, player.x, k);
    camY = lerp(camY, player.y, k);
    const halfW = VW / (2 * ZOOM), halfH = VH / (2 * ZOOM);
    const mw = world.cols * TILE, mh = world.rows * TILE;
    if (mw > halfW * 2) camX = clamp(camX, halfW, mw - halfW); else camX = mw / 2;
    if (mh > halfH * 2) camY = clamp(camY, halfH, mh - halfH); else camY = mh / 2;
  }

  function updatePlayer(dt) {
    if (!player) return;
    if (channeling) {
      channelT += dt;
      refs.channelFill.style.width = Math.min(100, (channelT / CHANNEL_TIME) * 100) + '%';
      timers.powerNoise -= dt;
      if (timers.powerNoise <= 0) {
        timers.powerNoise = 0.5;
        makeNoise(player.x, player.y, 1.35);
      }
      if (channelT >= CHANNEL_TIME) completePower();
      updateCamera(dt);
      return;
    }

    let ix = 0, iy = 0;
    if (keys.w || keys.arrowup) iy -= 1;
    if (keys.s || keys.arrowdown) iy += 1;
    if (keys.a || keys.arrowleft) ix -= 1;
    if (keys.d || keys.arrowright) ix += 1;
    if (touchMove.active) { ix += touchMove.x; iy += touchMove.y; }
    const moving = Math.abs(ix) > 0.02 || Math.abs(iy) > 0.02;
    if (moving) {
      const m = Math.hypot(ix, iy) || 1;
      ix /= m; iy /= m;
    }

    const crouch = !!keys.control;
    const sprint = (!!keys.shift || (touchMove.active && Math.hypot(touchMove.x, touchMove.y) > 0.92)) && moving && !crouch && stamina > 1;
    if (sprint) {
      stamina = Math.max(0, stamina - 23 * dt);
      usedSprint = true;
    } else {
      stamina = Math.min(100, stamina + (crouch ? 9 : 14) * dt);
    }

    const baseSpeed = crouch ? 82 : sprint ? 248 : 154;
    const speed = baseSpeed * (1 + mods().moveSpeed);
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
    const stepLen = sprint ? 44 : crouch ? 66 : 46;
    if (player.stepAcc > stepLen) {
      player.stepAcc = 0;
      const noiseMul = 1 + mods().noise;
      Z.Audio.step(sprint ? 0.95 : crouch ? 0.16 : 0.5, crouch);
      makeNoise(player.x, player.y, (sprint ? 1.05 : crouch ? 0.1 : 0.46) * noiseMul);
      if (sprint) spawnBurst(player.x, player.y + 5, '#7f8b7c', 1, 25);
    }

    const lightOn = player.flashOn && battery > 0;
    if (lightOn) {
      battery = Math.max(0, battery - 1.12 * (run.cfg.batteryDrain || 1) * (1 + mods().batteryDrain) * dt);
      if (battery <= 0) {
        player.flashOn = false;
        emitToast('باتری تمام شد. تاریکی نزدیک است.', 'danger', 2600);
        Z.Audio.sting();
      }
    }

    if (flareT > 0) flareT = Math.max(0, flareT - dt);
    if (echoCd > 0) echoCd = Math.max(0, echoCd - dt);
    if (echoPulse > 0) echoPulse = Math.max(0, echoPulse - dt * 0.8);

    const near = nearestEntity();
    let ds = lightOn ? 0.38 : -1.55;
    ds += mods().sanityRegen * 3.2;
    ds -= clamp(1 - near.d / 430, 0, 1) * 5.4;
    if (near.entity && near.entity.state === 'hunt') ds -= 1.15;
    if (rage) ds -= 0.65;
    if (crouch) ds += 0.12;
    sanity = clamp(sanity + ds * dt, 5, 100);

    updateCamera(dt);
  }

  function updateEntity(e, dt) {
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

    if (flareT > 0) {
      const d = dist(e.x, e.y, player.x, player.y);
      if (d < 250 && e.state === 'hunt') {
        e.state = 'search';
        e.searchTimer = rand(1.4, 2.6);
        e.lastKnown = { x: e.x + rand(-140, 140), y: e.y + rand(-140, 140) };
        e.path = null;
        e.repath = 0;
      }
    }

    e.repath -= dt;
    if (e.repath <= 0) {
      e.repath = e.state === 'hunt' ? rand(0.28, 0.42) : rand(0.65, 1.05);
      let target = null;
      if (e.state === 'hunt' && e.lastKnown) {
        target = cellOf(e.lastKnown);
      } else if (e.state === 'search') {
        if (!e.searchTarget) e.searchTarget = cellOf(e);
        target = e.searchTarget;
      } else {
        if (e.wanderTimer <= 0 || !e.wanderTarget) {
          const f = pick(world.floors);
          e.wanderTarget = { x: f.x, y: f.y };
          e.wanderTimer = rand(5, 9);
        }
        target = e.wanderTarget;
      }
      if (target) {
        const same = e.targetCell && e.targetCell.x === target.x && e.targetCell.y === target.y;
        if (!same || !e.path) {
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

    const variantMul = e.variant === 1 ? 1.06 : e.variant === 2 ? 0.94 : 1;
    const speed = (rage ? 174 : e.state === 'hunt' ? 154 : e.state === 'search' ? 80 : 46) *
      (run.cfg.enemySpeed || 1) * variantMul;
    if (e.path && e.pathIdx < e.path.length) {
      const node = e.path[e.pathIdx];
      const wx = node.x * TILE + TILE / 2;
      const wy = node.y * TILE + TILE / 2;
      const dx = wx - e.x, dy = wy - e.y;
      const d = Math.hypot(dx, dy);
      const stepAmt = speed * dt;
      if (d <= Math.max(2, stepAmt)) {
        e.x = wx; e.y = wy;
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
      const ed = dist(e.x, e.y, player.x, player.y);
      if (e.dragAcc > 76 && ed < 520) {
        e.dragAcc = 0;
        Z.Audio.drag(clamp(1 - ed / 560, 0, 1));
      }
    }

    const ed = dist(e.x, e.y, player.x, player.y);
    if (ed < 25 && mode === 'playing') {
      die('او در تاریکی به تو رسید.');
    }
  }

  function updateEntities(dt) {
    for (const e of entities) {
      if (mode !== 'playing') return;
      updateEntity(e, dt);
    }
  }

  /* ---------- امواج بقا و باتری‌های تازه ---------- */
  function spawnSurvivalWave() {
    if (entities.length >= 8) return;
    const cands = world.floors.filter(f =>
      dist(f.x, f.y, player.x / TILE, player.y / TILE) > 13
    );
    if (!cands.length) return;
    for (let i = 0; i < 2 && entities.length < 8; i++) {
      const c = pick(cands);
      entities.push(makeEntity(c.x * TILE + TILE / 2, c.y * TILE + TILE / 2, entities.length % 3));
    }
    Z.Audio.sting();
    emitToast('یک موجود دیگر بیدار شد. صدای قدم‌هایش را می‌شنوی؟', 'danger', 3200);
  }

  function spawnBatteryPickup() {
    const cands = world.floors.filter(f => {
      const d = dist(f.x, f.y, player.x / TILE, player.y / TILE);
      return d > 7 && d < 24;
    });
    if (!cands.length) return;
    const c = pick(cands);
    items.push({
      type: 'battery', cx: c.x, cy: c.y,
      x: c.x * TILE + TILE / 2, y: c.y * TILE + TILE / 2,
      taken: false, phase: rand(0, TAU), spawned: true
    });
  }

  /* =========================================================
     تعامل با جهان، یادداشت، صندوق و نتیجهٔ اجرا
     ========================================================= */
  function hideOverlays() {
    ['noteModal', 'chestOverlay', 'pauseScreen', 'deathScreen', 'winScreen'].forEach(id => {
      const el = Z.$(id);
      if (el) el.hidden = true;
    });
  }

  function openNote(it) {
    const note = Z.NOTES[it.noteIndex] || Z.NOTES[0];
    if (!note) return;
    it.taken = true;
    notesRead++;
    const st = Z.data.stats;
    st.notesFound = (st.notesFound || 0) + 1;
    Z.track('note', 1);
    Z.checkAchievements();
    Z.Audio.note();
    mode = 'note';
    clearKeys();
    const title = Z.$('noteTitle'), body = Z.$('noteBody'), sign = Z.$('noteSign');
    if (title) title.textContent = note.title;
    if (body) body.innerHTML = note.paras.map(p => '<p>' + p + '</p>').join('');
    if (sign) sign.textContent = note.sign || '';
    const modal = Z.$('noteModal');
    if (modal) modal.hidden = false;
    Z.bus.emit('engine-note', { note });
    Z.bus.emit('note-open', { note });
    updateObjective();
    updateHUD();
    saveRun();
  }

  function closeNote() {
    if (mode !== 'note') return;
    const modal = Z.$('noteModal');
    if (modal) modal.hidden = true;
    mode = 'playing';
    lastFrame = performance.now();
    Z.bus.emit('note-close');
  }

  function statHTML(label, value) {
    return '<div class="stat"><b>' + value + '</b><span>' + label + '</span></div>';
  }

  function updatePrompt() {
    if (!player || mode !== 'playing' && mode !== 'paused') return;
    if (channeling) { setPrompt(''); return; }
    const it = nearestUncollectedItem(INTERACT_R);
    const ch = nearestChest(INTERACT_R + 10);
    let html = '', kind = '';
    if (it) {
      const labels = {
        fuse: 'برداشتن فیوز', battery: 'برداشتن باتری', note: 'خواندن یادداشت',
        coin: 'برداشتن سکه', stone: 'برداشتن سنگ', relic: 'برداشتن یادگار'
      };
      html = '<kbd>E</kbd> ' + (labels[it.type] || 'برداشتن');
      kind = 'item:' + it.type;
    } else if (ch) {
      html = '<kbd>E</kbd> باز کردن صندوق ' + (Z.CHESTS[ch.type] ? Z.CHESTS[ch.type].name : '');
      kind = 'chest';
    } else if (checkpoint && !checkpoint.used && dist(player.x, player.y, checkpoint.x, checkpoint.y) < INTERACT_R) {
      html = '<kbd>E</kbd> استراحت در نور چراغ — ذخیرهٔ بازی';
      kind = 'checkpoint';
    } else if (dist(player.x, player.y, breaker.x, breaker.y) < INTERACT_R) {
      kind = 'breaker';
      if (powerOn) html = 'برق وصل است.';
      else if (fusesHeld >= (run.cfg.fuses || 0)) html = '<kbd>E</kbd> وصل کردن برق دروازه';
      else html = 'فیوز کم داری — ' + fa(fusesHeld) + ' از ' + fa(run.cfg.fuses || 0);
    } else if (dist(player.x, player.y, gate.x, gate.y) < INTERACT_R + 18) {
      kind = 'gate';
      html = powerOn ? '<kbd>E</kbd> عبور از دروازه' : 'دروازهٔ بی‌برق. اول تابلو برق را وصل کن.';
    }
    if (kind !== lastPromptKind) {
      lastPromptKind = kind;
      setPrompt(html);
    } else if (html && promptHTML !== html) {
      setPrompt(html);
    }
  }

  function interact() {
    if (mode !== 'playing' || !player || channeling) return;
    wakeAudio();
    const it = nearestUncollectedItem(INTERACT_R);
    if (it) { pickupItem(it); return; }
    const ch = nearestChest(INTERACT_R + 10);
    if (ch) { openWorldChest(ch); return; }
    if (checkpoint && !checkpoint.used && dist(player.x, player.y, checkpoint.x, checkpoint.y) < INTERACT_R) {
      restAtCheckpoint();
      return;
    }
    if (dist(player.x, player.y, breaker.x, breaker.y) < INTERACT_R) {
      if (powerOn) { emitToast('برق از قبل وصل است.', 'info', 1600); return; }
      if (fusesHeld < (run.cfg.fuses || 0)) {
        Z.Audio.error();
        emitToast('هنوز ' + fa((run.cfg.fuses || 0) - fusesHeld) + ' فیوز کم داری.', 'danger', 2200);
        return;
      }
      startChannel();
      return;
    }
    if (dist(player.x, player.y, gate.x, gate.y) < INTERACT_R + 18) {
      if (powerOn) winRun();
      else {
        Z.Audio.error();
        emitToast('دروازه بی‌برق است. تابلو برق نزدیک دروازه است.', 'danger', 2400);
      }
    }
  }

  function pickupItem(it) {
    if (!it || it.taken) return;
    const p = { x: it.x, y: it.y };
    switch (it.type) {
      case 'fuse':
        it.taken = true;
        fusesHeld++;
        Z.data.stats.fusesFound = (Z.data.stats.fusesFound || 0) + 1;
        Z.track('fuse', 1);
        Z.Audio.fuse();
        spawnBurst(p.x, p.y, '#f4c069', 12, 90);
        emitToast('فیوز برداشته شد (' + fa(fusesHeld) + ' از ' + fa(run.cfg.fuses || 0) + ').', 'good', 1800);
        if (fusesHeld >= (run.cfg.fuses || 0)) emitToast('همهٔ فیوزها را داری. به تابلو برق برو.', 'gold', 3000);
        break;
      case 'battery':
        it.taken = true;
        if (Z.addItem('battery', 1, { silent: true })) {
          Z.bus.emit('item-gain', { id: 'battery', qty: 1 });
          emitToast('باتری یدکی برداشته شد.', 'good', 1600);
        } else {
          battery = clamp(battery + 20, 0, 100);
          emitToast('کوله پر بود؛ باتری همین‌جا شارژ شد.', 'info', 1800);
        }
        Z.Audio.pickup();
        spawnBurst(p.x, p.y, '#b5f5e4', 8, 70);
        break;
      case 'note':
        Z.Audio.note();
        openNote(it);
        return;
      case 'coin': {
        it.taken = true;
        const amount = Math.round((it.amount || 12) * (1 + mods().coinBonus));
        coinsRun += amount;
        Z.addCoins(amount, { track: true });
        Z.Audio.coin();
        spawnBurst(p.x, p.y, '#f4c069', 7, 65);
        emitToast(fa(amount) + ' سکه برداشته شد.', 'gold', 1200);
        break;
      }
      case 'stone':
        it.taken = true;
        stones++;
        Z.Audio.pickup();
        spawnBurst(p.x, p.y, '#cbbd9b', 5, 60);
        emitToast('یک سنگ برداشته شد. با Q پرتابش کن.', 'info', 1600);
        break;
      case 'relic':
        it.taken = true;
        if (Z.addItem(it.itemId, 1)) {
          const def = Z.ITEMS[it.itemId];
          emitToast('یادگار پیدا شد: ' + (def ? def.name : 'یادگار'), 'gold', 2400);
        }
        Z.Audio.pickup();
        spawnBurst(p.x, p.y, '#c08bff', 14, 95);
        break;
      default:
        it.taken = true;
    }
    updateHUD();
    updateObjective();
    saveRun();
  }

  function openWorldChest(c) {
    if (!c || c.taken || mode !== 'playing') return;
    c.taken = true;
    mode = 'chest';
    clearKeys();
    pendingChest = c;
    const res = Z.openChest(c.type, { free: true });
    if (!res.ok) {
      mode = 'playing';
      emitToast(res.msg || 'صندوق باز نشد.', 'danger', 2000);
      return;
    }
    Z.Audio.chestRattle();
    setTimeout(() => { if (Z.Audio) Z.Audio.chestOpen(); }, 260);
    spawnBurst(c.x, c.y, chestColor(c.type), 18, 120);
    updateHUD();
    updateObjective();
    saveRun();
    Z.bus.emit('chest-open', {
      type: c.type, chest: res.chest, rewards: res.rewards, source: 'world'
    });
  }

  function finishChest() {
    if (mode !== 'chest') return;
    const overlay = Z.$('chestOverlay');
    if (overlay) overlay.hidden = true;
    pendingChest = null;
    mode = 'playing';
    lastFrame = performance.now();
    Z.bus.emit('chest-closed');
  }

  function togglePause() {
    if (mode === 'playing') {
      mode = 'paused';
      clearKeys();
      saveRun();
      Z.Audio.setDuck(0.35);
      Z.Audio.uiClick();
      const card = Z.$('pauseStats');
      if (card) {
        card.innerHTML =
          statHTML('زمان', faClock(playTime)) +
          statHTML('فیوز', fa(fusesHeld) + '/' + fa(run.cfg.fuses || 0)) +
          statHTML('کاوش', fa(exploredPct()) + '٪');
      }
      const ps = Z.$('pauseScreen');
      if (ps) ps.hidden = false;
      Z.bus.emit('engine-pause', getRunInfo());
    } else if (mode === 'paused') {
      mode = 'playing';
      lastFrame = performance.now();
      Z.Audio.setDuck(1);
      Z.Audio.uiClick();
      const ps = Z.$('pauseScreen');
      if (ps) ps.hidden = true;
      Z.bus.emit('engine-resume');
    }
  }

  function reportPlaytime() {
    if (playTime > reportedTime) {
      Z.recordPlaytime(playTime - reportedTime);
      reportedTime = playTime;
    }
  }

  function runStatsHTML() {
    return statHTML('زمان', faClock(playTime)) +
      statHTML('فیوز', fa(fusesHeld) + '/' + fa(run.cfg.fuses || 0)) +
      statHTML('یادداشت', fa(notesRead)) +
      statHTML('کاوش', fa(exploredPct()) + '٪') +
      statHTML('سکه', fa(coinsRun)) +
      statHTML('سنگ', fa(stones));
  }

  function die(reason) {
    if (mode === 'dead' || mode === 'win' || mode === 'menu') return;
    mode = 'dead';
    running = false;
    clearKeys();
    channeling = false;
    if (refs.channelWrap) refs.channelWrap.hidden = true;
    reportPlaytime();
    const payout = 12 + Math.floor(playTime / 40) + Math.round(coinsRun * 0.25);
    Z.addCoins(payout);
    Z.recordDeath();
    Z.clearCheckpoint();
    Z.Audio.setDanger(0);
    Z.Audio.setDuck(1);
    Z.Music.play('menu');
    currentTheme = 'menu';
    shakeAmp = 1.8;
    const set = (id, txt) => { const el = Z.$(id); if (el) el.textContent = txt; };
    set('deathReason', reason || 'تاریکی از تو جلو زد.');
    const st = Z.$('deathStats');
    if (st) st.innerHTML = runStatsHTML() + statHTML('غرامت', fa(payout) + ' سکه');
    const screen = Z.$('deathScreen');
    if (screen) screen.hidden = false;
    updateHUD();
    Z.bus.emit('engine-death', Object.assign(getRunInfo(), { reason: reason || '', payout }));
  }

  function winRun() {
    if (mode === 'dead' || mode === 'win' || mode === 'menu') return;
    mode = 'win';
    running = false;
    clearKeys();
    channeling = false;
    if (refs.channelWrap) refs.channelWrap.hidden = true;
    reportPlaytime();
    Z.Audio.setDanger(0);
    Z.Audio.setDuck(1);
    Z.Music.play('victory');
    currentTheme = 'victory';
    Z.clearCheckpoint();
    Z.track('win', 1);

    let coins = 0, xp = 0, chest = null, firstClear = false, title = 'به نور رسیدی';
    if (run.mode === 'story') {
      const ch = run.chapter;
      firstClear = Z.completeChapter(run.chapterId, { noSprint: !usedSprint });
      Z.recordWin('story', { time: playTime });
      if (firstClear) {
        coins = ch ? ch.reward.coins : 0;
        xp = ch ? Math.round(ch.reward.xp * (1 + mods().xpBonus)) : 0;
        chest = ch && ch.reward.chest ? ch.reward.chest : null;
        title = 'فصل ' + fa(run.chapterId) + ' تمام شد';
      } else {
        coins = 45 + fusesHeld * 8;
        xp = 55;
        Z.addCoins(coins, { track: true });
        Z.addXp(Math.round(xp * (1 + mods().xpBonus)), { silent: true });
        title = 'دوباره از تاریکی بیرون آمدی';
      }
    } else if (run.mode === 'survival') {
      coins = 90 + Math.floor(playTime * 0.9);
      xp = 80 + Math.floor(playTime * 0.3);
      chest = 'rare';
      title = 'پنج دقیقه سکوت';
      Z.addCoins(coins, { track: true });
      Z.addXp(Math.round(xp * (1 + mods().xpBonus)), { silent: true });
      Z.addChest(chest);
      Z.recordWin('survival', { time: playTime });
    } else if (run.mode === 'challenge') {
      coins = 160 + Math.floor(timeLeft() * 1.8);
      xp = 140;
      chest = 'epic';
      title = 'سریع‌تر از تاریکی';
      Z.addCoins(coins, { track: true });
      Z.addXp(Math.round(xp * (1 + mods().xpBonus)), { silent: true });
      Z.addChest(chest);
      Z.recordWin('challenge', { time: playTime });
    } else if (run.mode === 'nightmare') {
      coins = 260 + fusesHeld * 20;
      xp = 260;
      chest = 'legendary';
      title = 'از کابوس گریختی';
      Z.addCoins(coins, { track: true });
      Z.addXp(Math.round(xp * (1 + mods().xpBonus)), { silent: true });
      Z.addChest(chest);
      Z.recordWin('nightmare', { time: playTime });
    } else {
      coins = 70 + exploredPct();
      xp = 90;
      chest = 'common';
      title = 'کاوش موفق';
      Z.addCoins(coins, { track: true });
      Z.addXp(Math.round(xp * (1 + mods().xpBonus)), { silent: true });
      Z.addChest(chest);
      Z.recordWin('free', { time: playTime });
    }
    Z.checkAchievements();
    Z.persist();

    const set = (id, txt) => { const el = Z.$(id); if (el) el.textContent = txt; };
    set('winKicker', run.mode === 'story' ? 'فصل ' + fa(run.chapterId) : 'اجرا تمام شد');
    set('winTitle', title);
    set('winSub', run.mode === 'story'
      ? (firstClear ? 'راه به طبقهٔ بعد باز شد. سارا هنوز آن پایین است.' : 'این فصل را قبلاً تمام کرده بودی؛ پاداش تکرار کم‌تر است.')
      : 'نور را دیدی و برگشتی. اما زیر زمین فراموش نمی‌کند.');
    const st = Z.$('winStats');
    if (st) st.innerHTML = runStatsHTML();
    const rw = Z.$('winRewards');
    if (rw) {
      rw.innerHTML =
        '<span class="chip gold"><svg class="ic"><use href="#i-coin"/></svg>' + fa(coins) + ' سکه</span>' +
        '<span class="chip teal"><svg class="ic"><use href="#i-star"/></svg>' + fa(xp) + ' تجربه</span>' +
        (chest ? '<span class="chip purple"><svg class="ic"><use href="#i-chest"/></svg>' + (Z.CHESTS[chest] ? Z.CHESTS[chest].name : 'صندوق') + '</span>' : '');
    }
    const nextBtn = Z.$('nextChapterBtn');
    if (nextBtn) {
      const canNext = run.mode === 'story' && Z.chapterById(run.chapterId + 1) && Z.isChapterUnlocked(run.chapterId + 1);
      nextBtn.hidden = !canNext;
    }
    const screen = Z.$('winScreen');
    if (screen) screen.hidden = false;
    updateHUD();
    Z.bus.emit('engine-win', Object.assign(getRunInfo(), {
      firstClear, coins, xp, chest, chapterId: run.chapterId, mode: run.mode
    }));
  }

  /* =========================================================
     حلقهٔ بازی
     ========================================================= */
  function markExplored() {
    if (!explored || !player) return;
    const cx = Math.floor(player.x / TILE), cy = Math.floor(player.y / TILE);
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const x = cx + dx, y = cy + dy;
        if (x < 0 || y < 0 || x >= world.cols || y >= world.rows) continue;
        if (dx * dx + dy * dy > 6) continue;
        if (world.grid[y * world.cols + x] === 1) explored[y * world.cols + x] = 1;
      }
    }
  }

  function update(dt) {
    if (!run || !world || !player) return;
    playTime += dt;
    autoSaveClock += dt;
    saveTimer -= dt;

    if (playTime - reportedTime >= 45) {
      Z.recordPlaytime(playTime - reportedTime);
      reportedTime = playTime;
    }

    markExplored();
    updatePlayer(dt);
    if (mode !== 'playing') return;
    updateProjectiles(dt);
    updateParticles(dt);
    updateEntities(dt);
    if (mode !== 'playing') return;

    if (timers.heart > 0) timers.heart -= dt;
    const near = nearestEntity();
    if (timers.heart <= 0 && (near.d < 620 || rage)) {
      const inten = clamp(1 - near.d / 620, 0, 1);
      timers.heart = lerp(1.15, 0.36, inten);
      Z.Audio.heart(inten);
    }
    const danger = rage ? 1 : clamp(1 - near.d / 520, 0, 1);
    if (refs.danger) refs.danger.style.opacity = (danger * 0.55).toFixed(2);
    if (timers.music > 0) timers.music -= dt;
    updateMusic(dt);

    if (near.d < 740) {
      const loud = danger > 0.55;
      setStatus(loud ? 'او نزدیک است' : 'او می‌شنود', danger > 0.3);
      if (refs.status && loud) refs.status.classList.add('danger');
    } else if (sanity < 32) setStatus('آرامشت را از دست می‌دهی', true);
    else if (player.flashOn && battery > 0) setStatus('سکوت', false);
    else setStatus('در تاریکی', sanity < 55);

    timers.whisper -= dt;
    if (timers.whisper <= 0) {
      timers.whisper = rand(10, 19);
      if (sanity < 70) Z.Audio.whisper(clamp(1 - sanity / 90, 0.15, 1));
    }
    timers.ambient -= dt;
    if (timers.ambient <= 0) {
      timers.ambient = rand(7, 15);
      if (Math.random() < 0.55) Z.Audio.drip(); else Z.Audio.clank();
    }
    timers.hallu -= dt;
    if (timers.hallu <= 0) {
      timers.hallu = rand(12, 22);
      if (sanity < 62 && entities.length) {
        hallu = {
          x: player.x + rand(-260, 260), y: player.y + rand(-220, 220),
          life: 1.6, face: rand(0, TAU), variant: randi(0, 2)
        };
        Z.Audio.whisper(clamp(1 - sanity / 100, 0.2, 0.9));
        shakeAmp = Math.max(shakeAmp, 0.25);
      }
    }
    if (hallu) {
      hallu.life -= dt;
      if (hallu.life <= 0) hallu = null;
    }

    timers.intro -= dt;
    while (introQueue.length && introIdx < introQueue.length && playTime >= introQueue[introIdx].at) {
      const msg = introQueue[introIdx++];
      if (settings().hints !== false) emitToast(msg.msg, msg.cls || 'info', 3600, 'راهنما');
    }

    if (run.mode === 'survival') {
      if (playTime >= timers.spawn) {
        timers.spawn += 60;
        spawnSurvivalWave();
      }
      if (playTime >= timers.batterySpawn) {
        timers.batterySpawn += 42;
        spawnBatteryPickup();
      }
      if (timeLeft() <= 0) { winRun(); return; }
    }
    if (run.mode === 'challenge' && timeLeft() <= 0) {
      die('زمان تمام شد. تاریکی ماند و تو نه.');
      return;
    }

    if (saveTimer <= 0) saveRun();
    hudClock -= dt;
    if (hudClock <= 0) {
      hudClock = 0.16;
      updateHUD();
      updateObjective();
      updatePrompt();
    }

    storeSanityFX();
  }

  let sanityFxClock = 0;
  function storeSanityFX() {
    sanityFxClock -= 0.016;
    if (!refs || !refs.vignette) return;
    const low = sanity < 42 ? (42 - sanity) / 42 : 0;
    const flicker = low > 0 && Math.random() < low * 0.16 ? rand(0.15, 0.45) : 0;
    refs.vignette.style.opacity = (0.9 + low * 0.08 + flicker).toFixed(2);
    if (refs.grain) refs.grain.style.opacity = (0.06 + low * 0.08).toFixed(2);
  }

  /* =========================================================
     تصویرسازی
     ========================================================= */
  const CHEST_COLORS = {
    common: '#cbb083', rare: '#67b7ff', epic: '#c08bff', legendary: '#ffcb63', secret: '#6fffe0'
  };
  function chestColor(type) { return CHEST_COLORS[type] || CHEST_COLORS.common; }

  function rr(g, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    g.beginPath();
    g.moveTo(x + rad, y);
    g.arcTo(x + w, y, x + w, y + h, rad);
    g.arcTo(x + w, y + h, x, y + h, rad);
    g.arcTo(x, y + h, x, y, rad);
    g.arcTo(x, y, x + w, y, rad);
    g.closePath();
  }

  function applyCamera(g, sx, sy) {
    g.translate(VW / 2 + sx, VH / 2 + sy);
    g.scale(ZOOM, ZOOM);
    g.translate(-camX, -camY);
  }

  function visibleBounds() {
    const hw = VW / (2 * ZOOM) + TILE * 2;
    const hh = VH / (2 * ZOOM) + TILE * 2;
    return {
      x0: Math.max(0, Math.floor((camX - hw) / TILE)),
      y0: Math.max(0, Math.floor((camY - hh) / TILE)),
      x1: Math.min(world.cols - 1, Math.ceil((camX + hw) / TILE)),
      y1: Math.min(world.rows - 1, Math.ceil((camY + hh) / TILE))
    };
  }

  function drawTiles(g, b) {
    for (let y = b.y0; y <= b.y1; y++) {
      for (let x = b.x0; x <= b.x1; x++) {
        const i = y * world.cols + x;
        const xx = x * TILE, yy = y * TILE;
        if (world.grid[i] === 0) {
          let nearFloor = false;
          if (x > 0 && world.grid[i - 1] === 1) nearFloor = true;
          else if (x < world.cols - 1 && world.grid[i + 1] === 1) nearFloor = true;
          else if (y > 0 && world.grid[i - world.cols] === 1) nearFloor = true;
          else if (y < world.rows - 1 && world.grid[i + world.cols] === 1) nearFloor = true;
          if (!nearFloor) continue;
          g.fillStyle = '#081310';
          g.fillRect(xx, yy, TILE, TILE);
          g.fillStyle = 'rgba(139, 218, 193, .022)';
          g.fillRect(xx + 2, yy + 2, TILE - 4, 3);
          g.strokeStyle = 'rgba(0, 0, 0, .35)';
          g.lineWidth = 1;
          g.strokeRect(xx + 1.5, yy + 1.5, TILE - 3, TILE - 3);
        } else {
          const h = hash2(x, y);
          const r = 19 + h * 9, gg = 36 + h * 10, bb = 31 + h * 8;
          g.fillStyle = 'rgb(' + (r | 0) + ',' + (gg | 0) + ',' + (bb | 0) + ')';
          g.fillRect(xx, yy, TILE, TILE);
          g.fillStyle = 'rgba(255, 255, 255, .018)';
          g.fillRect(xx + 1, yy + 1, TILE - 2, 2);
          g.strokeStyle = 'rgba(3, 10, 8, .22)';
          g.lineWidth = 1;
          g.strokeRect(xx + .5, yy + .5, TILE - 1, TILE - 1);
          if (h > 0.62) {
            g.strokeStyle = 'rgba(4, 12, 10, .3)';
            g.beginPath();
            g.moveTo(xx + 8 + h * 20, yy + 10);
            g.lineTo(xx + 15 + h * 16, yy + 23);
            g.lineTo(xx + 10 + h * 22, yy + 36);
            g.stroke();
          }
          if (h < 0.08) {
            g.fillStyle = 'rgba(111, 224, 192, .05)';
            g.fillRect(xx + 8, yy + 8, 3, 3);
          }
          // سایهٔ دیوارهای مجاور
          const shadow = g.createLinearGradient(xx, yy, xx, yy + 13);
          if (y > 0 && world.grid[i - world.cols] === 0) {
            shadow.addColorStop(0, 'rgba(0, 0, 0, .32)'); shadow.addColorStop(1, 'rgba(0, 0, 0, 0)');
            g.fillStyle = shadow; g.fillRect(xx, yy, TILE, 13);
          }
          if (y < world.rows - 1 && world.grid[i + world.cols] === 0) {
            const s2 = g.createLinearGradient(xx, yy + TILE, xx, yy + TILE - 11);
            s2.addColorStop(0, 'rgba(0, 0, 0, .26)'); s2.addColorStop(1, 'rgba(0, 0, 0, 0)');
            g.fillStyle = s2; g.fillRect(xx, yy + TILE - 11, TILE, 11);
          }
        }
      }
    }
  }

  function drawProp(g, p, x, y) {
    g.save();
    g.translate(x * TILE + TILE / 2, y * TILE + TILE / 2);
    g.rotate(p.rot || 0);
    if (p.type === 'papers') {
      g.fillStyle = 'rgba(205, 195, 170, .24)';
      g.fillRect(-10, -6, 16, 12);
      g.fillRect(-5, -9, 15, 11);
    } else if (p.type === 'pipe') {
      g.fillStyle = 'rgba(10, 18, 15, .6)';
      g.fillRect(-20, -4, 40, 8);
      g.fillStyle = 'rgba(139, 218, 193, .06)';
      g.fillRect(-20, -4, 40, 2);
    } else if (p.type === 'puddle') {
      g.fillStyle = 'rgba(20, 55, 58, .35)';
      g.beginPath(); g.ellipse(0, 0, 18 * (p.r || .7) * 1.5, 11 * (p.r || .7), 0, 0, TAU); g.fill();
      g.fillStyle = 'rgba(139, 218, 193, .06)';
      g.beginPath(); g.ellipse(-4, -2, 7, 3, 0, 0, TAU); g.fill();
    } else if (p.type === 'blood') {
      g.fillStyle = 'rgba(92, 22, 20, .42)';
      g.beginPath(); g.ellipse(0, 0, 15, 9, .3, 0, TAU); g.fill();
      g.beginPath(); g.ellipse(13, 6, 5, 3, 0, 0, TAU); g.fill();
      g.beginPath(); g.ellipse(-12, -5, 3, 2, 0, 0, TAU); g.fill();
    } else if (p.type === 'cable') {
      g.strokeStyle = 'rgba(8, 15, 12, .75)';
      g.lineWidth = 3;
      g.beginPath(); g.moveTo(-18, 8); g.quadraticCurveTo(0, -10, 18, 6); g.stroke();
    }
    g.restore();
  }

  function drawGate(g) {
    if (!gate) return;
    g.save();
    g.translate(gate.x, gate.y);
    const glow = powerOn ? 'rgba(244, 192, 105, .5)' : 'rgba(255, 122, 112, .22)';
    g.shadowColor = glow;
    g.shadowBlur = powerOn ? 22 : 8;
    g.fillStyle = '#111e19';
    rr(g, -31, -24, 62, 48, 6); g.fill();
    g.strokeStyle = powerOn ? 'rgba(244, 192, 105, .75)' : 'rgba(255, 122, 112, .42)';
    g.lineWidth = 2;
    g.stroke();
    g.fillStyle = powerOn ? 'rgba(244, 192, 105, .14)' : 'rgba(5, 12, 10, .8)';
    rr(g, -24, -17, 48, 34, 3); g.fill();
    g.strokeStyle = 'rgba(139, 218, 193, .14)';
    g.lineWidth = 1;
    for (let i = -12; i <= 12; i += 8) {
      g.beginPath(); g.moveTo(i, -14); g.lineTo(i, 14); g.stroke();
    }
    g.fillStyle = powerOn ? '#f4c069' : '#ff7a70';
    g.beginPath(); g.arc(20, 0, 2.6, 0, TAU); g.fill();
    g.restore();
    if (powerOn) {
      g.save();
      g.translate(gate.x, gate.y);
      g.globalCompositeOperation = 'lighter';
      const rg = g.createRadialGradient(0, 0, 4, 0, 0, 92);
      rg.addColorStop(0, 'rgba(244, 192, 105, .32)');
      rg.addColorStop(1, 'rgba(244, 192, 105, 0)');
      g.fillStyle = rg;
      g.beginPath(); g.arc(0, 0, 92, 0, TAU); g.fill();
      g.restore();
    }
  }

  function drawBreaker(g) {
    if (!breaker) return;
    g.save();
    g.translate(breaker.x, breaker.y);
    g.fillStyle = '#0d1915';
    rr(g, -13, -18, 26, 36, 4); g.fill();
    g.strokeStyle = powerOn ? 'rgba(143, 224, 164, .6)' : 'rgba(244, 192, 105, .5)';
    g.lineWidth = 1.5;
    g.stroke();
    g.fillStyle = powerOn ? '#8fe0a4' : '#f4c069';
    g.beginPath(); g.arc(-5, -9, 2.2, 0, TAU); g.fill();
    g.fillStyle = 'rgba(200, 210, 200, .18)';
    for (let i = 0; i < 4; i++) g.fillRect(-8, -2 + i * 5, 16, 2);
    g.strokeStyle = powerOn ? 'rgba(143, 224, 164, .8)' : 'rgba(244, 192, 105, .8)';
    g.lineWidth = 2.4;
    g.beginPath();
    g.moveTo(4, 5); g.lineTo(powerOn ? 9 : 7, powerOn ? -3 : 13);
    g.stroke();
    g.restore();
  }

  function drawCheckpoint(g) {
    if (!checkpoint) return;
    g.save();
    g.translate(checkpoint.x, checkpoint.y);
    const used = checkpoint.used;
    const warm = used ? 'rgba(143, 224, 164, ' : 'rgba(244, 192, 105, ';
    const pulse = .55 + Math.sin(globalT * 2.2) * .18;
    g.fillStyle = 'rgba(8, 15, 12, .8)';
    g.beginPath(); g.ellipse(0, 11, 12, 5, 0, 0, TAU); g.fill();
    g.fillStyle = '#1b2a24';
    g.fillRect(-2, -9, 4, 20);
    g.fillStyle = '#0d1a16';
    g.beginPath(); g.moveTo(-9, -9); g.lineTo(9, -9); g.lineTo(6, -17); g.lineTo(-6, -17); g.closePath(); g.fill();
    g.shadowColor = warm + '0.6)';
    g.shadowBlur = 16;
    g.fillStyle = warm + pulse + ')';
    g.beginPath(); g.ellipse(0, -9, 7, 4, 0, 0, TAU); g.fill();
    g.restore();
  }

  function drawItems(g) {
    for (const it of items) {
      if (it.taken) continue;
      if (Math.abs(it.x - camX) > VW / (2 * ZOOM) + 60 || Math.abs(it.y - camY) > VH / (2 * ZOOM) + 60) continue;
      const bob = Math.sin(globalT * 2.4 + (it.phase || 0)) * 1.8;
      g.save();
      g.translate(it.x, it.y + bob);
      if (it.type === 'fuse') {
        g.shadowColor = 'rgba(244, 192, 105, .8)'; g.shadowBlur = 12;
        g.fillStyle = '#d8a75f';
        rr(g, -7, -4, 14, 8, 2); g.fill();
        g.fillStyle = '#f9dfa5';
        g.fillRect(-10, -3, 3, 6); g.fillRect(7, -3, 3, 6);
        g.shadowBlur = 0;
        g.fillStyle = 'rgba(0,0,0,.4)';
        g.fillRect(-2, -4, 2, 8);
      } else if (it.type === 'battery') {
        g.shadowColor = 'rgba(111, 224, 192, .7)'; g.shadowBlur = 9;
        g.fillStyle = '#1e3a33';
        rr(g, -5, -8, 10, 16, 2); g.fill();
        g.fillStyle = '#6fe0c0';
        g.fillRect(-3, -10, 6, 3);
        g.fillStyle = 'rgba(185, 245, 228, .85)';
        g.fillRect(-5, -2, 10, 3);
        g.shadowBlur = 0;
      } else if (it.type === 'note') {
        g.rotate(-.18);
        g.fillStyle = '#d8c9a4';
        g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 5;
        rr(g, -7, -9, 14, 18, 1); g.fill();
        g.shadowBlur = 0;
        g.strokeStyle = 'rgba(80, 62, 32, .45)'; g.lineWidth = 1;
        for (let i = -4; i <= 4; i += 4) { g.beginPath(); g.moveTo(-4, i); g.lineTo(4, i); g.stroke(); }
      } else if (it.type === 'coin') {
        g.shadowColor = 'rgba(244, 192, 105, .85)'; g.shadowBlur = 9;
        g.fillStyle = '#f4c069';
        g.beginPath(); g.arc(0, 0, 5.5, 0, TAU); g.fill();
        g.fillStyle = '#f9dfa5';
        g.beginPath(); g.arc(-1.5, -1.5, 2.4, 0, TAU); g.fill();
        g.shadowBlur = 0;
      } else if (it.type === 'stone') {
        g.fillStyle = '#8b9187';
        g.beginPath();
        g.moveTo(-6, 3); g.lineTo(-3, -5); g.lineTo(3, -6); g.lineTo(7, 0); g.lineTo(4, 6); g.lineTo(-3, 5);
        g.closePath(); g.fill();
        g.fillStyle = 'rgba(255,255,255,.25)';
        g.beginPath(); g.arc(-1, -2, 1.4, 0, TAU); g.fill();
      } else if (it.type === 'relic') {
        g.shadowColor = 'rgba(192, 139, 255, .85)'; g.shadowBlur = 13;
        g.fillStyle = '#c08bff';
        g.beginPath();
        g.moveTo(0, -8); g.lineTo(8, 0); g.lineTo(0, 8); g.lineTo(-8, 0); g.closePath(); g.fill();
        g.fillStyle = 'rgba(255, 255, 255, .45)';
        g.beginPath(); g.moveTo(0, -8); g.lineTo(4, -1); g.lineTo(0, 2); g.lineTo(-4, -1); g.closePath(); g.fill();
        g.shadowBlur = 0;
      }
      g.restore();
    }
  }

  function drawChests(g) {
    for (const c of chests) {
      if (c.taken) continue;
      if (Math.abs(c.x - camX) > VW / (2 * ZOOM) + 90 || Math.abs(c.y - camY) > VH / (2 * ZOOM) + 90) continue;
      const col = chestColor(c.type);
      const bob = Math.sin(globalT * 1.8 + (c.phase || 0)) * 1.6;
      g.save();
      g.translate(c.x, c.y + bob);
      g.shadowColor = col; g.shadowBlur = 14 + (c.type === 'legendary' ? 8 : 0);
      g.fillStyle = '#3a281a';
      rr(g, -17, -10, 34, 22, 5); g.fill();
      g.fillStyle = col;
      rr(g, -17, -16, 34, 11, 5); g.fill();
      g.fillStyle = 'rgba(0,0,0,.28)';
      rr(g, -17, -7, 34, 3, 1.5); g.fill();
      g.fillStyle = 'rgba(0,0,0,.45)';
      g.fillRect(-2.5, -8, 5, 20);
      g.shadowBlur = 0;
      g.fillStyle = col;
      rr(g, -4, -3, 8, 9, 2); g.fill();
      g.fillStyle = '#081310';
      g.beginPath(); g.arc(0, 0, 1.5, 0, TAU); g.fill();
      g.restore();
    }
  }

  function drawEntity(g, e, alpha) {
    const hunt = e.state === 'hunt' || rage;
    const avatar = creatureAvatar();
    const col = e.variant === 1 ? '#0d1a16' : e.variant === 2 ? '#101612' : '#09120f';
    g.save();
    g.translate(e.x, e.y);
    g.globalAlpha = alpha == null ? 1 : alpha;
    g.fillStyle = 'rgba(0, 0, 0, .5)';
    g.beginPath(); g.ellipse(-2, 6, 19, 12, 0, 0, TAU); g.fill();

    if (avatar.img) {
      const r = 17.5;
      const pulse = hunt ? 1 + Math.sin(globalT * 22) * .035 : 1;
      g.save();
      g.beginPath(); g.arc(0, 0, r * pulse, 0, TAU); g.clip();
      g.drawImage(avatar.img, -r, -r, r * 2, r * 2);
      const shade = g.createRadialGradient(0, -5, 1, 0, 0, r);
      shade.addColorStop(0, 'rgba(2, 7, 5, 0)');
      shade.addColorStop(.62, 'rgba(2, 7, 5, .2)');
      shade.addColorStop(1, 'rgba(2, 7, 5, .94)');
      g.fillStyle = shade;
      g.fillRect(-r, -r, r * 2, r * 2);
      g.restore();

      g.lineWidth = hunt ? 3 : 2;
      g.strokeStyle = hunt ? 'rgba(255, 122, 112, .82)' : 'rgba(111, 224, 192, .28)';
      g.beginPath(); g.arc(0, 0, r + .8, 0, TAU); g.stroke();

      g.save();
      g.rotate(e.face);
      g.strokeStyle = col;
      g.lineWidth = 4.6;
      g.lineCap = 'round';
      g.beginPath(); g.moveTo(3, -9); g.quadraticCurveTo(15, -17, 23, -12); g.stroke();
      g.beginPath(); g.moveTo(3, 9); g.quadraticCurveTo(15, 17, 23, 12); g.stroke();
      g.fillStyle = hunt ? '#ff9a8f' : 'rgba(196, 224, 214, .65)';
      g.shadowColor = hunt ? '#ff7a70' : 'transparent';
      g.shadowBlur = hunt ? 12 : 0;
      g.beginPath(); g.arc(r + 3.2, -3.5, 1.5, 0, TAU); g.fill();
      g.beginPath(); g.arc(r + 3.2, 3.5, 1.5, 0, TAU); g.fill();
      g.restore();
    } else {
      g.rotate(e.face);
      g.fillStyle = col;
      g.beginPath(); g.ellipse(0, 0, 13, 10, 0, 0, TAU); g.fill();
      g.fillStyle = e.variant === 1 ? '#132019' : '#0c1612';
      g.beginPath(); g.ellipse(9, 0, 8, 7, 0, 0, TAU); g.fill();
      g.beginPath(); g.ellipse(16, 0, 5.5, 4.6, 0, 0, TAU); g.fill();
      g.strokeStyle = col;
      g.lineWidth = 4.2;
      g.lineCap = 'round';
      g.beginPath(); g.moveTo(2, -7); g.quadraticCurveTo(13, -16, 21, -13); g.stroke();
      g.beginPath(); g.moveTo(2, 7); g.quadraticCurveTo(13, 16, 21, 13); g.stroke();
      g.strokeStyle = 'rgba(0, 0, 0, .5)';
      g.lineWidth = 1;
      g.beginPath(); g.moveTo(-11, -3); g.lineTo(9, -3); g.stroke();
      g.fillStyle = hunt ? '#ff9a8f' : 'rgba(196, 224, 214, .6)';
      g.beginPath(); g.arc(18.5, -2.1, 1.3, 0, TAU); g.fill();
      g.beginPath(); g.arc(18.5, 2.1, 1.3, 0, TAU); g.fill();
    }
    g.restore();
  }

  function drawEntities(g) {
    for (const e of entities) {
      if (Math.abs(e.x - camX) > VW / (2 * ZOOM) + 60 || Math.abs(e.y - camY) > VH / (2 * ZOOM) + 60) continue;
      drawEntity(g, e, 1);
    }
    if (hallu) drawEntity(g, hallu, clamp(hallu.life / 1.6, 0, 1) * .55);
  }

  function drawPlayer(g) {
    if (!player) return;
    const bob = Math.sin(globalT * 4) * .5;
    const lightOn = player.flashOn && battery > 0;
    const avatar = playerAvatar();
    g.save();
    g.translate(player.x, player.y);
    g.fillStyle = 'rgba(0, 0, 0, .5)';
    g.beginPath(); g.ellipse(-2, 5, 17, 11, 0, 0, TAU); g.fill();

    if (avatar.img) {
      const r = 14.5;
      g.save();
      g.translate(0, bob * .25);
      g.beginPath(); g.arc(0, 0, r, 0, TAU); g.clip();
      g.drawImage(avatar.img, -r, -r, r * 2, r * 2);
      g.restore();
      g.lineWidth = 2.2;
      g.strokeStyle = lightOn ? 'rgba(255, 225, 160, .9)' : 'rgba(111, 224, 192, .5)';
      g.beginPath(); g.arc(0, bob * .25, r + .6, 0, TAU); g.stroke();
      g.save();
      g.rotate(player.angle);
      g.fillStyle = lightOn ? '#ffe1a0' : '#6fe0c0';
      g.beginPath();
      g.moveTo(r + 5.5, 0);
      g.lineTo(r - 1, -3.8);
      g.lineTo(r - 1, 3.8);
      g.closePath(); g.fill();
      g.restore();
    } else {
      g.rotate(player.angle);
      g.fillStyle = '#16211d';
      g.beginPath(); g.ellipse(0, bob * .3, 11, 9, 0, 0, TAU); g.fill();
      g.fillStyle = '#1f3a32';
      g.beginPath(); g.ellipse(-4, 0, 7, 6, 0, 0, TAU); g.fill();
      g.fillStyle = '#2b4840';
      g.beginPath(); g.ellipse(8, 0, 5.5, 4.8, 0, 0, TAU); g.fill();
      g.fillStyle = lightOn ? '#ffe1a0' : '#34443d';
      rr(g, 11, -2.6, 7, 5.2, 2); g.fill();
      g.strokeStyle = 'rgba(185, 245, 228, .5)';
      g.lineWidth = 1.2;
      g.beginPath(); g.arc(0, 0, 12.5, -0.5, 0.5); g.stroke();
    }
    g.restore();
  }

  function drawProjectiles(g) {
    for (const p of projectiles) {
      g.fillStyle = '#d9c9a4';
      g.beginPath(); g.arc(p.x, p.y, 3, 0, TAU); g.fill();
      g.fillStyle = 'rgba(217, 201, 164, .3)';
      g.beginPath(); g.arc(p.x - p.vx * .012, p.y - p.vy * .012, 2, 0, TAU); g.fill();
    }
  }

  function drawParticles(g) {
    for (const p of particles) {
      const a = clamp(p.life / p.max, 0, 1);
      g.globalAlpha = a;
      g.fillStyle = p.color;
      g.beginPath(); g.arc(p.x, p.y, p.r * a + .3, 0, TAU); g.fill();
    }
    g.globalAlpha = 1;
  }

  function render() {
    if (!ctx || !cvs) return;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.clearRect(0, 0, VW, VH);
    ctx.fillStyle = '#040b09';
    ctx.fillRect(0, 0, VW, VH);
    if (!world || !player) return;

    let sx = 0, sy = 0;
    if (shakeAmp > 0 && settings().shake !== false) {
      sx = rand(-1, 1) * shakeAmp * 5;
      sy = rand(-1, 1) * shakeAmp * 5;
    }
    const b = visibleBounds();
    ctx.save();
    applyCamera(ctx, sx, sy);
    drawTiles(ctx, b);
    for (let y = b.y0; y <= b.y1; y++) {
      for (let x = b.x0; x <= b.x1; x++) {
        const p = world.props[y * world.cols + x];
        if (p) drawProp(ctx, p, x, y);
      }
    }
    drawGate(ctx);
    drawBreaker(ctx);
    drawCheckpoint(ctx);
    drawItems(ctx);
    drawChests(ctx);
    drawEntities(ctx);
    drawPlayer(ctx);
    drawProjectiles(ctx);
    drawParticles(ctx);
    ctx.restore();

    drawLighting(sx, sy);
    drawGlowLayer(sx, sy);
    if (mapOpen) drawMinimap();
  }

  function castLight(x, y, ang, maxD) {
    const step = 7;
    const dx = Math.cos(ang) * step, dy = Math.sin(ang) * step;
    let px = x, py = y;
    for (let d = 0; d < maxD; d += step) {
      px += dx; py += dy;
      if (isWallCell(Math.floor(px / TILE), Math.floor(py / TILE))) return d;
    }
    return maxD;
  }

  function drawLighting(sx, sy) {
    if (!lctx) return;
    lctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    lctx.globalCompositeOperation = 'source-over';
    lctx.clearRect(0, 0, VW, VH);
    lctx.fillStyle = 'rgba(2, 6, 5, ' + DARK_ALPHA + ')';
    lctx.fillRect(0, 0, VW, VH);
    lctx.globalCompositeOperation = 'destination-out';

    const px = (player.x - camX) * ZOOM + VW / 2 + sx;
    const py = (player.y - camY) * ZOOM + VH / 2 + sy;

    // هالهٔ کم‌نور اطراف بازیکن
    const amb = lctx.createRadialGradient(px, py, 4, px, py, 92);
    amb.addColorStop(0, 'rgba(0, 0, 0, .68)');
    amb.addColorStop(.55, 'rgba(0, 0, 0, .3)');
    amb.addColorStop(1, 'rgba(0, 0, 0, 0)');
    lctx.fillStyle = amb;
    lctx.beginPath(); lctx.arc(px, py, 92, 0, TAU); lctx.fill();

    const lightOn = player.flashOn && battery > 0;
    if (lightOn) {
      const range = 285 * (1 + mods().lightRange) + (flareT > 0 ? 60 : 0);
      const half = 0.5;
      const rays = 34;
      lctx.save();
      lctx.beginPath();
      lctx.moveTo(px, py);
      for (let i = 0; i <= rays; i++) {
        const a = player.angle - half + (i / rays) * half * 2;
        const d = castLight(player.x, player.y, a, range);
        const wx = player.x + Math.cos(a) * d;
        const wy = player.y + Math.sin(a) * d;
        lctx.lineTo((wx - camX) * ZOOM + VW / 2 + sx, (wy - camY) * ZOOM + VH / 2 + sy);
      }
      lctx.closePath();
      lctx.clip();
      const rad = range * ZOOM;
      const grad = lctx.createRadialGradient(px, py, 6, px, py, rad);
      grad.addColorStop(0, 'rgba(0, 0, 0, .98)');
      grad.addColorStop(.42, 'rgba(0, 0, 0, .9)');
      grad.addColorStop(.82, 'rgba(0, 0, 0, .38)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      lctx.fillStyle = grad;
      lctx.fillRect(0, 0, VW, VH);
      lctx.restore();
    }

    if (flareT > 0) {
      const fl = flareT / 8;
      const rad = 340 * ZOOM;
      const g2 = lctx.createRadialGradient(px, py, 8, px, py, rad);
      g2.addColorStop(0, 'rgba(0, 0, 0, ' + (.95 * fl) + ')');
      g2.addColorStop(.6, 'rgba(0, 0, 0, ' + (.55 * fl) + ')');
      g2.addColorStop(1, 'rgba(0, 0, 0, 0)');
      lctx.fillStyle = g2;
      lctx.beginPath(); lctx.arc(px, py, rad, 0, TAU); lctx.fill();
    }

    lctx.globalCompositeOperation = 'source-over';
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.drawImage(lightCvs, 0, 0, VW, VH);
  }

  function drawGlowLayer(sx, sy) {
    ctx.save();
    applyCamera(ctx, sx, sy);
    ctx.globalCompositeOperation = 'lighter';
    const glow = (x, y, r, color, a) => {
      if (Math.abs(x - camX) > VW / (2 * ZOOM) + r || Math.abs(y - camY) > VH / (2 * ZOOM) + r) return;
      const g = ctx.createRadialGradient(x, y, 1, x, y, r);
      g.addColorStop(0, color + Math.round(a * 255).toString(16).padStart(2, '0'));
      g.addColorStop(1, color + '00');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    };
    if (gate && powerOn) glow(gate.x, gate.y, 80, '#f4c069', .18);
    if (checkpoint) glow(checkpoint.x, checkpoint.y - 8, checkpoint.used ? 34 : 52, checkpoint.used ? '#8fe0a4' : '#f4c069', .2);
    for (const c of chests) {
      if (c.taken) continue;
      glow(c.x, c.y, 34, chestColor(c.type), .13);
    }
    for (const it of items) {
      if (it.taken) continue;
      if (it.type === 'fuse') glow(it.x, it.y, 20, '#f4c069', .3);
      else if (it.type === 'relic') glow(it.x, it.y, 18, '#c08bff', .24);
      else if (it.type === 'coin') glow(it.x, it.y, 10, '#f4c069', .18);
    }
    for (const e of entities) {
      const hunt = e.state === 'hunt' || rage;
      const ex = e.x + Math.cos(e.face) * 18.5;
      const ey = e.y + Math.sin(e.face) * 18.5;
      glow(ex, ey, hunt ? 13 : 8, hunt ? '#ff7a70' : '#b5f5e4', hunt ? .3 : .12);
    }
    ctx.restore();
    ctx.globalCompositeOperation = 'source-over';
  }

  function drawMinimap() {
    if (!mctx || !world) return;
    const W = refs.minimap.width, H = refs.minimap.height;
    mctx.clearRect(0, 0, W, H);
    mctx.fillStyle = 'rgba(4, 12, 9, .75)';
    mctx.fillRect(0, 0, W, H);
    const cell = Math.min(W / world.cols, H / world.rows);
    const ox = (W - cell * world.cols) / 2, oy = (H - cell * world.rows) / 2;
    for (let y = 0; y < world.rows; y++) {
      for (let x = 0; x < world.cols; x++) {
        const i = y * world.cols + x;
        if (world.grid[i] === 0) continue;
        if (!explored[i]) continue;
        mctx.fillStyle = 'rgba(111, 224, 192, .24)';
        mctx.fillRect(ox + x * cell, oy + y * cell, Math.max(1, cell - .5), Math.max(1, cell - .5));
      }
    }
    const dot = (wx, wy, color, r) => {
      const cx = Math.floor(wx / TILE), cy = Math.floor(wy / TILE);
      mctx.fillStyle = color;
      mctx.beginPath(); mctx.arc(ox + cx * cell + cell / 2, oy + cy * cell + cell / 2, r, 0, TAU); mctx.fill();
    };
    dot(gate.x, gate.y, powerOn ? '#f4c069' : '#ff7a70', 3);
    dot(breaker.x, breaker.y, '#c08bff', 2.2);
    if (checkpoint) dot(checkpoint.x, checkpoint.y, checkpoint.used ? '#8fe0a4' : '#f4c069', 2.4);
    for (const c of chests) if (!c.taken && explored[c.cy * world.cols + c.cx]) dot(c.x, c.y, chestColor(c.type), 2);
    for (const e of entities) if (dist(player.x, player.y, e.x, e.y) < 300) dot(e.x, e.y, '#ff7a70', 2.6);
    dot(player.x, player.y, '#e9f4ef', 3.2);
  }

  /* =========================================================
     چرخهٔ زمان‌بندی و اتصال
     ========================================================= */
  function frame(now) {
    requestAnimationFrame(frame);
    if (!lastFrame) lastFrame = now;
    let dt = (now - lastFrame) / 1000;
    lastFrame = now;
    if (!isFinite(dt) || dt < 0) dt = 0;
    dt = Math.min(dt, .05);
    globalT += dt;
    if (shakeAmp > 0) shakeAmp = Math.max(0, shakeAmp - dt * 2.6);
    if (mode === 'playing') {
      update(dt);
    } else if (mode === 'paused' || mode === 'dead' || mode === 'win' || mode === 'note' || mode === 'chest') {
      updateParticles(dt * .25);
    }
    if (world && player) render();
  }

  function isActive() {
    return !!run && running && mode !== 'menu';
  }

  function getRunInfo() {
    return {
      active: isActive(), state: mode,
      mode: run ? run.mode : null,
      chapterId: run ? run.chapterId : 0,
      label: run ? run.label : '',
      time: playTime, timeLeft: timeLeft(), timer: timerText(),
      fuses: fusesHeld, totalFuses: run ? (run.cfg.fuses || 0) : 0,
      notes: notesRead, explored: exploredPct(), coins: coinsRun, stones,
      battery, sanity, stamina, powerOn, entities: entities.length,
      paused: mode === 'paused'
    };
  }

  function applyItemUse(use) {
    if (!use || !run) return false;
    let handled = false;
    if (use.battery) {
      const add = Math.round(use.battery * (1 + mods().batteryPickup));
      battery = clamp(battery + add, 0, 100);
      Z.Audio.pickup();
      emitToast('باتری شارژ شد: +' + fa(add) + '٪', 'good', 1800);
      handled = true;
    }
    if (use.sanity) {
      const add = Math.round(use.sanity);
      sanity = clamp(sanity + add, 5, 100);
      Z.Audio.checkpoint();
      emitToast('آرامش بازیابی شد: +' + fa(add) + '٪', 'good', 1800);
      handled = true;
    }
    if (use.stones) {
      stones += use.stones;
      Z.Audio.pickup();
      emitToast(fa(use.stones) + ' سنگ آمادهٔ پرتاب شد.', 'info', 1600);
      handled = true;
    }
    if (use.flare) {
      triggerFlare();
      handled = true;
    }
    if (use.revealMap) {
      if (explored) for (const f of world.floors) explored[f.y * world.cols + f.x] = 1;
      mapOpen = true;
      if (refs.minimapWrap) refs.minimapWrap.hidden = false;
      Z.Audio.note();
      emitToast('نقشهٔ طبقه روی ذهنت حک شد. (Tab)', 'good', 2400);
      handled = true;
    }
    if (handled) { updateHUD(); updateObjective(); saveRun(); }
    return handled;
  }

  function onKeyDownBound(e) { onKeyDown(e); }
  function onKeyUpBound(e) { onKeyUp(e); }

  function bind() {
    if (bound) return;
    bound = true;
    if (!refs) bindDOM();
    document.addEventListener('keydown', onKeyDownBound);
    document.addEventListener('keyup', onKeyUpBound);
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && mode === 'playing') togglePause();
    });
    if (cvs) cvs.addEventListener('contextmenu', e => e.preventDefault());
    bindTouch();

    const on = (id, fn) => {
      const el = Z.$(id);
      if (el) el.addEventListener('click', e => {
        e.preventDefault();
        wakeAudio();
        fn();
      });
    };
    // فصل بعد را رابط کاربری ترتیب می‌دهد (سینمایی پایان فصل و شروع فصل بعد)
    on('noteClose', closeNote);
    on('chestClose', finishChest);
    on('resumeBtn', togglePause);
    on('pauseSaveBtn', () => quitToMenu(true));
    on('pauseRestartBtn', restart);
    on('retryBtn', restart);
    on('deathMenuBtn', () => quitToMenu(false));
    on('againBtn', restart);
    on('winMenuBtn', () => quitToMenu(false));
    on('nextChapterBtn', () => {
      Z.bus.emit('request-next-chapter', getRunInfo());
    });

    resize();
    requestAnimationFrame(frame);
  }

  Z.Engine = {
    bind, resize, start, resume, restart, nextChapterRun, quitToMenu,
    togglePause, closeNote, finishChest, applyItemUse, saveRun, getRunInfo, isActive,
    die, winRun, bindDOM, hideOverlays
  };

})(window.ZZ);
