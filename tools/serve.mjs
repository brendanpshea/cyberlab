// Small static server for trying the site locally:  npm start   (then open the printed address)
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
const site = path.resolve(import.meta.dirname, "../site");
const port = Number(process.env.PORT ?? 8000);
const types = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".json": "application/json", ".yaml": "text/yaml; charset=utf-8",
  ".wasm": "application/wasm", ".svg": "image/svg+xml",
};
http.createServer((request, response) => {
  const url = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
  let file = path.join(site, url);
  if (file !== site && !file.startsWith(site + path.sep)) { response.writeHead(403).end(); return; }
  // When the site is published, the answer keys are copied into it (.github/workflows/pages.yml).
  if (/^\/solutions\/[\w-]+\.yaml$/.test(url)) file = path.join(site, "..", url);
  if (url.endsWith("/")) file = path.join(file, "index.html");
  fs.readFile(file, (error, data) => {
    if (error) { response.writeHead(404).end("Not found"); return; }
    response.writeHead(200, {
      "Content-Type": types[path.extname(file)] ?? "application/octet-stream",
      "Cache-Control": url.startsWith("/vm/") ? "max-age=600" : "no-cache",
    });
    response.end(data);
  });
}).listen(port, "127.0.0.1", () => console.log(`CyberLab is at http://127.0.0.1:${port}/`));
