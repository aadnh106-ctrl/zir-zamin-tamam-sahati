/* =========================================================
   زیر زمین — تولید دنیا: هزارتوی خدماتی، اتاق‌ها و چیدمان اشیا
   ========================================================= */
'use strict';
(function (Z) {
  const TILE = 48;
  const TAU = Math.PI * 2;
  const { clamp, dist } = Z.U;

  const NOTE_POOLS = {
    1: [0, 1, 2, 8],
    2: [3, 4, 9, 1],
    3: [4, 5, 6, 2],
    4: [3, 6, 7, 9, 8],
    5: [0, 5, 6, 7, 8, 9, 10],
    6: [2, 5, 6, 7, 9, 10, 11, 12]
  };

  function gridBFS(grid, cols, rows, sx, sy) {
    const distArr = new Int32Array(cols * rows).fill(-1);
    const q = new Int32Array(cols * rows);
    let head = 0, tail = 0;
    const s = sy * cols + sx;
    distArr[s] = 0;
    q[tail++] = s;
    while (head < tail) {
      const cur = q[head++];
      const x = cur % cols;
      const y = (cur / cols) | 0;
      const nd = distArr[cur] + 1;
      if (x > 0) { const n = cur - 1; if (grid[n] === 1 && distArr[n] < 0) { distArr[n] = nd; q[tail++] = n; } }
      if (x < cols - 1) { const n = cur + 1; if (grid[n] === 1 && distArr[n] < 0) { distArr[n] = nd; q[tail++] = n; } }
      if (y > 0) { const n = cur - cols; if (grid[n] === 1 && distArr[n] < 0) { distArr[n] = nd; q[tail++] = n; } }
      if (y < rows - 1) { const n = cur + cols; if (grid[n] === 1 && distArr[n] < 0) { distArr[n] = nd; q[tail++] = n; } }
    }
    return distArr;
  }

  function hash2(x, y) {
    let h = (x * 374761393 + y * 668265263) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  }

  function buildWorld(cfg, seed) {
    cfg = cfg || {};
    seed = (seed >>> 0) || 1;
    const rng = Z.U.mulberry32(seed);
    const rand = (a, b) => a + rng() * (b - a);
    const randi = (a, b) => Math.floor(a + rng() * (b - a + 1));
    const pick = arr => arr[(rng() * arr.length) | 0];
    const shuffle = arr => {
      for (let i = arr.length - 1; i > 0; i--) {
        const j = (rng() * (i + 1)) | 0;
        [arr[i], arr[j]] = [arr[j], arr[i]];
      }
      return arr;
    };

    const cols = cfg.cols || 43;
    const rows = cfg.rows || 33;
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
      } else stack.pop();
    }

    /* 2) حلقه‌های ارتباطی */
    const wallCands = [];
    for (let y = 1; y < rows - 1; y++) {
      for (let x = 1; x < cols - 1; x++) {
        if (grid[idx(x, y)] !== 0) continue;
        const l = grid[idx(x - 1, y)], r = grid[idx(x + 1, y)];
        const u = grid[idx(x, y - 1)], d = grid[idx(x, y + 1)];
        if ((l === 1 && r === 1) || (u === 1 && d === 1)) wallCands.push([x, y]);
      }
    }
    shuffle(wallCands).slice(0, 40).forEach(([x, y]) => { grid[idx(x, y)] = 1; });

    /* 3) سالن‌ها و اتاق‌ها */
    const rooms = [];
    for (let r = 0; r < 9; r++) {
      const rw = randi(3, 7), rh = randi(3, 6);
      const rx = randi(2, cols - rw - 3), ry = randi(2, rows - rh - 3);
      const room = { x: rx, y: ry, w: rw, h: rh };
      rooms.push(room);
      for (let y = ry; y < ry + rh; y++) {
        for (let x = rx; x < rx + rw; x++) {
          if (x > 0 && x < cols - 1 && y > 0 && y < rows - 1) grid[idx(x, y)] = 1;
        }
      }
    }

    /* 4) نقطهٔ شروع — نزدیک گوشهٔ پایین-راست */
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

    /* 5) دروازه و تابلو برق */
    let gateCell = floors[0];
    for (const f of floors) if (f.d > gateCell.d) gateCell = f;
    const gateDist = gridBFS(grid, cols, rows, gateCell.x, gateCell.y);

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

    const taken = new Set();
    const mark = c => taken.add(c.y * cols + c.x);
    mark(start); mark(gateCell); mark(breakerCell);

    const usable = () => floors.filter(f => !taken.has(f.y * cols + f.x));
    const worldPos = c => ({ x: c.x * TILE + TILE / 2, y: c.y * TILE + TILE / 2 });

    const placeMany = (count, minSep, filter) => {
      const out = [];
      let guard = 0;
      while (out.length < count && guard++ < 400) {
        const pool = usable().filter(c =>
          (!filter || filter(c)) &&
          (!taken.has(c.y * cols + c.x)) &&
          out.every(o => dist(o.x, o.y, c.x, c.y) >= minSep)
        );
        if (!pool.length) {
          // شل کردن شرط فاصله
          const loose = usable().filter(c => !filter || filter(c));
          if (!loose.length) break;
          const c = pick(loose);
          out.push(c); mark(c);
          continue;
        }
        const c = pick(pool);
        out.push(c); mark(c);
      }
      return out;
    };

    const farEnough = Math.max(7, maxD * 0.24);
    const candidate = (c) => c.d > farEnough && dist(c.x, c.y, start.x, start.y) > 7;

    /* 6) اشیای اصلی */
    const fuseCells = placeMany(cfg.fuses || 3, 4, candidate);
    const batteryCells = placeMany(cfg.batteries || 3, 3, c => c.d > 5);
    const noteCells = placeMany(cfg.notes || 3, 3, candidate);
    const coinCells = placeMany(6, 2, c => c.d > 4);
    const relicCells = placeMany(cfg.relics != null ? cfg.relics : 2, 4, candidate);
    const stoneCells = placeMany(2, 3, c => c.d > 4);
    const checkpointCells = placeMany(1, 0, c => c.d > maxD * 0.3 && gateDist[idx(c.x, c.y)] > 5);

    const notePool = NOTE_POOLS[cfg.chapterId] || [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
    const shuffledNotes = shuffle(notePool.slice());
    const items = [];
    const addAt = (cell, type, extra) => {
      const p = worldPos(cell);
      items.push({
        type, cx: cell.x, cy: cell.y, x: p.x, y: p.y,
        taken: false, phase: rand(0, TAU), ...extra
      });
    };

    fuseCells.forEach(c => addAt(c, 'fuse'));
    batteryCells.forEach(c => addAt(c, 'battery'));
    noteCells.forEach((c, i) => addAt(c, 'note', { noteIndex: shuffledNotes[i % shuffledNotes.length] }));
    coinCells.forEach(c => addAt(c, 'coin', { amount: randi(8, 26) }));
    stoneCells.forEach(c => addAt(c, 'stone'));
    const relics = ['relic_badge', 'relic_doll', 'relic_letter', 'relic_tape', 'relic_gear', 'relic_key'];
    relicCells.forEach(c => addAt(c, 'relic', { itemId: pick(relics) }));

    /* 7) صندوق‌ها */
    const chestCells = placeMany(cfg.chests || 2, 5, candidate);
    const chestWeights = cfg.final
      ? [['rare', 10], ['epic', 55], ['legendary', 35]]
      : [['common', 55], ['rare', 33], ['epic', 12]];
    const chests = chestCells.map(c => {
      const p = worldPos(c);
      let roll = rng() * 100, type = 'common';
      for (const [t, w] of chestWeights) { roll -= w; if (roll <= 0) { type = t; break; } }
      return { type, x: p.x, y: p.y, cx: c.x, cy: c.y, taken: false, phase: rand(0, TAU) };
    });

    /* 8) نقطه‌ای امن (چراغ مطالعه) */
    const checkpoint = checkpointCells.length ? (() => {
      const c = checkpointCells[0]; const p = worldPos(c);
      return { x: p.x, y: p.y, cx: c.x, cy: c.y, used: false, phase: rand(0, TAU) };
    })() : null;

    /* 9) موجودات */
    const entityCells = placeMany(cfg.enemies || 1, 10, c =>
      c.d > Math.max(10, maxD * 0.42) &&
      gateDist[idx(c.x, c.y)] > 5 &&
      dist(c.x, c.y, start.x, start.y) > 11
    );
    const entities = entityCells.map((c, i) => {
      const p = worldPos(c);
      return { x: p.x, y: p.y, face: rand(0, TAU), variant: i % 3 };
    });

    /* 10) تزئینات و جزئیات محیط */
    const details = new Uint8Array(cols * rows);
    const props = new Array(cols * rows).fill(null);
    for (const f of floors) {
      const h = hash2(f.x, f.y);
      const i = idx(f.x, f.y);
      details[i] = h < 0.05 ? 1 : h < 0.095 ? 2 : h < 0.135 ? 3 : 0;
      if (h > 0.972) props[i] = { type: 'papers', rot: h * TAU };
      else if (h > 0.955) props[i] = { type: 'pipe', rot: (h * 4 | 0) * Math.PI / 2 };
      else if (h > 0.94) props[i] = { type: 'puddle', rot: h * TAU, r: 0.5 + h * 0.3 };
      else if (h > 0.925) props[i] = { type: 'blood', rot: h * TAU };
      else if (h > 0.912) props[i] = { type: 'cable', rot: h * TAU };
    }
    // لکه‌های خون نزدیک دروازه — روایت محیطی
    for (const f of floors) {
      if (gateDist[idx(f.x, f.y)] <= 6 && hash2(f.x + 3, f.y + 9) > 0.72) {
        props[idx(f.x, f.y)] = { type: 'blood', rot: hash2(f.x, f.y + 4) * TAU };
      }
    }

    return {
      cols, rows, grid, floors, details, props, rooms, seed,
      start, gate: { x: gateCell.x, y: gateCell.y, d: gateCell.d },
      breaker: { x: breakerCell.x, y: breakerCell.y },
      items, chests, checkpoint, entities,
      maxD, pixelW: cols * TILE, pixelH: rows * TILE,
      cfg
    };
  }

  Z.buildWorld = buildWorld;
  Z.NOTE_POOLS = NOTE_POOLS;
  Z.TILE = TILE;
})(window.ZZ);
