import * as d3 from "d3";

const CLEARANCE = 50;
const OUTLIER_PX = 100;
const MAX_TILT_DEG = 130;
const SAMPLES = 5;

const wordsFor = (cat, langMode) => {
  if (langMode === "de") return [cat.labelDe || cat.label];
  if (langMode === "en") return [cat.label];
  return [cat.labelDe || cat.label, cat.label];
};

function trendLine(points, minLength) {
  const trend = [points[0]];
  let skipped = 0;
  for (const p of points.slice(1)) {
    if (Math.abs(p.y - trend.at(-1).y) > OUTLIER_PX && ++skipped < 3) continue;
    trend.push(p);
    skipped = 0;
  }
  if (trend.length < 2) trend.push({ x: trend[0].x + minLength, y: trend[0].y });
  return trend;
}

function walker(trend) {
  const lengths = d3.pairs(trend, (a, b) => Math.hypot(b.x - a.x, b.y - a.y));
  const total = d3.sum(lengths);
  const at = (offset) => {
    let i = 0;
    while (i < lengths.length - 1 && offset > lengths[i]) offset -= lengths[i++];
    const a = trend[i], b = trend[i + 1];
    const t = Math.min(1, Math.max(0, lengths[i] ? offset / lengths[i] : 0));
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, dx: b.x - a.x, dy: b.y - a.y };
  };
  return { total, at };
}

const overlaps = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

export function placeBranchLabels(placed, branchCats, baseline, langMode, settings) {
  const fontSize = settings.MARKER_LABEL_FS;
  const charW = fontSize * (settings.CHAR_RATIO + 0.03);
  const repeats = Math.max(1, Math.round(settings.MARKER_LABEL_REPEATS) || 1);
  const startRatio = Math.min(0.95, Math.max(0, settings.MARKER_LABEL_START / 100));
  const pad = fontSize * 0.65;
  const labels = [];
  const bounds = [];

  for (const cat of branchCats.filter((c) => c.on)) {
    const points = placed
      .filter((p) => p.catId === cat.id)
      .sort((a, b) => a.x - b.x)
      .map((p) => ({ x: p.x, y: baseline - p.y }));
    if (!points.length) continue;
    const words = wordsFor(cat, langMode);
    const line = walker(trendLine(points, d3.max(words, (w) => w.length) * charW));
    if (!line.total) continue;

    const place = (word, start) => {
      const halfW = (word.length * charW) / 2;
      const mid = line.at(start + halfW);
      if (Math.abs((Math.atan2(mid.dy, mid.dx) * 180) / Math.PI) > MAX_TILT_DEG) return false;

      const pts = d3.range(SAMPLES).map((k) => {
        const p = line.at(start + (halfW * 2 * k) / (SAMPLES - 1));
        return { x: p.x, y: p.y - CLEARANCE };
      });
      const box = {
        left: d3.min(pts, (p) => p.x) - pad,
        right: d3.max(pts, (p) => p.x) + pad,
        top: d3.min(pts, (p) => p.y) + settings.MARKER_LABEL_DY - pad,
        bottom: d3.max(pts, (p) => p.y) + settings.MARKER_LABEL_DY + pad,
      };
      if (bounds.some((other) => overlaps(box, other))) return false;

      const extend = (from, to) => {
        const len = Math.hypot(to.x - from.x, to.y - from.y) || 1;
        const by = halfW * 0.2 + fontSize;
        return { x: to.x + ((to.x - from.x) / len) * by, y: to.y + ((to.y - from.y) / len) * by };
      };
      const path = [extend(pts[1], pts[0]), ...pts, extend(pts.at(-2), pts.at(-1))];
      const d = d3.line((p) => p.x, (p) => p.y).curve(d3.curveCatmullRom.alpha(1.8))(path);
      const length = d3.sum(d3.pairs(path, (a, b) => Math.hypot(b.x - a.x, b.y - a.y)));
      labels.push({ cat, id: `branch-label-${cat.id}-${labels.length}`, d, startOffset: length / 2, text: word });
      bounds.push(box);
      return true;
    };

    let placedAny = false;
    for (let i = 0; i < repeats; i++) {
      const word = words[i % words.length];
      const wordW = word.length * charW;
      const room = Math.max(0, line.total * (1 - startRatio) - wordW);
      const start = line.total * startRatio + (repeats > 1 ? room * (i / (repeats - 1)) : 0);
      const slot = repeats > 1 ? room / (repeats - 1) : line.total - start - wordW;
      const step = Math.max(wordW / 4, 1);
      for (let shift = 0; shift === 0 || (shift < slot && start + shift + wordW <= line.total); shift += step) {
        if (place(word, start + shift)) {
          placedAny = true;
          break;
        }
      }
    }
    if (!placedAny) {
      const wordW = words[0].length * charW;
      const step = Math.max(wordW / 4, 1);
      for (let start = 0; (start === 0 || start + wordW <= line.total) && !placedAny; start += step) placedAny = place(words[0], start);
    }
  }
  return { labels, bounds };
}
