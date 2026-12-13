<script>
  import { onMount, tick, untrack } from "svelte";
  import * as d3 from "d3";
  import { articles } from "$lib/stores";
  import { loadArticles } from "$lib/utils/loadArticles";
  import CatPanel from "./CatPanel.svelte";
  import TimelineGrid from "./TimelineGrid.svelte";
  import TimelineItems from "./TimelineItems.svelte";
  import CategoryMarkers from "./CategoryMarkers.svelte";
  import LiveSearch from "./LiveSearch.svelte";
  import {
    PDF_WIDTH_CM, PDF_HEIGHT_CM, PRINT_TEXT_PT, EXPORT_DIVISOR,
    DEFAULT_CATEGORIES,
    DEFAULT_SHOW_BERLIN, DEFAULT_SHOW_BRANDENBURG,
    DEFAULT_REVERSED, DEFAULT_TEXT_ALIGN,
  } from "$lib/timeline/config.js";
  import { settings, charW, distCW, lineH, lineHBoth, axisPad, boxBelow } from "$lib/timeline/settings.svelte.js";
  import { placeItems, segmentText } from "$lib/timeline/catTimeline.js";
  import { buildItems, LIVE_ID } from "$lib/timeline/items.js";
  import { placeBranchLabels } from "$lib/timeline/branchLabels.js";
  import { contentBounds, exportSVG as saveSVG, exportPNG as savePNG, exportPDF as savePDF, MM_PER_PT, printScale as computePrintScale } from "$lib/timeline/export.js";
  import { attachZoom } from "$lib/timeline/zoom.js";
  import { loadReportTranslations } from "$lib/utils/reportTranslations";

  let categories    = $state(DEFAULT_CATEGORIES.map(c => ({ ...c })));
  let langMode = $state("both");

  const SIDEBAR_W = 220;

  const reversed = DEFAULT_REVERSED;
  const textAlign = DEFAULT_TEXT_ALIGN;

  let pxPerDay = $state(settings.PX_PER_DAY);
  $effect(() => { pxPerDay = settings.PX_PER_DAY; });

  let translatedMap = $state.raw({});
  async function loadTranslations() {
    translatedMap = await loadReportTranslations();
  }

  let showBerlin = $state(DEFAULT_SHOW_BERLIN);
  let showBrandenburg = $state(DEFAULT_SHOW_BRANDENBURG);

  let hasInitialFit = false;
  let ticks = $state.raw([]);
  let placed = $state.raw([]);
  let branchPaths = $state.raw([]);
  let counts = $state.raw({});
  let liveQuery = $state("");
  let dataSvgW = $state(4000);
  let svgH = $state(600);
  let contentW = $state(4000);
  let contentH = $state(600);
  let baselineY = $state(480);

  const baseline = () => baselineY;

  let builtItems = [];
  let branchCats = [];

  function computeItems() {
    const regions = { Berlin: showBerlin, Brandenburg: showBrandenburg };
    ({ items: builtItems, counts, branchCats } = buildItems($articles, categories, { regions, liveQuery }));
  }

  function layout(ignoreMinWidth = false) {
    if (!builtItems.length) {
      placed = [];
      ticks = [];
      branchPaths = [];
      return;
    }

    const onCatIds = new Set(categories.filter((c) => c.on).map((c) => c.id));
    const visibleItems = [];
    for (const it of builtItems) {
      const segs = it.segments.filter((s) => s.on !== false);
      if (!segs.length) continue;
      const catIds = it.catIds.filter((id) => onCatIds.has(id));
      visibleItems.push({ ...it, segments: segs, catIds: catIds.length ? catIds : it.catIds });
    }
    if (!visibleItems.length) {
      placed = [];
      ticks = [];
      branchPaths = [];
      return;
    }

    const allDates = visibleItems.map((p) => +p.date);
    const dMin = new Date(Math.min(...allDates));
    const dMax = new Date(Math.max(...allDates));
    const days = (+dMax - +dMin) / 86400000;

    const minW = ignoreMinWidth
      ? 0
      : typeof window !== "undefined"
        ? window.innerWidth - SIDEBAR_W
        : 1200;
    const W = Math.max(minW, Math.ceil(days * pxPerDay) + 2 * settings.H_PAD);
    dataSvgW = W;

    const xScale = d3
      .scaleTime()
      .domain([new Date(dMin.getFullYear(), 0, 1), dMax])
      .range(reversed ? [W - settings.H_PAD, settings.H_PAD] : [settings.H_PAD, W - settings.H_PAD]);

    const formatTick = d3.timeFormat(settings.TICK_LABEL_FORMAT);
    const makeTick = (d) => ({
      x: xScale(d),
      isYear: d.getMonth() === 0,
      label: formatTick(d),
      year: d.getFullYear(),
    });
    const monthTicks = xScale.ticks(d3.timeMonth.every(Math.max(1, Math.round(settings.TICK_EVERY_MONTHS) || 1))).map(makeTick);
    const lastTick = makeTick(dMax);
    const lastMonthX = monthTicks.at(-1)?.x ?? -Infinity;
    const majorTicks = Math.abs(lastTick.x - lastMonthX) > 4
      ? [...monthTicks, lastTick]
      : monthTicks;

    const midTicks = !settings.TICK_MID_LINES ? [] : majorTicks.slice(0, -1).map((t, i) => ({
      x: (t.x + majorTicks[i + 1].x) / 2,
      isWeek: true,
    }));

    ticks = [...majorTicks, ...midTicks];

    const labelFn = (it) =>
      it.segments
        .map((seg) => {
          const t = segmentText(seg, translatedMap, langMode);
          return `${t.de}${t.en}`;
        })
        .join(" ");
    const DIST_CW = distCW();
    const itemWidth = (it) => {
      const districtW = it.district ? Math.ceil(it.district.length * DIST_CW) + settings.DIST_GAP : 0;
      const itemTw = (it.segments?.length ? it.segments : [{ text: it.label }]).reduce(
        (sum, seg) => sum + segmentText(seg, translatedMap, langMode).tw,
        0,
      );
      return districtW + itemTw;
    };
    const rowH = langMode === "both" && settings.LANG_STACKED ? lineHBoth() : lineH();
    const gapRows = Math.max(0, Math.round(settings.BRANCH_START_GAP) || 0);
    const perCat = new Map();
    for (const it of visibleItems) perCat.set(it.catId, (perCat.get(it.catId) ?? 0) + 1);
    const startRows = new Map(
      [...perCat.entries()].sort((a, b) => a[1] - b[1]).map(([id], i) => [id, i * gapRows]),
    );
    const placedRaw = placeItems(visibleItems, xScale, labelFn, textAlign, rowH, itemWidth, startRows);

    const rowOf = (p) => Math.round(p.y / rowH - 0.2);
    const isStacked = (p) =>
      (p.segments ?? []).some((seg) => segmentText(seg, translatedMap, langMode).stacked);
    const tallRows = new Set(placedRaw.filter(isStacked).map(rowOf));
    const laneTop = gapRows * Math.max(0, startRows.size - 1);
    const used = new Set(placedRaw.map(rowOf));
    const maxRow = Math.max(-1, ...used);
    const usedRows = [];
    const keepEmpty = (Math.round(settings.BRANCH_CLEARANCE) || 0) > 0;
    for (let r = 0; r <= maxRow; r++) if (used.has(r) || r < laneTop || keepEmpty) usedRows.push(r);
    const rowY = new Map();
    let maxY = 0;
    for (const r of usedRows) {
      const h = tallRows.has(r) ? lineHBoth() : lineH();
      rowY.set(r, maxY + boxBelow() - 1);
      maxY += h;
    }
    const allPlaced = placedRaw.map((p) => ({ ...p, y: rowY.get(rowOf(p)) }));

    const bl = settings.TOP_PAD + maxY;
    baselineY = bl;
    placed = allPlaced;

    const { labels, bounds: labelBounds } = placeBranchLabels(allPlaced, branchCats, bl, langMode, settings);
    branchPaths = labels;

    svgH = bl + axisPad();

    let minX = 0, maxX = W, minY = 0;
    for (const p of allPlaced) {
      const districtW = p.district ? Math.ceil(p.district.length * DIST_CW) + settings.DIST_GAP : 0;
      minX = Math.min(minX, p.x - districtW - 2);
      maxX = Math.max(maxX, p.x + itemWidth(p) - districtW + 2);
    }
    const pad = settings.MARKER_LABEL_FS * 0.65;
    for (const b of labelBounds) {
      minX = Math.min(minX, b.left + pad);
      maxX = Math.max(maxX, b.right - pad);
      minY = Math.min(minY, b.top + pad - settings.MARKER_LABEL_FS * 0.8);
    }
    contentW = maxX - minX;
    contentH = svgH - minY;

    if (!hasInitialFit) { hasInitialFit = true; requestAnimationFrame(fitContent); }
  }

  let contentVersion = $state(0);

  function build() {
    computeItems();
    layout();
    contentVersion++;
  }

  $effect(() => {
    for (const c of categories) {
      void c.on;
      void c.label;
      void c.query;
      void c.keyword;
      void c.type;
      void c.color;
      void c.colorEnd;
    }
    void liveQuery;
    void translatedMap;
    void categories.length;
    void showBerlin;
    void showBrandenburg;
    void settings.SEGMENT_SNIP_MAX;
    void settings.MAX_SEGMENTS_PER_ITEM;
    if ($articles.length) untrack(build);
  });

  $effect(() => {
    void langMode;
    void translatedMap;
    JSON.stringify(settings);
    if (builtItems.length) {
      untrack(() => {
        layout();
        contentVersion++;
      });
    }
  });

  let fitDebounceTimer = (null);
  $effect(() => {
    void pdfWidthCm; void pdfHeightCm; void textPtTarget; void contentVersion; void settings.PX_PER_DAY;
    if (fitDebounceTimer) clearTimeout(fitDebounceTimer);
    if (!builtItems.length) return;
    fitDebounceTimer = setTimeout(solvePrintLayout, 300);
  });

  let highlightFade = $state(0.25);

  onMount(() => {
    const css = getComputedStyle(document.documentElement);
    const highlight = css.getPropertyValue("--highlight").trim();
    const highlightEnd = css.getPropertyValue("--highlight-end").trim();
    const fadeValue = parseFloat(css.getPropertyValue("--highlight-fade"));
    if (Number.isFinite(fadeValue)) highlightFade = fadeValue;
    for (const c of categories) {
      if (c.type === "canonical") continue;
      if (highlight) c.color = highlight;
      if (highlightEnd) c.colorEnd = highlightEnd;
    }
    loadArticles();
    loadTranslations();
  });

  let svgEl = $state(null);
  let zoomTransform = $state(d3.zoomIdentity);
  let zoom = null;

  $effect(() => {
    if (!svgEl) return;
    zoom = attachZoom(svgEl, (t) => (zoomTransform = t));
    return zoom.destroy;
  });

  const fitContent = () => zoom?.fit(dataSvgW, svgH);
  const fitHeight = () => zoom?.zoomTo((svgEl.clientHeight / svgH) * 0.97, svgH);
  const showPrintSize = () => zoom?.zoomTo((printScale * 96) / 25.4, svgH);

  let exporting = $state(false);
  let exportingPng = $state(false);
  let exportingPdf = $state(false);
  let pdfWidthCm = $state(PDF_WIDTH_CM);
  let pdfHeightCm = $state(PDF_HEIGHT_CM);

  let textPtTarget = $state(PRINT_TEXT_PT);
  let exportDivisor = $state(EXPORT_DIVISOR);
  let printScale = $derived(
    computePrintScale({ textPt: textPtTarget, widthCm: pdfWidthCm, heightCm: pdfHeightCm, contentW, contentH, fontSize: settings.FS }),
  );
  let fileScale = $derived(printScale / Math.max(1, Number(exportDivisor) || 1));
  let textPt = $derived((settings.FS * printScale) / MM_PER_PT);
  let printSizeCm = $derived([(contentW * printScale) / 10, (contentH * printScale) / 10]);
  let tooTall = $derived(
    !!(textPtTarget && pdfWidthCm && pdfHeightCm && printSizeCm && printSizeCm[1] > pdfHeightCm + 0.5),
  );
  let fitNote = $derived(
    printSizeCm ? `${Math.round(printSizeCm[0])} × ${Math.round(printSizeCm[1])} cm` : "",
  );

  let solvedDaySpacing = $derived(
    [pdfWidthCm, pdfHeightCm, textPtTarget].filter(Boolean).length >= 2 ? pxPerDay : null,
  );

  function searchPxPerDay(measure, target, increasing) {
    let lo = 0.05, hi = 2000;
    for (let i = 0; i < 18; i++) {
      const mid = (lo + hi) / 2;
      pxPerDay = mid;
      layout(true);
      if (measure() > target === increasing) hi = mid; else lo = mid;
    }
    pxPerDay = (lo + hi) / 2;
    layout(true);
  }

  async function solvePrintLayout() {
    if (!builtItems.length) return;
    const w = pdfWidthCm, h = pdfHeightCm, pt = textPtTarget;
    const scale = pt ? (pt * MM_PER_PT) / settings.FS : null;
    if (scale && w) searchPxPerDay(() => contentW, (w * 10) / scale, true);
    else if (scale && h) searchPxPerDay(() => contentH, (h * 10) / scale, false);
    else if (w && h) searchPxPerDay(() => contentW / contentH, w / h, true);
    else {
      pxPerDay = settings.PX_PER_DAY;
      layout();
    }
    await tick();
  }

  const bounds = () => contentBounds(svgEl, dataSvgW, svgH);

  async function exportSVG() {
    exporting = true;
    await saveSVG(svgEl, bounds(), fileScale);
    exporting = false;
  }

  async function exportPNG() {
    exportingPng = true;
    await savePNG(svgEl, bounds());
    exportingPng = false;
  }

  async function exportPDF() {
    exportingPdf = true;
    try {
      clearTimeout(fitDebounceTimer);
      await solvePrintLayout();
      await savePDF(svgEl, bounds(), { mmPerPx: fileScale, branchPaths, labelSize: settings.MARKER_LABEL_FS });
    } finally {
      exportingPdf = false;
    }
  }
