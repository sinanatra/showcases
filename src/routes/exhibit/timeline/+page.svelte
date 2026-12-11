<script>
  // The projection: a close-up of the timeline, under the controller's lens.
  import { onMount } from "svelte";
  import { get } from "svelte/store";
  import { afterNavigate } from "$app/navigation";
  import { filters, filteredData, createFilterState, recentLimit } from "$lib/stores";
  import { lang } from "$lib/i18n";
  import { initialState, param } from "$lib/exhibit/state";
  import { startProjection, fitStage } from "$lib/exhibit/projection";
  import { loadExhibitData, shortDate } from "$lib/exhibit/data";
  import { timelines, choice, choiceTest, showSearch, FADE, FADE_CHOSEN } from "$lib/exhibit/timeline";
  import { loadScreensaver } from "$lib/exhibit/screensaver";
  import Screensaver from "$lib/exhibit/Screensaver.svelte";
  import { translateText } from "$lib/utils/reportTranslations";

  const W = param("w", 1920);
  const H = param("h", 768);
  const TEXT_PX = param("textPx", 12);
  const MINI_W = param("mini", 300);
  const SPEED = param("speed", 7);
  const GLIDE = param("glide", 300);
  const READ_MS = param("read", 90) * 1000;
  const PICK = param("pick", 10);
  const AHEAD = param("ahead", 12);
  const EXPLORE_MS = param("explore", 25) * 1000;
  const CYCLE = param("cycle", 1) > 0;

  recentLimit.set(Infinity);

  let fit = $state(1);
  let density = $state(1);
  let ready = $state(false);
  let current = $state.raw(initialState());
  let translations = {};
  let closeEl = $state();
  let miniEl = $state();
  let frameEl = $state();
  let miniH = $state(0);
  let miniDirty = true;
  let dirty = true;

  let layouts = null;
  /** @type {any} */
  let built = null;
  let switching = null;
  /** @type {any} */
  let projection = null;

  const closeK = () => TEXT_PX / (built?.sheet.FS || 25);
  let cam = { x: 0, y: 0 };
  let aim = { x: 0, y: 0 };
  let mid = { x: 0, y: 0 };
  /** @type {{ pts: {x: number, y: number, v: number, url: string}[], cum: number[], s: number, out?: {x: number, y: number} } | null} */
  let route = null;
  let mode = "tour";
  let lit = null;
  let litKey = null;
  let lastLens = 0;
  let lastSent = 0;
  let lastTick = 0;
  let sentKey = "";
  let camFrame = 0;

  let chosen = { sig: null, search: "", keyword: "", urls: new Set(), filtered: null };
  let tourSig = null;
  let cycleAt = -1;

  function nextCategory() {
    if (!CYCLE || chosen.filtered || chosen.keyword) return null;
    const cats = built.order.filter((id) => built.items.some((it) => it.catIds?.includes(id)));
    if (!cats.length) return null;
    cycleAt = (cycleAt + 1) % cats.length;
    return cats[cycleAt];
  }

  // a report's longest line, for the chosen category if any; read along its snippet only
  let tracks = new Map();
  function trackOf(url, keyword = chosen.keyword) {
    const id = `${keyword}|${url}`;
    if (!tracks.has(id)) {
      let list = built.renderer.textsOf((r) => r.raw?.URL === url && (!keyword || r.catIds?.includes(keyword)));
      if (!list.length) list = built.renderer.textsOf((r) => r.raw?.URL === url);
      const line = list.sort((a, b) => b.chars.length - a.chars.length)[0];
      if (!line) return tracks.set(id, null).get(id);
      let xs = (line.snip?.slots ?? []).map((sl) => sl.x),
        ys = (line.snip?.slots ?? []).map((sl) => sl.y);
      if (xs.length < 2) {
        xs = [];
        ys = [];
        line.xs.forEach((x, i) => {
          if (!xs.length || x > xs[xs.length - 1]) (xs.push(x), ys.push(line.ys[i]));
        });
      }
      tracks.set(id, { line, report: line.report, xs, ys });
    }
    return tracks.get(id);
  }

  function readSpeed(track) {
    let len = 0;
    for (let i = 1; i < track.xs.length; i++) len += Math.hypot(track.xs[i] - track.xs[i - 1], track.ys[i] - track.ys[i - 1]);
    return track.xs.length > 1 ? (len / (track.xs.length - 1)) * SPEED : 40;
  }
  function dirOf(xs, ys, atEnd) {
    const n = xs.length;
    const a = atEnd ? Math.max(0, n - 4) : 0,
      b = atEnd ? n - 1 : Math.min(n - 1, 3);
    const dx = xs[b] - xs[a],
      dy = ys[b] - ys[a];
    const l = Math.hypot(dx, dy) || 1;
    return { x: dx / l, y: dy / l };
  }

  // PICK reports, each the next at random among the AHEAD nearest ahead, joined
  // by Hermite curves along the lines' directions, so the lens never turns back;
  // in category `cat`, fewer when it runs out ahead
  function routeFrom(from, v0, out = { x: 1, y: 0 }, cat = null, wrap = true) {
    const urls = [...new Set(built.items.filter((it) => !cat || it.catIds?.includes(cat)).map((it) => it.raw?.URL).filter(Boolean))];
    const some = cat ? urls : urls.filter((u) => chosen.urls.has(u));
    const all = (some.length ? some : urls)
      .map((url) => ({ url, track: trackOf(url, cat ?? chosen.keyword) }))
      .filter((r) => r.track && r.track.xs.length > 1)
      .map((r) => ({ ...r, x0: r.track.xs[0] }))
      .sort((a, b) => a.x0 - b.x0);
    if (!all.length) return null;
    const k = closeK();
    const gap = (W / k) * 0.1;
    const pts = [];
    let at = from,
      v = Math.max(v0, readSpeed(all[0].track));
    for (let count = 0; count < PICK; count++) {
      let ahead = all.filter((r) => r.x0 > at.x + gap);
      if (!ahead.length && cat && (count || !wrap)) break;
      if (!ahead.length) ahead = all;
      const next = ahead[Math.floor(Math.random() * Math.min(AHEAD, ahead.length))];
      const { xs, ys } = next.track;
      const vr = readSpeed(next.track);
      const to = { x: xs[0], y: ys[0] };
      const into = dirOf(xs, ys, false);
      const dx = to.x - at.x,
        d = Math.hypot(dx, to.y - at.y);
      const L = dx > 0 ? Math.min(d * 0.6, dx * 2.5) : d * 0.6;
      const m = Math.max(4, Math.min(400, Math.ceil(d / (built.sheet.FS * 0.5))));
      const curve = [];
      for (let i = 1; i <= m; i++) {
        const t = i / m,
          t2 = t * t,
          t3 = t2 * t;
        const h00 = 2 * t3 - 3 * t2 + 1,
          h10 = t3 - 2 * t2 + t,
          h01 = -2 * t3 + 3 * t2,
          h11 = t3 - t2;
        curve.push({
          x: h00 * at.x + h10 * L * out.x + h01 * to.x + h11 * L * into.x,
          y: h00 * at.y + h10 * L * out.y + h01 * to.y + h11 * L * into.y,
        });
      }
      let len = 0,
        prev = at;
      const along = curve.map((p) => ((len += Math.hypot(p.x - prev.x, p.y - prev.y)), (prev = p), len));
      const T = Math.max(2.5, Math.min(9, (len * k) / GLIDE));
      const peak = Math.max(0, len / T - (v + vr) / 2) / 0.637;
      curve.forEach((p, i) => {
        const f = along[i] / (len || 1);
        pts.push({ ...p, v: v + (vr - v) * f + peak * Math.sin(Math.PI * f), url: next.url, cat });
      });
      const n = Math.min(xs.length, Math.max(4, Math.round((READ_MS / 1000) * SPEED)));
      for (let i = 1; i < n; i++) pts.push({ x: xs[i], y: ys[i], v: vr, url: next.url, cat });
      at = { x: xs[n - 1], y: ys[n - 1] };
      out = dirOf(xs.slice(0, n), ys.slice(0, n), true);
      v = vr;
    }
    if (!pts.length) return null;
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
    return { pts, cum, s: 0, out };
  }
  // the next category with reports still ahead; past the last of all, from the start
  function nextRoute(from, v0, out) {
    let tries = built.order.length;
    for (let cat = nextCategory(); cat && tries--; cat = nextCategory()) {
      const r = routeFrom(from, v0, out, cat, false);
      if (r) return r;
    }
    return routeFrom(from, v0, out, nextCategory());
  }
  function routeAt(r, s) {
    let lo = 0,
      hi = r.cum.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (r.cum[mid] <= s) lo = mid;
      else hi = mid;
    }
    const a = r.pts[lo],
      b = r.pts[hi];
    const f = r.cum[hi] > r.cum[lo] ? Math.max(0, Math.min(1, (s - r.cum[lo]) / (r.cum[hi] - r.cum[lo]))) : 0;
    const near = f < 0.5 ? a : b;
    return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, v: a.v + (b.v - a.v) * f, url: near.url, cat: near.cat };
  }
  function startTour() {
    route = null;
    if (!built || mode !== "tour") return;
    route = nextRoute({ x: cam.x - (W * 0.2) / closeK(), y: cam.y }, 0);
    if (!route) light(null);
  }

  // with a choice on the controller, all of it lit; without, the report being read
  function light(next) {
    lit = next;
    const { filtered, keyword } = chosen;
    const one = next?.kind === "report" && !filtered && !keyword;
    const key = one ? `${next.cat}|${next.key}` : "choice";
    if (key === litKey) return;
    litKey = key;
    const track = one ? trackOf(next.key, next.cat ?? chosen.keyword) : null;
    const test = one ? (track ? (r) => r === track.report : null) : choiceTest(filtered, keyword);
    built.renderer.light(test, undefined, one ? FADE : FADE_CHOSEN, { whole: !one, names: !one && (filtered || keyword) ? 0.5 : false });
    dirty = true;
    if (!one) miniDirty = true;
  }

  function tickCamera(now) {
    camFrame = requestAnimationFrame(tickCamera);
    const dt = Math.min(1000, now - (lastTick || now));
    lastTick = now;
    // the wall rests under the screensaver
    if (!built || !closeEl || saver) return;
    const k = closeK();
    if (mode === "tour" && route) {
      const here = routeAt(route, route.s);
      route.s += Math.max(here.v, route.pts[0].v * 0.8) * (Math.min(100, dt) / 1000);
      if (route.s >= route.cum[route.cum.length - 1]) {
        const end = route.pts[route.pts.length - 1];
        route = nextRoute(end, end.v, route.out) ?? { ...route, s: route.cum[route.cum.length - 1] };
      }
      const p = routeAt(route, route.s);
      if (p.url && (lit?.key !== p.url || lit?.cat !== p.cat)) light({ kind: "report", key: p.url, cat: p.cat });
      aim = { x: p.x + (W * 0.2) / k, y: p.y };
    }
    const hw = W / 2 / k,
      hh = H / 2 / k;
    const ax = built.chart.W > hw * 2 ? Math.max(hw, Math.min(built.chart.W - hw, aim.x)) : built.chart.W / 2;
    const ay = built.fullH > hh * 2 ? Math.max(hh, Math.min(built.fullH - hh, aim.y)) : built.fullH / 2;
    // two easing stages: no jumps in speed either, so turns and speed changes glide
    const ease = 1 - Math.pow(1 - (mode === "explore" ? 0.2 : 0.06), dt / 16.7);
    mid = { x: mid.x + (ax - mid.x) * ease, y: mid.y + (ay - mid.y) * ease };
    const dx = mid.x - cam.x,
      dy = mid.y - cam.y;
    const moving = Math.abs(dx) + Math.abs(dy) > 0.02 || Math.abs(ax - mid.x) + Math.abs(ay - mid.y) > 0.02;
    if (moving) cam = { x: cam.x + dx * ease, y: cam.y + dy * ease };
    built.renderer.reveal([cam.x - hw, cam.y - hh, cam.x + hw, cam.y + hh]);
    if (moving || dirty || built.renderer.growing() || built.renderer.pending()) {
      dirty = false;
      built.renderer.paintInto(closeEl, { x: W / 2 - cam.x * k, y: H / 2 - cam.y * k, k });
    }
    if (MINI_W > 0 && miniEl && frameEl) drawMini(k);
    const key = `${Math.round(cam.x)},${Math.round(cam.y)},${Math.round(k * 1e4)},${lit?.key}`;
    if (now - lastSent > (key !== sentKey ? 80 : 1000)) {
      lastSent = now;
      sentKey = key;
      projection?.send("view", { x: cam.x, y: cam.y, w: W / k, h: H / k, lit, mode });
    }
  }

  function drawMini(k) {
    const mk = MINI_W / built.chart.W;
    const h = Math.round(built.fullH * mk);
    const pic = built.renderer.picture();
    if (miniH !== h) {
      miniH = h;
      miniDirty = true;
    } else if (miniDirty && pic) {
      miniDirty = false;
      const dpr = window.devicePixelRatio || 1;
      miniEl.width = Math.round(MINI_W * dpr);
      miniEl.height = Math.round(h * dpr);
      const ctx = miniEl.getContext("2d");
      ctx.fillStyle = built.look.background;
      ctx.fillRect(0, 0, miniEl.width, miniEl.height);
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(pic, 0, 0, (pic.width / pic.scale) * mk * dpr, (pic.height / pic.scale) * mk * dpr);
    }
    const fw = (W / k) * mk,
      fh = (H / k) * mk;
    frameEl.style.transform = `translate(${(cam.x * mk - fw / 2).toFixed(1)}px, ${(cam.y * mk - fh / 2).toFixed(1)}px)`;
    frameEl.style.width = `${fw.toFixed(1)}px`;
    frameEl.style.height = `${fh.toFixed(1)}px`;
  }

  function explore(x, y) {
    if (!built || !Number.isFinite(x) || !Number.isFinite(y)) return;
    lastLens = performance.now();
    if (mode !== "explore") {
      mode = "explore";
      route = null;
      if (lit) light(null);
    }
    aim = { x: Math.max(0, Math.min(built.chart.W, x)), y: Math.max(0, Math.min(built.fullH, y)) };
  }

  function choose() {
    if (!built) return;
    const c = choice(built);
    if (c.sig === chosen.sig) return;
    chosen = c;
    showSearch(built.renderer, c.search, c.filtered, built.lang, translations);
    tracks = new Map();
    litKey = null;
    light(lit);
    if (c.sig !== tourSig) {
      tourSig = c.sig;
      mode = "tour";
      startTour();
    } else if (!route && mode === "tour") startTour();
  }

  function apply(state) {
    current = state;
    const l = state.data.lang === "en" ? "en" : "de";
    lang.set(l);
    filters.set(createFilterState(state.data.filters));
    if (built && l !== built.lang) useLang(l);
  }

  // the other language at the same place: the same report, as far along it
  async function useLang(l) {
    if (switching === l) return;
    switching = l;
    const b = await layouts.of(l);
    if (switching !== l || !b) return;
    switching = null;
    const at = built && placeOf(cam);
    const old = built;
    built = b;
    tracks = new Map();
    miniDirty = true;
    const track = at && trackOf(at.url);
    if (track) {
      const i = Math.round(at.f * (track.line.chars.length - 1));
      cam = { x: track.line.xs[i], y: track.line.ys[i] };
    } else if (old) cam = { x: (cam.x / old.chart.W) * b.chart.W, y: (cam.y / old.fullH) * b.fullH };
    else cam = { x: 0, y: b.chart.H / 2 };
    aim = mid = cam;
    dirty = true;
    chosen = { ...chosen, sig: null };
    choose();
    if (mode === "tour") startTour();
  }
  function placeOf(p) {
    const fs = built.sheet.FS;
    for (const dy of [0, -0.5, 0.5, -1, 1, -2, 2, -4, 4]) {
      const url = built.renderer.reportAt(p.x, p.y + dy * fs)?.raw?.URL;
      const line = url && trackOf(url)?.line;
      if (!line) continue;
      let best = 0,
        bd = Infinity;
      line.xs.forEach((x, i) => {
        const d = Math.abs(x - p.x);
        if (d < bd) (bd = d), (best = i);
      });
      return { url, f: best / Math.max(1, line.chars.length - 1) };
    }
    return null;
  }

  /** @type {{ lines: string[], settings: Record<string, number> } | null} */
  let saver = $state.raw(null);
  let saverBusy = $state(false);
  /** @type {Record<string, number>} */
  let saverConf = { idle: 180, duration: 120 };
  let lastActive = performance.now();
  let saverSince = 0;
  let saverLoading = false;
  function active() {
    lastActive = performance.now();
    if (saver) saver = null;
  }
  async function startSaver() {
    if (saverLoading) return;
    saverLoading = true;
    const { settings, lines } = await loadScreensaver();
    saverLoading = false;
    saverConf = settings;
    if (performance.now() - lastActive < settings.idle * 1000) return;
    saverSince = performance.now();
    saver = { lines: lines[built?.lang ?? "en"] ?? lines.en ?? [], settings };
  }
  function tickSaver() {
    const now = performance.now();
    if (!saver && ready && now - lastActive > saverConf.idle * 1000) startSaver();
    else if (saver && !saverBusy && now - saverSince > saverConf.duration * 1000) {
      saver = null;
      lastActive = now;
    }
  }
  // the newest reports on the wall: date, district, and the text from where the wall's quote begins
  const latest = (n) => {
    if (!built) return [];
    const quoted = new Map();
    for (const t of built.chart.texts) {
      const r = t.item.report;
      const run = r && t.line.runs.find((x) => x.style === "de" || x.style === "en");
      if (run && r.raw?.URL && !quoted.has(r.raw.URL)) quoted.set(r.raw.URL, { text: run.text.trim(), place: r.district || "" });
    }
    const onward = (a, quote) => {
      const raw = String(a.Text || "").replace(/\s+/g, " ").trim();
      const full = built.lang === "en" ? translateText(raw, translations) : raw;
      const at = full.indexOf(quote.replace(/^…\s*/, "").slice(0, 25));
      if (at < 0) return quote;
      const text = full.slice(at, at + 400);
      return at + 400 < full.length ? text + "…" : text;
    };
    return get(filteredData)
      .filter((a) => quoted.has(a.URL))
      .slice(0, n)
      .map((a) => {
        const q = quoted.get(a.URL);
        return { date: shortDate(a), place: q.place, text: onward(a, q.text) };
      });
  };

  afterNavigate(() => {
    const url = new URL(location.href);
    const used = { w: W, h: H, textPx: TEXT_PX, mini: MINI_W, speed: SPEED, glide: GLIDE, read: READ_MS / 1000, pick: PICK, ahead: AHEAD, explore: EXPLORE_MS / 1000, cycle: +CYCLE };
    for (const [k, v] of Object.entries(used)) if (!url.searchParams.has(k)) url.searchParams.set(k, String(v));
    if (url.href !== location.href) history.replaceState(history.state, "", url);
  });

  onMount(() => {
    const unfit = fitStage(W, H, (f, d) => {
      fit = f;
      density = d;
      dirty = true;
    });
    projection = startProjection({
      current: () => current,
      apply,
      load: async () => {
        translations = await loadExhibitData();
        await document.fonts?.ready;
        layouts = timelines(() => document.createElement("canvas"), translations);
        const l = get(lang) === "en" ? "en" : "de";
        await useLang(l);
        layouts.prefetch(l);
        ready = !!built;
      },
      onReady: choose,
      onMessage: (msg) => {
        if (msg.type === "lens") explore(msg.x, msg.y);
        if (msg.type === "lens" || msg.type === "touch") active();
      },
    });
    let chooseTimer;
    const unsubData = filteredData.subscribe(() => {
      clearTimeout(chooseTimer);
      chooseTimer = setTimeout(choose, 120);
    });
    camFrame = requestAnimationFrame(tickCamera);
    const here = ["pointermove", "pointerdown", "keydown", "wheel"];
    here.forEach((ev) => window.addEventListener(ev, active, { passive: true }));
    const saverTick = setInterval(tickSaver, 1000);
    loadScreensaver().then(({ settings }) => (saverConf = settings));
    const idle = setInterval(() => {
      if (mode === "explore" && performance.now() - lastLens > EXPLORE_MS) {
        mode = "tour";
        startTour();
      }
    }, 1000);

    return () => {
      projection();
      unfit();
      unsubData();
      clearTimeout(chooseTimer);
      clearInterval(idle);
      clearInterval(saverTick);
      here.forEach((ev) => window.removeEventListener(ev, active));
      cancelAnimationFrame(camFrame);
    };
  });
