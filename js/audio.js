/* =========================================================
   زیر زمین — موتور صدا: افکت‌های زنده و موسیقی محیطی
   ========================================================= */
'use strict';
(function (Z) {
  const U = Z.U;
  const clamp = U.clamp;
  const rand = U.rand;

  const AudioFX = {
    ctx: null, master: null, musicBus: null, sfxBus: null, ambient: null, danger: null,
    noiseBuf: null, delay: null, muted: false, built: false, duck: 1,
    volumes: { master: 75, music: 55, sfx: 80 },

    init() {
      if (this.ctx) {
        if (this.ctx.state === 'suspended') this.ctx.resume();
        return true;
      }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      let ac;
      try { ac = new AC(); } catch (e) { return false; }
      this.ctx = ac;

      const master = ac.createGain();
      master.gain.value = 0.8;
      const comp = ac.createDynamicsCompressor();
      comp.threshold.value = -18; comp.knee.value = 16; comp.ratio.value = 5;
      comp.attack.value = 0.004; comp.release.value = 0.25;
      master.connect(comp); comp.connect(ac.destination);
      this.master = master;

      const sfx = ac.createGain(); sfx.gain.value = 0.8; sfx.connect(master);
      this.sfxBus = sfx;
      const music = ac.createGain(); music.gain.value = 0.5; music.connect(master);
      this.musicBus = music;

      // تأخیر ظریف برای فضاسازی موسیقی
      const dly = ac.createDelay(0.6);
      dly.delayTime.value = 0.33;
      const fb = ac.createGain(); fb.gain.value = 0.3;
      const wet = ac.createGain(); wet.gain.value = 0.28;
      music.connect(dly); dly.connect(fb); fb.connect(dly);
      dly.connect(wet); wet.connect(master);
      this.delay = dly;

      // نویز مشترک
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

      const amb = ac.createGain(); amb.gain.value = 0.5; amb.connect(master);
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

      const dg = ac.createGain(); dg.gain.value = 0; dg.connect(master);
      this.danger = dg;
      const d1 = ac.createOscillator(), d2 = ac.createOscillator();
      d1.type = 'sawtooth'; d1.frequency.value = 54;
      d2.type = 'sine'; d2.frequency.value = 81.5;
      const df = ac.createBiquadFilter(); df.type = 'lowpass'; df.frequency.value = 240; df.Q.value = 5;
      const d2g = ac.createGain(); d2g.gain.value = 0.4;
      d1.connect(df); d2.connect(d2g); d2g.connect(df); df.connect(dg);
      d1.start(); d2.start();

      this.built = true;
      this.applyVolumes();
      this.setDuck(1);
      if (Z.Music) Z.Music.attach(ac, music);
      return true;
    },

    applyVolumes() {
      if (!this.ctx) return;
      const v = this.volumes;
      const t = this.ctx.currentTime;
      this.master.gain.setTargetAtTime(this.muted ? 0 : (v.master / 100) * 0.95, t, 0.05);
      this.musicBus.gain.setTargetAtTime((v.music / 100) * 0.55 * this.duck, t, 0.08);
      this.sfxBus.gain.setTargetAtTime((v.sfx / 100) * 0.9, t, 0.05);
      if (this.ambient) this.ambient.gain.setTargetAtTime((v.sfx / 100) * 0.55, t, 0.08);
    },

    setVolumes(vols) {
      Object.assign(this.volumes, vols);
      this.applyVolumes();
    },

    setDuck(v) {
      this.duck = v;
      if (this.musicBus && this.ctx) {
        this.musicBus.gain.setTargetAtTime((this.volumes.music / 100) * 0.55 * v, this.ctx.currentTime, 0.22);
      }
    },

    toggleMute() {
      this.muted = !this.muted;
      this.applyVolumes();
      return this.muted;
    },

    setDanger(v) {
      if (!this.ctx || !this.danger) return;
      this.danger.gain.setTargetAtTime(clamp(v, 0, 1) * 0.16, this.ctx.currentTime, 0.5);
    },

    tone(freq, dur, vol, type = 'sine', delay = 0, slideTo = null, bus = null) {
      if (!this.ctx) return;
      const t = this.ctx.currentTime + delay;
      const o = this.ctx.createOscillator();
      o.type = type;
      o.frequency.setValueAtTime(freq, t);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(bus || this.sfxBus || this.master);
      o.start(t); o.stop(t + dur + 0.03);
    },

    noise(dur, type, freq, q, vol, rate = 1) {
      if (!this.ctx || !this.noiseBuf) return;
      const t = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf; src.loop = true;
      src.playbackRate.value = rate;
      const f = this.ctx.createBiquadFilter();
      f.type = type; f.frequency.value = freq; f.Q.value = q;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(Math.max(0.0002, vol), t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(f); f.connect(g); g.connect(this.sfxBus || this.master);
      src.start(t); src.stop(t + dur + 0.05);
    },

    /* ---------- افکت‌های رابط ---------- */
    uiClick() { this.tone(880, 0.05, 0.028, 'square'); this.tone(1320, 0.08, 0.012, 'sine', 0.02); },
    uiHover() { this.tone(1440, 0.03, 0.008, 'sine'); },
    error() { this.tone(160, 0.18, 0.05, 'square', 0, 110); this.tone(120, 0.22, 0.04, 'square', 0.07, 90); },
    purchase() { this.tone(523, 0.1, 0.05, 'triangle'); this.tone(784, 0.14, 0.04, 'triangle', 0.08); this.tone(1046, 0.2, 0.03, 'sine', 0.16); },
    equip() { this.tone(420, 0.08, 0.04, 'triangle'); this.tone(620, 0.14, 0.03, 'sine', 0.06); },
    levelUp() { [392, 523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.5, 0.05, 'triangle', i * 0.09)); },
    achievement() { [659, 784, 1046].forEach((f, i) => this.tone(f, 0.7, 0.045, 'sine', i * 0.12)); this.noise(0.4, 'highpass', 3800, 0.6, 0.015); },
    chestRattle() { this.noise(0.22, 'bandpass', 320, 2.2, 0.08, 0.6); this.tone(108, 0.18, 0.06, 'triangle', 0, 70); },
    chestOpen() {
      this.tone(72, 0.9, 0.12, 'triangle', 0, 35);
      this.noise(0.7, 'bandpass', 700, 0.9, 0.06, 0.7);
      [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.6, 0.035, 'sine', 0.18 + i * 0.07));
    },
    reveal(rarity) {
      const base = { common: 330, uncommon: 392, rare: 523, epic: 659, legendary: 784 }[rarity] || 440;
      this.tone(base, 0.35, 0.05, 'sine');
      this.tone(base * 1.5, 0.5, 0.03, 'sine', 0.05);
      if (rarity === 'epic' || rarity === 'legendary') {
        this.tone(base * 2, 0.7, 0.025, 'sine', 0.1);
        this.noise(0.4, 'highpass', 4600, 0.5, 0.012);
      }
    },
    fuse() { this.tone(620, 0.3, 0.05, 'sine'); this.tone(830, 0.35, 0.035, 'sine', 0.1); this.noise(0.2, 'bandpass', 1600, 2, 0.02); },
    note() { this.noise(0.25, 'bandpass', 1200, 1.2, 0.04, 0.8); this.tone(260, 0.3, 0.02, 'sine', 0.04); },
    coin() { this.tone(1320, 0.06, 0.03, 'square'); this.tone(1760, 0.1, 0.025, 'sine', 0.05); },
    checkpoint() { [440, 554, 659].forEach((f, i) => this.tone(f, 0.6, 0.04, 'sine', i * 0.1)); this.noise(0.4, 'highpass', 2200, 0.6, 0.02); },
    throwStone() { this.noise(0.16, 'bandpass', 900, 1.5, 0.045, 1.3); },
    impact() { this.noise(0.22, 'lowpass', 420, 0.8, 0.09, 0.7); this.tone(120, 0.16, 0.05, 'triangle', 0, 60); },
    flare() { this.noise(1.2, 'highpass', 2600, 0.7, 0.05, 0.8); this.tone(1800, 1.1, 0.04, 'sine', 0, 2400); },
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
        o.connect(g); g.connect(this.sfxBus || this.master);
        o.start(t); o.stop(t + 0.24);
      };
      thump(0, 0.3 * intensity, 63);
      thump(0.16, 0.19 * intensity, 53);
    },
    step(vol, crouch) {
      this.noise(0.13, 'lowpass', crouch ? 380 : 560 + Math.random() * 260, 0.9, (crouch ? 0.028 : 0.1) * vol, 1.2 + Math.random() * 0.4);
    },
    drag(vol) { this.noise(0.32, 'bandpass', 240, 1.2, 0.05 * vol, 0.55 + Math.random() * 0.2); },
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
        f.connect(g); g.connect(p); p.connect(this.sfxBus || this.master);
      } else {
        f.connect(g); g.connect(this.sfxBus || this.master);
      }
      src.start(t); src.stop(t + dur + 0.1);
    },
    drip() { this.tone(rand(1150, 1600), 0.22, 0.035, 'sine', 0, rand(300, 430)); },
    clank() { this.tone(rand(120, 180), 0.35, 0.03, 'triangle', 0, 70); this.noise(0.2, 'bandpass', rand(500, 900), 3, 0.02); },
    pickup() { this.tone(620, 0.16, 0.055, 'sine'); this.tone(930, 0.32, 0.045, 'sine', 0.09); },
    click() { this.tone(1250, 0.045, 0.03, 'square'); },
    sting() { this.tone(108, 0.7, 0.09, 'sawtooth', 0, 48); this.noise(0.5, 'bandpass', 700, 1.5, 0.05); },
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

  /* ---------- موسیقی متن ---------- */
  const THEMES = {
    menu: {
      stepDur: 0.56, root: 146.83,
      pads: [[0, 7, 12], [-2, 5, 10], [-4, 3, 8], [-5, 2, 7]],
      melody: [12, null, null, 7, null, 10, null, null, 15, null, null, 10, null, 7, null, null],
      padGain: 0.05, melodyGain: 0.028, type: 'sine'
    },
    story: {
      stepDur: 0.7, root: 110,
      pads: [[0, 7, 12], [0, 5, 10], [-2, 3, 8], [-2, 3, 7]],
      melody: [7, null, null, null, 12, null, 10, null, null, null, 7, null, null, 5, null, null],
      padGain: 0.055, melodyGain: 0.022, type: 'triangle'
    },
    explore: {
      stepDur: 0.62, root: 130.81,
      pads: [[0, 7, 14], [0, 5, 12], [-3, 4, 10], [-5, 2, 9]],
      melody: [12, null, 7, null, null, 15, null, 10, 12, null, null, 7, null, null, 5, null],
      padGain: 0.045, melodyGain: 0.02, type: 'sine'
    },
    tension: {
      stepDur: 0.34, root: 98,
      pads: [[0, 6, 12], [1, 7, 13], [0, 6, 11], [2, 8, 14]],
      melody: [0, null, 6, null, 0, null, 7, null, 0, null, 6, null, 1, null, 8, null],
      padGain: 0.05, melodyGain: 0.018, type: 'triangle'
    },
    chase: {
      stepDur: 0.26, root: 87.31,
      pads: [[0, 6, 12], [0, 7, 13], [1, 6, 11], [1, 8, 15]],
      melody: [0, 0, 6, 0, 7, 0, 6, 1, 0, 0, 8, 0, 7, 0, 6, 1],
      padGain: 0.06, melodyGain: 0.02, type: 'sawtooth'
    },
    victory: {
      stepDur: 0.5, root: 174.61,
      pads: [[0, 7, 12], [0, 5, 12], [2, 7, 14], [0, 7, 12]],
      melody: [12, null, 7, null, 12, null, 15, 17, null, 15, null, 12, null, null, 7, null],
      padGain: 0.05, melodyGain: 0.03, type: 'sine'
    }
  };

  const Music = {
    ctx: null, out: null, current: null, mounted: false,
    padOsc: [], padGain: null, timer: null, step: 0, chordIdx: 0,

    attach(ac, bus) {
      this.ctx = ac; this.out = bus; this.mounted = true;
    },

    play(name) {
      if (!this.ctx || !THEMES[name]) return;
      if (this.current === name) return;
      this.stop();
      this.current = name;
      const th = THEMES[name];
      this.step = 0; this.chordIdx = 0;

      const padGain = this.ctx.createGain();
      padGain.gain.value = 0;
      padGain.connect(this.out);
      padGain.gain.setTargetAtTime(th.padGain, this.ctx.currentTime, 1.2);
      this.padGain = padGain;
      this.padOsc = [];
      for (let i = 0; i < 3; i++) {
        const o = this.ctx.createOscillator();
        o.type = 'sine';
        o.frequency.value = th.root * Math.pow(2, th.pads[0][i] / 12);
        const g = this.ctx.createGain();
        g.gain.value = 0.5;
        o.connect(g); g.connect(padGain);
        o.start();
        this.padOsc.push(o);
      }
      this.tick();
      this.timer = setInterval(() => this.tick(), th.stepDur * 1000);
    },

    tick() {
      if (!this.ctx || !this.current) return;
      const th = THEMES[this.current];
      if (!th) return;
      const now = this.ctx.currentTime;
      if (this.step % 8 === 0) {
        const chord = th.pads[this.chordIdx % th.pads.length];
        this.chordIdx++;
        this.padOsc.forEach((o, i) => {
          const f = th.root * Math.pow(2, chord[i] / 12);
          o.frequency.setTargetAtTime(f, now, 0.7);
        });
      }
      const note = th.melody[this.step % th.melody.length];
      if (note !== null && note !== undefined) {
        const freq = th.root * Math.pow(2, note / 12) * 2;
        const o = this.ctx.createOscillator();
        o.type = th.type;
        o.frequency.value = freq;
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.0001, now);
        g.gain.exponentialRampToValueAtTime(th.melodyGain, now + 0.08);
        g.gain.exponentialRampToValueAtTime(0.0001, now + th.stepDur * 2.4);
        o.connect(g); g.connect(this.out);
        o.start(now); o.stop(now + th.stepDur * 2.6);
      }
      this.step++;
    },

    stop() {
      if (this.timer) { clearInterval(this.timer); this.timer = null; }
      const ctx = this.ctx;
      if (this.padGain) {
        try { this.padGain.gain.setTargetAtTime(0, ctx.currentTime, 0.4); } catch (e) { }
        const pg = this.padGain;
        setTimeout(() => { try { pg.disconnect(); } catch (e) { } }, 1600);
      }
      this.padOsc.forEach(o => { try { o.stop(ctx.currentTime + 1.6); } catch (e) { } });
      this.padOsc = [];
      this.padGain = null;
      this.current = null;
    }
  };

  Z.Audio = AudioFX;
  Z.Music = Music;

  // کلیک عمومی روی دکمه‌ها
  document.addEventListener('click', e => {
    const t = e.target.closest('.btn, .nav-btn, .mode-card, .icon-btn, .tab-btn, .item-card, .chest-card, .ach-card');
    if (t && !t.disabled) AudioFX.uiClick();
  }, true);

})(window.ZZ);
