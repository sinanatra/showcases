<script>
  import { untrack } from "svelte";
  import { filters, articles, applyFilters } from "$lib/stores";
  import { lang, t } from "$lib/i18n";
  import { loadReportTranslations, englishText } from "$lib/utils/reportTranslations";

  let { textLang = null } = $props();

  const MAX_SUGGESTIONS = 12;

  let value = $state($filters.text ?? "");
  let translationsReady = $state(false);
  $effect(() => {
    if ($lang === "en") loadReportTranslations().then(() => (translationsReady = true));
  });
  let english = $derived($lang === "en" && translationsReady);
  let matchLang = $derived(textLang ?? (english ? "en" : ""));

  let scope = $derived([$filters.region, $filters.district, $filters.keyword, $filters.year].join("|"));

  let vocabulary = $derived.by(() => {
    scope;
    const list = $articles ?? [];
    const pool = untrack(() => applyFilters(list, { ...$filters, text: "" }));
    const counts = new Map();
    for (const a of pool) {
      const text = english ? englishText(a) : `${a.Title || ""} ${a.Text || ""}`.toLowerCase();
      for (const word of new Set(text.match(/\p{L}[\p{L}-]{3,}/gu) ?? [])) {
        counts.set(word, (counts.get(word) ?? 0) + 1);
      }
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  });

  let suggestions = $derived.by(() => {
    const q = value.trim().toLowerCase();
    if (q.length < 2) return [];
    const starts = [], contains = [];
    for (const entry of vocabulary) {
      if (entry[0] === q) continue;
      if (entry[0].startsWith(q)) starts.push(entry);
      else if (contains.length < MAX_SUGGESTIONS && entry[0].includes(q)) contains.push(entry);
      if (starts.length >= MAX_SUGGESTIONS) break;
    }
    return [...starts, ...contains].slice(0, MAX_SUGGESTIONS);
  });

  let open = $state(false);
  let up = $state(false);
  let room = $state(0);
  function placeList() {
    const r = inputEl?.getBoundingClientRect();
    if (!r) return;
    const below = window.innerHeight - r.bottom - 12;
    up = below < 110 && r.top > below;
    room = Math.max(80, up ? r.top - 12 : below);
  }
  let active = $state(-1);
  let inputEl = $state();
  $effect(() => {
    suggestions;
    active = -1;
  });
  function pick(word) {
    value = word;
    // the field itself too, or blurring sends what was typed as a change
    if (inputEl) inputEl.value = word;
    open = false;
    apply(word);
    inputEl?.blur();
  }
  function clear() {
    value = "";
    apply("");
    inputEl?.focus();
  }
  function onKey(e) {
    if (!open || !suggestions.length) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      active = (active + 1) % suggestions.length;
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      active = (active - 1 + suggestions.length) % suggestions.length;
    } else if (e.key === "Enter" && active >= 0) {
      e.preventDefault();
      pick(String(suggestions[active][0]));
    } else if (e.key === "Escape") open = false;
  }

  let timer;
  function apply(text) {
    clearTimeout(timer);
    filters.update((f) => ({ ...f, text, textLang: matchLang }));
  }
  function onInput(e) {
    value = e.target.value;
    open = true;
    placeList();
    clearTimeout(timer);
    timer = setTimeout(() => apply(value), 300);
  }
  $effect(() => {
    if (!$filters.text) untrack(() => { if (value.trim()) value = ""; });
  });
  $effect(() => {
    const target = matchLang;
    untrack(() => {
      if ($filters.text && $filters.textLang !== target) apply($filters.text);
    });
  });
</script>

<div class="search">
  <input
    bind:this={inputEl}
    type="text"
    inputmode="search"
    enterkeyhint="search"
    placeholder={$t("filters.searchPlaceholder")}
    {value}
    oninput={onInput}
    onkeydown={onKey}
    onfocus={() => {
      open = true;
      placeList();
    }}
    onblur={() => (open = false)}
    onchange={(e) => { value = e.currentTarget.value; apply(value); }}
    aria-label={$t("filters.search")}
    role="combobox"
    aria-controls="search-words"
    aria-autocomplete="list"
    aria-expanded={open && suggestions.length > 0}
    autocomplete="off"
    autocorrect="off"
    autocapitalize="off"
    spellcheck="false"
  />
  {#if value}

    <button class="clear" type="button" aria-label="×" onpointerdown={(e) => { e.preventDefault(); clear(); }}>×</button>
  {/if}
  {#if open && suggestions.length}
    <ul class="suggestions" class:up id="search-words" role="listbox" style="max-height: min(18em, {room}px);">
      {#each suggestions as [word, count], i (word)}
        <li
          role="option"
          aria-selected={i === active}
          class:active={i === active}
          onpointerdown={(e) => { e.preventDefault(); pick(String(word)); }}
          onpointerenter={() => (active = i)}
        >
          <span class="word">{word}</span>
          <span class="count">{count}</span>
        </li>
      {/each}
    </ul>
  {/if}
</div>

<style>
  .search {
    position: relative;
    display: block;
    font-family: inherit;
  }
  input {
    box-sizing: border-box;
    width: 100%;
    font: inherit;
    background: var(--black);
    color: var(--white);
    border: 1px solid var(--white);
    border-radius: 0;
    padding: 2px 2.2em 2px 4px;
    outline: none;
    -webkit-appearance: none;
    appearance: none;
  }
  input::placeholder {
    color: var(--grey);
  }
  .clear {
    position: absolute;
    right: 0;
    top: 0;
    bottom: 0;
    width: 2em;
    border: none;
    border-left: 1px solid var(--white);
    background: transparent;
    color: var(--white);
    font: inherit;
    font-size: 1.35em;
    line-height: 1;
    cursor: pointer;
    padding: 0;
  }
  .suggestions {
    position: absolute;
    left: 0;
    right: 0;
    top: 100%;
    z-index: 2000;
    margin: -1px 0 0;
    padding: 0;
    list-style: none;
    background: var(--black);
    border: 1px solid var(--white);
    max-height: 18em;
    overflow-y: auto;
    overscroll-behavior: contain;
    font-family: inherit;
  }
  .suggestions.up {
    top: auto;
    bottom: 100%;
    margin: 0 0 -1px;
  }
  .suggestions li {
    display: flex;
    justify-content: space-between;
    gap: 1em;
    padding: 0.35em 4px;
    cursor: pointer;
    color: var(--white);
  }
  .suggestions li.active {
    background: var(--white);
    color: var(--black);
  }
  .word {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .count {
    flex: none;
    opacity: 0.55;
    font-variant-numeric: tabular-nums;
  }
</style>
