import { jsPDF } from "jspdf";
import { download } from "$lib/utils/download";

const NS = "http://www.w3.org/2000/svg";
const FONT = '"Pitch Sans", Courier, monospace';
export const MM_PER_PT = 25.4 / 72;
const PX_TO_PT = 0.75;
const MAX_PDF_PT = 14400;
const MAX_CANVAS_SIDE = 32767;
const MAX_CANVAS_AREA = 268_000_000;

const fonts = {};
async function fontBase64(url, isValid) {
  if (url in fonts) return fonts[url];
  const res = await fetch(url).catch(() => null);
  const bytes = res?.ok ? new Uint8Array(await res.arrayBuffer()) : null;
  fonts[url] = bytes && isValid(bytes) ? btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join("")) : null;
  return fonts[url];
}
const otf = () => fontBase64("/fonts/Pitch_Semibold.otf", (b) => String.fromCharCode(...b.slice(0, 4)) === "OTTO");
const ttf = () => fontBase64("/fonts/Pitch_Semibold.ttf", (b) => b[0] === 0 && b[1] === 1 && b[2] === 0 && b[3] === 0);

export function contentBounds(svg, minW, minH) {
  const fallback = { x: 0, y: 0, w: minW, h: minH };
  const box = svg.querySelector(".zoom-group")?.getBBox?.();
  if (!box) return fallback;
  const x = Math.min(0, box.x);
  const y = Math.min(0, box.y);
  return { x, y, w: Math.max(minW, box.x + box.width) - x, h: Math.max(minH, box.y + box.height) - y };
}

function cloneSvg(svg, bounds, width, height) {
  const clone = svg.cloneNode(true);
  clone.querySelector(".zoom-group")?.setAttribute("transform", "");
  clone.setAttribute("viewBox", `${bounds.x} ${bounds.y} ${bounds.w} ${bounds.h}`);
  clone.setAttribute("width", width);
  clone.setAttribute("height", height);
  for (const el of clone.querySelectorAll("[style]")) {
    el.setAttribute("style", el.getAttribute("style").replaceAll("var(--font-mono)", FONT));
  }
  return clone;
}

function addStyle(clone, css) {
  let defs = clone.querySelector("defs");
  if (!defs) {
    defs = document.createElementNS(NS, "defs");
    clone.prepend(defs);
  }
  const style = document.createElementNS(NS, "style");
  style.textContent = css;
  defs.prepend(style);
}

export async function exportSVG(svg, bounds, mmPerPx) {
  const clone = cloneSvg(svg, bounds, `${(bounds.w * mmPerPx).toFixed(2)}mm`, `${(bounds.h * mmPerPx).toFixed(2)}mm`);
  const font = await otf();
  if (font) addStyle(clone, `@font-face { font-family: "Pitch Sans"; font-weight: 600; src: url("data:font/otf;base64,${font}") format("opentype"); }`);
  download(new Blob([new XMLSerializer().serializeToString(clone)], { type: "image/svg+xml" }), "timeline-categories.svg");
}

export async function exportPNG(svg, bounds) {
  const scale = Math.min(3, MAX_CANVAS_SIDE / bounds.w, MAX_CANVAS_SIDE / bounds.h, Math.sqrt(MAX_CANVAS_AREA / (bounds.w * bounds.h)));
  const width = Math.round(bounds.w * scale);
  const height = Math.round(bounds.h * scale);
  const clone = cloneSvg(svg, bounds, width, height);

  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(clone)], { type: "image/svg+xml" }));
  const img = new Image();
  img.src = url;
  await img.decode();
  URL.revokeObjectURL(url);

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);
  const png = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  if (png) download(png, "timeline-categories.png");
}

