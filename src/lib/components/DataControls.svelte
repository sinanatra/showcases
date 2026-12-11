<script>
  import {
    filters,
    createFilterState,
    articles,
    availableKeywordsLabeled,
    recent,
    filteredData,
    parseDateLoose,
  } from "$lib/stores";
  import Query from "$lib/components/Query.svelte";
  import { t, lang } from "$lib/i18n";

  let { floating = true, toggleOnly = false, part = "all", autoCycle = true, stable = false } = $props();
  let showSummary = $derived(!toggleOnly && part !== "filters");
  let showFilters = $derived(part !== "summary");

  let lastActivity = $state(Date.now());
  let cycling = $state(false);
  let cycles = $state(0);
  let hasCycledSinceIdle = $state(false);

  const idle_delay = 10000;
  const check_ms = 5000;
  const max_cycles = 2;

  function markActivity() {
    lastActivity = Date.now();
    cycling = false;
    cycles = 0;
    hasCycledSinceIdle = false;
  }

  function setShowOnlyLatest(val) {
    markActivity();
    if (val && stable) {
      filters.update((f) => ({ ...f, showOnlyLatest: true }));
    } else if (val) {
      filters.set(createFilterState({ showOnlyLatest: true }));
    } else {
      filters.update((f) => ({ ...f, showOnlyLatest: false }));
    }
  }

  $effect(() => {
    if (toggleOnly || part === "summary" || !autoCycle) return;
    const activityEvents = [
      "mousemove",
      "mousedown",
      "click",
      "keydown",
      "wheel",
      "touchstart",
      "pointermove",
    ];
    activityEvents.forEach((ev) =>
      window.addEventListener(ev, markActivity, { passive: true })
    );

    let index = 0;
    const tick = setInterval(() => {
      const idleFor = Date.now() - lastActivity;

      if (
        !cycling &&
        !hasCycledSinceIdle &&
        idleFor >= idle_delay &&
        $availableKeywordsLabeled.length > 0
      ) {
        cycling = true;
        cycles = 0;
      }

      if (cycling && $availableKeywordsLabeled.length > 0) {
        index = (index + 1) % $availableKeywordsLabeled.length;
        filters.update((f) => ({
          ...f,
          keyword: $availableKeywordsLabeled[index].value,
        }));
        cycles++;
        if (cycles >= max_cycles) {
          cycling = false;
          hasCycledSinceIdle = true;
        }
      }
    }, check_ms);

    return () => {
      clearInterval(tick);
      activityEvents.forEach((ev) =>
        window.removeEventListener(ev, markActivity)
      );
    };
  });

  function fmtNum(n) {
    const locale = $lang === "de" ? "de-DE" : "en-GB";
    return new Intl.NumberFormat(locale).format(n);
  }

  function fmtDate(d) {
    if (!d) return "";
    const locale = $lang === "de" ? "de-DE" : "en-GB";
    return new Intl.DateTimeFormat(locale, {
      year: "numeric",
      month: "long",
      day: "numeric",
    }).format(d);
  }

  function spanFor(list) {
    if (!Array.isArray(list) || !list.length) return null;
    let start = null,
      end = null;
    for (const a of list) {
      const d = parseDateLoose(a?.ExtractedDate || a?.Date);
      if (!d || isNaN(+d)) continue;
      if (!start || d < start) start = d;
      if (!end || d > end) end = d;
    }
    return start && end ? { start, end } : null;
  }

  function sameDay(a, b) {
    if (!a || !b) return false;
    return (
      a.getFullYear() === b.getFullYear() &&
      a.getMonth() === b.getMonth() &&
      a.getDate() === b.getDate()
    );
  }

  function fmtRange(range, toKey = "summary_l1_to") {
    if (!range) return "";
    const { start, end } = range;
    if (!end || sameDay(start, end)) return `${fmtDate(start)}`;
    return `${fmtDate(start)} ${$t(toKey)} ${fmtDate(end)}`;
  }

  let totalFiltered = $derived($filteredData.length);
  let totalRecent = $derived($recent.length);
  let totalAll = $derived($articles.length);

  let spanFiltered = $derived(spanFor($filteredData));
  let spanTotal = $derived(spanFor($articles));
</script>

<div class="controls" class:floating class:toggle-only={toggleOnly || part !== "all"}>
  {#if showSummary}
  <div>
    <h2>
      <span class="line-bg">
        {#if totalFiltered}
          {fmtNum(totalFiltered)}
          {$t("summary_l1_mid")}
          {fmtRange(spanFiltered, "summary_l1_to")}.
        {:else}
          {fmtNum(0)}
          {$t("summary_l1_mid").replace(/\s+(from|von)$/, "")}.
        {/if}
      </span>
    </h2>
    <div>
      <p>
        <span class="line-bg">
          {$t("summary_l2_prefix")}
          {fmtNum(totalRecent)}
          {$t("summary_l2_incidents")}
          {$t("summary_l2_within")}
          {fmtNum(totalAll)}
          {$t("summary_l2_cases")}
          {$t("summary_l2_span_open")}
          {fmtRange(spanTotal, "summary_l2_to")}{$t("summary_l2_span_close")}.
        </span>
      </p>
    </div>
    {#if showFilters}<br />{/if}
  </div>
  {#if showFilters}<br />{/if}
  {/if}
  {#if showFilters}
  <div>
    {#if !toggleOnly}
      <p>
        <span>
          {$t("controls_filter")}
        </span>
      </p>
      <Query labels={false} {stable} />
    {/if}

    <label class="inline-checkbox">
      <input
        type="checkbox"
        checked={$filters.showOnlyLatest}
        on:change={(e) => setShowOnlyLatest(e.target.checked)}
      />
      {$t("controls_onlyLatest")}
    </label>
  </div>
  {/if}
</div>

<style>
  .controls {
    --query-bg: black;
    --query-fg: white;
    --query-direction: column;
    font-family: Arial, Helvetica, sans-serif;
    text-align: left;
    color: white;
    padding: 5px 10px;
    font-size: 0.9rem;
    line-height: 1rem;
    display: grid;
    grid-template-columns: 3fr 1fr;
    column-gap: 5px;
    row-gap: 5px;
    align-items: center;
    border-radius: 10px;
    position: relative;
    box-sizing: border-box;
    width: 100%;
    max-width: 1400px;
    z-index: 1;
    background: transparent;
  }

  .controls span {
    padding: 2px 4px;
    background-color: black;
  }

  .controls.toggle-only {
    display: block;
  }

  .controls.floating {
    position: absolute;
    z-index: 1000;
    margin-top: 10px;
  }

  h2,
  p {
    margin: 0;
    margin-bottom: 0.2ch;
  }

  h2 {
    font-weight: 400;
    font-size: 1.6em;
    line-height: 1.2em;
  }

  p {
    font-size: 1.2em;
    line-height: 1.2em;
  }

  a {
    color: var(--color-2);
  }

  label {
    font-family: Arial, Helvetica, sans-serif;
  }

  select,
  input {
    background-color: black;
    color: white;
    padding: 2px;
    border: 1px solid;
  }

  .inline-checkbox {
    background-color: black;
    color: white;
    padding: 2px;
    border: 1px solid;
  }

  .inline-checkbox {
    display: inline-flex;
    align-items: center;
    font-weight: 400;
    cursor: pointer;
    user-select: none;
  }

  .inline-checkbox input[type="checkbox"] {
    accent-color: var(--color-1);

    vertical-align: middle;
  }

  @media (max-width: 800px) {
    .controls {
      grid-template-columns: 1fr;
      font-size: 1rem;
    }
  }
</style>