</script>


<div class="display">
  <div class="stage" style="width: {W}px; height: {H}px; transform: translate(-50%, -50%) scale({fit});">
    <canvas class="close" bind:this={closeEl}></canvas>
    <!-- overview, hidden for now
    {#if MINI_W > 0}
      <div class="mini" style="width: {MINI_W}px; height: {miniH}px;">
        <canvas bind:this={miniEl} style="width: {MINI_W}px; height: {miniH}px;"></canvas>
        <div class="frame" bind:this={frameEl}></div>
      </div>
    {/if}
    -->
    {#if saver}
      <Screensaver lines={saver.lines} settings={saver.settings} w={W} h={H} {density} {latest} bind:busy={saverBusy} />
    {/if}
  </div>
</div>

<style>
  :global(html),
  :global(body) {
    overflow: hidden;
    cursor: none;
    background: #000;
  }
  .display {
    position: fixed;
    inset: 0;
    background: #000;
    overflow: hidden;
    cursor: none;
    user-select: none;
    -webkit-user-select: none;
  }
  .stage {
    position: absolute;
    left: 50%;
    top: 50%;
    overflow: hidden;
    background: #000;
    color: #fff;
    font-family: var(--font-mono);
  }
  .mini {
    position: absolute;
    right: 48px;
    bottom: 48px;
    background: #000;
    outline: 12px solid #000;
    box-shadow: 0 0 0 13px rgba(255, 255, 255, 0.3);
    overflow: hidden;
  }
  .mini canvas {
    display: block;

    filter: brightness(1.9) contrast(1.15);
  }
  .mini .frame {
    position: absolute;
    left: 0;
    top: 0;
    border: 1.5px solid #fff;
    box-sizing: border-box;
    pointer-events: none;
  }
  .close {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    display: block;
  }
</style>