function flattenLabels(clone, branchPaths, labelSize) {
  const ruler = document.createElementNS(NS, "svg");
  ruler.style.cssText = "position:absolute;width:0;height:0;overflow:hidden;";
  const path = ruler.appendChild(document.createElementNS(NS, "path"));
  document.body.appendChild(ruler);
  const ctx = document.createElement("canvas").getContext("2d");

  const letter = (source, attrs, ch, transform) => {
    const t = document.createElementNS(NS, "text");
    for (const a of attrs) if (source.hasAttribute(a)) t.setAttribute(a, source.getAttribute(a));
    t.setAttribute("text-anchor", "middle");
    t.setAttribute("transform", transform);
    t.textContent = ch;
    return t;
  };

  for (const textPath of clone.querySelectorAll("text > textPath")) {
    const text = textPath.parentNode;
    const branch = branchPaths.find((b) => `#${b.id}` === textPath.getAttribute("href"));
    if (!branch) {
      text.remove();
      continue;
    }
    path.setAttribute("d", branch.d);
    const length = path.getTotalLength();
    ctx.font = `${parseFloat(text.getAttribute("font-size")) || labelSize}px Courier, monospace`;
    const halo = text.getAttribute("stroke") && text.getAttribute("stroke") !== "none";

    const letters = document.createDocumentFragment();
    let cursor = branch.startOffset - ctx.measureText(branch.text).width / 2;
    for (const ch of branch.text) {
      const w = ctx.measureText(ch).width;
      const mid = Math.min(Math.max(cursor + w / 2, 0), length);
      const p0 = path.getPointAtLength(mid);
      const p1 = path.getPointAtLength(Math.min(mid + 0.5, length));
      const transform = `translate(${p0.x},${p0.y}) rotate(${(Math.atan2(p1.y - p0.y, p1.x - p0.x) * 180) / Math.PI})`;
      if (halo) {
        const h = letter(text, ["dy", "font-size", "stroke", "stroke-width", "style"], ch, transform);
        h.setAttribute("fill", "none");
        letters.append(h);
      }
      letters.append(letter(text, ["dy", "font-size", "fill", "style"], ch, transform));
      cursor += w;
    }
    text.replaceWith(letters);
  }
  ruler.remove();
}

// standard PDF fonts break on unbalanced brackets
function balanceBrackets(clone) {
  const walker = document.createTreeWalker(clone, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.parentElement?.closest("text") || !/[()]/.test(node.nodeValue)) continue;
    const chars = [...node.nodeValue];
    const open = [];
    chars.forEach((ch, i) => {
      if (ch === "(") open.push(i);
      else if (ch === ")" && open.length) open.pop();
      else if (ch === ")") chars[i] = "]";
    });
    for (const i of open) chars[i] = "[";
    node.nodeValue = chars.join("");
  }
}

export async function exportPDF(svg, bounds, { mmPerPx, branchPaths, labelSize }) {
  await import("svg2pdf.js");
  const clone = cloneSvg(svg, bounds, bounds.w, bounds.h);
  flattenLabels(clone, branchPaths, labelSize);

  let width, height;
  if (mmPerPx) {
    width = (bounds.w * mmPerPx) / MM_PER_PT;
    height = (bounds.h * mmPerPx) / MM_PER_PT;
  } else {
    const scale = Math.min(1, MAX_PDF_PT / (Math.max(bounds.w, bounds.h) * PX_TO_PT));
    width = bounds.w * PX_TO_PT * scale;
    height = bounds.h * PX_TO_PT * scale;
  }
  const userUnit = Math.max(1, Math.ceil(Math.max(width, height) / MAX_PDF_PT));
  width /= userUnit;
  height /= userUnit;

  const pdf = new jsPDF({ orientation: width >= height ? "landscape" : "portrait", unit: "pt", format: [width, height], userUnit, compress: true });
  const font = await ttf();
  if (font) {
    pdf.addFileToVFS("PitchSans-Semibold.ttf", font);
    pdf.addFont("PitchSans-Semibold.ttf", "Pitch Sans", "normal");
    pdf.addFont("PitchSans-Semibold.ttf", "Pitch Sans", "bold");
  }
  if (!font || !pdf.internal.getFont("Pitch Sans", "normal")?.metadata?.Unicode) balanceBrackets(clone);

  await pdf.svg(clone, { x: 0, y: 0, width, height });
  if (userUnit === 1) return pdf.save("timeline-categories.pdf");
  // userUnit needs PDF 1.6, jsPDF writes 1.3
  const bytes = new Uint8Array(pdf.output("arraybuffer"));
  bytes.set(new TextEncoder().encode("%PDF-1.6"), 0);
  download(new Blob([bytes], { type: "application/pdf" }), "timeline-categories.pdf");
}

export function printScale({ textPt, widthCm, heightCm, contentW, contentH, fontSize }) {
  if (textPt) return (textPt * MM_PER_PT) / fontSize;
  const byWidth = widthCm && (widthCm * 10) / contentW;
  const byHeight = heightCm && (heightCm * 10) / contentH;
  if (byWidth && byHeight) return Math.min(byWidth, byHeight);
  return byWidth || byHeight || 25.4 / 96;
}
