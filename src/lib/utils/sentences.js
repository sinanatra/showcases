export function stripBoilerplate(raw) {
  return raw
    .replace(/\nPolizei Berlin\nPressearbeit[\s\S]*/i, "")
    .replace(/^Nr\.\s*\d+\s*[\n\r]+/i, "")
    .replace(/•/g, "")
    .trim();
}

const MONTH_NEXT = /^\s+(Januar|Februar|März|April|Mai|Juni|Juli|August|September|Oktober|November|Dezember)\b/;

export function isSentBoundary(text, i) {
  const ch = text[i];
  if (ch === "!" || ch === "?") return true;
  if (ch === "\n") {
    const next = /^\s*(\S)/.exec(text.slice(i + 1, i + 40));
    if (next && /[a-zäöüß]/.test(next[1])) return false;
    return !/[,;]\s*$/.test(text.slice(Math.max(0, i - 3), i));
  }
  if (ch !== ".") return false;
  const rest = text.slice(i + 1, i + 20);
  if (/\d/.test(text[i - 1] ?? "") && MONTH_NEXT.test(rest)) return false;
  return /^\s+[A-ZÄÖÜ]/.test(rest) || text.slice(i + 1).trimStart() === "";
}

export function splitSentences(raw) {
  const clean = stripBoilerplate(String(raw || ""));
  const out = [];
  let start = 0;
  for (let i = 0; i <= clean.length; i++) {
    if (i < clean.length && !isSentBoundary(clean, i)) continue;
    const sentence = clean.slice(start, i + 1).trim().replace(/\s+/g, " ");
    if (sentence) out.push(sentence);
    start = i + 1;
  }
  return out;
}
