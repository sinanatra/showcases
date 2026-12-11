import { readable, writable, derived } from "svelte/store";
import { lang } from "$lib/i18n";
import { browser } from "$app/environment";
import { parseDateLoose } from "$lib/utils/parseDate";
import { detectRegion } from "$lib/utils/detectRegion";
import {
  keywordsGroup,
  KEYWORD_LABELS,
  getKeywordVariants,
  augmentKeywordMatch,
} from "$lib/constants/categories";
import { genderMap, GENDER_LABELS } from "$lib/constants/genders";
import { TIME_LABELS } from "$lib/constants/times";
import { normalizeDistrict } from "$lib/constants/districts";
import { englishText } from "$lib/utils/reportTranslations";

export {
  parseDateLoose,
  keywordsGroup,
  getKeywordVariants,
  augmentKeywordMatch,
  genderMap,
  GENDER_LABELS,
  TIME_LABELS,
};

export const articles = writable([]);

const filterDefaults = {
  region: "",
  district: "",
  keyword: "",
  year: "",
  text: "",
  textLang: "",
  showOnlyLatest: false,
};

export function createFilterState(overrides = {}) {
  return { ...filterDefaults, ...overrides };
}

export const filters = writable(createFilterState());

const byNewest = (a, b) => {
  const da = parseDateLoose(a.ExtractedDate || a.Date);
  const db = parseDateLoose(b.ExtractedDate || b.Date);
  if (da && db) return db - da;
  if (db) return 1;
  if (da) return -1;
  return 0;
};

const newest = (list, n) => [...(Array.isArray(list) ? list : [])].sort(byNewest).slice(0, n);

function splitOutsideQuotes(str, sepRegex) {
  const parts = [];
  let buf = "";
  let inQuotes = false;
  for (const ch of str) {
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (!inQuotes && sepRegex.test(ch)) {
      if (buf.trim()) parts.push(buf.trim());
      buf = "";
    } else {
      buf += ch;
    }
  }
  if (buf.trim()) parts.push(buf.trim());
  return parts;
}

function buildTextPredicate(query, textLang = "") {
  const orGroups = splitOutsideQuotes(String(query || "").trim(), /,/)
    .map((group) => splitOutsideQuotes(group, /\+/).map((term) => term.toLowerCase()))
    .filter((group) => group.length > 0);
  if (!orGroups.length) return () => true;

  return (item) => {
    const german = String(item?.Text || "").toLowerCase();
    const hay = textLang === "en"
      ? englishText(item)
      : textLang === "both"
        ? `${String(item?.Title || "").toLowerCase()} ${german} ${englishText(item)}`
        : german;
    return orGroups.some((andTerms) => andTerms.every((term) => hay.includes(term)));
  };
}

const yearOf = (a) => String(parseDateLoose(a.Date)?.getFullYear() ?? "");

export function applyFilters(list, f) {
  const { region, district, keyword, year, text, textLang, showOnlyLatest } = { ...filterDefaults, ...f };
  let out = Array.isArray(list) ? list : [];

  if (region) out = out.filter((a) => detectRegion(a) === region);

  if (district) {
    out = out.filter((a) => normalizeDistrict(a.ExtractedDistrict, detectRegion(a)) === district);
  }

  if (keyword) {
    const variants = getKeywordVariants(keyword).map((s) => String(s).toLowerCase());
    out = out.filter(
      (a) =>
        Array.isArray(a.KeywordMatch) &&
        a.KeywordMatch.some((k) => variants.includes(String(k).toLowerCase()))
    );
  }

  if (year) out = out.filter((a) => yearOf(a) === year);

  if (text?.trim().length >= 3) out = out.filter(buildTextPredicate(text, textLang));

  return showOnlyLatest ? newest(out, 1) : out;
}

export const filtered = derived([articles, filters], ([$articles, $filters]) =>
  applyFilters($articles, $filters)
);

export const isMobile = readable(false, (set) => {
  if (!browser) return;
  set(/Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent));
});

export const recentLimit = writable(450);

export const recent = derived([articles, recentLimit], ([$articles, $limit]) => newest($articles, $limit));

export const filteredData = derived(
  [articles, filters, recentLimit],
  ([$articles, $filters, $limit]) => newest(applyFilters($articles, $filters), $limit)
);

export const record = writable(false);

export const availableRegions = derived(articles, ($articles) =>
  Array.from(new Set(($articles ?? []).map(detectRegion).filter(Boolean))).sort()
);

export const availableYears = derived([articles, filters], ([$articles, $filters]) =>
  Array.from(new Set(applyFilters($articles, { ...$filters, year: "" }).map(yearOf).filter(Boolean)))
    .sort()
    .reverse()
);

export const availableDistricts = derived([articles, filters], ([$articles, $filters]) => {
  const set = new Set();
  for (const a of applyFilters($articles, { ...$filters, district: "" })) {
    const d = normalizeDistrict(a.ExtractedDistrict, detectRegion(a));
    if (d) set.add(d);
  }
  return Array.from(set).sort();
});

export const allKeywordsLabeled = derived([articles, lang], ([$articles, $lang]) => {
  const present = new Set(
    $articles
      .flatMap((a) => (Array.isArray(a.KeywordMatch) ? a.KeywordMatch : []))
      .map((k) => keywordsGroup[String(k).toLowerCase()] || String(k))
      .filter(Boolean)
  );
  return [...present]
    .sort((a, b) => a.localeCompare(b, "de"))
    .map((canon) => ({ value: canon, label: KEYWORD_LABELS[canon]?.[$lang] ?? canon }));
});

export const availableKeywordsLabeled = derived(
  [articles, filters, lang],
  ([$articles, $filters, $lang]) => {
    const present = new Set(
      applyFilters($articles, { ...$filters, keyword: "" })
        .flatMap((a) => (Array.isArray(a.KeywordMatch) ? a.KeywordMatch : []))
        .map((k) => keywordsGroup[String(k).toLowerCase()] || String(k))
        .filter(Boolean)
    );
    return [...present]
      .sort((a, b) => a.localeCompare(b, "de"))
      .map((canon) => ({ value: canon, label: KEYWORD_LABELS[canon]?.[$lang] ?? canon }));
  }
);
