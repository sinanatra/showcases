// static/exhibit/screensaver.md, read again each time the screensaver starts.
import { base } from "$app/paths";

const DEFAULTS = { idle: 180, seconds: 8, duration: 120, size: 110, drawing: 20, latest: 5, reports: 300 };

/** @returns {{ settings: Record<string, number>, lines: Record<string, string[]> }} */
function parseScreensaver(md) {
  const text = String(md || "").replace(/<!--[\s\S]*?-->/g, "");
  /** @type {Record<string, number>} */
  const settings = { ...DEFAULTS };
  let body = text;
  const front = text.match(/^\s*---\s*\n([\s\S]*?)\n---\s*(\n|$)/);
  if (front) {
    body = text.slice(front[0].length + (front.index ?? 0));
    for (const row of front[1].split("\n")) {
      const m = row.replace(/#.*$/, "").match(/^\s*(\w+)\s*:\s*(.+?)\s*$/);
      if (m && m[1] in settings && Number.isFinite(Number(m[2]))) settings[m[1]] = Number(m[2]);
    }
  }
  /** @type {Record<string, string[]>} */
  const lines = {};
  let lang = "en";
  for (const raw of body.split("\n")) {
    const row = raw.trim();
    const h = row.match(/^#\s*(\w+)/);
    if (h) lang = h[1].toLowerCase();
    else if (row) (lines[lang] ??= []).push(row);
  }
  return { settings, lines };
}

export async function loadScreensaver() {
  try {
    const res = await fetch(`${base}/exhibit/screensaver.md`, { cache: "no-store" });
    if (res.ok) return parseScreensaver(await res.text());
  } catch {}
  return parseScreensaver("");
}
