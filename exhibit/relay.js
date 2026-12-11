// @ts-nocheck (the ws package ships no types)
// Vite plugin (dev and preview): passes every message of an exhibition page
// on to all the others, for pages on different devices.
import { WebSocketServer } from "ws";

export const RELAY_PATH = "/exhibit-ws";

function attach(httpServer, logger) {
  if (!httpServer) return;
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 * 1024 });

  httpServer.on("upgrade", (req, socket, head) => {
    if (!req.url?.startsWith(RELAY_PATH)) return;
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit("connection", ws, req));
  });

  wss.on("connection", (ws, req) => {
    ws.alive = true;
    ws.on("pong", () => (ws.alive = true));
    ws.on("error", () => {});
    ws.on("message", (data, isBinary) => {
      if (isBinary) return;
      for (const other of wss.clients) {
        if (other !== ws && other.readyState === 1) other.send(data, { binary: false });
      }
    });
    logger?.info?.(`[exhibit] page connected from ${req.socket.remoteAddress} (${wss.clients.size} open)`);
  });

  const ping = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.alive) {
        ws.terminate();
        continue;
      }
      ws.alive = false;
      try {
        ws.ping();
      } catch {}
    }
  }, 10000);
  httpServer.on("close", () => {
    clearInterval(ping);
    wss.close();
  });
}

export function exhibitRelay() {
  return {
    name: "exhibit-relay",
    configureServer(server) {
      attach(server.httpServer, server.config.logger);
    },
    configurePreviewServer(server) {
      attach(server.httpServer, server.config.logger);
    },
  };
}
