<script>
  // The controller (iPad): the whole timeline with the projection's lens, and
  // the filters of /latest. ?idle=600: seconds without a touch before it resets.
  import { onMount, tick } from "svelte";
  import { get } from "svelte/store";
  import DataControls from "$lib/components/DataControls.svelte";
  import { filters, filteredData, createFilterState, recentLimit } from "$lib/stores";
  import { lang, setLang, availableLangs } from "$lib/i18n";
  import { createLink } from "$lib/exhibit/link";
  import { initialState, isNewer, next, defaultData, isDefault, param, keepAwake } from "$lib/exhibit/state";
  import { loadExhibitData } from "$lib/exhibit/data";
  import { timelines, choice, choiceTest, showSearch } from "$lib/exhibit/timeline";

  const IDLE_MS = param("idle", 600) * 1000;
  recentLimit.set(Infinity);

  let mapEl = $state();
  let mapBox = $state();
  let mapReady = $state(false);
  let layouts = null;
  /** @type {any} */
  let built = null;
  let switching = null;
  let mapView = { x: 0, y: 0, k: 1 };
  let yearMarks = $state.raw(/** @type {{year:number,x:number}[]} */ ([]));
  let yearsTop = $state(0);
  let lens = $state.raw(/** @type {{x:number,y:number,w:number,h:number}|null} */ (null));
  let lensPx = $derived(
    lens && mapReady
      ? {
          x: mapView.x + (lens.x - lens.w / 2) * mapView.k,
          y: mapView.y + (lens.y - lens.h / 2) * mapView.k,
          w: Math.max(6, lens.w * mapView.k),
          h: Math.max(4, lens.h * mapView.k),
        }
      : null,
  );
  let dragging = $state(false);
  let lastDrag = 0;
  let chosenSig = null;

  function placeMap() {
    if (!built || !mapEl) return;
    const cw = mapEl.clientWidth,
      ch = mapEl.clientHeight;
    const pad = 12,
      below = 44;
    const k = Math.min((cw - pad * 2) / built.chart.W, (ch - pad * 2 - below) / built.chart.H);
    mapView = { x: (cw - built.chart.W * k) / 2, y: (ch - below - built.chart.H * k) / 2, k };
    built.renderer.draw(mapView);
    yearsTop = mapView.y + built.chart.H * k;
    let last = -Infinity;
    yearMarks = built.look.years
      .map((y) => ({ year: y.year, x: mapView.x + y.x * k }))
      .filter((y) => y.x >= 0 && y.x < cw - 30 && y.x - last > 48 && (last = y.x));
    lens = lens ? { ...lens } : null;
  }

  async function useLang(l) {
    if (!layouts || switching === l) return;
    switching = l;
    const b = await layouts.of(l);
    if (switching !== l || !b) return;
    switching = null;
    built = b;
    chosenSig = null;
    lightChosen();
    mapReady = true;
    placeMap();
  }
  $effect(() => {
    const l = $lang === "en" ? "en" : "de";
    if (built && l !== built.lang) useLang(l);
  });

  // found: white; the rest, names too, faint
  function lightChosen() {
    if (!built) return;
    const c = choice(built);
    if (c.sig === chosenSig) return;
    chosenSig = c.sig;
    showSearch(built.renderer, c.search, c.filtered, built.lang, translations);
    built.renderer.light(choiceTest(c.filtered, c.keyword), "#ffffff", 0.1, { names: true });
  }

  function onView(msg) {
    if (!built) return;
    if (dragging || performance.now() - lastDrag < 1500) {
      if (lens) lens = { ...lens, w: msg.w, h: msg.h };
      return;
    }
    lens = { x: msg.x, y: msg.y, w: msg.w, h: msg.h };
  }

  let sendFrame = 0;
  function moveLens(e) {
    if (!built) return;
    const r = mapEl.getBoundingClientRect();
    const x = (e.clientX - r.left - mapView.x) / mapView.k;
    const y = (e.clientY - r.top - mapView.y) / mapView.k;
    const lw = lens?.w ?? built.chart.W / 20,
      lh = lens?.h ?? built.fullH / 20;
    const cx = Math.max(lw / 2, Math.min(built.chart.W - lw / 2, x)),
      cy = lh * 2 < built.fullH ? Math.max(lh / 2, Math.min(built.fullH - lh / 2, y)) : built.fullH / 2;
    lens = { x: cx, y: cy, w: lw, h: lh };
    lastDrag = performance.now();
    if (!sendFrame)
      sendFrame = requestAnimationFrame(() => {
        sendFrame = 0;
        if (lens) link?.send("lens", { x: lens.x, y: lens.y });
      });
  }
  function down(e) {
    dragging = true;
    mapBox.setPointerCapture?.(e.pointerId);
    moveLens(e);
  }
  const move = (e) => dragging && moveLens(e);
  const up = () => (dragging = false);

  let ready = $state(false);
  /** @type {Record<string, string>} */
  let translations = {};
  let current = $state.raw(initialState());
  let link;
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  function apply(state) {
    current = state;
    if ($lang !== state.data.lang) lang.set(state.data.lang === "en" ? "en" : "de");
    if (!same($filters, state.data.filters)) filters.set(createFilterState(state.data.filters));
  }
  function send(state) {
    current = state;
    link?.send("state", { state });
  }

  $effect(() => {
    const f = $filters;
    const l = $lang;
    if (!ready) return;
    if (!same(f, current.data.filters) || l !== current.data.lang) send(next(current, { filters: { ...f }, lang: l }, link?.sid || ""));
  });

  onMount(() => {
    link = createLink("control", (msg) => {
      if ((msg.type === "status" || msg.type === "state") && isNewer(msg.state, current)) apply(msg.state);
      else if (msg.type === "hello") link.send("state", { state: current });
      else if (msg.type === "view") onView(msg);
    });

    loadExhibitData().then(async (t) => {
      translations = t;
      apply(current);
      ready = true;
      await document.fonts?.ready;
      await tick();
      layouts = timelines(() => mapEl, translations);
      const l = $lang === "en" ? "en" : "de";
      await useLang(l);
      layouts.prefetch(l);
    });
    let lightTimer;
    const unsubData = filteredData.subscribe(() => {
      clearTimeout(lightTimer);
      lightTimer = setTimeout(lightChosen, 400);
    });
    let resizeTimer;
    const onResize = () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(placeMap, 200);
    };
    window.addEventListener("resize", onResize);

    const beat = setInterval(() => current.rev > 0 && link.send("state", { state: current }), 2000);

    let lastTouch = Date.now();
    let toldAt = 0;
    const touched = () => {
      lastTouch = Date.now();
      if (lastTouch - toldAt > 1000) {
        toldAt = lastTouch;
        link?.send("touch");
      }
    };
    const events = ["pointerdown", "keydown", "input"];
    events.forEach((ev) => window.addEventListener(ev, touched, { passive: true, capture: true }));
    const idle = setInterval(() => {
      if (Date.now() - lastTouch <= IDLE_MS) return;
      lastTouch = Date.now();
      if (isDefault(current.data)) return;
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      const state = next(current, defaultData(), link?.sid || "");
      apply(state);
      send(state);
    }, 1000);
    const release = keepAwake();

    return () => {
      link.close();
      unsubData();
      clearTimeout(lightTimer);
      window.removeEventListener("resize", onResize);
      cancelAnimationFrame(sendFrame);
      clearInterval(beat);
      clearInterval(idle);
      events.forEach((ev) => window.removeEventListener(ev, touched, { capture: true }));
      release();
    };
  });
