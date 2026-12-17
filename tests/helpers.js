// Test yardımcıları: geçici site kopyası, test sunucusu, HTTP istemcisi
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const SKIP = new Set([".git", ".admin-tmp", "node_modules", "tests", ".vercel"]);

// Siteyi geçici klasöre kopyalar (videolar hariç; testler gerçek dosyalara dokunmaz)
function tempSite(){
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tufu-test-"));
  const copy = (src, dst) => {
    for (const e of fs.readdirSync(src, { withFileTypes:true })){
      if (SKIP.has(e.name) || e.name.startsWith(".env")) continue;
      const s = path.join(src, e.name), d = path.join(dst, e.name);
      if (e.isDirectory()){ fs.mkdirSync(d, { recursive:true }); copy(s, d); }
      else if (!/\.mp4$/i.test(e.name)) fs.copyFileSync(s, d);
    }
  };
  copy(ROOT, dir);
  return { dir, cleanup: () => fs.rmSync(dir, { recursive:true, force:true }) };
}

const CREDS = { email:"test@tufu.local", password:"Test-Sifre-123" };
function setEnv(root){
  process.env.ADMIN_EMAIL = CREDS.email;
  process.env.ADMIN_PASSWORD = CREDS.password;
  process.env.TUFU_ROOT = root;
  delete process.env.GITHUB_TOKEN; delete process.env.VERCEL; delete process.env.SESSION_SECRET;
}

async function startServer(root){
  setEnv(root);
  const { createServer } = require("../scripts/dev.js");
  const srv = createServer();
  await new Promise(r => srv.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  return { base, close: () => new Promise(r => { srv.closeAllConnections && srv.closeAllConnections(); srv.close(r); }) };
}

// Çerez saklayan basit istemci
function client(base){
  let cookie = "";
  async function req(action, { method = "GET", body, raw, query = {}, headers = {}, csrf = true } = {}){
    const h = { ...headers };
    if (cookie) h.Cookie = cookie;
    if (method === "POST" && csrf) h["x-tufu-admin"] = "1";
    let payload;
    if (raw !== undefined){ payload = raw; h["Content-Type"] = "application/octet-stream"; }
    else if (body !== undefined){ payload = JSON.stringify(body); h["Content-Type"] = "application/json"; }
    const r = await fetch(`${base}/api/admin?` + new URLSearchParams({ a:action, ...query }), { method, headers:h, body:payload });
    const sc = r.headers.get("set-cookie"); if (sc) cookie = sc.split(";")[0].endsWith("=") ? "" : sc.split(";")[0];
    let data = null; try { data = await r.json(); } catch {}
    return { status:r.status, data, headers:r.headers };
  }
  return { req, login: (c = CREDS) => req("login", { method:"POST", body:c }), get cookie(){ return cookie; } };
}

const readContent = root => JSON.parse(fs.readFileSync(path.join(root, "content/site.json"), "utf8"));

module.exports = { ROOT, tempSite, startServer, client, CREDS, setEnv, readContent };
