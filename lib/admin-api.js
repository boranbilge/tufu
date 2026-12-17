// Admin API: tek uç nokta /api/admin?a=<işlem>
//   GET  session | content[&ref=] | media | history
//   POST login | logout | upload (&name=) | save | deleteMedia | diag
"use strict";
const auth = require("./auth.js");
const render = require("./render.js");
const { validate } = require("./schema.js");
const storage = require("./storage.js");

const CONTENT = "content/site.json";
// Site kodunun doğrudan kullandığı dosyalar (silinmeleri engellenir)
const CODE_FILES = ["css/style.css", "js/shop.js", "js/game.js", "js/garment.js"];
const MAX_UPLOAD = 4 * 1024 * 1024; // Vercel istek sınırı 4.5 MB
const EXT = { jpg:"image/jpeg", jpeg:"image/jpeg", png:"image/png", webp:"image/webp", gif:"image/gif", avif:"image/avif", mp4:"video/mp4", webm:"video/webm" };

function send(res, status, data, headers = {}){
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  for (const k in headers) res.setHeader(k, headers[k]);
  res.end(JSON.stringify(data));
}
const fail = (res, status, error, extra) => send(res, status, { ok:false, error, ...extra });

async function readBody(req, limit){
  // Vercel gövdeyi önceden ayrıştırmış olabilir (req.body bir "getter"; bozuk JSON'da hata fırlatır)
  let pre;
  try { pre = req.body; } catch { const e = new Error("bad body"); e.status = 400; throw e; }
  if (pre !== undefined && pre !== null){
    if (Buffer.isBuffer(pre)) return pre;
    if (typeof pre === "string") return Buffer.from(pre);
    return Buffer.from(JSON.stringify(pre));
  }
  const chunks = []; let size = 0;
  for await (const ch of req){ size += ch.length; if (size > limit){ const e = new Error("too large"); e.status = 413; throw e; } chunks.push(ch); }
  return Buffer.concat(chunks);
}
async function readJSON(req, limit = 3 * 1024 * 1024){
  const buf = await readBody(req, limit);
  if (buf.length > limit){ const e = new Error("too large"); e.status = 413; throw e; }
  try { return JSON.parse(buf.toString("utf8") || "{}"); } catch { const e = new Error("bad json"); e.status = 400; throw e; }
}

