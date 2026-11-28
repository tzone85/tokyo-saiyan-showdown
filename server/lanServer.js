import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  attachLanRelayToHttpServer,
  getLocalLanAddresses,
} from "./lanRelayPlugin.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, "../dist");
const PORT = Number(process.env.PORT || 5173);

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".json": "application/json; charset=utf-8",
};

const server = http.createServer((req, res) => {
  if (relay.handleApiRequest(req, res)) {
    return;
  }

  const parsedUrl = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  let pathname = decodeURIComponent(parsedUrl.pathname);
  if (pathname === "/") {
    pathname = "/index.html";
  }

  const safePath = path.normalize(path.join(DIST_DIR, pathname));
  if (!safePath.startsWith(DIST_DIR)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }

  fs.readFile(safePath, (err, content) => {
    if (err) {
      const indexFallback = path.join(DIST_DIR, "index.html");
      fs.readFile(indexFallback, (fallbackErr, fallbackContent) => {
        if (fallbackErr) {
          res.writeHead(404);
          res.end("Run `npm run build` first or use `npm run dev` for LAN play.");
          return;
        }
        res.writeHead(200, { "Content-Type": MIME_TYPES[".html"] });
        res.end(fallbackContent);
      });
      return;
    }

    const ext = path.extname(safePath).toLowerCase();
    res.writeHead(200, {
      "Content-Type": MIME_TYPES[ext] || "application/octet-stream",
    });
    res.end(content);
  });
});

const relay = attachLanRelayToHttpServer(server, { getPort: () => PORT });

server.listen(PORT, "0.0.0.0", () => {
  const addresses = getLocalLanAddresses();
  console.log(`\n⚡ Tokyo Saiyan Showdown — LAN Server Ready!`);
  console.log(`   Local:   http://localhost:${PORT}`);
  for (const addr of addresses) {
    console.log(`   Network: http://${addr.address}:${PORT} (${addr.interface})`);
  }
  console.log("");
});
