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

const LETTER_KEYS = ["chars", "xs", "ys", "angles", "along", "sizes"];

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
  ctx.strokeStyle = theme.ink;
  ctx.lineCap = "butt";
  ctx.globalAlpha = t.alpha * (t.weight > 400 ? 0.9 : 0.6);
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
  ctx.fillStyle = (t.bands[0]?.lit && theme.litInk) || theme.ink;
  ctx.globalAlpha = t.alpha;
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

function paint(ctx, data, theme, chart, k, x0, y0, w, h) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.fillStyle = theme.background;
  ctx.fillRect(0, 0, w, h);
  ctx.setTransform(k, 0, 0, k, -x0 * k, -y0 * k);
  ctx.fillStyle = theme.ink;
  ctx.font = `400 ${theme.yearSize}px ${FONT}`;
  for (const y of theme.years) ctx.fillText(String(y.year), y.x, chart.H + theme.yearSize * 1.3);

  const list = gather(data.buckets, x0, y0, x0 + w / k, y0 + h / k);
  drawBands(ctx, list.flatMap((t) => t.bands));
  const thin = !!list.length && list[0].fs * k < 5;
  const ordered = [...list.filter((t) => t.report), ...list.filter((t) => !t.report)];
  for (const t of ordered) thin ? drawStrokes(ctx, t, theme) : drawLetters(ctx, t, theme, k, x0, y0);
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
      for (const t of data.texts) {
        if (!t.report) {
          t.alpha = names && test ? (typeof names === "number" ? names : fade) : 1;
          continue;
        }
        const on = test ? !!test(t.report) : null;
        t.alpha = on === false ? fade : 1;
        for (const b of t.bands) {
          b.alpha = t.alpha;
          b.lit = on ? color : undefined;
        }
      }
      if (whole) repaint();
      else tiles = new Map();
    },
    /**
     * Writes `fn(t).text` in place of each snippet (same length, nothing moves),
     * bold where `fn(t).marks` says; null keeps the snippet.
     */
    rewrite(fn) {
      if (!data) return;
      for (const t of data.texts) {
        if (!t.snip) continue;
        const o = (t.orig ??= Object.fromEntries(LETTER_KEYS.map((key) => [key, t[key]])));
        Object.assign(t, o);
        t.mark = null;
        const r = fn(t);
        if (!r) continue;
        const from = t.snip.from;
        const own = t.snip.text.replace(/[  ​]/g, "").length;
        const next = Object.fromEntries(LETTER_KEYS.map((key) => [key, o[key].slice(0, from)]));
        const mark = new Array(from).fill(0);
        const marked = new Uint8Array(r.text.length);
        for (const [a, b] of r.marks ?? []) marked.fill(1, Math.max(0, a), Math.min(r.text.length, b));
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
        }
        for (let i = from + own; i < o.chars.length; i++) {
          for (const key of LETTER_KEYS) next[key].push(o[key][i]);
          mark.push(0);
        }
        Object.assign(t, next);
        t.mark = mark.some(Boolean) ? mark : null;
      }
    },
    textsOf: (test) => (data?.texts ?? []).filter((t) => t.report && test(t.report)),
    paintInto(other, v) {
      if (!data || !theme) return;
      const dpr = window.devicePixelRatio || 1;
      const w = Math.round(other.clientWidth * dpr),
        h = Math.round(other.clientHeight * dpr);
      if (other.width !== w || other.height !== h) {
        other.width = w;
        other.height = h;
      }
      paint(other.getContext("2d"), data, theme, chart, v.k * dpr, -v.x / v.k, -v.y / v.k, w, h);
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
