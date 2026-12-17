// Doğrulama ve giriş güvenliği testleri
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { validate } = require("../lib/schema.js");
const { ROOT, setEnv } = require("./helpers.js");

const base = () => JSON.parse(fs.readFileSync(path.join(ROOT, "content/site.json"), "utf8"));
const errs = c => validate(c).errors.map(e => e.path);

test("mevcut içerik geçerli ve doğrulama sonrası değişmiyor", () => {
  const c = base(), v = validate(c);
  assert.deepEqual(v.errors, []);
  assert.deepEqual(v.value, c);
});

test("zorunlu alanlar ve HTML yasağı", () => {
  const c = base(); c.seo.title = ""; c.hero.title = "<b>x</b>"; c.faq.items[0].a = "";
  const e = errs(c);
  assert.ok(e.includes("seo.title")); assert.ok(e.includes("hero.title")); assert.ok(e.includes("faq.items.0.a"));
});

test("WhatsApp numarası biçimi", () => {
  const c = base(); c.contact.whatsapp = "0532 551 19 91"; assert.ok(errs(c).includes("contact.whatsapp"));
  c.contact.whatsapp = "+90 532 551 19 91"; assert.deepEqual(errs(c), []);
  assert.equal(validate(c).value.contact.whatsapp, "905325511991");
});

test("linkler: javascript yasak, www için https uyarısı, mağaza linki https olmalı", () => {
  const c = base(); c.nav[0].href = "javascript:alert(1)"; c.hero.cta1.href = "www.x.com"; c.market.stores[0].url = "http://x.com";
  const e = errs(c);
  assert.ok(e.includes("nav.0.href")); assert.ok(e.includes("hero.cta1.href")); assert.ok(e.includes("market.stores.0.url"));
});

test("medya yolları: dizin dışına çıkma ve tuhaf uzantılar engellenir", () => {
  const c = base(); c.hero.image = "../../etc/passwd"; c.showcase.cards[0].image = "media/x.exe"; c.reels.items[0].video = "media/x.jpg";
  const e = errs(c);
  assert.ok(e.includes("hero.image")); assert.ok(e.includes("showcase.cards.0.image")); assert.ok(e.includes("reels.items.0.video"));
});

test("ürün kuralları: kod, tekrar, fiyat, renk, beden", () => {
  const c = base();
  c.products[1].id = c.products[0].id;
  c.products[2].id = "Büyük Harf";
  c.products[3].price = -5;
  c.products[4].colors = [];
  c.products[5].sizes = [];
  c.products[6].colors[0][1] = "kırmızı";
  c.products[7].name = 'A "B"';
  const e = errs(c);
  for (const p of ["products.1.id", "products.2.id", "products.3.price", "products.4.colors", "products.5.sizes", "products.6.colors.0", "products.7.name"]) assert.ok(e.includes(p), p);
});

test("ürün: bilinmeyen tür/LED varsayılana döner, silinmiş renge ait görsel atılır", () => {
  const c = base(); c.products[0].type = "uzay"; c.products[0].led = "mor"; c.products[0].images = { "Beyaz":"media/bulut.jpg", "Silinmiş":"media/x.jpg" };
  const v = validate(c);
  assert.equal(v.value.products[0].type, "ceket"); assert.equal(v.value.products[0].led, "gokkusagi");
  assert.deepEqual(v.value.products[0].images, { "Beyaz":"media/bulut.jpg" });
});

test("vitrin ürünü silinmişse hata", () => {
  const c = base(); c.showcase.productId = "yok-boyle"; assert.ok(errs(c).includes("showcase.productId"));
});

test("sayfa adresi: ayrılmış isimler ve tekrar engellenir", () => {
  const c = base(); c.pages[0].slug = "admin"; c.pages[3].slug = "404"; c.pages[1].slug = c.pages[2].slug;
  const e = errs(c); assert.ok(e.includes("pages.0.slug")); assert.ok(e.includes("pages.2.slug")); assert.ok(e.includes("pages.3.slug"));
});

test("eksik bölüm listesi tamamlanır, bilinmeyen bölüm atılır", () => {
  const c = base(); c.sections = [{ id:"sss", visible:false }, { id:"hack" }];
  const v = validate(c).value.sections;
  assert.equal(v[0].id, "sss"); assert.equal(v[0].visible, false); assert.equal(v.length, 8); assert.ok(!v.some(s => s.id === "hack"));
});

test("çöp girdi çökmeye yol açmaz", () => {
  for (const x of [null, 5, "x", [], { products:"x", pages:{}, nav:null }]) assert.equal(validate(x).ok, false);
});

// ---- giriş
test("giriş bilgisi kontrolü: e-posta büyük/küçük harf ve boşluk duyarsız, şifre duyarlı", () => {
  setEnv("/tmp"); const auth = require("../lib/auth.js");
  assert.ok(auth.checkCredentials("  TEST@tufu.local ", "Test-Sifre-123"));
  assert.ok(!auth.checkCredentials("test@tufu.local", "test-sifre-123"));
  assert.ok(!auth.checkCredentials("baska@tufu.local", "Test-Sifre-123"));
  assert.ok(!auth.checkCredentials("", ""));
});

test("oturum anahtarı: geçerli, değiştirilmiş, süresi dolmuş, şifre değişince geçersiz", () => {
  setEnv("/tmp"); const auth = require("../lib/auth.js");
  const t = auth.createToken();
  assert.ok(auth.verifyToken(t));
  const parts = t.split("."); parts[1] = String(+parts[1] + 999999);
  assert.ok(!auth.verifyToken(parts.join(".")), "son kullanma tarihi değiştirilmiş anahtar reddedilmeli");
  assert.ok(!auth.verifyToken(t.slice(0, -2) + "xx"));
  assert.ok(!auth.verifyToken(t, Date.now() + 8 * 24 * 3600 * 1000), "7 günden eski anahtar reddedilmeli");
  assert.ok(!auth.verifyToken("rastgele")); assert.ok(!auth.verifyToken(""));
  process.env.ADMIN_PASSWORD = "yeni-sifre";
  assert.ok(!auth.verifyToken(t), "şifre değişince eski oturumlar düşmeli");
  setEnv("/tmp");
});

test("ayar yoksa kimse giremez", () => {
  const auth = require("../lib/auth.js");
  delete process.env.ADMIN_PASSWORD;
  assert.ok(!auth.checkCredentials("test@tufu.local", ""));
  assert.equal(auth.config().ready, false);
  setEnv("/tmp");
});

test("çerez güvenli bayraklarla ayarlanır", () => {
  setEnv("/tmp"); const auth = require("../lib/auth.js");
  const c = auth.sessionCookie({ headers:{ "x-forwarded-proto":"https" } }, "abc");
  for (const f of ["HttpOnly", "SameSite=Strict", "Secure", "Path=/"]) assert.ok(c.includes(f), f);
});