// Türkçe karakterleri sadeleştirip güvenli dosya adı üretir
function slugify(name){
  const map = { ç:"c", ğ:"g", ı:"i", İ:"i", ö:"o", ş:"s", ü:"u", Ç:"c", Ğ:"g", Ö:"o", Ş:"s", Ü:"u" };
  return String(name).replace(/[çğıİöşüÇĞÖŞÜ]/g, ch => map[ch]).toLowerCase().normalize("NFKD").replace(/[^\w\s-]/g, "").replace(/[\s_]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").slice(0, 50) || "dosya";
}
// Dosya içeriği gerçekten uzantısıyla uyumlu mu? (sahte uzantıya karşı)
function sniff(buf, ext){
  const hex = buf.subarray(0, 16).toString("hex"), asc = buf.subarray(0, 16).toString("latin1");
  switch (ext){
    case "jpg": case "jpeg": return hex.startsWith("ffd8ff");
    case "png": return hex.startsWith("89504e470d0a1a0a");
    case "gif": return asc.startsWith("GIF8");
    case "webp": return asc.startsWith("RIFF") && asc.slice(8, 12) === "WEBP";
    case "avif": return asc.slice(4, 8) === "ftyp" && /avi[fs]/.test(asc.slice(8, 12));
    case "mp4": return asc.slice(4, 8) === "ftyp";
    case "webm": return hex.startsWith("1a45dfa3");
  }
  return false;
}
const today = () => new Date().toISOString().slice(0, 10);

async function handler(req, res, deps = {}){
  const url = new URL(req.url, "http://x"), a = url.searchParams.get("a") || "", method = req.method;
  try {
    // CSRF: değişiklik yapan istekler özel başlık ister ve aynı kökenden gelmelidir
    if (method === "POST"){
      if (req.headers["x-tufu-admin"] !== "1") return fail(res, 403, "Geçersiz istek");
      const origin = req.headers.origin;
      if (origin && new URL(origin).host !== req.headers.host) return fail(res, 403, "Geçersiz köken");
    } else if (method !== "GET") return fail(res, 405, "Desteklenmeyen yöntem");

    const cfg = auth.config();
    if (a === "session" && method === "GET") return send(res, 200, { ok:true, authed: auth.isAuthed(req), configured: cfg.ready });

    if (a === "login" && method === "POST"){
      if (!cfg.ready) return fail(res, 503, "Admin girişi henüz ayarlanmamış (ADMIN_EMAIL / ADMIN_PASSWORD)");
      const lock = auth.lockedFor(req);
      if (lock) return fail(res, 429, `Çok fazla hatalı deneme. ${lock} dakika sonra tekrar deneyin.`);
      const b = await readJSON(req, 10000);
      if (!auth.checkCredentials(b.email, b.password)){
        auth.recordFail(req);
        await new Promise(r => setTimeout(r, deps.failDelay ?? 600));
        return fail(res, 401, "E-posta veya şifre hatalı");
      }
      auth.clearFails(req);
      return send(res, 200, { ok:true }, { "Set-Cookie": auth.sessionCookie(req, auth.createToken()) });
    }
    if (a === "logout" && method === "POST") return send(res, 200, { ok:true }, { "Set-Cookie": auth.clearCookie(req) });

    // ---- bundan sonrası giriş gerektirir
    if (!auth.isAuthed(req)) return fail(res, 401, auth.parseCookies(req)[auth.COOKIE] ? "Oturum süresi doldu, lütfen tekrar giriş yapın" : "Giriş yapmanız gerekiyor");
    const store = deps.storage || storage.fromEnv();

    if (a === "content" && method === "GET"){
      const ref = url.searchParams.get("ref");
      if (ref && !/^[\w-]{6,64}$/.test(ref)) return fail(res, 400, "Geçersiz sürüm");
      const f = await store.readText(CONTENT, ref || undefined);
      if (!f) return fail(res, 404, ref ? "Bu sürüm bulunamadı" : "İçerik dosyası bulunamadı");
      const live = ref ? await store.readText(CONTENT) : f;
      return send(res, 200, { ok:true, content: JSON.parse(f.text), base: live && live.sha, storage: store.kind });
    }
    if (a === "diag" && method === "POST"){
      const e = process.env, d = store.diag ? await store.diag() : { kind: store.kind };
      return send(res, 200, { ok:true, ...d, deploy: { env: e.VERCEL_ENV || "yerel", commit: (e.VERCEL_GIT_COMMIT_SHA || "").slice(0, 7) || null } });
    }
    if (a === "media" && method === "GET") return send(res, 200, { ok:true, files: await store.listMedia() });
    if (a === "history" && method === "GET") return send(res, 200, { ok:true, items: await store.history(CONTENT, 30) });

    if (a === "upload" && method === "POST"){
      const name = url.searchParams.get("name") || "";
      const m = /^(.*?)\.([a-z0-9]+)$/i.exec(name); const ext = m && m[2].toLowerCase();
      if (!ext || !EXT[ext]) return fail(res, 400, "Bu dosya türü desteklenmiyor. JPG, PNG, WEBP, GIF, AVIF, MP4 veya WEBM yükleyin.");
      let buf;
      try { buf = await readBody(req, MAX_UPLOAD); } catch (e){ if (e.status === 413) return fail(res, 413, "Dosya çok büyük (en fazla 4 MB). Videoyu sıkıştırıp tekrar deneyin."); throw e; }
      if (buf.length > MAX_UPLOAD) return fail(res, 413, "Dosya çok büyük (en fazla 4 MB). Videoyu sıkıştırıp tekrar deneyin.");
      if (!buf.length) return fail(res, 400, "Dosya boş");
      if (!sniff(buf, ext)) return fail(res, 400, "Dosya içeriği uzantısıyla uyuşmuyor");
      const stamp = new Date().toISOString().replace(/\D/g, "").slice(0, 14);
      const p = `media/uploads/${stamp}-${slugify(m[1])}.${ext === "jpeg" ? "jpg" : ext}`;
      const sha = await store.createBlob(buf);
      return send(res, 200, { ok:true, path:p, sha, size:buf.length });
    }

    if (a === "save" && method === "POST"){
      const b = await readJSON(req);
      const v = validate(b.content);
      if (!v.ok) return fail(res, 422, "Bazı alanlarda hata var", { errors: v.errors.slice(0, 50) });
      const cur = await store.readText(CONTENT);
      if (cur && b.base && cur.sha !== b.base && !b.force)
        return fail(res, 409, "İçerik siz düzenlerken başka bir yerden değiştirildi.", { conflict:true });
      const json = JSON.stringify(v.value, null, 2) + "\n";
      const files = [{ path:CONTENT, content:json }];
      const out = render.renderAll(v.value, today());
      for (const k in out) files.push({ path:k, content:out[k] });
      // silinen sayfaların dosyalarını kaldır
      const old = cur ? (() => { try { return JSON.parse(cur.text); } catch { return {}; } })() : {};
      const now = new Set(v.value.pages.map(p => p.slug));
      (old.pages || []).forEach(p => { if (p && /^[a-z0-9-]+$/.test(p.slug) && !now.has(p.slug)) files.push({ path:p.slug + ".html", delete:true }); });
      // yalnızca içerikte gerçekten kullanılan yüklemeler eklenir
      for (const u of Array.isArray(b.uploads) ? b.uploads : []){
        if (!u || !/^media\/uploads\/[a-z0-9-]+\.(jpg|png|webp|gif|avif|mp4|webm)$/.test(u.path) || !/^[0-9a-f]{40}$/.test(u.sha)) continue;
        if (json.includes(`"${u.path}"`)) files.push({ path:u.path, blobSha:u.sha });
      }
      const note = String(b.note || "").replace(/[\r\n]+/g, " ").trim().slice(0, 100);
      const r = await store.commit(files, `Admin paneli: ${note || "içerik güncellendi"}`);
      const after = await store.readText(CONTENT);
      return send(res, 200, { ok:true, changed:r.changed, commit:r.commit, base: after && after.sha, version: render.version(v.value), content: v.value });
    }

    if (a === "deleteMedia" && method === "POST"){
      const b = await readJSON(req), p = String(b.path || "");
      if (!/^media\/[a-z0-9_.\/-]+$/i.test(p) || p.includes("..") || !storage.MEDIA_RE.test(p)) return fail(res, 400, "Sadece media klasöründeki görsel/videolar silinebilir");
      const cur = await store.readText(CONTENT);
      if (cur && cur.text.includes(`"${p}"`)) return fail(res, 409, "Bu dosya sitede kullanılıyor. Önce kullanıldığı alandan kaldırıp kaydedin.");
      for (const f of CODE_FILES){ const t = await store.readText(f); if (t && t.text.includes(p)) return fail(res, 409, "Bu dosya site tasarımında kullanılıyor, silinemez."); }
      const exists = (await store.listMedia()).some(m => m.path === p);
      if (!exists) return fail(res, 404, "Dosya bulunamadı");
      const r = await store.commit([{ path:p, delete:true }], `Admin paneli: ${p.split("/").pop()} silindi`);
      return send(res, 200, { ok:true, changed:r.changed, commit:r.commit, base: cur && cur.sha });
    }

    return fail(res, 404, "Bilinmeyen işlem");
  } catch (e){
    if (e.status === 413) return fail(res, 413, "İstek çok büyük");
    if (e.status === 400) return fail(res, 400, "Geçersiz istek");
    if (e instanceof storage.StorageError) return fail(res, e.status, e.message);
    console.error("[admin]", e);
    return fail(res, 500, "Sunucu hatası: " + (e.message || "bilinmiyor"));
  }
}

module.exports = { handler, slugify, sniff, readBody };
