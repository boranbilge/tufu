// Sayfa üretici testleri
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const R = require("../lib/render.js");
const { ROOT } = require("./helpers.js");

const base = () => JSON.parse(fs.readFileSync(path.join(ROOT, "content/site.json"), "utf8"));
const productsOf = js => { const ctx = { window:{} }; vm.runInNewContext(js, ctx); return ctx.window; };
const ldOf = html => JSON.parse(/<script type="application\/ld\+json">(.*?)<\/script>/s.exec(html)[1]);

test("depodaki üretilmiş dosyalar content/site.json ile güncel", () => {
  const out = R.renderAll(base(), "X");
  for (const f of Object.keys(out).filter(f => f !== "sitemap.xml")){
    assert.equal(fs.readFileSync(path.join(ROOT, f), "utf8").replace(/\r\n/g, "\n"), out[f], `${f} güncel değil: npm run build:pages çalıştırın`);
  }
});

test("anasayfa tüm bölümleri ve gerekli elemanları içerir", () => {
  const html = R.renderIndex(base());
  for (const id of ["productRail", "heroStage", "gStage", "gLaunch", "productSheet", "drawer", "cartItems", "checkout", "mbar"])
    assert.match(html, new RegExp(`id="${id}"`), id);
  for (const s of ['id="koleksiyon"', 'id="videolar"', 'id="vitrin"', 'id="oyun"', 'id="detay"', 'id="isikli-kurk"', 'id="sss"', 'id="pazaryeri"'])
    assert.ok(html.includes(s), s);
  assert.match(html, /<meta name="tufu-version" content="[0-9a-f]{8}">/);
  assert.match(html, /<script src="js\/products\.js\?v=[0-9a-f]{8}"><\/script>/);
});

test("biçim: *italik*, **kalın**, yeni satır ve HTML kaçışı", () => {
  assert.equal(R.rich("Işığını\n*giy.*"), "Işığını<br><em>giy.</em>");
  assert.equal(R.rich("**kalın** ve *ince*"), "<strong>kalın</strong> ve <em>ince</em>");
  assert.equal(R.rich("<script>alert(1)</script>"), "&lt;script&gt;alert(1)&lt;/script&gt;");
  assert.equal(R.esc('a"b&c'), "a&quot;b&amp;c");
});

test("kötü niyetli metin ve linkler sayfaya zararsız basılır", () => {
  const c = base();
  c.hero.title = '<img src=x onerror=alert(1)>';
  c.hero.cta1.href = "javascript:alert(1)";
  c.nav[0].href = '"><script>alert(2)</script>';
  c.products[0].name = '<b onclick="x">Bulut</b>';
  const html = R.renderIndex(c);
  assert.ok(!html.includes("<img src=x"));
  assert.ok(!html.includes("javascript:alert"));
  assert.ok(!html.includes("<script>alert(2)"));
  const js = R.renderProductsJS(c);
  assert.ok(!/<b onclick/.test(productsOf(js).PRODUCTS[0].name));
});

test("güvenli link kontrolü", () => {
  for (const ok of ["https://a.com", "/kvkk", "#sss", "media/a.jpg", "mailto:a@b.c", "tel:+90532"]) assert.ok(R.isSafeUrl(ok), ok);
  for (const bad of ["javascript:alert(1)", " JavaScript:x", "data:text/html,x", "vbscript:x", "//evil.com", ""]) assert.ok(!R.isSafeUrl(bad), bad);
});

test("gizlenen bölümler ve menü linkleri çıkmaz, sıra uygulanır", () => {
  const c = base();
  c.sections.find(s => s.id === "oyun").visible = false;
  c.sections.find(s => s.id === "sss").visible = false;
  c.sections = [c.sections.find(s => s.id === "detay"), ...c.sections.filter(s => s.id !== "detay")];
  const html = R.renderIndex(c);
  assert.ok(!html.includes('id="gStage"'));
  assert.ok(!html.includes('href="#oyun"'), "oyun linkleri (menü + vitrin) gizlenmeli");
  assert.ok(!html.includes('id="sss"'));
  assert.ok(!ldOf(html)["@graph"].some(g => g["@type"] === "FAQPage"), "SSS gizliyse FAQ şeması da çıkmamalı");
  assert.ok(html.indexOf('id="detay"') < html.indexOf('id="koleksiyon"'));
});

test("ürünler: gizli ürün çıkmaz, tükendi işaretlenir, fiyat ve şema doğru", () => {
  const c = base();
  c.products[1].active = false;
  c.products[0].soldOut = true;
  c.products[0].price = 12345;
  const w = productsOf(R.renderProductsJS(c));
  assert.equal(w.PRODUCTS.length, c.products.length - 1);
  assert.ok(!w.PRODUCTS.some(p => p.id === c.products[1].id));
  assert.equal(w.PRODUCTS[0].soldOut, true);
  assert.equal(w.TUFU_WHATSAPP, c.contact.whatsapp);
  const ld = ldOf(R.renderIndex(c))["@graph"].find(g => g["@type"] === "ItemList");
  assert.equal(ld.itemListElement[0].item.offers.availability, "https://schema.org/OutOfStock");
  assert.equal(ld.itemListElement[0].item.offers.price, "12345");
  assert.equal(R.price(12345), "₺12.345");
  assert.equal(R.price(990), "₺990");
});

