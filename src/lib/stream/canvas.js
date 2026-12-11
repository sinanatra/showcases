import { pointAt } from "./layout.js";

const FONT = '"Pitch Sans", Courier, monospace';
export const LANG_GAP = " ";
export const LANG_TURN = "​";
const TURN_WIDTH = 0.3;
const BUCKET = 600;
const TILE = 512;
const MAX_TILES = 160;
const OVERVIEW_PX = 4096;
const BUDGET_MS = 14;
const NEAR_TILES = 160;
const NEAR_BUDGET_MS = 6;

const LETTER_KEYS = ["chars", "xs", "ys", "angles", "along", "sizes"];
// paper scraps: how much they turn and shift; letters per second when growing
const TILT = 0.08;
const SHIFT = 0.06;
const RATE = 70;
const pace = () => RATE * (0.7 + Math.random() * 0.6);

function rnd(x, y, n) {
  let h = Math.imul(Math.round(x * 8), 0x9e3779b1) ^ Math.imul(Math.round(y * 8), 0x85ebca6b) ^ Math.imul(n + 1, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

// the category's grey; a searched word's context (aside) lighter, or darker on light paper
const tileColors = (t) => {
  const c = rgb(t.bands[0]?.color ?? "#dcdcdc");
  const other = c.map((v) => (c[0] > 200 ? v * 0.72 : v + (255 - v) * 0.6));
  return t.chars.map((_, i) => (t.aside?.[i] ? other : c));
};

function place(chart, style) {
  const texts = [];
  for (const t of chart.texts) {
    const line = chart.lines[t.lineIndex];
    const fs = t.line.fs;
    const cw = fs * style.charRatio;
    const report = t.item.report;
    const letters = { chars: [], xs: [], ys: [], angles: [], along: [], sizes: [] };
    const snipRun = report ? t.line.runs.find((r) => r.style === "de" || r.style === "en") : null;
    const slots = [];
    let snipFrom = -1;
    const colAt = [0];
    let runStart = 0,
      n = 0;
    for (const run of t.line.runs) {
      const rfs = run.fs ?? fs;
      const w = rfs * style.charRatio;
      const dy = run.dy ?? 0;
      let at = run.under ? runStart : colAt[colAt.length - 1];
      runStart = at;
      if (run.under) n++;
      for (const ch of run.text) {
        // on the curve at the letter's middle, turned as the curve goes across its width
        const s = t.offset + at + w / 2;
        const p = pointAt(line, s);
        const l = pointAt(line, s - w / 2),
          r = pointAt(line, s + w / 2);
        p.angle = Math.atan2(r.y - l.y, r.x - l.x);
        const x = p.x - Math.sin(p.angle) * dy,
          y = p.y + Math.cos(p.angle) * dy;
        if (run === snipRun) {
          if (snipFrom < 0) snipFrom = letters.chars.length;
          slots.push({ x, y, a: p.angle, s: rfs, n });
        }
        if (ch !== " " && ch !== LANG_GAP && ch !== LANG_TURN) {
          letters.chars.push(ch);
          letters.xs.push(x);
          letters.ys.push(y);
          letters.angles.push(p.angle);
          letters.along.push(n);
          letters.sizes.push(rfs);
        }
        at += ch === LANG_TURN ? w * TURN_WIDTH : w;
        n++;
        if (!run.under) colAt.push(at);
      }
    }
    if (!letters.chars.length) continue;

    const bands = report ? bandsOf(t, line, report, colAt, fs, cw, style.band) : [];
    const { xs, ys } = letters;
    texts.push({
      ...letters,
      bands,
      fs,
      cw,
      box: [Math.min(...xs) - fs, Math.min(...ys) - fs * 1.2, Math.max(...xs) + fs, Math.max(...ys) + fs],
      weight: t.line.runs[0]?.style === "label" ? 700 : 400,
      alpha: 1,
      report,
      snip: snipRun ? { text: snipRun.text, from: snipFrom < 0 ? letters.chars.length : snipFrom, slots } : null,
    });
  }
  const buckets = new Map();
  for (const t of texts)
    for (let bx = Math.floor(t.box[0] / BUCKET); bx <= Math.floor(t.box[2] / BUCKET); bx++)
      for (let by = Math.floor(t.box[1] / BUCKET); by <= Math.floor(t.box[3] / BUCKET); by++) {
        const key = `${bx},${by}`;
        if (!buckets.has(key)) buckets.set(key, []);
        buckets.get(key).push(t);
      }
  return { texts, buckets };
}

function bandsOf(t, line, report, colAt, fs, cw, b) {
  const half = (fs * b.height) / 2,
    mid = (fs * (b.ascent - b.descent)) / 2;
  const up = half + mid,
    down = half - mid;
  const all = t.line.runs
    .filter((r) => !r.under)
    .map((r) => (r.style === "meta" ? " ".repeat(r.text.length) : r.text))
    .join("");
  const parts = [];
  for (const m of all.matchAll(/\S+(?: {1,2}\S+)*/g)) {
    const last = parts[parts.length - 1];
    if (last && m.index - last[1] < 3 && !all.slice(last[1], m.index).includes(LANG_GAP)) last[1] = m.index + m[0].length;
    else parts.push([m.index, m.index + m[0].length]);
  }
  const turn = all.search(/[ ​]/);
  const spans = parts.flatMap(([c0, c1]) => (turn > c0 && turn + 1 < c1 ? [[c0, turn + 1], [turn + 1, c1]] : [[c0, c1]]));
  return spans.map(([c0, c1]) => {
    const from = t.offset + colAt[c0],
      to = t.offset + colAt[c1] + cw * 0.3;
    const top = [],
      bottom = [];
    const steps = Math.max(2, Math.ceil((to - from) / 30));
    for (let i = 0; i <= steps; i++) {
      const p = pointAt(line, from + ((to - from) * i) / steps);
      const nx = -Math.sin(p.angle),
        ny = Math.cos(p.angle);
      top.push([p.x - nx * up, p.y - ny * up]);
      bottom.push([p.x + nx * down, p.y + ny * down]);
    }
    return {
      pts: [...top, ...bottom.reverse()],
      color: (turn >= 0 && c0 >= turn && report.colorEn) || report.color || "#dcdcdc",
      alpha: 1,
    };
  });
}

function gather(buckets, x0, y0, x1, y1) {
  const out = new Set();
  for (let bx = Math.floor(x0 / BUCKET); bx <= Math.floor(x1 / BUCKET); bx++)
    for (let by = Math.floor(y0 / BUCKET); by <= Math.floor(y1 / BUCKET); by++)
      for (const t of buckets.get(`${bx},${by}`) ?? [])
        if (t.box[0] <= x1 && t.box[2] >= x0 && t.box[1] <= y1 && t.box[3] >= y0) out.add(t);
  return [...out];
}

function drawBands(ctx, bands) {
  for (const b of bands) {
    ctx.globalAlpha = b.alpha;
    ctx.fillStyle = b.lit ?? b.color;
    ctx.beginPath();
    ctx.moveTo(b.pts[0][0], b.pts[0][1]);
    for (let i = 1; i < b.pts.length; i++) ctx.lineTo(b.pts[i][0], b.pts[i][1]);
    ctx.closePath();
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function letterAt(ctx, t, i, k, x0, y0) {
  const c = Math.cos(t.angles[i]) * k,
    s = Math.sin(t.angles[i]) * k;
  ctx.setTransform(c, s, -s, c, (t.xs[i] - x0) * k, (t.ys[i] - y0) * k);
}

function drawStrokes(ctx, t, theme) {
  const dark = t.report && theme.reportInk;
  ctx.strokeStyle = dark || theme.ink;
  ctx.lineCap = "butt";
  ctx.globalAlpha = (dark ? 1 : t.alpha) * (t.weight > 400 ? 0.9 : 0.6);
  ctx.lineWidth = t.fs * (t.weight > 400 ? 0.6 : 0.35);
  ctx.beginPath();
  for (let i = 0; i < t.chars.length; i++) {
    const c = Math.cos(t.angles[i]),
      s = Math.sin(t.angles[i]);
    const bx = t.xs[i] + s * t.sizes[i] * 0.3,
      by = t.ys[i] - c * t.sizes[i] * 0.3,
      half = t.sizes[i] * 0.28;
    if (i === 0 || t.along[i] !== t.along[i - 1] + 1) ctx.moveTo(bx - c * half, by - s * half);
    ctx.lineTo(bx + c * half, by + s * half);
  }
  ctx.stroke();
}

function drawLetters(ctx, t, theme, k, x0, y0) {
  const saved = ctx.getTransform();
  ctx.textAlign = "center";
  ctx.fillStyle = theme.ink;
  for (let i = 0; i < t.chars.length; i++) {
    const bold = t.mark?.[i];
    ctx.font = `${bold ? 700 : t.weight} ${t.sizes[i]}px ${FONT}`;
    ctx.globalAlpha = bold ? 1 : t.alpha;
    letterAt(ctx, t, i, k, x0, y0);
    ctx.fillText(t.chars[i], 0, 0);
  }
  ctx.textAlign = "start";
  ctx.setTransform(saved);
}

// when letter i of t shows (ms); t.grow: when its first letter does
const appear = (t, i) => (t.grow == null ? -Infinity : t.grow + (i / t.rate) * 1000);

// as in the p5 sketch: each letter on a paper square, turned with the line and a slow wobble
function tileOf(t, i, x, y, sz) {
  const ph = rnd(t.xs[0], t.ys[0], 3) * 6.28;
  const n = t.along[i] ?? 0;
  const wob = Math.sin(n * 0.37 + ph) * 0.6 + Math.sin(n * 0.13 + ph * 2) * 0.4;
  const a = t.angles[i] + (wob * 0.8 + (rnd(x, y, 0) - 0.5) * 0.4) * TILT;
  const off = (Math.sin(n * 0.21 + ph * 3) * 0.8 + (rnd(x, y, 1) - 0.5) * 0.4) * SHIFT * sz;
  return { a, x: x - Math.sin(a) * off, y: y + Math.cos(a) * off };
}

// the letters that show between `from` and `upto`; parts: 1 shadow, 2 paper, 4 letters
function drawTiles(ctx, t, theme, k, x0, y0, from = null, upto = Infinity, parts = 7) {
  const colors = (t.tc ??= tileColors(t));
  const lit = t.bands[0]?.lit;
  // faded toward the background but opaque, so overlaps don't show
  const bg = rgb(theme.background);
  const paper = (c) => `rgb(${c.map((v, j) => Math.round(bg[j] + (v - bg[j]) * t.alpha)).join(",")})`;
  const square = (c, sz, w) => {
    ctx.fillStyle = lit ?? paper(c);
    ctx.fillRect(-w / 2, -sz * 0.88, w, sz * 1.22);
  };
  const ratio = t.cw / t.fs;
  const g = t.grow,
    r = t.rate / 1000;
  const lo = from == null || g == null ? 0 : Math.max(0, Math.floor((from - g) * r));
  const hi = g == null || upto === Infinity ? t.chars.length : Math.min(t.chars.length, Math.ceil((upto - g) * r) + 1);
  const shown = (i) => {
    const at = appear(t, i);
    return (from == null || at > from) && at <= upto;
  };
  const onto = (tl) => {
    const c = Math.cos(tl.a) * k,
      s = Math.sin(tl.a) * k;
    ctx.setTransform(c, s, -s, c, (tl.x - x0) * k, (tl.y - y0) * k);
  };
  // soft shadow: the strip's path stroked faint three times, wider each time; whole and only
  // with the tile, as faint layers drawn bit by bit would add up
  if (parts & 1 && from == null) {
    ctx.setTransform(k, 0, 0, k, -x0 * k, -y0 * k);
    ctx.beginPath();
    let last = -3;
    for (let i = 0; i < t.chars.length; i++) {
      if (t.sizes[i] !== t.fs) continue;
      const sz = t.sizes[i],
        a = t.angles[i],
        x = t.xs[i] + Math.sin(a) * sz * 0.27 + sz * 0.15,
        y = t.ys[i] - Math.cos(a) * sz * 0.27 + sz * 0.15;
      if (t.along[i] - last > 2) ctx.moveTo(x - Math.cos(a) * sz * 0.3, y - Math.sin(a) * sz * 0.3);
      ctx.lineTo(x, y);
      last = t.along[i];
    }
    ctx.lineJoin = ctx.lineCap = "round";
    ctx.strokeStyle = `rgba(0,0,0,${0.14 * t.alpha})`;
    for (const grow of [1.25, 1.55, 1.9]) {
      ctx.lineWidth = t.fs * grow;
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
  for (let i = lo; i < hi && parts & 2; i++) {
    if (!shown(i)) continue;
    const sz = t.sizes[i],
      w = sz * ratio * 1.1;
    // the space before this letter gets its square too
    if (i && t.along[i] - t.along[i - 1] === 2 && t.sizes[i - 1] === sz) {
      onto(tileOf(t, i, (t.xs[i] + t.xs[i - 1]) / 2, (t.ys[i] + t.ys[i - 1]) / 2, sz));
      square(colors[i], sz, w);
    }
    onto(tileOf(t, i, t.xs[i], t.ys[i], sz));
    square(colors[i], sz, w);
  }
  ctx.fillStyle = theme.reportInk || theme.ink;
  ctx.textAlign = "center";
  let font = "";
  for (let i = lo; i < hi && parts & 4; i++) {
    if (!shown(i)) continue;
    const sz = t.sizes[i];
    const f = `${t.mark?.[i] ? 700 : t.weight} ${sz}px ${FONT}`;
    if (f !== font) ctx.font = font = f;
    onto(tileOf(t, i, t.xs[i], t.ys[i], sz));
    ctx.fillText(t.chars[i], 0, 0);
  }
  ctx.textAlign = "start";
}

function paint(ctx, data, theme, chart, k, x0, y0, w, h, upto = Infinity) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.fillStyle = theme.background;
  ctx.fillRect(0, 0, w, h);
  ctx.setTransform(k, 0, 0, k, -x0 * k, -y0 * k);
  ctx.fillStyle = theme.ink;
  ctx.font = `400 ${theme.yearSize}px ${FONT}`;
  for (const y of theme.years) ctx.fillText(String(y.year), y.x, chart.H + theme.yearSize * 1.3);

  // a little around too, so shadows from just outside reach in
  const pad = 48 / k;
  const list = gather(data.buckets, x0 - pad, y0 - pad, x0 + w / k + pad, y0 + h / k + pad);
  const thin = !!list.length && list[0].fs * k < 5;
  if (thin) {
    drawBands(ctx, list.flatMap((t) => t.bands));
    for (const t of list) drawStrokes(ctx, t, theme);
  } else {
    // all the paper before the letters, so no square covers a letter of the next line
    for (const t of list) if (t.report) drawTiles(ctx, t, theme, k, x0, y0, null, upto, 3);
    for (const t of list) if (t.report) drawTiles(ctx, t, theme, k, x0, y0, null, upto, 4);
    for (const t of list) if (!t.report) drawLetters(ctx, t, theme, k, x0, y0);
  }
  ctx.globalAlpha = 1;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

/** @param {any} canvas @param {{ overviewPx?: number }} [o] */
export function createRenderer(canvas, o = {}) {
  const overviewPx = o.overviewPx ?? OVERVIEW_PX;
  let chart = null,
    theme = null,
    data = null,
    /** @type {any} */
    overview = null;
  let tiles = new Map(),
    base = 1,
    view = null,
    frame = 0;

  // close-ups at one fixed scale: tiles kept and slid under the view, redrawn when stale;
  // one pixel larger on each side, so no seams show between them
  let near = { k: 0, tiles: new Map() };
  function nearTile(tx, ty) {
    const k = near.k;
    const c = document.createElement("canvas");
    c.width = c.height = TILE + 2;
    c.at = performance.now();
    c.box = [(tx * TILE - 1) / k, (ty * TILE - 1) / k, ((tx + 1) * TILE + 1) / k, ((ty + 1) * TILE + 1) / k];
    paint(c.getContext("2d"), data, theme, chart, k, c.box[0], c.box[1], TILE + 2, TILE + 2, c.at);
    near.tiles.delete(`${tx}:${ty}`);
    near.tiles.set(`${tx}:${ty}`, c);
    if (near.tiles.size > NEAR_TILES) near.tiles.delete(near.tiles.keys().next().value);
    return c;
  }
  const hits = (a, b) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
  // growing texts: each frame, the letters that came since a tile was drawn go onto it
  const growing = new Set();
  let nextLive = 0;
  function grow(t, start, rate) {
    t.grow = start;
    t.rate = rate;
    growing.add(t);
  }
  function growOn() {
    if (!growing.size) return;
    const now = performance.now();
    for (const tile of near.tiles.values()) {
      const ctx = tile.getContext("2d");
      for (const t of growing) if (t.grow <= now && hits(t.box, tile.box)) drawTiles(ctx, t, theme, near.k, tile.box[0], tile.box[1], tile.at, now);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      tile.at = now;
    }
    for (const t of growing)
      if (appear(t, t.chars.length - 1) <= now) {
        t.grow = null;
        growing.delete(t);
      }
  }

  function staleNear(boxes) {
    if (!boxes) return void (near.tiles = new Map());
    for (const tile of near.tiles.values())
      if (boxes.some((b) => hits(b, tile.box))) tile.stale = true;
  }

  function drawTile(z, tx, ty) {
    const k = base * 2 ** z;
    const c = document.createElement("canvas");
    c.width = c.height = TILE;
    paint(c.getContext("2d"), data, theme, chart, k, (tx * TILE) / k, (ty * TILE) / k, TILE, TILE);
    return c;
  }

  function frameNow() {
    frame = 0;
    if (!chart || !view) return;
    const dpr = window.devicePixelRatio || 1;
    const cw = canvas.clientWidth,
      ch = canvas.clientHeight;
    if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) {
      canvas.width = Math.round(cw * dpr);
      canvas.height = Math.round(ch * dpr);
    }
    const ctx = canvas.getContext("2d");
    const k = view.k * dpr;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = theme.background;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";

    const so = overview.scale;
    ctx.setTransform(k / so, 0, 0, k / so, view.x * dpr, view.y * dpr);
    ctx.drawImage(overview, 0, 0);
    if (k > so * 1.5) {
      const z = Math.max(0, Math.ceil(Math.log2(k / base)));
      const tk = base * 2 ** z;
      const x0 = -view.x / view.k,
        y0 = -view.y / view.k;
      const x1 = x0 + cw / view.k,
        y1 = y0 + ch / view.k;
      const s = k / tk;
      const started = performance.now();
      let missing = false;
      for (let tx = Math.floor((x0 * tk) / TILE); tx <= Math.floor((x1 * tk) / TILE); tx++)
        for (let ty = Math.floor((y0 * tk) / TILE); ty <= Math.floor((y1 * tk) / TILE); ty++) {
          if (tx < 0 || ty < 0 || (tx * TILE) / tk > chart.W || (ty * TILE) / tk > chart.fullH) continue;
          const key = `${z}:${tx}:${ty}`;
          let tile = tiles.get(key);
          if (!tile && performance.now() - started < BUDGET_MS) {
            tile = drawTile(z, tx, ty);
            if (tiles.size >= MAX_TILES) tiles.delete(tiles.keys().next().value);
          }
          if (!tile) {
            missing = true;
            continue;
          }
          tiles.delete(key);
          tiles.set(key, tile);
          ctx.setTransform(s, 0, 0, s, view.x * dpr + tx * TILE * s, view.y * dpr + ty * TILE * s);
          ctx.drawImage(tile, 0, 0);
        }
      if (missing && !frame) frame = requestAnimationFrame(frameNow);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  function repaint() {
    tiles = new Map();
    staleNear(null);
    chart.fullH = chart.H + theme.yearSize * 1.5;
    const scale = Math.min(overviewPx / chart.W, overviewPx / chart.fullH);
    overview = document.createElement("canvas");
    overview.width = Math.ceil(chart.W * scale);
    overview.height = Math.ceil(chart.fullH * scale);
    overview.scale = scale;
    paint(overview.getContext("2d"), data, theme, chart, scale, 0, 0, overview.width, overview.height);
    base = scale;
    draw();
  }

  function draw(newView) {
    if (newView) view = newView;
    if (!frame) frame = requestAnimationFrame(frameNow);
  }

  return {
    set(newChart, style, newTheme) {
      chart = newChart;
      theme = newTheme;
      data = place(chart, style);
      // all held back at first: what is on screen grows in, the rest as it comes
      growing.clear();
      for (const t of data.texts) if (t.report) grow(t, Infinity, pace());
      repaint();
    },
    picture: () => overview,
    draw,
    /**
     * Fades what `test` says no to (to `fade`); `color` fills the bands of the rest.
     * names: the stream names fade too (a number: to that). whole: false skips
     * repainting the overview.
     */
    light(test, color, fade = 0.25, { whole = true, names = false } = {}) {
      if (!data) return;
      const changed = [];
      for (const t of data.texts) {
        const was = `${t.alpha}|${t.bands[0]?.lit}`;
        if (!t.report) t.alpha = names && test ? (typeof names === "number" ? names : fade) : 1;
        else {
          const on = test ? !!test(t.report) : null;
          t.alpha = on === false ? fade : 1;
          for (const b of t.bands) {
            b.alpha = t.alpha;
            b.lit = on ? color : undefined;
          }
        }
        if (was !== `${t.alpha}|${t.bands[0]?.lit}`) changed.push([t.box[0] - t.fs, t.box[1] - t.fs, t.box[2] + t.fs, t.box[3] + t.fs]);
      }
      if (whole) repaint();
      else {
        tiles = new Map();
        staleNear(changed);
      }
    },
    /**
     * Writes `fn(t).text` in place of each snippet (same length, nothing moves),
     * bold where `fn(t).marks` says; null keeps the snippet.
     */
    rewrite(fn) {
      if (!data) return;
      staleNear(null);
      for (const t of data.texts) {
        if (!t.snip) continue;
        const o = (t.orig ??= Object.fromEntries(LETTER_KEYS.map((key) => [key, t[key]])));
        Object.assign(t, o);
        t.mark = t.aside = t.tc = null;
        const r = fn(t);
        if (!r) continue;
        const from = t.snip.from;
        const own = t.snip.text.replace(/[  ​]/g, "").length;
        const next = Object.fromEntries(LETTER_KEYS.map((key) => [key, o[key].slice(0, from)]));
        const mark = new Array(from).fill(0);
        const aside = new Array(from).fill(0);
        const marked = new Uint8Array(r.text.length);
        for (const [a, b] of r.marks ?? []) marked.fill(1, Math.max(0, a), Math.min(r.text.length, b));
        const apart = new Uint8Array(r.text.length);
        if (r.aside) apart.fill(1, Math.max(0, r.aside[0]), Math.min(r.text.length, r.aside[1]));
        for (let i = 0; i < t.snip.slots.length && i < r.text.length; i++) {
          if (r.text[i] === " ") continue;
          const sl = t.snip.slots[i];
          next.chars.push(r.text[i]);
          next.xs.push(sl.x);
          next.ys.push(sl.y);
          next.angles.push(sl.a);
          next.along.push(sl.n);
          next.sizes.push(sl.s);
          mark.push(marked[i]);
          aside.push(apart[i]);
        }
        for (let i = from + own; i < o.chars.length; i++) {
          for (const key of LETTER_KEYS) next[key].push(o[key][i]);
          mark.push(0);
          aside.push(0);
        }
        Object.assign(t, next);
        t.mark = mark.some(Boolean) ? mark : null;
        t.aside = aside.some(Boolean) ? aside : null;
      }
    },
    textsOf: (test) => (data?.texts ?? []).filter((t) => t.report && test(t.report)),
    /**
     * Reports grow in as they come into `view` ([x0, y0, x1, y1]): near it they are
     * held back, once in it they grow letter by letter. Meanwhile up to `live` of
     * those fully on screen grow again, one every `every` s, none twice within `rest` s.
     */
    reveal(view, { rest = 30, live = 10, every = 0.25 } = {}) {
      if (!data || !near.k) return;
      const now = performance.now();
      const m = (3 * TILE) / near.k;
      const zone = [view[0] - m, view[1] - m, view[2] + m, view[3] + m];
      const held = [];
      const calm = (t) => !growing.has(t) && !(now - t.grew < rest * 1000);
      const whole = [];
      for (const t of gather(data.buckets, ...zone)) {
        if (!t.report) continue;
        if (t.grow === Infinity) {
          if (!t.waiting && hits(t.box, view)) t.grow = t.grew = now + Math.random() * 300;
        } else if (!hits(t.box, view)) {
          if (calm(t)) {
            grow(t, Infinity, pace());
            held.push(t.box);
          }
        } else if (calm(t) && t.box[0] >= view[0] && t.box[2] <= view[2] && t.box[1] >= view[1] && t.box[3] <= view[3]) whole.push(t);
      }
      for (const t of growing)
        if (t.grow === Infinity && !hits(t.box, zone)) {
          t.grow = null;
          t.waiting = false;
          growing.delete(t);
        }
      // one on screen grows again: hidden, then grown once its tiles are drawn anew in spare time
      let busy = 0;
      for (const t of growing) {
        if (t.waiting && ![...near.tiles.values()].some((c) => c.stale && hits(t.box, c.box))) {
          t.waiting = false;
          t.grow = t.grew = now;
        }
        if ((t.waiting || t.grow !== Infinity) && hits(t.box, view)) busy++;
      }
      if (whole.length && busy < live && now >= nextLive) {
        const t = whole[Math.floor(Math.random() * whole.length)];
        grow(t, Infinity, pace());
        t.waiting = true;
        t.grew = now;
        held.push(t.box);
        nextLive = now + every * 1000 * (0.6 + Math.random() * 0.8);
      }
      if (held.length) staleNear(held);
    },
    growing: () => growing.size > 0,
    // tiles on or around the screen still to be drawn anew
    pending: () => near.pending,
    paintInto(other, v) {
      if (!data || !theme) return;
      const dpr = window.devicePixelRatio || 1;
      const w = Math.round(other.clientWidth * dpr),
        h = Math.round(other.clientHeight * dpr);
      if (other.width !== w || other.height !== h) {
        other.width = w;
        other.height = h;
      }
      const k = v.k * dpr;
      if (near.k !== k) near = { k, tiles: new Map() };
      growOn();
      const ox = v.x * dpr,
        oy = v.y * dpr;
      const ctx = other.getContext("2d");
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = theme.background;
      ctx.fillRect(0, 0, w, h);
      const tx0 = Math.floor(-ox / TILE),
        tx1 = Math.floor((w - ox) / TILE),
        ty0 = Math.floor(-oy / TILE),
        ty1 = Math.floor((h - oy) / TILE);
      const started = performance.now();
      const spare = () => performance.now() - started < NEAR_BUDGET_MS;
      for (let tx = tx0; tx <= tx1; tx++)
        for (let ty = ty0; ty <= ty1; ty++) {
          let tile = near.tiles.get(`${tx}:${ty}`);
          if (!tile || (tile.stale && spare())) tile = nearTile(tx, ty);
          ctx.setTransform(1, 0, 0, 1, ox + tx * TILE - 1, oy + ty * TILE - 1);
          ctx.drawImage(tile, 0, 0);
        }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      // the ring around, ahead of the view
      near.pending = false;
      for (let tx = tx0 - 1; tx <= tx1 + 1; tx++)
        for (let ty = ty0 - 1; ty <= ty1 + 1; ty++) {
          const tile = near.tiles.get(`${tx}:${ty}`);
          if (tile && !tile.stale) continue;
          if (spare()) nearTile(tx, ty);
          else near.pending = true;
        }
    },
    reportAt(x, y) {
      if (!data) return null;
      for (const t of gather(data.buckets, x, y, x, y)) {
        if (!t.report) continue;
        for (let i = 0; i < t.chars.length; i++) {
          const c = Math.cos(t.angles[i]),
            s = Math.sin(t.angles[i]);
          const u = (x - t.xs[i]) * c + (y - t.ys[i]) * s,
            v = -(x - t.xs[i]) * s + (y - t.ys[i]) * c;
          if (Math.abs(u) <= t.cw * 0.6 && v <= t.fs * 0.3 && v >= -t.fs * 0.9) return t.report;
        }
      }
      return null;
    },
  };
}