</script>

<div class="page">
  <div class="data-col">
    <LiveSearch bind:query={liveQuery} count={counts[LIVE_ID] ?? 0} />
    <div class="chart-wrap">
      {#if !$articles.length}
        <p class="loading">Loading…</p>
      {:else}
        <svg bind:this={svgEl}>
          <g class="zoom-group" transform={zoomTransform}>
            <TimelineGrid {ticks} baseline={baseline()} {dataSvgW} />
            <CategoryMarkers {branchPaths} />
            <TimelineItems
              {placed}
              baseline={baseline()}
              {textAlign}
              {translatedMap}
              {langMode}
              fade={placed.some((p) => p.highlightId) ? highlightFade : 1}
            />
          </g>
        </svg>
      {/if}
    </div>
  </div>

  <CatPanel
    bind:categories
    bind:langMode
    bind:pdfWidthCm
    bind:pdfHeightCm
    bind:showBerlin
    bind:showBrandenburg
    bind:textPtTarget
    bind:exportDivisor
    {textPt}
    {printSizeCm}
    {fitNote}
    {tooTall}
    {solvedDaySpacing}
    {counts}
    hasRows={placed.length > 0}
    {exporting}
    {exportingPng}
    {exportingPdf}
    onResetZoom={fitContent}
    onFitHeight={fitHeight}
    onPrintSize={showPrintSize}
    onExportSVG={exportSVG}
    onExportPNG={exportPNG}
    onExportPDF={exportPDF}
  />
</div>

<style>
  :global(body) {
    margin: 0;
    background: var(--white);
    overflow: hidden;
  }

  .page {
    display: flex;
    width: 100vw;
    height: 100vh;
    background: var(--white);
    overflow: hidden;
  }
  .data-col {
    flex: 1;
    overflow: hidden;
    min-width: 0;
    position: relative;
  }
  .chart-wrap {
    width: 100%;
    height: 100%;
    overflow: hidden;
  }

  svg {
    display: block;
    width: 100%;
    height: 100%;
  }

  :global(.item) { cursor: pointer; }
  :global(.item:hover) { opacity: 0.55 !important; }
  :global(.item-link) { cursor: pointer; }

  .loading {
    padding: 32px;
    color: var(--grey);
    font-size: 13px;
    font-family: var(--font-mono);
  }
</style>
