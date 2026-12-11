import { splitSentences } from "./sentences.js";

/** @type {Promise<Record<string,string>>|null} */
let loading = null;

/** @returns {Promise<Record<string,string>>} */
export function loadReportTranslations() {
  loading ??= (async () => {
    const years = await (await fetch("/translations/index.json")).json();
    const parts = await Promise.all(
      years.map((/** @type {string} */ y) =>
        fetch(`/translations/${y}.json`).then((r) => (r.ok ? r.json() : {}), () => ({})),
      ),
    );
    loaded = Object.assign({}, ...parts);
    return loaded;
  })().catch(() => ({}));
  return loading;
}

/** @type {Record<string,string>|null} */
let loaded = null;
const englishCache = new WeakMap();

export function englishText(/** @type {any} */ a) {
  if (!loaded || !a) return "";
  let text = englishCache.get(a);
  if (text === undefined) {
    text = `${loaded[(a.Title || "").trim()] ?? ""} ${translateText(a.Text || "", loaded)}`.toLowerCase();
    englishCache.set(a, text);
  }
  return text;
}

export function translateText(/** @type {string} */ text, /** @type {Record<string,string>} */ map) {
  return splitSentences(text)
    .map((s) => map[s] ?? s)
    .join(" ");
}

