// Depolama: canlıda GitHub deposuna commit atar (Vercel otomatik yayınlar), yerelde diske yazar.
// İki adaptör aynı arayüze sahiptir: readText, createBlob, commit, listMedia, history.
"use strict";
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const MEDIA_RE = /^(media|assets)\/.+\.(jpe?g|png|webp|gif|avif|mp4|webm|svg)$/i;
const blobSha = buf => crypto.createHash("sha1").update(`blob ${buf.length}\0`).update(buf).digest("hex");

class StorageError extends Error { constructor(msg, status = 500){ super(msg); this.status = status; } }

// ---------------- GitHub ----------------
function github({ token, repo, branch = "main", fetchImpl = globalThis.fetch }){
  const base = `https://api.github.com/repos/${repo}`;
  const enc = p => p.split("/").map(encodeURIComponent).join("/");
  async function api(method, p, body){
    const r = await fetchImpl(base + p, { method, headers: {
      Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "tufu-admin",
      ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
    if (r.status === 404) return null;
    const data = r.status === 204 ? null : await r.json().catch(() => null);
    if (!r.ok){
      const msg = ((data && data.message) || r.statusText) + ` [${method} ${p.split("?")[0]}]`;
      if (r.status === 401) throw new StorageError("GitHub anahtarı (GITHUB_TOKEN) geçersiz veya süresi dolmuş", 502);
      if (r.status === 403) throw new StorageError("GitHub anahtarının bu depoya yazma izni yok: " + msg, 502);
      const e = new StorageError(`GitHub hatası (${r.status}): ${msg}`, 502); e.gh = r.status; throw e;
    }
    return data;
  }
  return {
    kind: "github",
    // Bağlantı testi: hangi token, okuma ve yazma izni var mı (zararsız bir blob oluşturur, commit atmaz)
    async diag(){
      const out = { kind:"github", repo, branch, token: (String(token).match(/^(github_pat_|ghp_|gho_|ghs_)/) || ["?"])[0] + "…" + String(token).trim().slice(-4),
        tokenSpace: token !== String(token).trim() };
      const step = async (name, fn) => { try { await fn(); out[name] = "ok"; } catch (e){ out[name] = e.message; } };
      await step("read", async () => { const d = await api("GET", ""); if (!d) throw new Error("Depo bulunamadı: " + repo); out.private = d.private; });
      await step("branchOk", async () => { if (!await api("GET", `/git/ref/heads/${enc(branch)}`)) throw new Error(`"${branch}" dalı bulunamadı`); });
      await step("write", () => api("POST", "/git/blobs", { content: "dGVzdA==", encoding: "base64" }));
      return out;
    },
    async readText(p, ref = branch){
      const d = await api("GET", `/contents/${enc(p)}?ref=${encodeURIComponent(ref)}`);
      if (!d) return null;
      let b64 = d.content;
      if (d.encoding === "none" || !b64){ const b = await api("GET", `/git/blobs/${d.sha}`); b64 = b.content; }
      return { text: Buffer.from(b64, "base64").toString("utf8"), sha: d.sha };
    },
    async createBlob(buf){ const d = await api("POST", "/git/blobs", { content: buf.toString("base64"), encoding: "base64" }); return d.sha; },
    async commit(files, message){
      for (let attempt = 0; attempt < 3; attempt++){
        const ref = await api("GET", `/git/ref/heads/${enc(branch)}`);
        if (!ref) throw new StorageError(`"${branch}" dalı bulunamadı`, 502);
        const head = ref.object.sha, cm = await api("GET", `/git/commits/${head}`);
        const tree = files.map(f => f.delete ? { path:f.path, mode:"100644", type:"blob", sha:null }
          : f.blobSha ? { path:f.path, mode:"100644", type:"blob", sha:f.blobSha }
          : { path:f.path, mode:"100644", type:"blob", content:f.content });
        const nt = await api("POST", "/git/trees", { base_tree: cm.tree.sha, tree });
        if (nt.sha === cm.tree.sha) return { changed:false, commit:head };
        const nc = await api("POST", "/git/commits", { message, tree: nt.sha, parents: [head] });
        try { await api("PATCH", `/git/refs/heads/${enc(branch)}`, { sha: nc.sha, force: false }); return { changed:true, commit: nc.sha }; }
        catch (e){ if (e.gh !== 422 || attempt === 2) throw e; } // araya başka commit girdi: yeniden dene
      }
    },
    async listMedia(){
      const d = await api("GET", `/git/trees/${enc(branch)}?recursive=1`);
      return (d ? d.tree : []).filter(x => x.type === "blob" && MEDIA_RE.test(x.path)).map(x => ({ path:x.path, size:x.size || 0 }));
    },
    async history(p, n = 30){
      const d = await api("GET", `/commits?path=${encodeURIComponent(p)}&sha=${encodeURIComponent(branch)}&per_page=${n}`);
      return (d || []).map(x => ({ id:x.sha, message:x.commit.message.split("\n")[0], date:x.commit.committer.date }));
    },
  };
}

// ---------------- Yerel disk (geliştirme ve testler) ----------------
function local({ root }){
  const tmp = path.join(root, ".admin-tmp"), blobs = path.join(tmp, "blobs"), hist = path.join(tmp, "history");
  const safe = p => { const full = path.resolve(root, p); if (!full.startsWith(path.resolve(root) + path.sep)) throw new StorageError("Geçersiz yol", 400); return full; };
  return {
    kind: "local",
    async readText(p, ref){
      if (ref && ref !== "HEAD"){ const f = path.join(hist, ref + ".json"); if (!fs.existsSync(f)) return null; const t = JSON.parse(fs.readFileSync(f, "utf8")).files[p]; return t == null ? null : { text:t, sha:blobSha(Buffer.from(t)) }; }
      const f = safe(p); if (!fs.existsSync(f)) return null;
      const buf = fs.readFileSync(f); return { text: buf.toString("utf8"), sha: blobSha(buf) };
    },
    async createBlob(buf){ fs.mkdirSync(blobs, { recursive:true }); const s = blobSha(buf); fs.writeFileSync(path.join(blobs, s), buf); return s; },
    async commit(files, message){
      let changed = false; const snap = {};
      for (const f of files){
        const full = safe(f.path);
        if (f.delete){ if (fs.existsSync(full)){ fs.unlinkSync(full); changed = true; } continue; }
        const buf = f.blobSha ? fs.readFileSync(path.join(blobs, f.blobSha)) : Buffer.from(f.content, "utf8");
        if (f.blobSha && blobSha(buf) !== f.blobSha) throw new StorageError("Yüklenen dosya bozuk", 400);
        if (!fs.existsSync(full) || !fs.readFileSync(full).equals(buf)){ fs.mkdirSync(path.dirname(full), { recursive:true }); fs.writeFileSync(full, buf); changed = true; }
        if (!f.blobSha) snap[f.path] = f.content;
      }
      if (!changed) return { changed:false, commit:null };
      fs.mkdirSync(hist, { recursive:true });
      const id = Date.now().toString(36) + crypto.randomBytes(3).toString("hex");
      fs.writeFileSync(path.join(hist, id + ".json"), JSON.stringify({ message, date:new Date().toISOString(), files:snap }));
      return { changed:true, commit:id };
    },
    async listMedia(){
      const out = [];
      const walk = d => { const full = path.join(root, d); if (!fs.existsSync(full)) return;
        fs.readdirSync(full, { withFileTypes:true }).forEach(e => { const rel = d + "/" + e.name; if (e.isDirectory()) walk(rel); else if (MEDIA_RE.test(rel)) out.push({ path:rel, size:fs.statSync(path.join(root, rel)).size }); }); };
      walk("media"); walk("assets"); return out;
    },
    async history(p, n = 30){
      if (!fs.existsSync(hist)) return [];
      return fs.readdirSync(hist).map(f => { const d = JSON.parse(fs.readFileSync(path.join(hist, f), "utf8")); return { id:f.replace(/\.json$/, ""), message:d.message, date:d.date, has:p in d.files }; })
        .filter(x => x.has).sort((a, b) => b.date.localeCompare(a.date)).slice(0, n).map(({ has, ...x }) => x);
    },
  };
}

// Ortama göre seç: GITHUB_TOKEN varsa GitHub, yoksa yerel disk (Vercel'de yerel disk salt okunur, bu yüzden hata verilir)
function fromEnv(env = process.env){
  if (env.GITHUB_TOKEN) return github({ token: env.GITHUB_TOKEN.trim(), repo: (env.GITHUB_REPO || "boranbilge/tufu").trim(), branch: (env.GITHUB_BRANCH || "main").trim() });
  if (env.VERCEL) throw new StorageError("Sunucu ayarı eksik: Vercel'de GITHUB_TOKEN ortam değişkeni tanımlanmamış", 503);
  return local({ root: env.TUFU_ROOT || path.join(__dirname, "..") });
}

module.exports = { github, local, fromEnv, blobSha, StorageError, MEDIA_RE };
