<script>
  // Billboard lines from static/exhibit/screensaver.md; "[drawing]" grows the
  // fungal drawing, "[latest]" shows the newest reports (date, title).
  import { onMount } from "svelte";
  import DataViz from "$lib/components/DataViz.svelte";

  /** @type {{ lines: string[], settings: Record<string, number>, latest?: (n: number) => {date: string, title: string}[], w: number, h: number, density: number, busy?: boolean }} */
  let { lines = [], settings, latest, w, h, density, busy = $bindable(false) } = $props();

  const SIZE = $derived(settings.size || 110);
  const fits = $derived(Math.floor((w * 0.86) / (SIZE * 0.615)) * (Math.floor((h * 0.84) / (SIZE * 1.08)) - 1));
  const lineMs = () => (settings.seconds || 8) * 1000;

  /** @type {any} */
  let shown = $state.raw(null);
  /** @type {{date: string, title: string}[]} */
  let queue = [];
  let at = 0;
  let hold = 20000;
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer;

  function show(next, ms) {
    busy = !!next?.drawing;
    shown = next && { ...next, key: Math.random() };
    if (next) timer = setTimeout(advance, ms);
  }

  function advance() {
    clearTimeout(timer);
    const report = queue.shift();
    if (report) {
      const title = report.title.length > fits ? report.title.slice(0, report.title.lastIndexOf(" ", fits - 1)) + "…" : report.title;
      return show({ date: report.date, text: title }, lineMs());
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
    return () => clearTimeout(timer);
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
            {density}
            onGrown={grown}
          />
        </div>
      {:else}
        <div class="words" style="font-size: {SIZE}px;">
          <p>
            {#if shown.date}{shown.date}<br />{/if}{shown.text}
          </p>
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
    line-height: 1.08;
    text-transform: uppercase;
  }
</style>
