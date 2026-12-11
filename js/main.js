/* =========================================================
   زیر زمین — تمام ساحتی: راه‌اندازی، تنظیمات و فضای منو
   ========================================================= */
'use strict';
(function (Z) {
  const $ = Z.$;
  let audioReady = false;
  let menuCanvas = null;
  let menuCtx = null;
  let menuW = 0, menuH = 0, menuDPR = 1;
  let menuDots = [];

  /* ---------- اعمال تنظیمات ---------- */
  function applySettings() {
    const s = (Z.data && Z.data.settings) || {};
    document.body.classList.toggle('reduce-fx', !!s.reduceFx);
    document.body.classList.toggle('no-shake', s.shake === false);

    if (Z.Audio) {
      Z.Audio.volumes.master = Number(s.master);
      Z.Audio.volumes.music = Number(s.music);
      Z.Audio.volumes.sfx = Number(s.sfx);
      Z.Audio.muted = !!s.muted;
      if (Z.Audio.ctx) Z.Audio.applyVolumes();
    }

    if (Z.Engine && Z.Engine.resize) Z.Engine.resize();
  }
  Z.applySettings = applySettings;

  /* ---------- باز کردن قفل صدا با اولین لمس ---------- */
  function unlockAudio() {
    if (!Z.Audio) return;
    const ok = Z.Audio.init();
    if (!ok) return;
    if (!audioReady) {
      audioReady = true;
      applySettings();
      const active = Z.Engine && Z.Engine.isActive && Z.Engine.isActive();
      if (!active && Z.Music) Z.Music.play('menu');
    } else if (Z.Audio.ctx && Z.Audio.ctx.state === 'suspended') {
      Z.Audio.ctx.resume();
    }
  }
  Z.unlockAudio = unlockAudio;

  function bindAudioUnlock() {
    const wake = () => unlockAudio();
    window.addEventListener('pointerdown', wake, { capture: true, passive: true });
    window.addEventListener('touchstart', wake, { capture: true, passive: true });
    window.addEventListener('keydown', wake, { capture: true });
  }

  /* ---------- پیش‌بارگذاری چهره‌ها ---------- */
  function preloadFaces() {
    const list = (Z.CHARACTERS || []).slice();
    if (Z.CREATURE) list.push(Z.CREATURE);
    list.forEach(c => {
      const img = new Image();
      img.decoding = 'async';
      img.src = c.file;
    });
  }

  /* ---------- ذرات آرام منو ---------- */
  function initMenuCanvas() {
    menuCanvas = $('menuCanvas');
    if (!menuCanvas) return;
    menuCtx = menuCanvas.getContext('2d');
    window.addEventListener('resize', resizeMenu);
    resizeMenu();
    requestAnimationFrame(stepMenu);
  }

  function resizeMenu() {
    if (!menuCanvas) return;
    menuDPR = Math.min(1.75, window.devicePixelRatio || 1);
    menuW = window.innerWidth;
    menuH = window.innerHeight;
    menuCanvas.width = Math.max(1, Math.floor(menuW * menuDPR));
    menuCanvas.height = Math.max(1, Math.floor(menuH * menuDPR));
    const count = menuW < 700 ? 24 : 44;
    if (menuDots.length !== count) {
      menuDots = Array.from({ length: count }, () => spawnDot(true));
    }
  }

  function spawnDot(anywhere) {
    return {
      x: Math.random() * menuW,
      y: anywhere ? Math.random() * menuH : menuH + 12,
      r: 0.6 + Math.random() * 1.9,
      vx: (Math.random() - .5) * .13,
      vy: -(0.06 + Math.random() * .2),
      a: .14 + Math.random() * .5,
      phase: Math.random() * Math.PI * 2,
      warm: Math.random() < .22
    };
  }

  function stepMenu(t) {
    requestAnimationFrame(stepMenu);
    if (!menuCtx) return;
    const reduced = document.body.classList.contains('reduce-fx');
    const inGame = document.body.classList.contains('in-game');
    menuCtx.setTransform(menuDPR, 0, 0, menuDPR, 0, 0);
    menuCtx.clearRect(0, 0, menuW, menuH);
    if (inGame) return;

    const time = (t || 0) * .001;
    for (let i = 0; i < menuDots.length; i++) {
      const d = menuDots[i];
      if (!reduced) {
        d.x += d.vx;
        d.y += d.vy;
        d.vy -= .0008;
        if (d.y < -14) menuDots[i] = spawnDot(false);
        if (d.x < -14) d.x = menuW + 12;
        if (d.x > menuW + 14) d.x = -12;
      }
      const twinkle = .55 + Math.sin(time * 1.7 + d.phase) * .45;
      const color = d.warm ? '244,192,105' : '111,224,192';
      menuCtx.beginPath();
      menuCtx.fillStyle = 'rgba(' + color + ',' + (d.a * twinkle).toFixed(3) + ')';
      menuCtx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
      menuCtx.fill();
      if (!reduced && d.r > 1.8) {
        const g = menuCtx.createRadialGradient(d.x, d.y, 0, d.x, d.y, d.r * 8);
        g.addColorStop(0, 'rgba(' + color + ',' + (.12 * twinkle).toFixed(3) + ')');
        g.addColorStop(1, 'rgba(' + color + ',0)');
        menuCtx.fillStyle = g;
        menuCtx.beginPath();
        menuCtx.arc(d.x, d.y, d.r * 8, 0, Math.PI * 2);
        menuCtx.fill();
      }
    }

    if (!reduced) {
      menuCtx.lineWidth = .6;
      for (let i = 0; i < menuDots.length; i++) {
        const a = menuDots[i];
        for (let j = i + 1; j < i + 5 && j < menuDots.length; j++) {
          const b = menuDots[j];
          const dx = a.x - b.x, dy = a.y - b.y;
          const dd = dx * dx + dy * dy;
          if (dd < 12000) {
            const alpha = (1 - dd / 12000) * .055;
            menuCtx.strokeStyle = 'rgba(139,218,193,' + alpha.toFixed(3) + ')';
            menuCtx.beginPath();
            menuCtx.moveTo(a.x, a.y);
            menuCtx.lineTo(b.x, b.y);
            menuCtx.stroke();
          }
        }
      }
    }
  }

  /* ---------- راه‌اندازی ---------- */
  function boot() {
    if (!Z.data || !Z.UI || !Z.Engine) {
      console.warn('Zir Zamin: هستهٔ بازی بارگذاری نشد.');
      return;
    }
    preloadFaces();
    bindAudioUnlock();
    applySettings();
    initMenuCanvas();
    Z.Engine.bind();
    Z.UI.init();

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && Z.Audio && Z.Audio.ctx && Z.Audio.ctx.state === 'suspended') {
        Z.Audio.ctx.resume();
      }
    });

    console.info('زیر زمین — تمام ساحتی آماده است.');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})(window.ZZ);
