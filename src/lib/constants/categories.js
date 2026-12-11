import data from "../../../categories.json" with { type: "json" };
import { escapeRe } from "../utils/textUtils.js";

const datasetCategories = data.categories;

export const GRADIENT_END_AT = data.gradientEndAt ?? 50;

export const CATEGORIES = [
  ...datasetCategories.map((c) => ({
    ...c,
    keyword: c.id,
    type: c.highlight ? "text" : "canonical",
  })),
  ...data.commentary.map((c) => ({
    color: "#ffe600",
    colorEnd: "#ffffff",
    ...c,
    type: "text",
    query: (c.terms ?? []).join(","),
  })),
];

export const keywordsGroup = Object.fromEntries(
  datasetCategories.flatMap((c) =>
    [...c.terms, c.id].map((k) => [k.toLowerCase(), c.id]),
  ),
);

export const KEYWORD_LABELS = Object.fromEntries(
  datasetCategories.map((c) => [c.id, { en: c.label, de: c.labelDe ?? c.label }]),
);

export function getKeywordVariants(canon, english = false) {
  if (!canon) return [];
  const variants = Object.entries(keywordsGroup)
    .filter(([, mapped]) => mapped === canon)
    .map(([variant]) => variant);
  const translated = english
    ? (datasetCategories.find((c) => c.id === canon)?.termsEn ?? [])
    : [];
  return Array.from(new Set([...variants, canon, ...translated]));
}

const NOT_IN_WORD_BEFORE = "(?<![\\p{L}\\p{N}_])";

function stemRegex(/** @type {string[]} */ stems) {
  if (!stems?.length) return null;
  return new RegExp(
    `${NOT_IN_WORD_BEFORE}(?:${stems.map((s) => escapeRe(s.toLowerCase())).join("|")})`,
    "u",
  );
}

const AUGMENT_RULES = datasetCategories.map((c) => ({
  canon: c.id,
  terms: stemRegex(c.terms),
}));

function groupIncludes(
  /** @type {string[]} */ kws,
  /** @type {string} */ canon,
) {
  return kws.some(
    (k) =>
      (keywordsGroup[
        /** @type {keyof typeof keywordsGroup} */ (
          String(k || "").toLowerCase()
        )
      ] || "") === canon,
  );
}

export function augmentKeywordMatch(
  /** @type {string[]} */ keywordMatch,
  /** @type {string} */ text,
) {
  const kws = Array.isArray(keywordMatch) ? [...keywordMatch] : [];
  const hay = String(text || "").toLowerCase();

  for (const rule of AUGMENT_RULES) {
    if (groupIncludes(kws, rule.canon)) continue;

    if (rule.terms?.test(hay)) kws.push(rule.canon);
  }

  return Array.from(new Set(kws)).filter(Boolean);
}
