// Admin girişi: e-posta + şifre ortam değişkenlerinden (ADMIN_EMAIL, ADMIN_PASSWORD) okunur, koda yazılmaz.
// Oturum: HMAC imzalı, HttpOnly + SameSite=Strict çerez (7 gün). Şifre değişince tüm oturumlar düşer.
"use strict";
const crypto = require("crypto");

const COOKIE = "tufu_admin";
const TTL = 7 * 24 * 3600; // saniye
const sha = s => crypto.createHash("sha256").update(String(s)).digest();

function config(){
  const email = (process.env.ADMIN_EMAIL || "").trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || "";
  const secret = process.env.SESSION_SECRET || (password ? sha("tufu-session:" + email + ":" + password).toString("hex") : "");
  return { email, password, secret, ready: !!(email && password) };
}

// Sabit zamanlı karşılaştırma (zamanlama saldırısına karşı)
const same = (a, b) => crypto.timingSafeEqual(sha(a), sha(b));

function checkCredentials(email, password){
  const c = config(); if (!c.ready) return false;
  const okE = same(String(email || "").trim().toLowerCase(), c.email);
  const okP = same(String(password || ""), c.password);
  return okE && okP;
}

const sign = (data, secret) => crypto.createHmac("sha256", secret).update(data).digest("base64url");
function createToken(now = Date.now()){
  const c = config(); const exp = Math.floor(now / 1000) + TTL;
  const data = `v1.${exp}.${crypto.randomBytes(9).toString("base64url")}`;
  return `${data}.${sign(data, c.secret)}`;
}
function verifyToken(token, now = Date.now()){
  const c = config(); if (!c.ready || !token) return false;
  const parts = String(token).split("."); if (parts.length !== 4 || parts[0] !== "v1") return false;
  const data = parts.slice(0, 3).join("."), mac = parts[3];
  const expect = sign(data, c.secret);
  if (mac.length !== expect.length || !crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(expect))) return false;
  return Number(parts[1]) > Math.floor(now / 1000);
}

function parseCookies(req){
  const out = {}; String(req.headers.cookie || "").split(";").forEach(p => { const i = p.indexOf("="); if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim()); });
  return out;
}
const isSecure = req => req.headers["x-forwarded-proto"] === "https" || !!(req.socket && req.socket.encrypted);
const sessionCookie = (req, token) => `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${TTL}${isSecure(req) ? "; Secure" : ""}`;
const clearCookie = req => `${COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${isSecure(req) ? "; Secure" : ""}`;
const isAuthed = req => verifyToken(parseCookies(req)[COOKIE]);

// Kaba kuvvet koruması (sunucu örneği başına): 5 hatalı denemede 15 dk kilit
const fails = new Map();
const ipOf = req => String(req.headers["x-forwarded-for"] || (req.socket && req.socket.remoteAddress) || "?").split(",")[0].trim();
function lockedFor(req){ const f = fails.get(ipOf(req)); return f && f.until > Date.now() ? Math.ceil((f.until - Date.now()) / 60000) : 0; }
function recordFail(req){ const ip = ipOf(req), f = fails.get(ip) || { n:0, until:0 }; f.n++; if (f.n >= 5){ f.until = Date.now() + 15 * 60000; f.n = 0; } fails.set(ip, f); }
const clearFails = req => fails.delete(ipOf(req));

module.exports = { config, checkCredentials, createToken, verifyToken, sessionCookie, clearCookie, isAuthed, parseCookies, lockedFor, recordFail, clearFails, COOKIE, _fails:fails };
