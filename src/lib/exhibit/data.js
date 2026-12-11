import { loadArticles } from "$lib/utils/loadArticles";
import { loadReportTranslations } from "$lib/utils/reportTranslations";
import { parseDateLoose } from "$lib/utils/parseDate";

/** Loads the reports and returns their translations; retries until it works. */
export async function loadExhibitData() {
  for (let attempt = 0; ; attempt++) {
    try {
      const [, translations] = await Promise.all([loadArticles(), loadReportTranslations()]);
      return translations || {};
    } catch (err) {
      console.error("[exhibit] loading the data failed, retrying", err);
      await new Promise((r) => setTimeout(r, Math.min(2000 * (attempt + 1), 15000)));
    }
  }
}

/** A report's date, short: 03.12.26. */
export function shortDate(a) {
  const date = parseDateLoose(a?.ExtractedDate || a?.Date);
  return date && !isNaN(+date) ? new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit", year: "2-digit" }).format(date) : "";
}
