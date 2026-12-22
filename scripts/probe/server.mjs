import http from "node:http";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
const root = path.resolve(process.argv[2]);
const port = Number(process.argv[3] ?? 8765);
const mode = process.argv[4] ?? "isolated"; // isolated | plain
const T = { ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".html": "text/html; charset=utf-8", ".json": "application/json", ".wasm": "application/wasm", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".webp": "image/webp", ".jpg": "image/jpeg", ".md": "text/markdown" };
// Same policy as addonWebContentPolicy() in Amble desktop addon-web/index.ts
const CSP = ["default-src 'self'", process.env.EVAL ? "script-src 'self' 'wasm-unsafe-eval' 'unsafe-eval'" : "script-src 'self' 'wasm-unsafe-eval'", "script-src-attr 'none'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:", "media-src 'self' data: blob:", "font-src 'self' data:", "connect-src 'self' data: blob:", "worker-src 'self' blob:", "frame-src blob:", "object-src 'none'", "base-uri 'none'", "form-action 'none'"].join("; ");
http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  let name = decodeURIComponent(url.pathname);
  if (name === "/parent.html") { res.writeHead(200, { "content-type": "text/html", ...(mode === "isolated" ? { "Cross-Origin-Opener-Policy": "same-origin", "Cross-Origin-Embedder-Policy": "require-corp" } : {}) }); res.end(`<iframe id=f src="/index.html" allow="cross-origin-isolated" style="width:1400px;height:800px"></iframe>`); return; }
  if (name.endsWith("/")) name += "index.html";
  const file = path.join(root, name);
  if (!file.startsWith(root)) { res.writeHead(403); res.end(); return; }
  try {
    const s = await stat(file); if (!s.isFile()) throw 0;
    const h = { "content-type": T[path.extname(file)] ?? "application/octet-stream", "Content-Security-Policy": CSP, "Cache-Control": "no-cache", "Cross-Origin-Resource-Policy": "same-origin" };
    if (mode === "isolated") { h["Cross-Origin-Opener-Policy"] = "same-origin"; h["Cross-Origin-Embedder-Policy"] = "require-corp"; }
    res.writeHead(200, h); res.end(await readFile(file));
  } catch { res.writeHead(404); res.end("nf"); }
}).listen(port, "127.0.0.1", () => console.log("listening", port, mode));
