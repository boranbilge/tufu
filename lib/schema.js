// İçerik doğrulama: admin panelinden gelen veriyi kontrol eder ve temizler.
// Hatalar Türkçe ve alan yoluyla döner; hata varsa hiçbir şey yayınlanmaz.
"use strict";
const { isSafeUrl, SECTION_IDS } = require("./render.js");

const TYPES = ["yelek", "ceket", "crop", "powerbank"];
const LEDS = ["gokkusagi", "pembe", "buz", "altin", "lila"];
const MODES = ["sabit", "yanip", "kayan"];
const RESERVED = ["index", "admin", "api", "content", "lib", "js", "css", "media", "assets", "scripts", "tests", "sitemap", "robots", "favicon", "site", "llms", "404", "500"];
const MEDIA = /^(media|assets)\/[A-Za-z0-9_\-./]+\.(jpe?g|png|webp|gif|avif|mp4|webm|svg)$/i;
const HEX = /^#[0-9a-f]{6}$|^#[0-9a-f]{3}$/i;

function validate(input){
  const errors = [];
  const err = (path, msg) => errors.push({ path, msg });
  const obj = v => v && typeof v === "object" && !Array.isArray(v) ? v : {};
  const arr = v => Array.isArray(v) ? v : [];
  // Düz metin: HTML etiketi yasak (sayfaya güvenle basılsın)
  const str = (v, path, { max = 400, required = false, label = path } = {}) => {
    let s = v == null ? "" : String(v);
    s = s.replace(/\r\n/g, "\n").trim();
    if (required && !s) err(path, `${label} boş olamaz`);
    if (s.length > max) err(path, `${label} en fazla ${max} karakter olabilir (şu an ${s.length})`);
    if (/<\s*\/?\s*[a-z!]/i.test(s)) err(path, `${label} içinde HTML etiketi (<...>) kullanılamaz`);
    return s;
  };
  const link = (v, path, label, required = false) => {
    const s = str(v, path, { max:500, label, required });
    if (s && !isSafeUrl(s)) err(path, `${label} geçerli bir link değil (https://..., /sayfa veya #bolum olmalı)`);
    if (s && /^www\./i.test(s)) err(path, `${label} https:// ile başlamalı`);
    return s;
  };
  const media = (v, path, label, required = false) => {
    const s = str(v, path, { max:300, label, required });
    if (s && !MEDIA.test(s) && !/^https:\/\//i.test(s)) err(path, `${label}: geçersiz dosya yolu`);
    if (s.includes("..")) err(path, `${label}: geçersiz dosya yolu`);
    return s;
  };
  const bool = (v, def) => v === undefined ? def : v === true;

  const c = obj(input), out = {};

  const seo = obj(c.seo);
  out.seo = {
    siteUrl: link(seo.siteUrl || "https://tufucollection.com.tr", "seo.siteUrl", "Site adresi", true),
    title: str(seo.title, "seo.title", { max:120, required:true, label:"Sayfa başlığı (SEO)" }),
    description: str(seo.description, "seo.description", { max:320, required:true, label:"Açıklama (SEO)" }),
    keywords: str(seo.keywords, "seo.keywords", { max:400, label:"Anahtar kelimeler" }),
    ogTitle: str(seo.ogTitle, "seo.ogTitle", { max:120, label:"Paylaşım başlığı" }),
    ogDescription: str(seo.ogDescription, "seo.ogDescription", { max:320, label:"Paylaşım açıklaması" }),
    ogImage: media(seo.ogImage || "assets/og.jpg", "seo.ogImage", "Paylaşım görseli"),
    orgDescription: str(seo.orgDescription, "seo.orgDescription", { max:320, label:"Marka açıklaması" }),
  };
  if (out.seo.siteUrl && !/^https:\/\//i.test(out.seo.siteUrl)) err("seo.siteUrl", "Site adresi https:// ile başlamalı");

  const ct = obj(c.contact);
  out.contact = { whatsapp: String(ct.whatsapp || "").replace(/\D/g, ""), whatsappMessage: str(ct.whatsappMessage, "contact.whatsappMessage", { max:300, label:"WhatsApp hazır mesajı" }) };
  if (out.contact.whatsapp && !/^90\d{10}$/.test(out.contact.whatsapp)) err("contact.whatsapp", "WhatsApp numarası 90 ile başlayan 12 haneli olmalı (ör. 905321234567)");
  if (!out.contact.whatsapp) err("contact.whatsapp", "WhatsApp numarası boş olamaz (siparişler buraya gelir)");

  const k = obj(c.company);
  out.company = {
    name: str(k.name, "company.name", { max:200, label:"Unvan" }), address: str(k.address, "company.address", { max:300, label:"Adres" }),
    taxOffice: str(k.taxOffice, "company.taxOffice", { max:100, label:"Vergi dairesi" }), taxNo: str(k.taxNo, "company.taxNo", { max:20, label:"Vergi no / TCKN" }),
    mersis: str(k.mersis, "company.mersis", { max:30, label:"MERSİS no" }), email: str(k.email, "company.email", { max:120, label:"E-posta" }).trim(),
    phone: str(k.phone, "company.phone", { max:30, label:"Telefon" }), hours: str(k.hours, "company.hours", { max:200, label:"Çalışma saatleri" }),
  };
  if (out.company.email && !/^[^\s@<>"]+@[^\s@<>"]+\.[a-z]{2,}$/i.test(out.company.email)) err("company.email", "E-posta adresi geçersiz (ör. info@tufucollection.com.tr)");
  if (out.company.taxNo && !/^\d{10,11}$/.test(out.company.taxNo.replace(/\s/g, ""))) err("company.taxNo", "Vergi no 10 haneli, TCKN 11 haneli olmalı");

  const an = obj(c.announce);
  out.announce = { enabled: bool(an.enabled, true), text: str(an.text, "announce.text", { max:160, label:"Duyuru metni" }) };
  out.snow = bool(c.snow, true);

  out.nav = arr(c.nav).slice(0, 8).map((l, i) => ({ label: str(obj(l).label, `nav.${i}.label`, { max:40, required:true, label:"Menü yazısı" }), href: link(obj(l).href, `nav.${i}.href`, "Menü linki", true) }));

  const h = obj(c.hero), cta = (x, p) => ({ label: str(obj(x).label, p + ".label", { max:50, label:"Buton yazısı" }), href: link(obj(x).href, p + ".href", "Buton linki") });
  out.hero = {
    kicker: str(h.kicker, "hero.kicker", { max:100, label:"Üst yazı" }),
    title: str(h.title, "hero.title", { max:80, required:true, label:"Ana başlık" }),
    lead: str(h.lead, "hero.lead", { max:300, label:"Alt metin" }),
    image: media(h.image, "hero.image", "Hero görseli"),
    imageAlt: str(h.imageAlt, "hero.imageAlt", { max:160, label:"Görsel açıklaması" }),
    cta1: cta(h.cta1, "hero.cta1"), cta2: cta(h.cta2, "hero.cta2"),
  };

  const mq = obj(c.marquee);
  out.marquee = { enabled: bool(mq.enabled, true), items: arr(mq.items).slice(0, 12).map((s, i) => str(s, `marquee.items.${i}`, { max:40, required:true, label:"Kayan yazı" })) };

  const seen = new Set();
  out.sections = arr(c.sections).filter(s => SECTION_IDS.includes(obj(s).id) && !seen.has(s.id) && seen.add(s.id)).map(s => ({ id:s.id, visible: s.visible !== false }));
  SECTION_IDS.forEach(id => { if (!seen.has(id)) out.sections.push({ id, visible:true }); });

  const head = (x, p, label) => ({ kicker: str(obj(x).kicker, p + ".kicker", { max:60, label:label + " üst yazı" }), title: str(obj(x).title, p + ".title", { max:100, required:true, label:label + " başlık" }) });

  out.collection = head(c.collection, "collection", "Koleksiyon");

  const rl = obj(c.reels);
  out.reels = { ...head(rl, "reels", "Videolar"), items: arr(rl.items).slice(0, 12).map((r, i) => { r = obj(r); const p = `reels.items.${i}`;
    return { video: media(r.video, p + ".video", "Video dosyası", true), poster: media(r.poster, p + ".poster", "Kapak görseli"), caption: str(r.caption, p + ".caption", { max:80, label:"Video yazısı" }), alt: str(r.alt, p + ".alt", { max:160, label:"Video açıklaması" }) }; }) };
  out.reels.items.forEach((r, i) => { if (r.video && !/\.(mp4|webm)$/i.test(r.video)) err(`reels.items.${i}.video`, "Video dosyası .mp4 veya .webm olmalı"); });

  const sc = obj(c.showcase);
  out.showcase = { ...head(sc, "showcase", "Vitrin"), text: str(sc.text, "showcase.text", { max:400, label:"Vitrin metni" }),
    cards: arr(sc.cards).slice(0, 6).map((k, i) => { k = obj(k); const p = `showcase.cards.${i}`;
      return { image: media(k.image, p + ".image", "Vitrin görseli", true), alt: str(k.alt, p + ".alt", { max:160, label:"Görsel açıklaması" }), label: str(k.label, p + ".label", { max:40, label:"Etiket" }), caption: str(k.caption, p + ".caption", { max:80, label:"Alt yazı" }) }; }),
    productId: str(sc.productId, "showcase.productId", { max:40, label:"Vitrin ürünü" }), ctaLabel: str(sc.ctaLabel, "showcase.ctaLabel", { max:50, label:"Ürün butonu" }), gameCta: str(sc.gameCta, "showcase.gameCta", { max:50, label:"Oyun butonu" }) };

  const g = obj(c.game);
  out.game = { ...head(g, "game", "Oyun"), launchTitle: str(g.launchTitle, "game.launchTitle", { max:80, label:"Oyun kart başlığı" }), launchText: str(g.launchText, "game.launchText", { max:300, label:"Oyun kart metni" }), launchButton: str(g.launchButton, "game.launchButton", { max:50, label:"Oyun butonu" }) };

  const list = (x, p, label, max, fn) => ({ ...head(x, p, label), items: arr(obj(x).items).slice(0, max).map((it, i) => fn(obj(it), `${p}.items.${i}`)) });
  out.features = list(c.features, "features", "Detaylar", 12, (f, p) => ({ title: str(f.title, p + ".title", { max:60, required:true, label:"Özellik başlığı" }), text: str(f.text, p + ".text", { max:300, label:"Özellik metni" }) }));
  out.guide = list(c.guide, "guide", "Rehber", 12, (f, p) => ({ title: str(f.title, p + ".title", { max:80, required:true, label:"Rehber başlığı" }), text: str(f.text, p + ".text", { max:1500, label:"Rehber metni" }) }));
  out.faq = list(c.faq, "faq", "SSS", 40, (f, p) => ({ q: str(f.q, p + ".q", { max:200, required:true, label:"Soru" }), a: str(f.a, p + ".a", { max:1500, required:true, label:"Cevap" }) }));

  const mk = obj(c.market), storeIds = new Set();
  out.market = { ...head(mk, "market", "Pazaryeri"), stores: arr(mk.stores).slice(0, 10).map((s, i) => { s = obj(s); const p = `market.stores.${i}`;
    const name = str(s.name, p + ".name", { max:30, required:true, label:"Mağaza adı" });
    let id = String(s.id || name).toLowerCase().replace(/[^a-z0-9]/g, "") || "magaza" + i; while (storeIds.has(id)) id += "x"; storeIds.add(id);
    const color = String(s.color || "#ff7ad1"); if (!HEX.test(color)) err(p + ".color", "Renk #RRGGBB biçiminde olmalı");
    const u = link(s.url, p + ".url", "Mağaza linki"); if (u && !/^https:\/\//i.test(u)) err(p + ".url", "Mağaza linki https:// ile başlamalı");
    return { id, name, url:u, color }; }) };

  const ft = obj(c.footer);
  out.footer = { tagline: str(ft.tagline, "footer.tagline", { max:80, label:"Alt bilgi sloganı" }), payBand: bool(ft.payBand, true), copyright: str(ft.copyright, "footer.copyright", { max:120, label:"Telif yazısı" }),
    links: arr(ft.links).slice(0, 12).map((l, i) => ({ label: str(obj(l).label, `footer.links.${i}.label`, { max:50, required:true, label:"Link yazısı" }), href: link(obj(l).href, `footer.links.${i}.href`, "Link adresi", true) })) };

  // ---- Ürünler
  const ids = new Set();
  out.products = arr(c.products).slice(0, 100).map((p, i) => {
    p = obj(p); const P = `products.${i}`, nm = p.name || `#${i + 1}`;
    const id = String(p.id || "").trim();
    if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(id)) err(P + ".id", `"${nm}": ürün kodu küçük harf, rakam ve tire olmalı (ör. bulut-mini)`);
    if (ids.has(id)) err(P + ".id", `"${nm}": ürün kodu "${id}" başka bir üründe de var`); ids.add(id);
    const price = Number(p.price);
    if (!Number.isFinite(price) || price < 0 || price > 1000000) err(P + ".price", `"${nm}": fiyat geçerli bir sayı olmalı`);
    const plain = (v, path, label, max) => { const s = str(v, path, { max, required:true, label:`"${nm}" ${label}` }); if (/[&"<>]/.test(s)) err(path, `"${nm}" ${label} içinde & " < > kullanılamaz`); return s; };
    const colors = arr(p.colors).slice(0, 12).map((cl, k) => { cl = arr(cl);
      const hex = String(cl[1] || ""); if (!HEX.test(hex)) err(`${P}.colors.${k}`, `"${nm}": renk kodu #RRGGBB olmalı`);
      const cn = plain(cl[0], `${P}.colors.${k}`, "renk adı", 30); if (cn.includes(".") || cn === "*") err(`${P}.colors.${k}`, `"${nm}": renk adında nokta veya * kullanılamaz`);
      return [cn, hex]; });
    if (!colors.length) err(P + ".colors", `"${nm}": en az bir renk olmalı`);
    const sizes = arr(p.sizes).slice(0, 15).map((s, k) => plain(s, `${P}.sizes.${k}`, "beden", 15));
    if (!sizes.length) err(P + ".sizes", `"${nm}": en az bir beden olmalı`);
    const keys = new Set(["*", ...colors.map(x => x[0])]);
    const mediaMap = (m, path, label) => { const r = {}; Object.entries(obj(m)).forEach(([k, v]) => { if (!v) return; if (!keys.has(k)) return; r[k] = media(v, `${path}.${k}`, `"${nm}" ${label}`); }); return r; };
    const gallery = {}; Object.entries(obj(p.gallery)).forEach(([k, a]) => { if (!keys.has(k)) return; const l = arr(a).filter(Boolean).slice(0, 20).map((v, j) => media(v, `${P}.gallery.${k}.${j}`, `"${nm}" galeri`)); if (l.length) gallery[k] = l; });
    let overlay = null;
    if (p.overlay && obj(p.overlay).src){ const o = obj(p.overlay); const n = (v, d) => { const x = Number(v); return Number.isFinite(x) ? Math.max(-50, Math.min(150, x)) : d; };
      overlay = { src: media(o.src, P + ".overlay.src", `"${nm}" oyun kürk görseli`), x:n(o.x, 20), y:n(o.y, 0), w:n(o.w, 60) }; }
    const pick = (v, list, d) => list.includes(v) ? v : d;
    return {
      id, active: p.active !== false, soldOut: p.soldOut === true,
      name: plain(p.name, P + ".name", "ürün adı", 40), sub: plain(p.sub, P + ".sub", "alt başlık", 80),
      seoName: str(p.seoName, P + ".seoName", { max:120, label:`"${nm}" SEO adı` }), seoDesc: str(p.seoDesc, P + ".seoDesc", { max:300, label:`"${nm}" SEO açıklaması` }),
      category: str(p.category || "Işıklı kürk", P + ".category", { max:40, label:`"${nm}" kategori` }),
      type: pick(p.type, TYPES, "ceket"), price: Math.round(price) || 0,
      badge: str(p.badge, P + ".badge", { max:20, label:`"${nm}" etiket` }),
      led: pick(p.led, LEDS, "gokkusagi"), mode: pick(p.mode, MODES, "kayan"),
      video: media(p.video, P + ".video", `"${nm}" video`),
      images: mediaMap(p.images, P + ".images", "ürün fotoğrafı"), models: mediaMap(p.models, P + ".models", "manken fotoğrafı"), gallery, overlay,
      colors, sizes,
      desc: str(p.desc, P + ".desc", { max:1000, required:true, label:`"${nm}" açıklama` }),
      feats: arr(p.feats).slice(0, 12).map((f, k) => str(f, `${P}.feats.${k}`, { max:120, required:true, label:`"${nm}" özellik` })),
    };
  });
  if (out.showcase.productId && !out.products.some(p => p.id === out.showcase.productId)) err("showcase.productId", "Vitrin için seçilen ürün bulunamadı");

  // ---- Sayfalar
  const slugs = new Set();
  out.pages = arr(c.pages).slice(0, 30).map((pg, i) => { pg = obj(pg); const P = `pages.${i}`;
    const slug = String(pg.slug || "").trim();
    if (!/^[a-z0-9][a-z0-9-]{1,60}$/.test(slug) || RESERVED.includes(slug)) err(P + ".slug", `Sayfa adresi "${slug}" geçersiz (küçük harf, rakam, tire)`);
    if (slugs.has(slug)) err(P + ".slug", `"${slug}" adresi iki sayfada kullanılıyor`); slugs.add(slug);
    const body = String(pg.body || ""); if (body.length > 100000) err(P + ".body", "Sayfa metni çok uzun");
    return { slug, title: str(pg.title, P + ".title", { max:120, required:true, label:"Sayfa başlığı" }), description: str(pg.description, P + ".description", { max:320, label:"Sayfa açıklaması" }),
      heading: str(pg.heading, P + ".heading", { max:150, label:"Sayfa ana başlığı" }), updated: str(pg.updated, P + ".updated", { max:40, label:"Güncelleme tarihi" }), body }; });

  return { ok: errors.length === 0, errors, value: out };
}

module.exports = { validate, TYPES, LEDS, MODES, MEDIA };
