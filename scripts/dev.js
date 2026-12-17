// Yerel geliştirme sunucusu: Vercel'i taklit eder (statik dosyalar + temiz URL + /api/admin).
// Kullanım: npm run dev   ->  http://localhost:3000  ve  http://localhost:3000/admin
// Ayarlar .env.local dosyasından okunur (ADMIN_EMAIL, ADMIN_PASSWORD, isteğe bağlı GITHUB_TOKEN).
"use strict";
const http = require("http");
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(process.env.TUFU_ROOT || path.join(__dirname, ".."));
const envFile = path.join(__dirname, "..", ".env.local");
if (fs.existsSync(envFile)) fs.readFileSync(envFile, "utf8").split(/\r?\n/).forEach(l => {
  const m = /^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*)\s*$/.exec(l); if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
});
process.env.TUFU_ROOT = ROOT;
const { handler } = require("../lib/admin-api.js");

const TYPES = { ".html":"text/html; charset=utf-8", ".css":"text/css; charset=utf-8", ".js":"text/javascript; charset=utf-8", ".json":"application/json; charset=utf-8",
  ".svg":"image/svg+xml", ".png":"image/png", ".jpg":"image/jpeg", ".jpeg":"image/jpeg", ".webp":"image/webp", ".gif":"image/gif", ".avif":"image/avif",
  ".ico":"image/x-icon", ".mp4":"video/mp4", ".webm":"video/webm", ".txt":"text/plain; charset=utf-8", ".xml":"application/xml", ".webmanifest":"application/manifest+json" };

function serveFile(req, res, file){
  const stat = fs.statSync(file), type = TYPES[path.extname(file).toLowerCase()] || "application/octet-stream";
  const range = req.headers.range && /bytes=(\d*)-(\d*)/.exec(req.headers.range);
  if (range){ // video oynatımı için
    const start = range[1] ? +range[1] : 0, end = range[2] ? +range[2] : stat.size - 1;
    res.writeHead(206, { "Content-Type":type, "Content-Range":`bytes ${start}-${end}/${stat.size}`, "Accept-Ranges":"bytes", "Content-Length":end - start + 1 });
    return fs.createReadStream(file, { start, end }).pipe(res);
  }
  res.writeHead(200, { "Content-Type":type, "Content-Length":stat.size, "Cache-Control":"no-cache" });
  if (req.method === "HEAD") return res.end();
  fs.createReadStream(file).pipe(res);
}

function createServer(){
  return http.createServer((req, res) => {
    const u = new URL(req.url, "http://localhost");
    if (u.pathname === "/api/admin") return handler(req, res);
    let p = decodeURIComponent(u.pathname);
    if (p.includes("\0")) { res.writeHead(400); return res.end(); }
    const full = path.resolve(ROOT, "." + p);
    if (!full.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
    if (/[\\/]\.(git|env|admin-tmp)/.test(full)) { res.writeHead(404); return res.end("404"); }
    const cands = p.endsWith("/") ? [path.join(full, "index.html")] : [full, full + ".html", path.join(full, "index.html")];
    for (const f of cands) if (fs.existsSync(f) && fs.statSync(f).isFile()){
      if (p.endsWith(".html")) { res.writeHead(308, { Location: p.replace(/(index)?\.html$/, "") }); return res.end(); } // cleanUrls
      return serveFile(req, res, f);
    }
    const nf = path.join(ROOT, "404.html"); // Vercel gibi: özel 404 sayfası
    if (fs.existsSync(nf)){ res.writeHead(404, { "Content-Type":"text/html; charset=utf-8" }); return res.end(fs.readFileSync(nf)); }
    res.writeHead(404, { "Content-Type":"text/plain; charset=utf-8" }); res.end("404");
  });
}

if (require.main === module){
  const port = +process.env.PORT || 3000;
  createServer().listen(port, () => console.log(`TUFU: http://localhost:${port}   Admin: http://localhost:${port}/admin`));
}
module.exports = { createServer };
