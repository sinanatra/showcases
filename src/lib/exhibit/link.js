// Messages between the exhibition pages, both over a BroadcastChannel (same
// browser) and a WebSocket to exhibit/relay.js (other devices); duplicates dropped.

const CHANNEL = "showcases-exhibit";
const WS_PATH = "/exhibit-ws";

const randomId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

/**
 * @param {"control"|"display"} role
 * @param {(msg: any) => void} onMessage
 */
export function createLink(role, onMessage) {
  const sid = randomId();
  let n = 0;
  let closed = false;

  const seen = new Set();
  const seenOrder = [];

  function receive(msg) {
    if (closed || !msg || typeof msg !== "object" || msg.sid === sid) return;
    const id = `${msg.sid}:${msg.n}`;
    if (seen.has(id)) return;
    seen.add(id);
    seenOrder.push(id);
    if (seenOrder.length > 1000) seen.delete(seenOrder.shift());
    try {
      onMessage(msg);
    } catch (err) {
      console.error("[exhibit] message handler failed", err);
    }
  }

  let bc = null;
  try {
    bc = new BroadcastChannel(CHANNEL);
    bc.onmessage = (e) => receive(e.data);
  } catch {}

  let ws = null;
  let retry = null;
  let delay = 1000;

  function openSocket() {
    if (closed) return;
    try {
      const proto = location.protocol === "https:" ? "wss" : "ws";
      ws = new WebSocket(`${proto}://${location.host}${WS_PATH}`);
    } catch {
      scheduleSocket();
      return;
    }
    ws.onopen = () => (delay = 1000);
    ws.onmessage = (e) => {
      try {
        receive(JSON.parse(e.data));
      } catch {}
    };
    ws.onclose = () => scheduleSocket();
    ws.onerror = () => {
      try {
        ws?.close();
      } catch {}
    };
  }
  function scheduleSocket() {
    if (closed || retry) return;
    ws = null;
    retry = setTimeout(() => {
      retry = null;
      openSocket();
    }, delay);
    delay = Math.min(delay * 2, 8000);
  }
  openSocket();

  const onWake = () => {
    if (document.visibilityState === "visible" && ws?.readyState !== 1) {
      clearTimeout(retry);
      retry = null;
      delay = 1000;
      try {
        ws?.close();
      } catch {}
      openSocket();
    }
  };
  document.addEventListener("visibilitychange", onWake);
  window.addEventListener("online", onWake);

  return {
    sid,
    /** @param {string} type @param {object} [data] */
    send(type, data = {}) {
      if (closed) return;
      const msg = { ...data, type, role, sid, n: ++n };
      try {
        bc?.postMessage(msg);
      } catch {}
      if (ws?.readyState === 1) {
        try {
          ws.send(JSON.stringify(msg));
        } catch {}
      }
    },
    close() {
      closed = true;
      clearTimeout(retry);
      document.removeEventListener("visibilitychange", onWake);
      window.removeEventListener("online", onWake);
      try {
        bc?.close();
      } catch {}
      try {
        ws?.close();
      } catch {}
    },
  };
}
