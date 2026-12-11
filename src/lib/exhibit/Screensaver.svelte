<script>
  // Billboard lines from static/exhibit/screensaver.md; "[drawing]" grows the
  // fungal drawing, "[latest]" types in the newest reports (date, district, incident).
  import { onMount } from "svelte";
  import DataViz from "$lib/components/DataViz.svelte";

  /** @type {{ lines: string[], settings: Record<string, number>, latest?: (n: number) => {date: string, place: string, text: string}[], w: number, h: number, density: number, busy?: boolean }} */
  let { lines = [], settings, latest, w, h, density, busy = $bindable(false) } = $props();

  const SIZE = $derived(settings.size || 110);
  const lineMs = () => (settings.seconds || 8) * 1000;
  // a report: letters of REPORT px typed in at TYPE per second, cut at a word if too long,
  // with "…" when the sentence goes on
  const REPORT = 70;
  const TYPE = 28;
  const fits = (s) => Math.floor((w * 0.9) / (s * 0.615)) * (Math.floor((h * 0.9) / (s * 0.8)) - 1) * 0.88;
  const cut = (text, n) => {
    const t = text.replace(/^…\s*/, "").replace(/\s*…$/, "");
    if (t.length < n && !text.endsWith("…")) return t;
    const end = t.length < n ? t.length : t.lastIndexOf(" ", n - 1);
    return t.slice(0, end).replace(/[,;:]+$/, "") + "…";
  };

  /** @type {any} */
  let shown = $state.raw(null);
  /** @type {{date: string, place: string, text: string}[]} */
  let queue = [];
  let at = 0;
  let hold = 20000;
  let typed = $state(0);
  /** @type {ReturnType<typeof setInterval> | undefined} */
  let typing;
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer;

  function show(next, ms) {
    busy = !!next?.drawing;
    shown = next && { ...next, key: Math.random() };
    clearInterval(typing);
    typed = 0;
    if (next?.report) typing = setInterval(() => (typed < next.text.length ? typed++ : clearInterval(typing)), 1000 / TYPE);
    if (next) timer = setTimeout(advance, ms);
  }

  function advance() {
    clearTimeout(timer);
    const report = queue.shift();
    if (report) {
      const text = cut(report.text, Math.floor(fits(REPORT)));
      return show(
        { report: true, date: [report.date, report.place].filter(Boolean).join("  "), text },
        Math.max(lineMs(), (text.length / TYPE) * 1000 + 5000),
      );
    }
    for (let tries = 0; tries < lines.length; tries++) {
      const line = lines[at++ % lines.length];
      const drawing = line.match(/^\[drawing\s*(\d+)?\]$/i);
      if (drawing) {
        hold = (Number(drawing[1]) || settings.drawing || 20) * 1000;
        return show({ drawing: true }, 240000 + hold);
      }
      const newest = line.match(/^\[latest\s*(\d+)?\]$/i);
      if (newest) {
        queue = latest?.(Number(newest[1]) || settings.latest || 5) ?? [];
        if (queue.length) return advance();
        continue;
      }
      return show({ text: line }, lineMs());
    }
    show(null, 0);
  }

  function grown() {
    clearTimeout(timer);
    timer = setTimeout(advance, hold);
  }

  onMount(() => {
    advance();
    return () => {
      clearTimeout(timer);
      clearInterval(typing);
    };
  });
</script>

<div class="saver">
  {#if shown}
    {#key shown.key}
      {#if shown.drawing}
        <div class="drawing">
          <DataViz
            interactive={false}
            disableScrollZoom={true}
            noZoom={true}
            growthMode="fungal"
            growthModeFixed={true}
            size={{ w, h }}
            density={Math.min(density, 1)}
            limit={settings.reports || 300}
            onGrown={grown}
          />
        </div>
      {:else if shown.report}
        <div class="words report" style="font-size: {REPORT}px;">
          <p>
            {#if shown.date}<span class="when">{shown.date}</span><br />{/if}{shown.text.slice(0, typed)}<span class="rest">{shown.text.slice(typed)}</span>
          </p>
        </div>
      {:else}
        <div class="words" style="font-size: {SIZE}px;">
          <p>{shown.text}</p>
        </div>
      {/if}
    {/key}
  {/if}
</div>

<style>
  .saver {
    position: absolute;
    inset: 0;
    background: #000;
    overflow: hidden;
  }
  .drawing {
    position: absolute;
    inset: 0;
  }
  .drawing :global(.viz-container) {
    position: absolute;
    inset: 0;
  }
  .drawing :global(.viz-container canvas) {
    width: 100% !important;
    height: 100% !important;
    cursor: none !important;
  }
  .words {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0 7%;
    text-align: center;
    color: #fff;
    font-family: "Pitch Sans", Courier, monospace;
    pointer-events: none;
  }
  .words p {
    margin: 0;
    font-size: 1em;
    line-height: 0.85;
    text-transform: uppercase;
  }
  .report {
    padding: 0 5%;
  }
  .report p {
    text-align: left;
    line-height: 0.8;
  }
  .when {
    display: inline-block;
    margin-bottom: 0.4em;
    font-size: 0.45em;
    white-space: pre;
  }
  .rest {
    visibility: hidden;
  }
</style>
