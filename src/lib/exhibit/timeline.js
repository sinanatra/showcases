import { get } from "svelte/store";
import { CATEGORIES } from "$lib/constants/categories.js";
import { CHAR_RATIO } from "$lib/timeline/config.js";
import { settings } from "$lib/timeline/settings.svelte.js";
import { paper, streamChart } from "$lib/stream/chart.js";
import { buildItems, stackOrder, streamShades } from "$lib/stream/items.js";
import { ASCENT, DESCENT, LINE_RATIO, THEMES, DEFAULTS } from "$lib/stream/config.js";
import { createRenderer } from "$lib/stream/canvas.js";
import { articles, filters, filteredData } from "$lib/stores";
import { translateText } from "$lib/utils/reportTranslations";
import { escapeRe } from "$lib/utils/textUtils";
import { param } from "./state";

const LENGTH = param("length", 1050);
const RATIO = param("ratio", 3.5);
const MIN_SNIP = param("minSnip", 160);
const MAX_SNIP = param("maxSnip", 170);
const LABEL_GAP = param("labelGap", 4);
const STREAM_GAP = param("streamGap", 2);
const WAVE = param("wave", 5);
const WAVE_LENGTH = param("waveLength", 80);
const SLOPE = param("slope", 0.25);
// the other reports: while one is read, and when the controller searches or filters
export const FADE = 0.6;
export const FADE_CHOSEN = 0.3;

const categories = CATEGORIES.map((c) => ({ ...c, on: c.type === "canonical" }));
const style = { charRatio: CHAR_RATIO, band: { height: LINE_RATIO, ascent: ASCENT, descent: DESCENT } };

function yearsOf(chart, sheet) {
  const texts = chart.texts.filter((t) => t.item.report).sort((a, b) => +a.item.report.date - +b.item.report.date);
  const startOf = (y) => {
    const starts = texts
      .filter((t) => t.item.report.date.getFullYear() === y)
      .slice(0, 9)
      .map((t) => t.start)
      .sort((a, b) => a - b);
    return starts[starts.length >> 1] ?? sheet.xOf(new Date(y, 0, 1));
  };
  const out = [];
  for (let y = sheet.start.getFullYear(); new Date(y, 0, 1) < sheet.end; y++)
    out.push({ year: y, x: Math.min(startOf(y), startOf(y + 1)) });
  return out;
}

/** The timeline in one language, with the longest snippets that keep its width to height. */
async function buildTimeline(list, translatedMap, lang) {
  const params = {
    ...DEFAULTS,
    dark: true,
    langMode: lang,
    widthCm: LENGTH,
    heightCm: LENGTH / RATIO,
    minSnip: MIN_SNIP,
    maxSnip: MAX_SNIP,
    labelPad: LABEL_GAP,
    gapLines: STREAM_GAP,
    waveCm: WAVE,
    waveLengthCm: WAVE_LENGTH,
    maxSlope: SLOPE,
  };
  const sheet = paper(params);
  const { items, counts } = buildItems(list, categories, {
    start: sheet.start,
    end: sheet.end,
    showBerlin: params.showBerlin,
    showBrandenburg: params.showBrandenburg,
    oneEach: true,
  });
  const order = stackOrder(categories, counts, params.stackMode);
  const shades = streamShades(order);
  const make = (snip) => streamChart(items, categories, params, { paper: sheet, shades, order, translatedMap, snip });
  const tooTall = (c) => !!c && c.H + sheet.FS * 5 > sheet.maxH + 1;
  let hi = Math.max(1, MAX_SNIP),
    lo = Math.min(hi, Math.max(1, MIN_SNIP));
  if (!tooTall(make(hi))) lo = hi;
  while (hi - lo > 2) {
    await new Promise((r) => setTimeout(r, 0));
    const mid = Math.round((lo + hi) / 2);
    if (tooTall(make(mid))) hi = mid;
    else lo = mid;
  }
  settings.SEGMENT_SNIP_MAX = lo;
  const chart = make(lo);
  if (!chart) return null;
  const look = {
    ...THEMES.dark,
    years: yearsOf(chart, sheet),
    yearSize: sheet.FS * 3,
  };
  return { chart, items, sheet, look, order, fullH: chart.H + sheet.FS * 4.5 };
}