</script>

<svelte:head>
  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover" />
</svelte:head>

<div class="control">
  <div
      class="map"
      bind:this={mapBox}
      onpointerdown={down}
      onpointermove={move}
      onpointerup={up}
      onpointercancel={up}
      role="application"
      aria-label="Zeitleiste"
    >
      <canvas bind:this={mapEl}></canvas>
      {#if mapReady}
        <div class="years" style="top: {yearsTop}px;">
          {#each yearMarks as y (y.year)}
            <span style="left: {y.x}px;">{y.year}</span>
          {/each}
        </div>
      {/if}
      {#if lensPx}
        <div
          class="lens"
          style="left: {lensPx.x}px; top: {lensPx.y}px; width: {lensPx.w}px; height: {lensPx.h}px;"
        ></div>
      {/if}
  </div>
  {#if ready}
    <div class="filters">
      <DataControls part="filters" floating={false} autoCycle={false} stable />
    </div>
  {/if}
  <div class="lang-switch">
    {#each availableLangs as l}
      <button class:active={$lang === l} onclick={() => setLang(l)}>{l.toUpperCase()}</button>
    {/each}
  </div>
</div>

<style>
  :global(html),
  :global(body) {
    background: #000;
    overflow: hidden;
    overscroll-behavior: none;
  }
  .control {
    height: 100vh;
    display: flex;
    flex-direction: column;
    font-size: 1.2em;
    -webkit-user-select: none;
    user-select: none;
    -webkit-touch-callout: none;
    -webkit-tap-highlight-color: transparent;
    touch-action: manipulation;
  }
  .control :global(.controls) {
    width: auto;
  }
  .control :global(.controls .inline-checkbox) {
    margin-top: 0.8rem;
  }
  .control :global(.controls),
  .control :global(.controls label),
  .control :global(.controls select),
  .control :global(.controls input),
  .control :global(.controls option),
  .control :global(.controls button),
  .control :global(.controls li),
  .control :global(.controls span) {
    font-family: var(--font-mono);
  }
  .control :global(.controls select),
  .control :global(.controls select.chosen),
  .control :global(.controls input:not([type="checkbox"])),
  .control :global(.controls .inline-checkbox) {
    background-color: #000;
    color: rgba(255, 255, 255, 0.75);
    border: 1px solid rgba(255, 255, 255, 0.3);
  }
  .control :global(.controls select.chosen),
  .control :global(.controls input:not([type="checkbox"]):not(:placeholder-shown)) {
    color: #fff;
    border-color: rgba(255, 255, 255, 0.6);
  }
  .control :global(.controls .clear) {
    border-left-color: rgba(255, 255, 255, 0.3);
  }
  .control :global(.controls .suggestions) {
    border-color: rgba(255, 255, 255, 0.3);
  }
  .control :global(.controls .suggestions li.active) {
    background: rgba(255, 255, 255, 0.15);
    color: #fff;
  }
  .control :global(.controls input[type="checkbox"]) {
    accent-color: #555;
  }

  .map {
    position: relative;
    flex: 0 0 55%;
    touch-action: none;
    overflow: hidden;
    background: #000;
  }
  .map canvas {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    display: block;
  }
  .years {
    position: absolute;
    left: 0;
    right: 0;
    height: 2.4rem;
    background: #000;
    pointer-events: none;
  }
  .years span {
    position: absolute;
    top: 0;
    padding: 0.35rem 0 0 0.3rem;
    border-left: 1px solid rgba(255, 255, 255, 0.3);
    color: #fff;
    font-family: var(--font-mono);
    font-size: 1.15rem;
    line-height: 1;
    height: 1.2rem;
    box-sizing: content-box;
  }
  .lens {
    position: absolute;
    box-sizing: border-box;
    border: 2px solid #fff;
    box-shadow: 0 0 0 1px #000;
    pointer-events: none;
  }
  .filters {
    flex: 1 1 auto;
    overflow: visible;
    display: grid;
    place-items: start center;
    padding: 2.5rem 0 3rem;
  }
  .lang-switch {
    position: fixed;
    bottom: 1.5rem;
    right: 1.5rem;
    display: flex;
    border: 1px solid #fff;
  }
  .lang-switch button {
    background: #000;
    color: #fff;
    font-family: var(--font-mono);
    font-size: 1.6rem;
    padding: 0.45em 0.8em;
    cursor: pointer;
    border: none;
  }
  .lang-switch button.active {
    color: #000;
    background: #fff;
  }
</style>
