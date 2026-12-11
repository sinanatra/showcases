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

/** A report's date and title, in `lang`. */
export function headline(a, lang, translations) {
  const title = (a?.Title || "").trim();
  if (!title) return null;
  const date = parseDateLoose(a.ExtractedDate || a.Date);
  return {
    title: lang === "en" ? translations?.[title] || title : title,
    date:
      date && !isNaN(+date)
        ? new Intl.DateTimeFormat(lang === "en" ? "en-GB" : "de-DE", { day: "numeric", month: "long", year: "numeric" }).format(date)
        : "",
  };
}
