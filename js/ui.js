/* =========================================================
   زیر زمین — رابط کاربری: منو، داستان، کوله، صندوق و پیشرفت
   ========================================================= */
'use strict';
(function (Z) {
  const $ = Z.$;
  const fa = Z.U.fa;
  const faClock = Z.U.faClock;
  const esc = Z.U.escapeHTML;
  const clamp = Z.U.clamp;

  const CATEGORY = { equipment: 'تجهیزات', consumable: 'مصرفی', tool: 'ابزار', collectible: 'کلکسیونی' };
  const SLOT = { light: 'چراغ', boots: 'چکمه', charm: 'طلسم' };
  const EFFECT = {
    batteryDrain: 'مصرف باتری', noise: 'صدای حرکت', hearing: 'شنوایی موجود',
    sanityRegen: 'بازیابی آرامش', lightRange: 'برد نور', moveSpeed: 'سرعت حرکت',
    coinBonus: 'سکهٔ بیشتر', xpBonus: 'تجربهٔ بیشتر', chestSense: 'حس صندوق',
    batteryPickup: 'شارژ باتری'
  };
  const EVENT_ICON = {
    fuse: 'bolt', chest: 'chest', note: 'letter', win: 'trophy', playtime: 'clock',
    coins: 'coin', stone: 'stone', item: 'bag', chest_epic: 'gift'
  };
  const ART_ICON = {
    hospital: 'medkit', corridor: 'door', fuse: 'bolt', parking: 'map', tape: 'tape',
    blood: 'heart', eyes: 'eye', tunnel: 'wave', lab: 'gear', sara: 'heart',
    pump: 'wave', door: 'door', generator: 'bolt', light: 'sun'
  };
  const TOAST_ICON = {
    info: 'info', good: 'check', danger: 'close', gold: 'coin',
    achievement: 'trophy', levelup: 'star', item: 'bag'
  };
  const TOAST_TITLE = {
    info: 'زیر زمین', good: 'خبر خوب', danger: 'هشدار', gold: 'غنیمت',
    achievement: 'دستاورد باز شد', levelup: 'سطح جدید', item: 'آیتم جدید'
  };

  let currentView = 'home';
  let invFilter = 'all';
  let invSort = 'category';
  let confirmCallback = null;
  let suppressQuitNav = false;
  let chestUISource = null;
  let dailyKey = '';
  let prologueShown = false;

  const cine = { slides: [], index: 0, done: null, active: false };

  /* ---------- کمکی ---------- */
  function icon(id, cls) {
    return `<svg class="${cls || 'ic'}"><use href="#i-${id}"/></svg>`;
  }

  function state() { return Z.data; }

  function currentCharacter() {
    return Z.characterById(state().profile.character);
  }

  function setText(id, text) {
    const el = $(id);
    if (el) el.textContent = text;
  }

  function itemDef(id) { return Z.ITEMS[id] || null; }

  function equippedSlotOf(id) {
    const eq = state().equipped || {};
    for (const slot in eq) if (eq[slot] === id) return slot;
    return null;
  }

  function xpNeed(level) { return Z.xpForLevel(level); }

  function xpPercent() {
    const p = state().profile;
    return clamp((p.xp / Math.max(1, xpNeed(p.level))) * 100, 0, 100);
  }

  function pct(v, total) {
    return clamp((v / Math.max(1, total)) * 100, 0, 100);
  }

  function formatPlaytime(sec) {
    sec = Math.max(0, Math.floor(sec || 0));
    if (sec >= 3600) {
      const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60);
      return fa(h) + ' ساعت' + (m ? ' و ' + fa(m) + ' دقیقه' : '');
    }
    if (sec >= 60) return fa(Math.floor(sec / 60)) + ' دقیقه';
    return fa(sec) + ' ثانیه';
  }

  function faDate(ts) {
    try {
      return new Intl.DateTimeFormat('fa-IR', {
        month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
      }).format(new Date(ts));
    } catch (e) {
      return fa(new Date(ts).toLocaleString());
    }
  }

  function countdownToMidnight() {
    const now = new Date();
    const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    let s = Math.max(0, Math.floor((next - now) / 1000));
    const h = Math.floor(s / 3600); s %= 3600;
    const m = Math.floor(s / 60); const sec = s % 60;
    return fa(String(h).padStart(2, '0')) + ':' + fa(String(m).padStart(2, '0')) + ':' + fa(String(sec).padStart(2, '0'));
  }

  function signedPct(v) {
    const n = Math.round((v || 0) * 100);
    if (!n) return '۰٪';
    return (n > 0 ? '+' : '−') + fa(Math.abs(n)) + '٪';
  }

  function rarityChip(rarity) {
    const meta = Z.RARITY[rarity] || Z.RARITY.common;
    return `<span class="chip" style="color:${meta.color};border-color:${meta.color}33;background:${meta.color}14">${esc(meta.name)}</span>`;
  }

  function rewardChips(reward) {
    let html = '';
    if (!reward) return html;
    if (reward.coins) html += `<span class="chip gold">${icon('coin')}${fa(reward.coins)} سکه</span>`;
    if (reward.xp) html += `<span class="chip teal">${icon('star')}${fa(reward.xp)} تجربه</span>`;
    if (reward.chest && Z.CHESTS[reward.chest]) html += `<span class="chip purple">${icon('chest')}${Z.CHESTS[reward.chest].name}</span>`;
    return html;
  }

  function chest3d(type, opening) {
    type = Z.CHESTS[type] ? type : 'common';
    return `<div class="chest3d ${type}${opening ? ' opening' : ''}">
      <span class="c3d-glow"></span><span class="c3d-shadow"></span>
      <div class="c3d-box">
        <div class="c3d-body"></div>
        <div class="c3d-lid"></div>
        <div class="c3d-band"></div>
        <div class="c3d-lock"></div>
        <span class="c3d-spark s1"></span><span class="c3d-spark s2"></span><span class="c3d-spark s3"></span>
      </div>
    </div>`;
  }

  function chestCount(type) {
    return (state().chests && state().chests[type]) || 0;
  }

  function totalChests() {
    const c = state().chests || {};
    return Object.keys(c).reduce((sum, k) => sum + (c[k] || 0), 0);
  }

  function achievementCount() { return state().achievements.length; }
  function storyDone() { return state().story.completed.length; }

  function profileTitle(level) {
    if (level >= 10) return 'افسانهٔ زیر زمین';
    if (level >= 8) return 'شنوندهٔ تاریکی';
    if (level >= 5) return 'جستجوگر پژواک';
    if (level >= 3) return 'بازماندهٔ طبقه';
    return 'تازه‌وارد';
  }

  function dailyDone() {
    Z.ensureDaily();
    return state().daily.missions.filter(m => {
      const def = Z.dailyDef(m.id);
      return m.claimed || (def && m.progress >= def.goal);
    }).length;
  }

  function dailyClaimable() {
    Z.ensureDaily();
    return state().daily.missions.some(m => {
      const def = Z.dailyDef(m.id);
      return !m.claimed && def && m.progress >= def.goal;
    });
  }

  /* ---------- اعلان ---------- */
  function toast(payload) {
    const stack = $('toastStack');
    if (!stack) return;
    const p = payload || {};
    const type = p.type || 'info';
    const node = document.createElement('div');
    node.className = 'toast ' + type;
    const title = p.title != null ? p.title : (TOAST_TITLE[type] || 'زیر زمین');
    const ico = p.icon || TOAST_ICON[type] || 'info';
    node.innerHTML = `<span class="toast-ico">${icon(ico)}</span>
      <span class="toast-main">${title ? `<b>${esc(title)}</b>` : ''}<span>${esc(p.msg || '')}</span></span>`;
    stack.appendChild(node);
    while (stack.children.length > 4) stack.firstElementChild.remove();
    const dur = Math.max(1200, p.dur || 2800);
    setTimeout(() => {
      node.classList.add('out');
      setTimeout(() => node.remove(), 330);
    }, dur);
  }

  /* ---------- مودال ---------- */
  function openModal(html, wide) {
    const card = $('modalCard');
    if (!card) return;
    card.className = 'modal-card' + (wide ? ' wide' : '');
    card.innerHTML = html;
    const root = $('modalRoot');
    if (root) root.hidden = false;
  }

  function closeModal() {
    const root = $('modalRoot');
    if (root) root.hidden = true;
  }

  function modalHead(title, sub) {
    return `<div class="modal-head">
      <div><h2>${esc(title)}</h2>${sub ? `<p>${esc(sub)}</p>` : ''}</div>
      <button class="modal-close" data-action="close-modal" aria-label="بستن">${icon('close')}</button>
    </div>`;
  }

  function hideConfirm() {
    const root = $('confirmRoot');
    if (root) root.hidden = true;
    confirmCallback = null;
  }

  function askConfirm(opts) {
    const root = $('confirmRoot');
    if (!root) return;
    setText('confirmTitle', opts.title || 'مطمئنی؟');
    setText('confirmText', opts.text || '');
    const iconBox = $('confirmIcon');
    if (iconBox) iconBox.innerHTML = icon(opts.icon || 'info');
    const yes = $('confirmYes');
    if (yes) {
      yes.textContent = opts.yes || 'بله، انجام بده';
      yes.className = 'btn ' + (opts.safe ? 'primary' : 'danger');
    }
    const no = $('confirmNo');
    if (no) no.textContent = opts.no || 'بی‌خیال';
    confirmCallback = opts.onYes || null;
    root.hidden = false;
  }

  /* ---------- سینمایی ---------- */
  function showCinematic(slides, done, opts) {
    opts = opts || {};
    if (!slides || !slides.length) {
      if (done) done();
      return;
    }
    cine.slides = slides.slice();
    cine.index = 0;
    cine.done = done || null;
    cine.active = true;
    const root = $('cinematic');
    if (root) root.hidden = false;
    const skip = $('cineSkip');
    if (skip) skip.textContent = opts.final ? 'پایان' : 'رد کردن';
    renderCineSlide();
  }

  function renderCineSlide() {
    const s = cine.slides[cine.index];
    if (!s) return;
    const art = $('cineArt');
    if (art) art.className = 'cine-art art-' + (s.art || 'hospital');
    const figure = $('cineFigure');
    if (figure) {
      figure.style.display = ['eyes', 'sara', 'door', 'blood', 'tunnel'].includes(s.art) ? '' : 'none';
    }
    setText('cineKicker', s.kicker || '');
    setText('cineTitle', s.title || '');
    setText('cineText', s.text || '');
    setText('cineSpeaker', s.speaker || '');
    const next = $('cineNext');
    if (next) next.textContent = cine.index >= cine.slides.length - 1 ? 'پایان' : 'ادامه';
    const dots = $('cineDots');
    if (dots) {
      dots.innerHTML = cine.slides.map((x, i) => `<i class="${i === cine.index ? 'on' : ''}" data-action="cine-dot" data-index="${i}"></i>`).join('');
    }
  }

  function advanceCine() {
    if (!cine.active) return;
    if (cine.index < cine.slides.length - 1) {
      cine.index++;
      renderCineSlide();
      Z.Audio.click();
    } else finishCine();
  }

  function finishCine() {
    if (!cine.active) return;
    cine.active = false;
    const root = $('cinematic');
    if (root) root.hidden = true;
    const cb = cine.done;
    cine.done = null;
    if (cb) cb();
  }

  function chapterIntro(id, done) {
    const ch = Z.chapterById(id);
    if (!ch || !ch.intro) { if (done) done(); return; }
    if (!state().story.seenIntros.includes(id)) {
      state().story.seenIntros.push(id);
      Z.persist();
    }
    showCinematic(ch.intro, done, { label: 'فصل ' + fa(id) });
  }

  function chapterOutro(id, done, final) {
    const ch = Z.chapterById(id);
    if (!ch || !ch.outro) { if (done) done(); return; }
    if (!state().story.seenOutros.includes(id)) {
      state().story.seenOutros.push(id);
      Z.persist();
    }
    showCinematic(ch.outro, done, { final: !!final });
  }

  function showPrologue() {
    if (state().seenIntro || prologueShown) return;
    prologueShown = true;
    state().seenIntro = true;
    Z.persist();
    showCinematic([
      {
        art: 'hospital', kicker: 'پیش‌درآمد', title: 'بیمارستان امید',
        text: 'سه شب پیش، برق بیمارستان امید قطع شد. بخش زیرزمینی از نقشه‌ها حذف شد و هیچ‌کس برنگشت که بگوید آن پایین چه خبر است.',
        speaker: 'راوی'
      },
      {
        art: 'tape', kicker: 'سه شب پیش — ۲:۱۹ بامداد', title: 'آخرین تماس سارا',
        text: 'سارا از راهروی اضطراری زنگ زد. صدایش می‌لرزید: «آرمان، یکی این‌جاست. من را می‌شنود... نه، صدا را می‌شنود. اگر آمدی، جواب نده.»',
        speaker: 'پیام ضبط‌شده'
      },
      {
        art: 'corridor', kicker: 'قانون اول', title: 'او کور است',
        text: 'موجود این طبقه چراغ را نمی‌بیند. او صدای قدم‌ها، نفس‌ها و ضربان قلب را می‌بیند. چراغ‌قوه راه را روشن می‌کند؛ اما صدای تو را هم به او نشان می‌دهد.',
        speaker: 'راوی'
      },
      {
        art: 'sara', kicker: 'هدف', title: 'پایین برو',
        text: 'سه فیوز پیدا کن، برق دروازه را برگردان و سارا را از زیر زمین بیرون بیاور. هرچه پایین‌تر بروی، حقیقت دربارهٔ پروژهٔ پژواک واضح‌تر می‌شود.',
        speaker: 'آرمان'
      }
    ], () => {
      navigate('home');
      toast({ msg: 'برای شروع، از بخش داستان فصل اول را انتخاب کن.', type: 'info', dur: 4200 });
    });
  }

  /* ---------- ناوبری ---------- */
  function navigate(view) {
    if (!view || !document.querySelector(`[data-view-panel="${view}"]`)) return;
    currentView = view;
    closeModal();
    document.querySelectorAll('.view').forEach(el => {
      el.classList.toggle('active', el.dataset.viewPanel === view);
    });
    document.querySelectorAll('.nav-btn[data-view], .mnav[data-view]').forEach(el => {
      el.classList.toggle('active', el.dataset.view === view);
    });
    const title = {
      home: 'خانه', modes: 'حالت‌های بازی', story: 'داستان', daily: 'مأموریت‌های روزانه',
      achievements: 'دستاوردها', inventory: 'کوله‌پشتی', rewards: 'صندوق‌ها',
      profile: 'پروفایل', settings: 'تنظیمات'
    }[view];
    if (title) document.title = 'زیر زمین تمام ساحتی — ' + title;
    renderView(view);
    refreshChrome();
    if (window.scrollY > 40) window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function renderView(view) {
    switch (view) {
      case 'home': renderHome(); break;
      case 'modes': renderModes(); break;
      case 'story': renderStory(); break;
      case 'daily': renderDaily(); break;
      case 'achievements': renderAchievements(); break;
      case 'inventory': renderInventory(); break;
      case 'rewards': renderRewards(); break;
      case 'profile': renderProfile(); break;
      case 'settings': renderSettings(); break;
    }
  }

  function refreshChrome() {
    const d = state();
    const p = d.profile;
    setText('coinCount', fa(p.coins));
    setText('levelNum', fa(p.level));
    setText('profileName', p.name || 'آرمان');
    const avatar = $('profileAvatar');
    if (avatar) {
      const c = currentCharacter();
      avatar.src = c.file;
      avatar.alt = c.name;
      avatar.title = 'شخصیت: ' + c.name;
    }
    const need = xpNeed(p.level);
    setText('xpText', fa(p.xp) + ' / ' + fa(need));
    const fill = $('xpFill');
    if (fill) fill.style.width = xpPercent().toFixed(1) + '%';
    const sound = $('soundBtn');
    if (sound) {
      sound.innerHTML = icon(d.settings.muted ? 'mute' : 'sound');
      sound.classList.toggle('active', !!d.settings.muted);
      sound.title = d.settings.muted ? 'روشن کردن صدا' : 'خاموش کردن صدا';
    }
    const dailyDot = $('dailyDot');
    if (dailyDot) dailyDot.classList.toggle('show', dailyClaimable());
    const chestDot = $('chestDot');
    if (chestDot) chestDot.classList.toggle('show', totalChests() > 0);
    const reset = $('dailyResetTime');
    if (reset) reset.textContent = countdownToMidnight();
  }

  /* ---------- خانه ---------- */
  function characterPicker() {
    const active = currentCharacter();
    const cards = Z.CHARACTERS.map(c => `<button class="char-card ${c.id === active.id ? 'active' : ''}" data-action="select-character" data-id="${c.id}" title="${esc(c.name)}">
      <span class="char-portrait" style="--accent:${c.accent}"><img src="${c.file}" alt="${esc(c.name)}" loading="lazy"></span>
      <b>${esc(c.name)}</b>
      <span>${esc(c.desc)}</span>
      ${c.id === active.id ? `<i class="char-check">${icon('check')}</i>` : ''}
    </button>`).join('');
    return `<section class="panel pad char-panel">
      <div class="section-head" style="margin-bottom:12px">
        <div>
          <span class="kicker">انتخاب بازمانده</span>
          <h2 style="font-size:19px;margin-top:4px">با کدام چهره پایین می‌روی؟</h2>
          <p>ظاهر بازمانده را انتخاب کن. مهارت‌ها و داستان آرمان تغییری نمی‌کند؛ فقط تصویر تو در بازی، منو و پروفایل عوض می‌شود.</p>
        </div>
        <span class="chip gold">${icon('user')}${esc(active.name)}</span>
      </div>
      <div class="char-grid">${cards}</div>
      <div class="char-enemy">
        <span class="char-enemy-portrait"><img src="${Z.CREATURE.file}" alt="${esc(Z.CREATURE.name)}" loading="lazy"></span>
        <span><b>${esc(Z.CREATURE.name)}</b><small>${esc(Z.CREATURE.desc)}</small></span>
        <span class="chip red">${icon('eye')}او صدای تو را می‌بیند</span>
      </div>
    </section>`;
  }

  function renderHome() {
    const d = state();
    const p = d.profile;
    const heroChar = currentCharacter();
    const current = Z.chapterById(d.story.current) || Z.CHAPTERS[0];
    const before = Z.chapterById(d.story.current - 1);
    const last = d.lastRun;
    const nextLabel = last
      ? 'ادامهٔ بازی'
      : (d.story.completed.length ? 'شروع فصل ' + fa(current.id) : 'شروع داستان');
    const nextSub = last
      ? 'از آخرین نقطهٔ ذخیره ادامه بده'
      : (d.story.completed.length ? current.title : 'پایین برو؛ سارا منتظر است');
    const chestType = d.story.completed.length >= 3 ? 'legendary' : 'epic';
    const done = dailyDone();
    const noteCount = Z.NOTES.length;
    const allDone = storyDone() >= Z.CHAPTERS.length;

    const quick = [
      {
        icon: 'book', tone: 'gold', title: 'داستان',
        meta: allDone ? 'همهٔ پنج فصل تمام شد.' : `فصل ${fa(current.id)} — ${current.title}`,
        value: fa(storyDone()) + ' / ' + fa(Z.CHAPTERS.length),
        percent: pct(storyDone(), Z.CHAPTERS.length),
        action: 'story', label: 'فصل‌ها'
      },
      {
        icon: 'target', tone: '', title: 'مأموریت‌های امروز',
        meta: done === 3 ? 'همهٔ مأموریت‌ها کامل شد.' : 'پاداش‌ها تا نیمه‌شب باقی می‌مانند.',
        value: fa(done) + ' / ۳',
        percent: pct(done, 3),
        action: 'daily', label: 'روزانه'
      },
      {
        icon: 'chest', tone: 'purple', title: 'صندوق‌های منتظر',
        meta: totalChests() ? 'صندوق‌های بازنشده در کوله‌ات هستند.' : 'با مأموریت و کاوش صندوق بگیر.',
        value: fa(totalChests()),
        percent: totalChests() ? 100 : 8,
        action: 'rewards', label: 'صندوق‌ها'
      },
      {
        icon: 'trophy', tone: 'red', title: 'دستاوردها',
        meta: achievementCount() === Z.ACHIEVEMENTS.length ? 'همهٔ دستاوردها باز شد.' : 'کارهای کوچک، نشان‌های بزرگ.',
        value: fa(achievementCount()) + ' / ' + fa(Z.ACHIEVEMENTS.length),
        percent: pct(achievementCount(), Z.ACHIEVEMENTS.length),
        action: 'achievements', label: 'دستاوردها'
      }
    ];

    const quickHTML = quick.map(q => `<article class="card summary-card">
      <div class="summary-top">
        <span class="summary-icon ${q.tone}">${icon(q.icon)}</span>
        <span class="chip">${q.value}</span>
      </div>
      <h3>${q.title}</h3>
      <p class="summary-meta">${esc(q.meta)}</p>
      <div class="track"><i style="width:${q.percent.toFixed(1)}%"></i></div>
      <div class="summary-foot">
        <button class="btn ghost sm" data-view="${q.action}">${q.label}</button>
      </div>
    </article>`).join('');

    const savePanel = last ? `
      <section class="panel pad">
        <div class="section-head" style="margin-bottom:12px">
          <div><h2 style="font-size:19px">آخرین نقطهٔ ذخیره</h2><p>بازی از همین‌جا ادامه پیدا می‌کند.</p></div>
          <span class="chip teal">${icon('save')}ذخیره‌شده</span>
        </div>
        <div class="mode-record">
          <div><b>${esc((Z.MODES[last.mode] || {}).name || 'بازی')}</b><span>حالت</span></div>
          <div><b>${last.chapterId ? 'فصل ' + fa(last.chapterId) : '—'}</b><span>فصل</span></div>
          <div><b>${formatPlaytime(last.playTime)}</b><span>زمان بازی</span></div>
          <div><b>${faDate(last.savedAt)}</b><span>آخرین ذخیره</span></div>
        </div>
        <div class="btn-row" style="margin-top:14px">
          <button class="btn primary" data-action="continue-game">${icon('play')}ادامهٔ بازی</button>
          <button class="btn ghost" data-action="clear-checkpoint">پاک کردن نقطهٔ ذخیره</button>
        </div>
      </section>` : `
      <section class="panel pad">
        <div class="section-head" style="margin-bottom:12px">
          <div><h2 style="font-size:19px">شروع تازه</h2><p>هنوز نقطهٔ ذخیره‌ای نداری.</p></div>
          <span class="chip">${icon('save')}بدون ذخیره</span>
        </div>
        <p class="muted small" style="line-height:1.9">داستان از فصل اول شروع می‌شود. داخل بازی با <kbd>Esc</kbd> مکث کن یا کنار چراغ‌های امن استراحت کن تا بازی ذخیره شود.</p>
        <div class="btn-row" style="margin-top:14px">
          <button class="btn primary" data-action="play-chapter" data-chapter="${current.id}">${icon('play')}شروع فصل ${fa(current.id)}</button>
          <button class="btn ghost" data-view="modes">حالت‌های دیگر</button>
        </div>
      </section>`;

    const tips = `
      <section class="panel pad">
        <div class="section-head" style="margin-bottom:12px">
          <div><h2 style="font-size:19px">قانون‌های زیر زمین</h2><p>هر صدا، یک آدرس است.</p></div>
          <span class="chip gold">${icon('eye')}شنیده می‌شوی</span>
        </div>
        <div class="stack" style="gap:9px">
          <span class="home-tip">${icon('flashlight')}چراغ‌قوه با <kbd>F</kbd> روشن می‌شود؛ باتری کم می‌کند و نور، تو را نمی‌پوشاند.</span>
          <span class="home-tip">${icon('footprints')}دویدن (<kbd>Shift</kbd>) صدای زیادی دارد. خزیدن (<kbd>Ctrl</kbd>) بی‌صداست.</span>
          <span class="home-tip">${icon('stone')}با <kbd>Q</kbd> سنگ پرتاب کن؛ او سراغ صدای اشتباه می‌رود.</span>
          <span class="home-tip">${icon('save')}کنار چراغ مطالعه استراحت کن تا پیشرفت و جای دقیقت ذخیره شود.</span>
        </div>
      </section>`;

    const continueBadge = last ? '<span class="chip teal">' + icon('save') + 'ادامه ممکن است</span>' : '';
    const allBadge = allDone ? '<span class="chip gold">' + icon('crown') + 'داستان کامل</span>' : '';

    $('homeContent').innerHTML = `<div class="stack">
      <section class="hero">
        <div class="hero-copy">
          <span class="kicker">${allDone ? 'زیر زمین — پایان' : 'فصل ' + fa(current.id) + ' — ' + esc(current.floor)}</span>
          <h1 class="hero-title">زیر زمین،<br><em>صدای تو را می‌بیند.</em></h1>
          <p class="hero-sub">${allDone ? 'سارا در نور است و بیمارستان پلمب شده. اما هر شب، وقتی برق قطع می‌شود، از زیر زمین صدای قدم‌های آرام می‌آید.' : 'سارا سه شب پیش از طبقهٔ منهای چهار تماس گرفت. حالا تو پایین ایستاده‌ای؛ با یک چراغ‌قوه، چند فیوز و موجودی که کور است اما همه‌چیز را می‌شنود.'}</p>
          <div class="hero-badges">
            <span class="chip gold">${icon('star')}سطح ${fa(p.level)} — ${esc(profileTitle(p.level))}</span>
            <span class="chip teal">${icon('book')}${fa(storyDone())} از ${fa(Z.CHAPTERS.length)} فصل</span>
            <span class="chip">${icon('coin')}${fa(p.coins)} سکه</span>
            ${continueBadge}${allBadge}
          </div>
          <div class="hero-cta">
            <button class="btn primary" data-action="${last ? 'continue-game' : 'play-chapter'}"${last ? '' : ` data-chapter="${current.id}"`}>${icon('play')}${nextLabel}</button>
            <button class="btn ghost" data-view="story">${icon('book')}${allDone ? 'مرور داستان' : 'ادامهٔ فصل ' + fa(current.id)}</button>
            <button class="btn ghost" data-view="modes">${icon('compass')}حالت‌های بازی</button>
          </div>
          <div class="hero-stats">
            <div class="hero-stat"><b>${fa(storyDone())}/${fa(Z.CHAPTERS.length)}</b><span>فصل تمام‌شده</span></div>
            <div class="hero-stat"><b>${fa(achievementCount())}/${fa(Z.ACHIEVEMENTS.length)}</b><span>دستاورد</span></div>
            <div class="hero-stat"><b>${fa(totalChests())}</b><span>صندوق منتظر</span></div>
            <div class="hero-stat"><b>${formatPlaytime(d.stats.playTime)}</b><span>در تاریکی</span></div>
          </div>
        </div>
        <div class="hero-art">
          <span class="hero-halo"></span>
          <span class="hero-avatar" style="--accent:${heroChar.accent}">
            <img src="${heroChar.file}" alt="${esc(heroChar.name)}">
            <i>${icon('flashlight')}</i>
          </span>
          <span class="hero-enemy" title="${esc(Z.CREATURE.name)}">
            <img src="${Z.CREATURE.file}" alt="${esc(Z.CREATURE.name)}">
          </span>
          ${chest3d(chestType)}
          <span class="floating-note n1">${icon('tape')} «برای آرمان»</span>
          <span class="floating-note n2">${icon('eye')} او کور است؛ صدا را می‌بیند.${noteCount > 0 ? '' : ''}</span>
        </div>
      </section>
      ${characterPicker()}
      <div class="grid quick-grid">${quickHTML}</div>
      <div class="grid two">${savePanel}${tips}</div>
      <section class="panel pad" style="display:flex;align-items:center;justify-content:space-between;gap:18px;flex-wrap:wrap">
        <div>
          <span class="kicker">پیشرفت بین حالت‌ها</span>
          <h3 style="font-size:18px;margin-top:4px">سطح، کوله و پاداش‌ها در همهٔ حالت‌ها مشترک‌اند.</h3>
          <p class="muted small" style="margin-top:4px">در بقا و چالش سکه و تجربه بگیر؛ در کاوش آزاد صندوق و یادگار پیدا کن؛ در داستان راز پژواک را باز کن.</p>
        </div>
        <div class="btn-row">
          <button class="btn ghost" data-view="profile">${icon('user')}پروفایل</button>
          <button class="btn primary" data-view="rewards">${icon('gift')}صندوق‌ها</button>
        </div>
      </section>
      ${before ? '' : ''}
    </div>`;
  }

  /* ---------- حالت‌ها ---------- */
  function renderModes() {
    const d = state();
    const order = ['story', 'survival', 'challenge', 'nightmare', 'free'];
    const current = Z.chapterById(d.story.current) || Z.CHAPTERS[0];
    const cards = order.map(id => {
      const m = Z.MODES[id];
      let extra = '';
      let action = 'play-mode';
      let actionLabel = 'شروع';
      let duration = '';
      if (id === 'story') {
        duration = fa(Z.CHAPTERS.length) + ' فصل';
        const done = storyDone();
        extra = `<div class="mode-record">
          <div><b>${fa(done)} / ${fa(Z.CHAPTERS.length)}</b><span>فصل کامل</span></div>
          <div><b>${done >= Z.CHAPTERS.length ? 'پایان' : 'فصل ' + fa(current.id)}</b><span>ایستگاه فعلی</span></div>
        </div>`;
        actionLabel = done >= Z.CHAPTERS.length ? 'مرور داستان' : (done ? 'ادامهٔ فصل ' + fa(current.id) : 'شروع داستان');
      } else if (id === 'survival') {
        duration = '۵ دقیقه';
        extra = `<div class="mode-record">
          <div><b>${d.stats.bestSurvival ? faClock(d.stats.bestSurvival) : '—'}</b><span>بهترین رکورد</span></div>
          <div><b>${fa(d.stats.wins)}</b><span>پیروزی کل</span></div>
        </div>`;
        actionLabel = 'ورود به بقا';
      } else if (id === 'challenge') {
        duration = '۳:۳۰';
        extra = `<div class="mode-record">
          <div><b>${d.stats.bestChallenge ? faClock(d.stats.bestChallenge) : '—'}</b><span>سریع‌ترین فرار</span></div>
          <div><b>${d.stats.bestChallenge && d.stats.bestChallenge <= 180 ? 'آری' : 'نه'}</b><span>رکورد زیر ۳ دقیقه</span></div>
        </div>`;
        actionLabel = 'ورود به چالش';
      } else if (id === 'nightmare') {
        duration = 'بدون رحم';
        extra = `<div class="mode-record">
          <div><b>${fa(d.stats.nightmareWins || 0)}</b><span>برد کابوس</span></div>
          <div><b>${fa(d.stats.deaths || 0)}</b><span>شکست کل</span></div>
        </div>`;
        actionLabel = 'ورود به کابوس';
      } else {
        duration = 'بی‌پایان';
        extra = `<div class="mode-record">
          <div><b>${fa(d.stats.chestsOpened)}</b><span>صندوق بازشده</span></div>
          <div><b>${fa(d.stats.itemsFound)}</b><span>آیتم پیدا‌شده</span></div>
        </div>`;
        actionLabel = 'کاوش آزاد';
      }
      const iconName = m.icon;
      return `<article class="mode-card accent-${m.accent}">
        <div class="mode-banner">
          <div class="mode-tag">
            <span class="kicker">${id === 'story' ? 'مسیر اصلی' : 'حالت فرعی'}</span>
            <h3>${m.name}</h3>
            <span class="mode-duration">${m.tagline} • ${duration}</span>
          </div>
          ${icon(iconName, 'ic mode-emblem')}
        </div>
        <div class="mode-body">
          <p>${esc(m.desc)}</p>
          <ul class="goal-list">${m.goals.map(g => `<li>${icon('check')}${esc(g)}</li>`).join('')}</ul>
          ${extra}
          <div class="mode-foot">
            <span class="reward">پاداش: <b>${esc(m.reward)}</b></span>
            <button class="btn primary sm" data-action="${action}" data-mode="${id}">${icon('play')}${actionLabel}</button>
          </div>
        </div>
      </article>`;
    }).join('');

    $('modesContent').innerHTML = `<div class="page-head">
      <div><h1>حالت‌های بازی</h1><p>همهٔ حالت‌ها از ابتدا باز هستند. پیشرفت، کوله‌پشتی و سطح بین آن‌ها مشترک است.</p></div>
      <div class="page-actions">
        <button class="btn ghost" data-view="story">${icon('book')}داستان</button>
        <button class="btn ghost" data-view="daily">${icon('target')}روزانه</button>
      </div>
    </div>
    <div class="mode-grid">${cards}</div>`;
  }

  /* ---------- داستان ---------- */
  function renderStory() {
    const d = state();
    const completed = d.story.completed;
    const done = completed.length;
    const all = done >= Z.CHAPTERS.length;
    const current = Z.chapterById(d.story.current) || Z.CHAPTERS[Z.CHAPTERS.length - 1];
    const chapters = Z.CHAPTERS.map(ch => {
      const unlocked = Z.isChapterUnlocked(ch.id);
      const isDone = completed.includes(ch.id);
      const isCurrent = d.story.current === ch.id;
      const art = (ch.intro && ch.intro[0] && ART_ICON[ch.intro[0].art]) || 'book';
      const meta = [
        `<span class="chip">${icon('map')}${esc(ch.floor)}</span>`,
        `<span class="chip">${icon('info')}${esc(ch.tag)}</span>`,
        isDone ? `<span class="chip teal">${icon('check')}تمام‌شده</span>` :
          isCurrent ? `<span class="chip gold">${icon('play')}ایستگاه فعلی</span>` :
            `<span class="chip">${icon('lock')}قفل</span>`
      ].join('');
      const action = !unlocked
        ? `<span class="chapter-lock">${icon('lock')}فصل ${fa(ch.id - 1)} را تمام کن</span>`
        : `<button class="btn ${isCurrent ? 'primary' : 'ghost'} sm" data-action="play-chapter" data-chapter="${ch.id}">${icon('play')}${isDone ? 'بازپخش' : (isCurrent ? 'شروع فصل' : 'شروع')}</button>
           <button class="btn ghost sm" data-action="watch-intro" data-chapter="${ch.id}">${icon('book')}سینمایی</button>`;
      return `<article class="chapter-card ${isDone ? 'completed' : ''} ${!unlocked ? 'locked' : ''}">
        <div class="chapter-art">
          ${icon(art)}
          <span class="chapter-index">فصل ${fa(ch.id)}</span>
        </div>
        <div class="chapter-main">
          <div class="chapter-meta">${meta}</div>
          <h3>${esc(ch.title)}</h3>
          <p>${esc(ch.summary)}</p>
          <div class="chapter-progress">
            <div class="track ${isDone ? 'gold' : ''}"><i style="width:${isDone ? 100 : (isCurrent ? 24 : 0)}%"></i></div>
            <span>${isDone ? '۱۰۰٪' : (isCurrent ? 'در جریان' : '—')}</span>
          </div>
        </div>
        <div class="chapter-actions">${action}</div>
      </article>`;
    }).join('');

    $('storyContent').innerHTML = `<div class="page-head">
      <div><h1>داستان زیر زمین</h1><p>شش فصل، یک خواهر، و موجودی که فقط می‌خواهد شنیده شود. راز پروژهٔ پژواک در پایین‌ترین طبقه انتظار می‌کشد. پیشرفت هر فصل ذخیره می‌شود.</p></div>
      <div class="page-actions">
        <button class="btn ghost" data-view="modes">${icon('play')}حالت‌ها</button>
        <button class="btn ghost" data-view="profile">${icon('user')}درجه</button>
      </div>
    </div>
    <section class="story-banner">
      <div>
        <span class="kicker">${all ? 'داستان کامل شد' : 'ادامهٔ مسیر'}</span>
        <h2>${all ? 'از زیر زمین بیرون آمدی.' : 'فصل ' + fa(current.id) + ' — ' + esc(current.title)}</h2>
        <p>${all ? 'بیمارستان امید پلمب شد. اما پژواک فراموش نمی‌کند؛ هر شب صدایی از پایین می‌آید.' : esc(current.summary)}</p>
        <div class="chip-row" style="margin-top:12px">
          <span class="chip gold">${icon('star')}${fa(done)} از ${fa(Z.CHAPTERS.length)} فصل</span>
          <span class="chip">${icon('map')}${esc(current.location)}</span>
        </div>
        <div class="btn-row" style="margin-top:14px">
          <button class="btn primary" data-action="play-chapter" data-chapter="${all ? 1 : current.id}">${icon('play')}${all ? 'بازپخش از فصل اول' : 'ادامهٔ فصل ' + fa(current.id)}</button>
          <button class="btn ghost" data-action="watch-intro" data-chapter="${all ? 1 : current.id}">${icon('book')}تماشای سینمایی</button>
        </div>
      </div>
      <div class="story-progress">
        <div class="label"><span>پیشرفت داستان</span><b>${fa(Math.round(pct(done, Z.CHAPTERS.length)))}٪</b></div>
        <div class="track tall gold"><i style="width:${pct(done, Z.CHAPTERS.length).toFixed(1)}%"></i></div>
        <div class="label"><span>پاداش پایان</span><b>${all ? 'باز شده' : 'در انتظار'}</b></div>
      </div>
    </section>
    <div class="chapter-list">${chapters}</div>`;
  }

  /* ---------- روزانه ---------- */
  function renderDaily() {
    Z.ensureDaily();
    const d = state();
    const done = dailyDone();
    const missions = d.daily.missions.map(m => {
      const def = Z.dailyDef(m.id);
      if (!def) return '';
      const complete = m.progress >= def.goal;
      const claimed = m.claimed;
      const action = claimed
        ? `<span class="chip teal">${icon('check')}دریافت شد</span>`
        : complete
          ? `<button class="btn primary sm" data-action="claim-daily" data-id="${m.id}">${icon('gift')}دریافت پاداش</button>`
          : `<span class="chip">${fa(m.progress)} / ${fa(def.goal)}</span>`;
      return `<article class="daily-card ${complete || claimed ? 'done' : ''}">
        <div class="daily-icon">${icon(EVENT_ICON[def.event] || 'target')}</div>
        <div class="daily-main">
          <h3>${esc(def.text)}</h3>
          <div class="daily-progress-line">
            <div class="track ${complete ? 'gold' : ''}"><i style="width:${pct(m.progress, def.goal).toFixed(1)}%"></i></div>
            <span>${fa(Math.min(m.progress, def.goal))} / ${fa(def.goal)}</span>
          </div>
          <div class="daily-reward">${rewardChips(def.reward)}</div>
        </div>
        <div class="daily-action">${action}</div>
      </article>`;
    }).join('');

    $('dailyContent').innerHTML = `<div class="page-head">
      <div><h1>مأموریت‌های روزانه</h1><p>سه مأموریت از میان مأموریت‌های ممکن. با پایان هر شبانه‌روز، مجموعهٔ تازه‌ای انتخاب می‌شود.</p></div>
      <div class="page-actions"><button class="btn ghost" data-view="achievements">${icon('trophy')}دستاوردها</button></div>
    </div>
    <section class="daily-hero">
      <div>
        <h2>${icon('target')}امروز چه کاری کرده‌ای؟</h2>
        <p>${done === 3 ? 'همهٔ مأموریت‌های امروز کامل شد. فردا سه مأموریت تازه می‌رسد.' : 'مأموریت‌ها در هر حالت بازی پیشرفت می‌کنند. پاداش‌ها را جداگانه دریافت کن.'}</p>
        <div class="chip-row" style="margin-top:10px"><span class="chip gold">${icon('check')}${fa(done)} از ۳ کامل</span><span class="chip teal">${icon('clock')}ریست خودکار</span></div>
      </div>
      <div class="daily-reset"><b id="dailyResetTime">${countdownToMidnight()}</b><span>تا مأموریت‌های تازه</span></div>
    </section>
    <div class="daily-list">${missions}</div>`;
  }

  /* ---------- دستاوردها ---------- */
  function renderAchievements() {
    const unlocked = state().achievements;
    const cards = Z.ACHIEVEMENTS.map(a => {
      const on = unlocked.includes(a.id);
      return `<article class="ach-card ${on ? 'unlocked' : ''}">
        <div class="ach-icon">${icon(on ? a.icon : 'lock')}</div>
        <div class="ach-main">
          <h3>${esc(a.name)}</h3>
          <p>${esc(a.desc)}</p>
          <div class="ach-reward">${rewardChips(a.reward)}</div>
        </div>
        <span class="ach-state">${on ? 'باز شده' : 'قفل'}</span>
      </article>`;
    }).join('');

    $('achievementsContent').innerHTML = `<div class="page-head">
      <div><h1>دستاوردها</h1><p>نشان‌هایی برای کسانی که زیر زمین را جدی می‌گیرند. هر دستاورد سکه، تجربه یا صندوق می‌دهد.</p></div>
      <div class="page-actions"><button class="btn ghost" data-view="profile">${icon('user')}پروفایل</button></div>
    </div>
    <section class="panel pad" style="margin-bottom:14px">
      <div class="section-head" style="margin-bottom:10px">
        <div><h2 style="font-size:18px">${fa(unlocked.length)} از ${fa(Z.ACHIEVEMENTS.length)} نشان</h2><p>با هر دستاورد، پاداشش خودکار به حساب اضافه می‌شود.</p></div>
        <span class="chip gold">${icon('trophy')}${fa(Math.round(pct(unlocked.length, Z.ACHIEVEMENTS.length)))}٪</span>
      </div>
      <div class="track tall gold"><i style="width:${pct(unlocked.length, Z.ACHIEVEMENTS.length).toFixed(1)}%"></i></div>
    </section>
    <div class="ach-grid">${cards}</div>`;
  }

  /* ---------- کوله ---------- */
  function filteredInventory() {
    return state().inventory.filter(e => {
      const def = itemDef(e.id);
      if (!def) return false;
      return invFilter === 'all' || def.cat === invFilter;
    });
  }

  function renderInventory() {
    const d = state();
    const used = d.inventory.length;
    const cap = d.capacity;
    const entries = filteredInventory();
    const itemCards = entries.length ? entries.map(e => {
      const def = itemDef(e.id);
      const slot = equippedSlotOf(e.id);
      return `<button class="item-card r-${def.rarity} ${slot ? 'equipped' : ''}" data-action="item-details" data-id="${def.id}">
        <span class="item-qty">${fa(e.qty)}</span>
        <span class="item-icon">${icon(def.icon)}</span>
        <span class="item-name">${esc(def.name)}</span>
        <span class="item-sub">${CATEGORY[def.cat] || ''} • ${esc((Z.RARITY[def.rarity] || {}).name || '')}</span>
        ${slot ? `<span class="item-badge">${SLOT[slot] || 'مجهز'}</span>` : ''}
      </button>`;
    }).join('') : `<div class="inv-empty">${icon('bag')}در این دسته آیتمی نداری.</div>`;

    const eq = d.equipped || {};
    const slots = ['light', 'boots', 'charm'].map(slot => {
      const id = eq[slot];
      const def = id && itemDef(id);
      return `<button class="equip-slot" ${def ? `data-action="item-details" data-id="${def.id}"` : 'disabled'}>
        <span class="slot-ico">${icon(def ? def.icon : 'plus')}</span>
        <span class="slot-text"><b>${def ? esc(def.name) : 'خالی'}</b><span>${SLOT[slot]}</span></span>
      </button>`;
    }).join('');

    const filters = [
      ['all', 'همه'], ['equipment', 'تجهیزات'], ['consumable', 'مصرفی'],
      ['tool', 'ابزار'], ['collectible', 'کلکسیونی']
    ].map(([id, label]) => `<button class="tab-btn ${invFilter === id ? 'active' : ''}" data-action="filter-inventory" data-filter="${id}">${label}</button>`).join('');

    const sorts = [
      ['category', 'دسته'], ['rarity', 'کمیابی'], ['name', 'نام']
    ].map(([id, label]) => `<button class="tab-btn ${invSort === id ? 'active' : ''}" data-action="sort-inventory" data-sort="${id}">${label}</button>`).join('');

    $('inventoryContent').innerHTML = `<div class="page-head">
      <div><h1>کوله‌پشتی</h1><p>تجهیزات را بپوش، مصرفی‌ها را داخل بازی استفاده کن و کلکسیونی‌ها را برای ارزش یا خاطره نگه دار.</p></div>
      <div class="page-actions"><button class="btn ghost" data-view="rewards">${icon('chest')}صندوق‌ها</button><button class="btn ghost" data-view="profile">${icon('star')}مهارت‌ها</button></div>
    </div>
    <div class="inv-head">
      <div class="inv-capacity">
        <span>${icon('bag')}ظرفیت</span>
        <div class="track ${used >= cap ? 'red' : ''}"><i style="width:${pct(used, cap).toFixed(1)}%"></i></div>
        <span>${fa(used)} / ${fa(cap)}</span>
      </div>
      <div class="inv-tools">
        <div class="filter-tabs">${filters}</div>
        <div class="filter-tabs">${sorts}</div>
      </div>
    </div>
    <div class="inv-grid">${itemCards}</div>
    <section class="panel equipped-panel">
      <h3>${icon('shield')}تجهیزات فعال</h3>
      <div class="equipped-grid">${slots}</div>
      <p class="settings-note" style="margin-top:10px">تأثیر تجهیزات فوراً روی اجرای بعدی یا اجرای جاری اعمال می‌شود. یک اسلات برای هر دسته.</p>
    </section>`;
  }

  function openItemDetails(id) {
    const def = itemDef(id);
    if (!def) return;
    const entry = state().inventory.find(e => e.id === id);
    if (!entry) return;
    const slot = equippedSlotOf(id);
    const meta = Z.RARITY[def.rarity] || Z.RARITY.common;
    const effects = def.effects ? Object.keys(def.effects).map(k =>
      `<li>${icon('spark')}${EFFECT[k] || k}: <b style="color:var(--amber-2)">${signedPct(def.effects[k])}</b></li>`
    ).join('') : '';
    const useDesc = def.use ? Object.keys(def.use).map(k => {
      if (k === 'battery') return 'شارژ باتری ' + signedPct(def.use[k]);
      if (k === 'sanity') return 'بازیابی آرامش ' + signedPct(def.use[k]);
      if (k === 'stones') return fa(def.use[k]) + ' سنگ پرتابی';
      if (k === 'flare') return 'روشن کردن منور';
      if (k === 'revealMap') return 'آشکار شدن کامل نقشهٔ طبقه';
      return k;
    }).join('، ') : '';
    const actions = [];
    if (def.slot) {
      actions.push(slot
        ? `<button class="btn ghost" data-action="unequip-item" data-slot="${slot}">${icon('close')}خارج کردن</button>`
        : `<button class="btn teal" data-action="equip-item" data-id="${def.id}">${icon('shield')}تجهیز کردن</button>`);
    }
    if (def.use) {
      actions.push(`<button class="btn primary" data-action="use-item" data-id="${def.id}">${icon('bolt')}استفاده</button>`);
    }
    actions.push(`<button class="btn ghost" data-action="discard-item" data-id="${def.id}">${icon('trash')}دور ریختن</button>`);

    openModal(`${modalHead(def.name, CATEGORY[def.cat] + ' • ' + meta.name)}
      <div class="modal-body">
        <div class="item-hero">
          <span class="item-icon" style="--rarity:${meta.color};color:${meta.color};background:${meta.color}16;border-color:${meta.color}38">${icon(def.icon)}</span>
          <span class="item-hero-main">
            <h3>${esc(def.name)}</h3>
            <span class="chip-row">${rarityChip(def.rarity)}<span class="chip">${icon('bag')}${fa(entry.qty)} عدد</span>${slot ? `<span class="chip teal">${icon('check')}مجهز در ${SLOT[slot]}</span>` : ''}</span>
          </span>
        </div>
        <p style="font-size:13px;line-height:1.95;color:#c5d8d1">${esc(def.desc)}</p>
        ${def.lore ? `<p class="item-lore">${esc(def.lore)}</p>` : ''}
        ${effects ? `<div><span class="kicker">تأثیر تجهیز</span><ul class="goal-list one" style="margin-top:7px">${effects}</ul></div>` : ''}
        ${useDesc ? `<div class="panel flat pad" style="box-shadow:none"><span class="kicker">مصرف</span><p class="muted small" style="margin-top:5px">${esc(useDesc)}</p></div>` : ''}
        <div class="btn-row">${actions.join('')}</div>
        <p class="settings-note">${def.value ? 'ارزش تقریبی: ' + fa(def.value) + ' سکه • ' : ''}${def.cat === 'equipment' ? 'تجهیزات همیشه در کوله می‌مانند و فقط یک اسلات را اشغال می‌کنند.' : def.cat === 'consumable' ? 'مصرفی‌ها داخل بازی قابل استفاده‌اند.' : 'این آیتم بخشی از مجموعه است.'}</p>
      </div>`);
  }

  /* ---------- صندوق‌ها ---------- */
  function probabilities(type) {
    const c = Z.CHESTS[type];
    const list = Object.entries(c.weights);
    const total = list.reduce((s, [, w]) => s + w, 0);
    return list.map(([r, w]) => ({ rarity: r, p: Math.round((w / total) * 100) }));
  }

  function renderRewards() {
    const d = state();
    const cards = Object.keys(Z.CHESTS).map(type => {
      const c = Z.CHESTS[type];
      const count = chestCount(type);
      const probs = probabilities(type).map(p =>
        `<span class="c-${p.rarity}">${esc(Z.RARITY[p.rarity].name)} ${fa(p.p)}٪</span>`
      ).join('');
      let action;
      if (count > 0) {
        action = `<button class="btn primary sm" data-action="open-chest" data-chest="${type}">${icon('gift')}باز کردن</button>`;
        if (c.price) action += `<button class="btn ghost sm" data-action="buy-chest" data-chest="${type}">خرید</button>`;
      } else if (c.price) {
        action = `<button class="btn primary sm" data-action="buy-chest" data-chest="${type}">${icon('coin')}خرید و باز کردن</button>`;
      } else {
        action = `<span class="chip">${icon('lock')}فقط از داستان/دستاورد</span>`;
      }
      return `<article class="chest-card">
        <div class="chest-card-stage">
          <span class="chest-count">${fa(count)}</span>
          ${chest3d(type)}
        </div>
        <div class="chest-card-body">
          <h3>${esc(c.name)}</h3>
          <p>${esc(c.desc)}</p>
          <div class="prob-list">${probs}</div>
          <div class="chest-card-foot">
            <span class="price">${c.price ? 'قیمت: ' + fa(c.price) + ' سکه' : 'صندوق ویژه'}</span>
            <span class="chip-row">${action}</span>
          </div>
        </div>
      </article>`;
    }).join('');

    const history = (d.chestHistory || []).slice(0, 8).map(h => {
      const c = Z.CHESTS[h.type] || { name: 'صندوق' };
      return `<div class="chest-history-row">
        <span><b>${esc(c.name)}</b> <span class="date">${faDate(h.date)}</span></span>
        <span>${icon('coin')} ${fa(h.coins)} • ${icon('star')} ${fa(h.xp)} • ${fa((h.items || []).length)} آیتم</span>
      </div>`;
    }).join('');

    $('rewardsContent').innerHTML = `<div class="page-head">
      <div><h1>صندوق‌ها</h1><p>صندوق‌ها از مأموریت روزانه، دستاورد، داستان و کاوش به دست می‌آیند. هر صندوق جوایز تصادفی بر اساس کمیابی می‌دهد.</p></div>
      <div class="page-actions"><span class="chip gold">${icon('coin')}${fa(d.profile.coins)} سکه</span><button class="btn ghost" data-view="daily">${icon('target')}مأموریت‌ها</button></div>
    </div>
    <div class="chest-grid">${cards}</div>
    <section class="panel pad chest-history">
      <div class="section-head" style="margin-bottom:8px"><div><h2 style="font-size:18px">تاریخچهٔ صندوق‌ها</h2><p>آخرین غنیمت‌های بازشده.</p></div><span class="chip purple">${icon('chest')}${fa(d.stats.chestsOpened)} صندوق</span></div>
      <div class="chest-history-list">${history || '<div class="empty-lite">هنوز صندوقی باز نکرده‌ای.</div>'}</div>
    </section>
    <section class="panel pad" style="margin-top:14px">
      <div class="section-head" style="margin-bottom:8px"><div><h2 style="font-size:18px">چطور صندوق بگیرم؟</h2><p>هیچ صندوقی پشت دیوار پرداخت نیست.</p></div><span class="chip gold">${icon('gift')}رایگان</span></div>
      <div class="grid two">
        <span class="home-tip">${icon('target')}مأموریت‌های روزانه: بیشتر پاداش‌ها شامل صندوق معمولی یا کمیاب‌اند.</span>
        <span class="home-tip">${icon('trophy')}دستاوردها: صندوق کمیاب، حماسی و در پایان داستان، افسانه‌ای.</span>
        <span class="home-tip">${icon('compass')}کاوش آزاد: صندوق‌ها داخل طبقه پخش شده‌اند.</span>
        <span class="home-tip">${icon('book')}داستان: پاداش هر فصل یک صندوق با کمیابی بالاتر است.</span>
      </div>
    </section>`;
  }

  function showChestOverlay(payload, type, source) {
    const c = Z.CHESTS[type] || payload.chest || Z.CHESTS.common;
    const rewards = payload.rewards || { coins: 0, xp: 0, items: [] };
    const root = $('chestOverlay');
    if (!root) return;
    chestUISource = source || 'ui';
    setText('chestKicker', c.name || 'صندوق');
    setText('chestTitle', 'صندوق باز شد');
    setText('chestDesc', c.desc || '');
    const big = $('chestBig');
    if (big) {
      big.className = 'chest3d ' + type;
      big.innerHTML = chest3d(type, false).replace(/^<div class="chest3d [^"]*">/, '').replace(/<\/div>$/, '');
    }
    const modal = document.querySelector('.chest-modal');
    if (modal) modal.classList.remove('opening');
    const particles = $('chestParticles');
    if (particles) {
      let html = '';
      for (let i = 0; i < 30; i++) {
        const angle = Math.random() * Math.PI * 2;
        const dist = 50 + Math.random() * 190;
        html += `<i style="--dx:${Math.cos(angle) * dist | 0}px;--dy:${(Math.sin(angle) * dist - 60) | 0}px;animation-delay:${(Math.random() * 260) | 0}ms"></i>`;
      }
      particles.innerHTML = html;
    }
    const grid = $('chestRewards');
    if (grid) {
      let rows = `<div class="reward-row" style="animation-delay:0ms"><span class="reward-ico">${icon('coin')}</span><span class="reward-main"><b>سکه</b><span>به حساب تو اضافه شد</span></span><span class="reward-qty">+${fa(rewards.coins || 0)}</span></div>`;
      rows += `<div class="reward-row" style="animation-delay:70ms"><span class="reward-ico" style="color:var(--teal);background:rgba(111,224,192,.1);border-color:rgba(111,224,192,.16)">${icon('star')}</span><span class="reward-main"><b>تجربه</b><span>به سطح بعدی نزدیک‌تر شدی</span></span><span class="reward-qty">+${fa(rewards.xp || 0)}</span></div>`;
      (rewards.items || []).forEach((it, i) => {
        const def = itemDef(it.id) || { name: 'آیتم', icon: 'bag', rarity: 'common', desc: '' };
        const meta = Z.RARITY[it.rarity || def.rarity] || Z.RARITY.common;
        rows += `<div class="reward-row rarity-${it.rarity || def.rarity}" style="animation-delay:${140 + i * 70}ms">
          <span class="reward-ico" style="color:${meta.color};background:${meta.color}14;border-color:${meta.color}30">${icon(def.icon)}</span>
          <span class="reward-main"><b>${esc(def.name)}</b><span>${it.converted ? 'کوله پر بود؛ به سکه تبدیل شد' : meta.name}</span></span>
          <span class="reward-qty">${it.converted ? '+' + fa(45) + ' سکه' : '×' + fa(it.qty || 1)}</span>
        </div>`;
      });
      grid.innerHTML = rows;
    }
    const close = $('chestClose');
    if (close) close.textContent = 'ادامه';
    root.hidden = false;
    setTimeout(() => {
      if (modal) modal.classList.add('opening');
      const b = $('chestBig');
      if (b) b.classList.add('opening');
    }, 80);
  }

  function closeChestOverlay() {
    const root = $('chestOverlay');
    if (root) root.hidden = true;
    const source = chestUISource;
    chestUISource = null;
    if (source === 'world' && Z.Engine) Z.Engine.finishChest();
    if (currentView === 'rewards') renderRewards();
  }

  function buyChest(type) {
    const c = Z.CHESTS[type];
    if (!c) return;
    if (!c.price) {
      toast({ msg: 'صندوق راز فقط از راه داستان و دستاوردها به دست می‌آید.', type: 'danger' });
      return;
    }
    if (state().profile.coins < c.price) {
      Z.Audio.error();
      toast({ msg: 'سکه کافی نداری. ' + fa(c.price) + ' سکه لازم است.', type: 'danger' });
      return;
    }
    askConfirm({
      title: 'خرید ' + c.name,
      text: 'این صندوق ' + fa(c.price) + ' سکه هزینه دارد و بلافاصله باز می‌شود. مطمئنی؟',
      icon: 'gift',
      yes: 'بله، خرید و باز کن',
      safe: true,
      onYes: () => {
        Z.addCoins(-c.price);
        Z.addChest(type, 1);
        Z.Audio.purchase();
        openChest(type);
      }
    });
  }

  function openChest(type) {
    if (!Z.CHESTS[type]) return;
    if (chestCount(type) <= 0) {
      buyChest(type);
      return;
    }
    const res = Z.openChest(type);
    if (!res || !res.ok) {
      Z.Audio.error();
      toast({ msg: (res && res.msg) || 'صندوق باز نشد.', type: 'danger' });
      return;
    }
    Z.Audio.chestRattle();
    setTimeout(() => { if (Z.Audio) Z.Audio.chestOpen(); }, 260);
    renderRewards();
    refreshChrome();
    showChestOverlay(res, type, 'ui');
  }

  /* ---------- پروفایل ---------- */
  function renderProfile() {
    const d = state();
    const p = d.profile;
    const s = d.stats;
    const heroChar = currentCharacter();
    const ring = xpPercent();
    const stats = [
      ['runs', 'اجراها', 'play'], ['wins', 'پیروزی‌ها', 'trophy'], ['deaths', 'گرفتار شده', 'skull'],
      ['chestsOpened', 'صندوق باز', 'chest'], ['fusesFound', 'فیوز پیدا‌شده', 'bolt'],
      ['notesFound', 'یادداشت خوانده', 'letter'], ['itemsFound', 'آیتم پیدا‌شده', 'bag'],
      ['stonesThrown', 'سنگ پرتاب‌شده', 'stone']
    ].map(([key, label, ico]) => `<div class="stat-tile">${icon(ico)}<b>${key === 'playTime' ? formatPlaytime(s[key]) : fa(s[key] || 0)}</b><span>${label}</span></div>`).join('');

    const abilities = Z.ABILITIES.map(a => {
      const lvl = d.abilities[a.id] || 0;
      const maxed = lvl >= a.max;
      const req = a.req(lvl);
      const cost = maxed ? Infinity : a.cost(lvl);
      const locked = p.level < req;
      const poor = p.coins < cost;
      const label = maxed ? 'حداکثر' : 'ارتقا — ' + fa(cost) + ' سکه';
      return `<article class="ability-card ${locked ? 'locked' : ''}">
        <div class="ability-icon">${icon(a.icon)}</div>
        <div class="ability-main">
          <h3>${esc(a.name)}<span>${maxed ? 'سطح کامل' : 'سطح ' + fa(req) + ' لازم'}</span></h3>
          <p>${esc(a.desc)}</p>
          <div class="ability-pips">${Array.from({ length: a.max }, (_, i) => `<i class="${i < lvl ? 'on' : ''}"></i>`).join('')}</div>
          <div class="ability-up">
            <span class="cost">${maxed ? 'تمام شد' : locked ? 'قفل تا سطح ' + fa(req) : fa(cost) + ' سکه'}</span>
            <button class="btn ${maxed ? 'ghost' : 'primary'} sm" data-action="upgrade-ability" data-id="${a.id}" ${maxed || locked || poor ? 'disabled' : ''}>${maxed ? icon('check') + 'کامل' : icon('plus') + 'ارتقا'}</button>
          </div>
        </div>
      </article>`;
    }).join('');

    $('profileContent').innerHTML = `<div class="page-head">
      <div><h1>پروفایل</h1><p>کارنامهٔ آرمان در زیر زمین. همهٔ آمار از تمام حالت‌ها جمع می‌شود.</p></div>
      <div class="page-actions"><button class="btn ghost" data-action="rename-profile">${icon('user')}تغییر نام</button><button class="btn ghost" data-view="achievements">${icon('trophy')}دستاوردها</button></div>
    </div>
    <section class="profile-hero">
      <div class="profile-portrait" style="--accent:${heroChar.accent}"><img src="${heroChar.file}" alt="${esc(heroChar.name)}"><span>${esc(heroChar.name)}</span></div>
      <div class="level-ring" style="--p:${ring.toFixed(1)}"><div class="ring-inner"><b>${fa(p.level)}</b><span>سطح</span></div></div>
      <div class="profile-info">
        <h2>${esc(p.name || 'آرمان')}<span class="chip gold">${icon('crown')}${esc(profileTitle(p.level))}</span></h2>
        <p class="profile-sub">${esc(heroChar.name)} — بازماندهٔ طبقهٔ منهای چهار • ${fa(storyDone())} از ${fa(Z.CHAPTERS.length)} فصل • ${fa(achievementCount())} نشان</p>
        <div class="profile-xp-line">
          <div class="track"><i style="width:${ring.toFixed(1)}%"></i></div>
          <span>${fa(p.xp)} / ${fa(xpNeed(p.level))} تجربه</span>
        </div>
        <div class="profile-stat-line">
          <span class="chip teal">${icon('clock')}${formatPlaytime(s.playTime)}</span>
          <span class="chip gold">${icon('coin')}${fa(p.coins)} سکه</span>
          <span class="chip">${icon('star')}${fa(s.bestSurvival ? faClock(s.bestSurvival) : '—')} بقا</span>
          <span class="chip">${icon('flame')}${fa(s.bestChallenge ? faClock(s.bestChallenge) : '—')} چالش</span>
        </div>
      </div>
    </section>
    <div class="stat-grid">${stats}
      <div class="stat-tile">${icon('clock')}<b>${formatPlaytime(s.playTime)}</b><span>زمان کل</span></div>
      <div class="stat-tile">${icon('coin')}<b>${fa(s.coinsEarned || 0)}</b><span>سکهٔ کسب‌شده</span></div>
      <div class="stat-tile">${icon('star')}<b>${fa(d.totalCoinsSpent || 0)}</b><span>سکهٔ خرج‌شده</span></div>
      <div class="stat-tile">${icon('shield')}<b>${fa(s.noSprintRuns || 0)}</b><span>فرار بدون دویدن</span></div>
    </div>
    <section class="panel pad" style="margin-top:14px">
      <div class="section-head" style="margin-bottom:12px"><div><h2 style="font-size:19px">مهارت‌های دائمی</h2><p>با سکه ارتقا بده؛ تأثیرشان در همهٔ حالت‌ها باقی می‌ماند.</p></div><span class="chip gold">${icon('star')}${fa(p.coins)} سکه</span></div>
      <div class="ability-list">${abilities}</div>
    </section>`;
  }

  function openRename() {
    openModal(`${modalHead('نام بازمانده', 'این نام در پروفایل و منو نمایش داده می‌شود.')}
      <div class="modal-body">
        <label class="setting-copy" for="nameInput"><b>نام نمایشی</b><span>بین ۲ تا ۱۸ نویسه.</span></label>
        <input id="nameInput" class="field" type="text" maxlength="18" value="${esc(state().profile.name || 'آرمان')}" placeholder="آرمان">
      </div>
      <div class="modal-foot">
        <button class="btn ghost" data-action="close-modal">انصراف</button>
        <button class="btn primary" data-action="save-name">${icon('check')}ذخیرهٔ نام</button>
      </div>`);
    setTimeout(() => {
      const input = $('nameInput');
      if (input) { input.focus(); input.select(); }
    }, 60);
  }

  /* ---------- تنظیمات ---------- */
  function rangeRow(key, label, sub) {
    const v = state().settings[key];
    return `<div class="setting-row">
      <div class="setting-copy"><b>${label}</b><span>${sub}</span></div>
      <div class="setting-control">
        <input class="range" type="range" min="0" max="100" step="1" value="${v}" data-setting="${key}" aria-label="${label}">
        <span class="range-val" id="setVal-${key}">${fa(v)}٪</span>
      </div>
    </div>`;
  }

  function switchRow(key, label, sub) {
    const on = !!state().settings[key];
    return `<div class="setting-row">
      <div class="setting-copy"><b>${label}</b><span>${sub}</span></div>
      <div class="setting-control"><button class="switch ${on ? 'on' : ''}" data-action="toggle-setting" data-key="${key}" aria-label="${label}" aria-pressed="${on}"></button></div>
    </div>`;
  }

  function renderSettings() {
    const d = state();
    const s = d.settings;
    const quality = [['low', 'سبک'], ['medium', 'متعادل'], ['high', 'کیفی']].map(([id, label]) =>
      `<button class="tab-btn ${s.quality === id ? 'active' : ''}" data-action="set-quality" data-quality="${id}">${label}</button>`
    ).join('');

    $('settingsContent').innerHTML = `<div class="page-head">
      <div><h1>تنظیمات</h1><p>صدا، لرزش، کیفیت تصویر و داده‌های ذخیره‌شده. تغییرات فوراً ذخیره می‌شوند.</p></div>
      <div class="page-actions"><span class="chip teal">${icon('save')}ذخیرهٔ خودکار</span></div>
    </div>
    <div class="settings-grid">
      <section class="panel settings-panel">
        <h3>${icon('sound')}صدا و موسیقی</h3>
        ${rangeRow('master', 'صدای کل', 'میزان کلی شنیدن جهان')}
        ${rangeRow('music', 'موسیقی', 'تم منو، داستان و تعقیب')}
        ${rangeRow('sfx', 'جلوه‌ها و محیط', 'قدم‌ها، قلب، جیغ فلز و صداهای نزدیک')}
        ${switchRow('muted', 'بی‌صدا', 'قطع کامل خروجی صدا')}
      </section>
      <section class="panel settings-panel">
        <h3>${icon('eye')}تجربهٔ بازی</h3>
        ${switchRow('shake', 'لرزش صفحه', 'لرزش هنگام تعقیب و ضربه')}
        ${switchRow('hints', 'راهنمای درون‌بازی', 'پیام‌های آموزشی و راهنمای تعامل')}
        ${switchRow('reduceFx', 'کاهش جلوه‌ها', 'خاموش کردن انیمیشن‌های سنگین')}
        <div class="setting-row">
          <div class="setting-copy"><b>کیفیت تصویر</b><span>کیفیت بالاتر، نور نرم‌تر و ذرات بیشتر</span></div>
          <div class="setting-control"><div class="filter-tabs">${quality}</div></div>
        </div>
      </section>
      <section class="panel settings-panel">
        <h3>${icon('save')}ذخیره و پیشرفت</h3>
        <div class="mode-record">
          <div><b>${fa(storyDone())} / ${fa(Z.CHAPTERS.length)}</b><span>فصل داستان</span></div>
          <div><b>${fa(achievementCount())} / ${fa(Z.ACHIEVEMENTS.length)}</b><span>دستاورد</span></div>
          <div><b>${formatPlaytime(d.stats.playTime)}</b><span>زمان کل</span></div>
          <div><b>${fa(d.profile.coins)}</b><span>سکه</span></div>
        </div>
        <div class="btn-row">
          <button class="btn ghost" data-action="manual-save">${icon('save')}ذخیرهٔ فوری</button>
          ${d.lastRun ? `<button class="btn ghost" data-action="clear-checkpoint">${icon('trash')}پاک کردن نقطهٔ ذخیره</button>` : ''}
        </div>
        <p class="settings-note">بازی در مکث، استراحت کنار چراغ و هنگام بستن صفحه ذخیره می‌شود. داده‌ها فقط در همین مرورگر نگه داشته می‌شوند.</p>
      </section>
      <section class="panel settings-panel settings-danger">
        <h3>${icon('trash')}حذف پیشرفت</h3>
        <p class="muted small" style="line-height:1.9">همهٔ فصل‌ها، کوله، سطح، صندوق‌ها، دستاوردها و آمار پاک می‌شود. این کار برگشت‌پذیر نیست.</p>
        <div class="btn-row"><button class="btn danger" data-action="reset-save">${icon('refresh')}شروع کامل از نو</button></div>
        <p class="settings-note">اگر فقط می‌خواهی از ابتدای همین طبقه ادامه بدهی، از «پاک کردن نقطهٔ ذخیره» استفاده کن.</p>
      </section>
      <section class="panel settings-panel" style="grid-column:1/-1">
        <h3>${icon('info')}دربارهٔ تمام ساحتی</h3>
        <p class="credits"><b>زیر زمین — تمام ساحتی</b> یک بازی بقای ترسناک از بالا است: هزارتوی procedural، موجود کورِ صداگزیر، چراغ‌قوهٔ محدود، فیوز، دروازه و پنج فصل داستان. چهرهٔ بازمانده را انتخاب کن و در همهٔ حالت‌ها با همان تصویر بازی کن.</p>
        <p class="credits">ساخته‌شده با Canvas 2D، Web Audio و CSS سه‌بعدی. نسخهٔ ۱.۰</p>
      </section>
    </div>`;
  }

  /* ---------- مدیریت رویدادها ---------- */
  function beginMode(modeId, opts) {
    closeModal();
    hideConfirm();
    if (Z.applySettings) Z.applySettings();
    if (Z.Audio) {
      Z.Audio.init();
      Z.Audio.applyVolumes();
    }
    Z.Engine.start(modeId, opts || {});
  }

  function continueGame() {
    if (!state().lastRun) {
      playChapter(state().story.current || 1);
      return;
    }
    if (Z.Audio) { Z.Audio.init(); Z.Audio.applyVolumes(); }
    if (Z.applySettings) Z.applySettings();
    const ok = Z.Engine.resume();
    if (!ok) {
      Z.clearCheckpoint();
      renderHome();
      toast({ msg: 'نقطهٔ ذخیره معتبر نبود؛ یک اجرای تازه شروع کن.', type: 'danger' });
    } else {
      closeModal();
    }
  }

  function playChapter(id) {
    const ch = Z.chapterById(Number(id));
    if (!ch) return;
    if (!Z.isChapterUnlocked(ch.id)) {
      Z.Audio.error();
      toast({ msg: 'این فصل قفل است. اول فصل ' + fa(ch.id - 1) + ' را تمام کن.', type: 'danger' });
      return;
    }
    closeModal();
    hideConfirm();
    const start = () => beginMode('story', { chapterId: ch.id });
    if (!state().story.seenIntros.includes(ch.id)) chapterIntro(ch.id, start);
    else start();
  }

  function watchIntro(id) {
    const ch = Z.chapterById(Number(id));
    if (!ch || !ch.intro) return;
    showCinematic(ch.intro, null, {});
  }

  function playMode(id) {
    if (id === 'story') {
      playChapter(state().story.current || 1);
      return;
    }
    beginMode(id);
  }

  function onRequestNextChapter(info) {
    const cur = (info && info.chapterId) || Math.max(1, (state().story.current || 1) - 1);
    const nextId = cur + 1;
    const win = $('winScreen');
    if (win) win.hidden = true;
    suppressQuitNav = true;
    if (Z.Engine) Z.Engine.quitToMenu(false);
    suppressQuitNav = false;
    const afterOutro = () => {
      const next = Z.chapterById(nextId);
      if (next && Z.isChapterUnlocked(nextId)) {
        playChapter(nextId);
      } else {
        navigate('story');
        Z.Audio.achievement();
        toast({ msg: 'داستان زیر زمین کامل شد. سارا در نور است؛ اما پژواک فراموش نمی‌کند.', type: 'achievement', title: 'پایان داستان', dur: 6500 });
      }
    };
    const ch = Z.chapterById(cur);
    if (ch && ch.outro && !state().story.seenOutros.includes(cur)) chapterOutro(cur, afterOutro);
    else afterOutro();
  }

  function claimDaily(id) {
    const res = Z.claimDaily(id);
    if (!res.ok) {
      Z.Audio.error();
      toast({ msg: res.msg, type: 'danger' });
      return;
    }
    Z.Audio.purchase();
    toast({ msg: 'پاداش مأموریت دریافت شد: ' + fa(res.reward.coins) + ' سکه و ' + fa(res.reward.xp) + ' تجربه.', type: 'good', title: 'مأموریت کامل' });
    renderDaily();
    refreshChrome();
  }

  function upgradeAbility(id) {
    const res = Z.upgradeAbility(id);
    if (!res.ok) {
      Z.Audio.error();
      toast({ msg: res.msg, type: 'danger' });
      return;
    }
    Z.Audio.purchase();
    toast({ msg: '«' + res.def.name + '» به سطح ' + fa(res.level) + ' رسید.', type: 'good', title: 'مهارت ارتقا یافت' });
    renderProfile();
    refreshChrome();
  }

  function onAction(action, el) {
    switch (action) {
      case 'smart-play':
      case 'continue-game': continueGame(); break;
      case 'play-mode': playMode(el.dataset.mode); break;
      case 'play-chapter': playChapter(el.dataset.chapter); break;
      case 'watch-intro': watchIntro(el.dataset.chapter); break;
      case 'select-character': {
        const id = el.dataset.id;
        const c = Z.characterById(id);
        if (!c || state().profile.character === c.id) break;
        state().profile.character = c.id;
        Z.persist();
        if (Z.Audio) Z.Audio.equip();
        toast({ msg: 'ظاهر «' + c.name + '» انتخاب شد.', type: 'good', title: 'بازمانده' });
        refreshChrome();
        renderHome();
        if (currentView === 'profile') renderProfile();
        break;
      }
      case 'claim-daily': claimDaily(el.dataset.id); break;
      case 'item-details': openItemDetails(el.dataset.id); break;
      case 'filter-inventory':
        invFilter = el.dataset.filter || 'all';
        renderInventory();
        break;
      case 'sort-inventory':
        invSort = el.dataset.sort || 'category';
        Z.sortInventory(invSort);
        renderInventory();
        break;
      case 'equip-item': {
        const res = Z.equipItem(el.dataset.id);
        if (!res.ok) { Z.Audio.error(); toast({ msg: res.msg, type: 'danger' }); break; }
        Z.Audio.equip();
        toast({ msg: '«' + res.def.name + '» تجهیز شد.', type: 'good', title: 'تجهیزات' });
        renderInventory();
        openItemDetails(el.dataset.id);
        break;
      }
      case 'unequip-item': {
        const slot = el.dataset.slot;
        Z.unequip(slot);
        Z.Audio.equip();
        toast({ msg: 'تجهیزات ' + (SLOT[slot] || '') + ' خارج شد.', type: 'info' });
        renderInventory();
        closeModal();
        break;
      }
      case 'use-item': {
        const id = el.dataset.id;
        const res = Z.useItem(id);
        if (!res.ok) { Z.Audio.error(); toast({ msg: res.msg, type: 'danger' }); break; }
        toast({ msg: '«' + res.def.name + '» استفاده شد.', type: 'good' });
        closeModal();
        renderInventory();
        refreshChrome();
        break;
      }
      case 'discard-item': {
        const def = itemDef(el.dataset.id);
        if (!def) break;
        askConfirm({
          title: 'دور ریختن ' + def.name,
          text: 'این آیتم از کوله پاک می‌شود و بخشی از ارزشش به سکه تبدیل می‌شود. مطمئنی؟',
          icon: 'trash',
          yes: 'بله، دور بریز',
          onYes: () => {
            Z.discardItem(def.id);
            closeModal();
            renderInventory();
            refreshChrome();
          }
        });
        break;
      }
      case 'open-chest': openChest(el.dataset.chest); break;
      case 'buy-chest': buyChest(el.dataset.chest); break;
      case 'upgrade-ability': upgradeAbility(el.dataset.id); break;
      case 'rename-profile': openRename(); break;
      case 'save-name': {
        const input = $('nameInput');
        const name = input ? input.value.trim() : '';
        if (name.length < 2) {
          Z.Audio.error();
          toast({ msg: 'نام باید دست‌کم دو نویسه باشد.', type: 'danger' });
          break;
        }
        state().profile.name = name.slice(0, 18);
        Z.persist();
        closeModal();
        refreshChrome();
        renderProfile();
        toast({ msg: 'نام پروفایل ذخیره شد.', type: 'good' });
        break;
      }
      case 'close-modal': closeModal(); break;
      case 'toggle-setting': {
        const key = el.dataset.key;
        const settings = state().settings;
        settings[key] = !settings[key];
        if (key === 'muted' && Z.Audio) Z.Audio.muted = settings.muted;
        Z.persist();
        if (Z.applySettings) Z.applySettings();
        refreshChrome();
        renderSettings();
        break;
      }
      case 'set-quality': {
        state().settings.quality = el.dataset.quality;
        Z.persist();
        if (Z.applySettings) Z.applySettings();
        if (Z.Engine) Z.Engine.resize();
        renderSettings();
        break;
      }
      case 'manual-save':
        Z.persist();
        Z.Audio.checkpoint();
        toast({ msg: 'همهٔ پیشرفت روی همین مرورگر ذخیره شد.', type: 'good', title: 'ذخیره شد' });
        break;
      case 'clear-checkpoint':
        askConfirm({
          title: 'پاک کردن نقطهٔ ذخیره',
          text: 'اجرای ذخیره‌شده حذف می‌شود. پیشرفت دائمی، کوله و سطح دست‌نخورده می‌ماند.',
          icon: 'trash',
          yes: 'بله، پاک کن',
          onYes: () => {
            Z.clearCheckpoint();
            toast({ msg: 'نقطهٔ ذخیره پاک شد.', type: 'info' });
            renderHome();
            renderSettings();
            refreshChrome();
          }
        });
        break;
      case 'reset-save':
        askConfirm({
          title: 'شروع کامل از نو',
          text: 'همهٔ داستان، سطح، سکه، کوله، صندوق‌ها، دستاوردها و آمار پاک می‌شود. هیچ راه بازگشتی نیست.',
          icon: 'refresh',
          yes: 'همه‌چیز را پاک کن',
          onYes: () => {
            Z.resetSave();
            toast({ msg: 'همه‌چیز از نو آغاز شد. بازمانده دوباره در راهرو ایستاده است.', type: 'gold', title: 'شروع تازه', dur: 4200 });
            if (Z.applySettings) Z.applySettings();
            navigate('home');
          }
        });
        break;
      case 'cine-dot': {
        const idx = Number(el.dataset.index);
        if (Number.isFinite(idx) && cine.slides[idx]) {
          cine.index = idx;
          renderCineSlide();
        }
        break;
      }
      case 'sound-toggle': toggleSound(); break;
      case 'mobile-nav': openMobileNav(); break;
    }
  }

  function toggleSound() {
    const muted = !state().settings.muted;
    state().settings.muted = muted;
    if (Z.Audio) Z.Audio.muted = muted;
    Z.persist();
    if (Z.applySettings) Z.applySettings();
    refreshChrome();
    toast({ msg: muted ? 'صدا خاموش شد.' : 'صدا روشن شد.', type: 'info', dur: 1500 });
  }

  function openMobileNav() {
    const items = [
      ['home', 'خانه', 'home'], ['modes', 'حالت‌های بازی', 'play'], ['story', 'داستان', 'book'],
      ['daily', 'مأموریت‌های روزانه', 'target'], ['achievements', 'دستاوردها', 'trophy'],
      ['inventory', 'کوله‌پشتی', 'bag'], ['rewards', 'صندوق‌ها', 'gift'],
      ['profile', 'پروفایل', 'user'], ['settings', 'تنظیمات', 'settings']
    ];
    openModal(`${modalHead('همهٔ بخش‌ها', 'یک مقصد را انتخاب کن.')}
      <div class="side-nav">
        ${items.map(([view, label, ico]) => `<button class="nav-btn ${currentView === view ? 'active' : ''}" data-view="${view}">${icon(ico)}<span>${label}</span></button>`).join('')}
      </div>
      <div class="modal-foot"><button class="btn ghost" data-action="close-modal">بستن</button></div>`);
  }

  /* ---------- اتصال ---------- */
  function bindEvents() {
    document.addEventListener('click', e => {
      const viewEl = e.target.closest('[data-view]');
      if (viewEl) {
        e.preventDefault();
        if (Z.Audio) Z.Audio.init();
        navigate(viewEl.dataset.view);
        return;
      }
      const actionEl = e.target.closest('[data-action]');
      if (!actionEl) return;
      if (actionEl.disabled) return;
      e.preventDefault();
      onAction(actionEl.dataset.action, actionEl);
    });

    document.addEventListener('input', e => {
      const input = e.target.closest('[data-setting]');
      if (!input) return;
      const key = input.dataset.setting;
      const val = Number(input.value);
      state().settings[key] = val;
      const label = $('setVal-' + key);
      if (label) label.textContent = fa(val) + '٪';
      Z.persist();
      if (Z.applySettings) Z.applySettings();
    });

    const sound = $('soundBtn');
    if (sound) sound.addEventListener('click', toggleSound);
    const mobile = $('mobileMenuBtn');
    if (mobile) mobile.addEventListener('click', openMobileNav);

    const cineNext = $('cineNext');
    if (cineNext) cineNext.addEventListener('click', advanceCine);
    const cineSkip = $('cineSkip');
    if (cineSkip) cineSkip.addEventListener('click', finishCine);

    const modalRoot = $('modalRoot');
    if (modalRoot) modalRoot.addEventListener('click', e => {
      if (e.target === modalRoot) closeModal();
    });
    const confirmRoot = $('confirmRoot');
    if (confirmRoot) {
      confirmRoot.addEventListener('click', e => {
        if (e.target === confirmRoot) { hideConfirm(); return; }
        if (e.target.closest('#confirmYes')) {
          const cb = confirmCallback;
          hideConfirm();
          if (cb) cb();
        } else if (e.target.closest('#confirmNo')) hideConfirm();
      });
    }

    const chestClose = $('chestClose');
    if (chestClose) chestClose.addEventListener('click', closeChestOverlay);

    document.addEventListener('keydown', e => {
      if (e.key !== 'Escape') return;
      if (cine.active) { finishCine(); return; }
      if (modalRoot && !modalRoot.hidden) { closeModal(); return; }
      if (confirmRoot && !confirmRoot.hidden) hideConfirm();
    });

    /* ---------- رویدادهای گذرگاه ---------- */
    Z.bus.on('toast', toast);
    Z.bus.on('persist', refreshChrome);
    Z.bus.on('item-gain', p => {
      const def = itemDef(p.id);
      if (def) toast({ msg: 'به کوله اضافه شد.', type: 'item', title: def.name, icon: def.icon, dur: 2200 });
    });
    Z.bus.on('chest-gain', p => {
      const c = Z.CHESTS[p.type];
      if (c) toast({ msg: c.name + ' به صندوق‌های تو اضافه شد.', type: 'gold', title: 'صندوق جدید', icon: 'chest', dur: 2600 });
      refreshChrome();
    });
    Z.bus.on('achievement', a => {
      Z.Audio.achievement();
      toast({ msg: (a.reward && a.reward.coins ? '+ ' + fa(a.reward.coins) + ' سکه' : '') + (a.reward && a.reward.chest ? ' • ' + Z.CHESTS[a.reward.chest].name : '') || a.desc, type: 'achievement', title: 'دستاورد: ' + a.name, icon: 'trophy', dur: 4400 });
      refreshChrome();
    });
    Z.bus.on('levelup', p => {
      Z.Audio.levelUp();
      toast({ msg: 'به سطح ' + fa(p.level) + ' رسیدی و ' + fa(p.coins) + ' سکه پاداش گرفتی.', type: 'levelup', title: 'سطح جدید', icon: 'star', dur: 4200 });
      refreshChrome();
    });
    Z.bus.on('equip-changed', () => {
      if (currentView === 'inventory') renderInventory();
    });
    Z.bus.on('ability-upgraded', () => {
      if (currentView === 'profile') renderProfile();
      refreshChrome();
    });
    Z.bus.on('mute-changed', () => refreshChrome());
    Z.bus.on('reset', () => {
      refreshChrome();
      navigate('home');
    });
    Z.bus.on('engine-quit', () => {
      refreshChrome();
      if (!suppressQuitNav) navigate('home');
    });
    Z.bus.on('engine-death', () => {
      Z.Audio.death();
      refreshChrome();
    });
    Z.bus.on('engine-win', info => {
      Z.Audio.win();
      refreshChrome();
      if (info && info.mode === 'story') {
        const next = Z.chapterById(info.chapterId + 1);
        const btn = $('nextChapterBtn');
        if (btn) {
          if (!next) {
            btn.hidden = false;
            btn.textContent = 'تماشای پایان داستان';
          } else {
            btn.textContent = 'فصل بعد';
          }
        }
        if (!next && info.firstClear) {
          toast({ msg: 'پنج فصل کامل شد. داستان زیر زمین به پایان رسید.', type: 'achievement', title: 'پایان داستان', dur: 5000 });
        }
      }
    });
    Z.bus.on('engine-pause', () => { if (Z.Audio) Z.Audio.uiClick(); });
    Z.bus.on('engine-note', () => { if (Z.Audio) Z.Audio.note(); });
    Z.bus.on('chest-open', payload => {
      showChestOverlay(payload, payload.type, 'world');
    });
    Z.bus.on('request-next-chapter', info => onRequestNextChapter(info));
    Z.bus.on('stone-impact', () => { if (currentView === 'settings') importNoop(); });
  }

  function importNoop() { /* جای نگه‌دارندهٔ رویدادهای محیطی */ }

  function dailyTicker() {
    setInterval(() => {
      const key = Z.localDateKey();
      if (key !== dailyKey) {
        dailyKey = key;
        Z.ensureDaily();
        if (currentView === 'daily') renderDaily();
        refreshChrome();
      }
      const el = $('dailyResetTime');
      if (el) el.textContent = countdownToMidnight();
    }, 1000);
  }

  function init() {
    Z.ensureDaily();
    dailyKey = Z.localDateKey();
    bindEvents();
    navigate('home');
    refreshChrome();
    dailyTicker();
    setTimeout(() => {
      if (!state().seenIntro) showPrologue();
    }, 700);
  }

  Z.UI = { init, navigate, render: renderView, toast, refreshChrome, closeModal };
})(window.ZZ);