/**
 * One timeline per language, built once, each with its own renderer on `canvas()`.
 * `of(l)` resolves to it; the other language is built a little later.
 */
export function timelines(canvas, translations) {
  const cache = {};
  const of = (l) =>
    (cache[l] ??= buildTimeline(get(articles), translations, l).then((b) => {
      if (!b) return null;
      const renderer = createRenderer(canvas(), { overviewPx: 2048 });
      renderer.set(b.chart, style, b.look);
      return { ...b, lang: l, renderer };
    }));
  return {
    of,
    prefetch: (l) => setTimeout(() => of(l === "en" ? "de" : "en"), 3000),
  };
}

/** What the controller chose, read from the stores, for timeline `built`. */
export function choice(built) {
  const list = get(filteredData).filter((a) => a.URL);
  const f = get(filters);
  const search = f?.text || "";
  const keyword = f?.keyword || "";
  const urls = new Set(list.map((a) => a.URL));
  const all = built.items.map((it) => it.raw?.URL).filter(Boolean);
  const filtered = all.some((u) => !urls.has(u)) ? urls : null;
  return { sig: `${search}|${keyword}|${[...urls].join("|")}`, search, keyword, urls, filtered };
}

/** Test for renderer.light: the reports in `filtered` (null: all), drawn for `keyword`. */
export function choiceTest(filtered, keyword) {
  if (!filtered && !keyword) return null;
  return (r) => (!filtered || filtered.has(r.raw?.URL)) && (!keyword || !!r.catIds?.includes(keyword));
}

function searchTerms(text, translations) {
  const terms = [];
  for (const part of String(text || "").split(/[,+]/)) {
    const term = part.replace(/"/g, "").trim();
    if (term.length < 3) continue;
    terms.push(term);
    const en = translations?.[term.toLowerCase()];
    if (en && en.length < 40) terms.push(en);
  }
  return [...new Set(terms)].sort((a, b) => b.length - a.length);
}

/**
 * Rewrites the snippets of found reports, at the same length, to show the
 * searched words (bold) and still the incident. No search: as they were.
 */
export function showSearch(renderer, search, found, lang, translations) {
  const terms = searchTerms(search, translations);
  if (!terms.length) return renderer.rewrite(() => null);
  const re = new RegExp(terms.map(escapeRe).join("|"), "gi");
  const tr = (s) => (lang === "en" ? translateText(s, translations) : s);
  const fulls = new Map();
  const nth = new Map();
  renderer.rewrite((t) => {
    const raw = t.report?.raw;
    const url = raw?.URL;
    if (!url || (found && !found.has(url))) return null;
    const own = t.snip.text;
    const here = [...own.matchAll(re)].map((m) => [m.index, m.index + m[0].length]);
    if (here.length) return { text: own, marks: here };
    if (!fulls.has(url)) fulls.set(url, tr(raw.Text || "").replace(/\s+/g, " ").trim());
    const full = fulls.get(url);
    const hits = [...full.matchAll(re)];
    if (!hits.length) return null;
    const k = nth.get(url) ?? 0;
    nth.set(url, k + 1);
    const m = hits[k % hits.length];
    // a short piece around the word, then the incident as it was
    const L = own.length;
    const room = Math.min(60, Math.round(L * 0.4));
    let a = Math.max(0, Math.round(m.index + m[0].length / 2 - room / 2));
    let z = Math.min(full.length, a + room);
    const sa = full.indexOf(" ", a);
    if (a > 0 && sa >= 0 && sa < m.index) a = sa + 1;
    const sz = full.lastIndexOf(" ", z);
    if (z < full.length && sz > m.index + m[0].length) z = sz;
    const head = a > 0 ? "…" : "";
    const piece = head + full.slice(a, z).trim() + (z < full.length ? "…" : "");
    const rest = own.trim().replace(/^…\s*/, "");
    let text = piece + " " + rest;
    if (text.length > L) text = text.slice(0, L - 1).trimEnd() + "…";
    const at = head.length + m.index - a;
    return { text: text.padEnd(L, " "), marks: [[at, at + m[0].length]], aside: [0, piece.length] };
  });
}
