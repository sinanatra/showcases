import { parseDateLoose } from "$lib/utils/parseDate";
import { detectRegion } from "$lib/utils/detectRegion";
import { normalizeDistrict } from "$lib/constants/districts";
import { englishText } from "$lib/utils/reportTranslations";
import { matchesCategory, snippetSegments, groupBranchesBySentence, findBoilerplate } from "./catTimeline.js";

export const LIVE_ID = "__live";
const MIN_DATE = new Date("2020-01-01");

function report(a, regions) {
  const region = detectRegion(a);
  if (regions[region] === false || /bilanz/i.test(a.Title || "")) return null;
  const date = parseDateLoose(a.ExtractedDate || a.Date);
  if (!date || date < MIN_DATE) return null;
  return {
    date,
    title: (a.Title || "").trim(),
    text: (a.Text || "").trim(),
    raw: a,
    district: normalizeDistrict(a.ExtractedDistrict, region),
  };
}

function liveCategory(query, paint = {}) {
  return {
    id: LIVE_ID,
    on: true,
    color: paint.color ?? "#ffe600",
    colorEnd: paint.colorEnd ?? "#ffffff",
    match: (a) => `${a.Title || ""} ${a.Text || ""}`.toLowerCase().includes(query) || englishText(a).includes(query),
  };
}

export function buildItems(articles, categories, { regions, liveQuery }) {
  findBoilerplate(articles);
  const branchCats = categories.filter((c) => c.type === "canonical");
  const highlightCats = categories.filter((c) => c.type !== "canonical");
  const live = liveQuery.trim().toLowerCase();
  if (live.length >= 2) highlightCats.unshift(liveCategory(live, highlightCats[0]));
  const snippetCats = [...categories, ...highlightCats.filter((c) => c.id === LIVE_ID)];

  const counts = Object.fromEntries([...categories.map((c) => [c.id, 0]), [LIVE_ID, 0]]);
  const items = [];
  for (const p of articles.map((a) => report(a, regions)).filter(Boolean)) {
    const branches = branchCats.filter((cat) => matchesCategory(p.raw, cat));
    if (!branches.length) continue;
    const highlights = highlightCats.filter((cat) => cat.on && matchesCategory(p.raw, cat));
    for (const cat of highlights) counts[cat.id]++;
    const highlight = highlights[0];

    for (const catIds of groupBranchesBySentence(p, branches)) {
      for (const id of catIds) counts[id]++;
      const paint = highlight ?? branches.find((c) => c.id === catIds[0]);
      const item = { ...p, catId: catIds[0], catIds, color: paint.color, colorEnd: paint.colorEnd, highlightId: highlight?.id ?? null };
      items.push({ ...item, segments: snippetSegments(item, snippetCats) });
    }
  }
  return { items, counts, branchCats };
}