test("vitrin butonu ürün fiyatını otomatik alır; ürün yoksa buton çıkmaz", () => {
  const c = base(); const y = c.products.find(p => p.id === c.showcase.productId);
  y.price = 2500;
  assert.match(R.renderIndex(c), /data-open-product="yildiz">Yıldız'ı incele · ₺2\.500</);
  y.active = false;
  assert.ok(!R.renderIndex(c).includes("data-open-product="));
});

test("pazaryeri: linki olan yeni sekmede açılır, olmayan 'yakında'", () => {
  const c = base();
  c.market.stores[0].url = "https://www.trendyol.com/magaza/tufu";
  const html = R.renderIndex(c);
  assert.match(html, /href="https:\/\/www\.trendyol\.com\/magaza\/tufu" target="_blank" rel="noopener"/);
  assert.match(html, /href="#koleksiyon" title="Mağaza linki yakında"[^>]*aria-label="TUFU Hepsiburada/);
  assert.equal(productsOf(R.renderProductsJS(c)).TUFU_STORES.trendyol, "https://www.trendyol.com/magaza/tufu");
});

test("önizleme modu ürünleri sayfa içine gömer ve </script> kaçırılır", () => {
  const c = base(); c.products[0].desc = "a </script><script>alert(1)</script>";
  const html = R.renderIndex(c, { inlineProducts:true });
  assert.ok(!html.includes('src="js/products.js'));
  assert.equal((html.match(/<\/script>/gi) || []).length, (html.match(/<script/gi) || []).length);
});

test("sayfa gövdesi temizleyici: tehlikeli içerik atılır, biçim korunur", () => {
  const dirty = `<h2>Başlık</h2><p onclick="x()">Metin <strong>kalın</strong> <a href="javascript:alert(1)">kötü</a> <a href="/kvkk" target="_blank">iyi</a></p>
    <script>alert(1)</script><style>body{}</style><iframe src="x"></iframe><img src=x onerror=alert(1)><table class="ft"><tr><th>A</th><td>B</td></tr></table><!-- yorum -->`;
  const out = R.sanitizeHTML(dirty);
  assert.ok(out.includes("<h2>Başlık</h2>"));
  assert.ok(out.includes("<strong>kalın</strong>"));
  assert.ok(out.includes('<a href="/kvkk" target="_blank" rel="noopener">iyi</a>'));
  assert.ok(out.includes('<table class="ft">'));
  for (const bad of ["onclick", "javascript:", "<script", "alert(1)</", "<style", "<iframe", "<img", "onerror", "yorum"]) assert.ok(!out.includes(bad), bad);
});

test("yasal sayfa ve site haritası", () => {
  const c = base(), pg = c.pages.find(p => p.slug === "kvkk");
  const html = R.renderPage(c, pg);
  assert.match(html, /<title>KVKK Aydınlatma Metni \| TUFU Collection<\/title>/);
  assert.match(html, /<link rel="canonical" href="https:\/\/www\.tufucollection\.com\.tr\/kvkk">/);
  assert.ok(html.includes("Son güncelleme: " + pg.updated));
  const sm = R.renderSitemap(c, "2026-12-17");
  assert.equal((sm.match(/<url>/g) || []).length, 1 + c.pages.length);
  assert.ok(sm.includes("<loc>https://www.tufucollection.com.tr/kvkk</loc><lastmod>2026-12-17</lastmod>"));
});

test("sürüm parmak izi içerik değişince değişir", () => {
  const a = base(), b = base(); b.hero.lead += "!";
  assert.equal(R.version(a), R.version(base()));
  assert.notEqual(R.version(a), R.version(b));
});

test("firma etiketleri: kaçış, boş değer, bilinmeyen etiket, telefon", () => {
  const c = base();
  c.company = { name:"A & B <x>", email:"", phone:"" };
  const out = R.fillTokens("<p>{{unvan}}|{{eposta}}|{{telefon}}|{{bilinmeyen}}|{{ site }}</p>", c);
  assert.equal(out, "<p>A &amp; B &lt;x&gt;|—|0532 551 19 91|{{bilinmeyen}}|tufucollection.com.tr</p>");
  c.company.phone = "0212 000 00 00";
  assert.match(R.fillTokens("{{telefon}}", c), /0212 000 00 00/);
  // yasal sayfalarda eski köşeli parantezli yer tutucular kalmamış olmalı
  base().pages.forEach(p => assert.ok(!/\[[A-ZÇĞİÖŞÜ ]{4,}/.test(p.body), p.slug));
});

test("robots.txt her bot için /admin ve /api'yi kapatır; 404 sayfası noindex", () => {
  const r = R.renderRobots(base());
  assert.equal((r.match(/User-agent:/g) || []).length, (r.match(/Disallow: \/admin/g) || []).length);
  const nf = R.render404(base());
  assert.match(nf, /noindex/); assert.ok(!/rel="canonical"/.test(nf));
});
