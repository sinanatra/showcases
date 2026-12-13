import * as d3 from "d3";

export function attachZoom(svg, onZoom) {
  const zoom = d3.zoom().scaleExtent([0.1, 10]).on("zoom", (e) => onZoom(e.transform));
  const selection = d3.select(svg).call(zoom);

  const fit = (width, height) => {
    const { clientWidth: w, clientHeight: h } = svg;
    if (!w || !h) return;
    const scale = Math.min(w / width, h / height) * 0.97;
    zoom.scaleExtent([Math.min(0.1, scale), 10]);
    selection.call(zoom.transform, d3.zoomIdentity.translate((w - width * scale) / 2, Math.max(4, (h - height * scale) / 2)).scale(scale));
  };

  const zoomTo = (scale, height) => {
    if (!svg.clientHeight || !(scale > 0)) return;
    zoom.scaleExtent([Math.min(0.01, scale), Math.max(10, scale)]);
    selection.call(zoom.transform, d3.zoomIdentity.translate(4, Math.min(4, svg.clientHeight - height * scale)).scale(scale));
  };

  return { fit, zoomTo, destroy: () => selection.on(".zoom", null) };
}
