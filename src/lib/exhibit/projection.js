import { createLink } from "./link";
import { isNewer, keepAwake, param } from "./state";

export function startProjection({ current, apply, load, onReady, onMessage }) {
  const reloadAt = param("reloadAt", 4);
  let ready = false;

  // a choice that arrives while the data is still loading waits here
  let pending = null;
  const link = createLink("display", (msg) => {
    if (msg.type !== "state") return void (ready && onMessage?.(msg));
    if (!isNewer(msg.state, current())) return;
    if (ready) apply(msg.state);
    else if (isNewer(msg.state, pending)) pending = msg.state;
  });

  load().then(() => {
    apply(pending && isNewer(pending, current()) ? pending : current());
    ready = true;
    onReady?.();
    link.send("hello");
  });

  // lets a reloaded controller pick up where the projection is
  const beat = setInterval(() => {
    if (ready) link.send("status", { state: current() });
  }, 1000);

  // the page froze: reload, the controller resends the choice within seconds
  let lastFrame = performance.now();
  let raf;
  const tickFrame = () => {
    lastFrame = performance.now();
    raf = requestAnimationFrame(tickFrame);
  };
  raf = requestAnimationFrame(tickFrame);
  const watch = setInterval(() => {
    if (document.visibilityState === "visible" && performance.now() - lastFrame > 15000) location.reload();
    // once a night, to start each day with fresh memory
    const now = new Date();
    if (reloadAt >= 0 && now.getHours() === reloadAt && now.getMinutes() === 0 && performance.now() > 120000) {
      location.reload();
    }
  }, 5000);

  // An error the page cannot recover from: reload, but not in a loop.
  const onFatal = () => {
    const last = Number(sessionStorage.getItem("exhibit.reloadedAt") || 0);
    if (Date.now() - last > 60000) {
      sessionStorage.setItem("exhibit.reloadedAt", String(Date.now()));
      setTimeout(() => location.reload(), 3000);
    }
  };
  window.addEventListener("error", onFatal);

  const release = keepAwake();
  const noMenu = (e) => e.preventDefault();
  window.addEventListener("contextmenu", noMenu);
  // a double click or F enters full screen (kiosk mode does it on its own)
  const full = () => document.documentElement.requestFullscreen?.().catch(() => {});
  const onKey = (e) => e.key === "f" && full();
  window.addEventListener("dblclick", full);
  window.addEventListener("keydown", onKey);

  const stop = () => {
    link.close();
    clearInterval(beat);
    clearInterval(watch);
    cancelAnimationFrame(raf);
    release();
    window.removeEventListener("error", onFatal);
    window.removeEventListener("contextmenu", noMenu);
    window.removeEventListener("dblclick", full);
    window.removeEventListener("keydown", onKey);
  };
  return Object.assign(stop, { send: (type, data) => link.send(type, data) });
}

export function fitStage(w, h, onFit) {
  const measure = () => {
    const fit = Math.min(window.innerWidth / w, window.innerHeight / h);
    // as many pixels as the screen shows, so it is sharp on a 4K beamer too
    const density = Math.min(2, Math.max(1, Math.round(fit * (window.devicePixelRatio || 1) * 4) / 4));
    onFit(fit, density);
  };
  measure();
  let timer;
  const onResize = () => {
    clearTimeout(timer);
    timer = setTimeout(measure, 300);
  };
  window.addEventListener("resize", onResize);
  return () => {
    window.removeEventListener("resize", onResize);
    clearTimeout(timer);
  };
}
