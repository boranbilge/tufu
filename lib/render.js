// TUFU sayfa üretici: content/site.json -> index.html, js/products.js, yasal sayfalar, sitemap.xml
// Hem sunucuda (Node, admin kaydında) hem tarayıcıda (admin canlı önizleme) çalışır. Bağımlılık yok.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.TufuRender = factory();
})(typeof self !== "undefined" ? self : this, function () {
"use strict";

// ---------- yardımcılar ----------
const esc = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;" }[c]));
// Basit biçim: *italik altın*  **kalın**  yeni satır -> <br>
const rich = s => esc(s).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/\*(.+?)\*/g, "<em>$1</em>").replace(/\r?\n/g, "<br>");
const SAFE_URL = /^(https?:\/\/|mailto:|tel:|#|\/(?!\/)|[\w\-.%]+(\/|$|\?|#|\.))/i;
const isSafeUrl = u => { const s = String(u == null ? "" : u).trim(); return s !== "" && SAFE_URL.test(s) && !/^\s*(javascript|data|vbscript):/i.test(s); };
const url = (u, fb = "#") => isSafeUrl(u) ? esc(String(u).trim()) : fb;
const price = n => "₺" + String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
const abs = (site, p) => /^https?:\/\//i.test(p) ? p : site.replace(/\/$/, "") + "/" + String(p).replace(/^\/+/, "");
const jsonLD = o => JSON.stringify(o).replace(/</g, "\\u003c");
// FNV-1a: içeriğin kısa parmak izi (yayın kontrolü için <meta name="tufu-version">)
function hash(str){ let h = 0x811c9dc5; for (let i = 0; i < str.length; i++){ h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16).padStart(8, "0"); }
const version = content => hash(JSON.stringify(content));

const WA_SVG = (fill, size) => `<svg viewBox="0 0 32 32" width="${size}" height="${size}" aria-hidden="true"><path fill="${fill}" d="M16 3C8.8 3 3 8.7 3 15.8c0 2.5.7 4.9 2 7L3 29l6.4-2c2 1.1 4.3 1.7 6.6 1.7 7.2 0 13-5.7 13-12.8S23.2 3 16 3Zm0 23.4c-2.1 0-4.1-.6-5.9-1.7l-.4-.3-3.8 1.2 1.2-3.7-.3-.4c-1.2-1.8-1.9-3.9-1.9-6.1C4.9 9.8 9.9 5 16 5s11.1 4.8 11.1 10.8S22.1 26.4 16 26.4Zm6.1-8c-.3-.2-2-1-2.3-1.1-.3-.1-.5-.2-.8.2-.2.3-.9 1.1-1.1 1.3-.2.2-.4.3-.7.1-.3-.2-1.4-.5-2.7-1.7-1-.9-1.7-2-1.9-2.3-.2-.3 0-.5.2-.7l.5-.6c.2-.2.2-.4.3-.6.1-.2 0-.5 0-.6l-1.1-2.6c-.3-.7-.6-.6-.8-.6h-.7c-.2 0-.6.1-.9.4-.3.3-1.2 1.1-1.2 2.8s1.2 3.3 1.4 3.5c.2.2 2.4 3.6 5.8 5 2.8 1.1 3.4.9 4 .8.6-.1 2-.8 2.3-1.6.3-.8.3-1.5.2-1.6-.1-.2-.3-.3-.7-.4Z"/></svg>`;
const LOGO = href => `<a href="${href}" class="logo" aria-label="TUFU Collection ana sayfa"><span class="lw">TUFU<i></i></span><small>COLLECTION</small></a>`;

const SECTION_IDS = ["koleksiyon", "videolar", "vitrin", "oyun", "detay", "rehber", "sss", "pazaryeri"];
const SECTION_NAMES = { koleksiyon:"Koleksiyon (ürünler)", videolar:"Gece çekimleri (videolar)", vitrin:"Vitrin", oyun:"TUFU Game", detay:"Detaylar", rehber:"Rehber", sss:"SSS", pazaryeri:"Pazaryerleri" };
// Bölüm görünür mü? (bölüm listesinde yoksa görünür sayılır)
const visible = (c, id) => { const s = (c.sections || []).find(x => x.id === id); return !s || s.visible !== false; };
// "#oyun" gibi bir bölüm linki, o bölüm gizliyse gösterilmez
const linkVisible = (c, href) => { const m = /^#([\w-]+)$/.exec(href || ""); if (!m) return true;
  const id = m[1] === "isikli-kurk" ? "rehber" : m[1]; return !SECTION_IDS.includes(id) || visible(c, id); };
const activeProducts = c => (c.products || []).filter(p => p.active !== false);
const firstImage = p => {
  const pick = m => m && (Object.values(m).find(Boolean));
  const g = p.gallery && Object.values(p.gallery).find(a => a && a.length);
  return pick(p.images) || pick(p.models) || (g && g.find(x => !/\.(mp4|webm)$/i.test(x))) || null;
};

// ---------- Firma bilgileri: yasal sayfalardaki {{etiket}}'ler bunlarla doldurulur ----------
const co = c => c.company || {};
function phoneOf(c){
  const p = (co(c).phone || "").trim(); if (p) return p;
  const w = String((c.contact || {}).whatsapp || ""); return /^90\d{10}$/.test(w) ? `0${w.slice(2, 5)} ${w.slice(5, 8)} ${w.slice(8, 10)} ${w.slice(10)}` : "";
}
const hostOf = c => c.seo.siteUrl.replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, "");
function tokens(c){
  const k = co(c), w = String((c.contact || {}).whatsapp || "");
  return { unvan:k.name, adres:k.address, vergi_dairesi:k.taxOffice, vergi_no:k.taxNo, mersis:k.mersis, eposta:k.email,
    telefon:phoneOf(c), calisma_saatleri:k.hours, site:hostOf(c), whatsapp_link: w ? "https://wa.me/" + w : "" };
}
const TOKEN_NAMES = ["unvan", "adres", "vergi_dairesi", "vergi_no", "mersis", "eposta", "telefon", "calisma_saatleri", "site", "whatsapp_link"];
// Boş bilgi "—" olarak görünür; e-posta otomatik link olur
function fillTokens(html, c){
  const t = tokens(c);
  return html.replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (m, k) => {
    if (!(k in t)) return m;
    const v = String(t[k] || "").trim();
    if (!v) return k === "whatsapp_link" ? "#" : "—";
    return esc(v);
  });
}
function orgContact(c){
  const k = co(c), o = {};
  if (k.email) o.email = k.email;
  const tel = phoneOf(c); if (tel) o.telephone = "+90" + tel.replace(/\D/g, "").replace(/^0/, "");
  if (k.name) o.legalName = k.name;
  if (k.address) o.address = { "@type":"PostalAddress", streetAddress:k.address, addressCountry:"TR" };
  return o;
}

// ---------- JSON-LD (Google / yapay zekâ aramaları) ----------
function schema(c){
  const S = c.seo.siteUrl.replace(/\/$/, "") + "/";
  const graph = [
    { "@type":"Organization", "@id":S+"#org", name:"TUFU Collection", alternateName:"TUFU", url:S, logo:S+"assets/icons/icon-512.png", description:c.seo.orgDescription || c.seo.description, areaServed:"TR", ...orgContact(c) },
    { "@type":"WebSite", "@id":S+"#site", url:S, name:"TUFU Collection", inLanguage:"tr-TR", publisher:{ "@id":S+"#org" } },
    { "@type":"OnlineStore", name:"TUFU Collection", url:S, parentOrganization:{ "@id":S+"#org" }, currenciesAccepted:"TRY", paymentAccepted:"Kredi kartı, banka kartı" },
  ];
  const prods = activeProducts(c);
  if (prods.length) graph.push({ "@type":"ItemList", name:"TUFU ışıklı kürk koleksiyonu", itemListElement: prods.map((p, i) => ({
    "@type":"ListItem", position:i + 1, item:{ "@type":"Product", name:p.seoName || `${p.name} ${p.sub}`.trim(), brand:{ "@type":"Brand", name:"TUFU" },
      category:p.category || "Işıklı kürk", description:p.seoDesc || p.desc, image:abs(S, firstImage(p) || c.seo.ogImage),
      offers:{ "@type":"Offer", price:String(p.price), priceCurrency:"TRY", availability:"https://schema.org/" + (p.soldOut ? "OutOfStock" : "InStock"), url:S + "#urun=" + p.id } } })) });
  if (visible(c, "sss") && c.faq.items.length) graph.push({ "@type":"FAQPage", mainEntity: c.faq.items.map(f => ({ "@type":"Question", name:f.q, acceptedAnswer:{ "@type":"Answer", text:f.a } })) });
  return jsonLD({ "@context":"https://schema.org", "@graph":graph });
}

// ---------- ortak <head> ----------
function head(c, o){
  const fonts = `<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&family=Manrope:wght@400;500;600;700&display=swap" rel="stylesheet">`;
  return `<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(o.title)}</title>
<meta name="description" content="${esc(o.description)}">
${o.keywords ? `<meta name="keywords" content="${esc(o.keywords)}">\n` : ""}<meta name="robots" content="${o.robots || "index, follow"}">
<meta name="theme-color" content="#ff7ad1">
<link rel="canonical" href="${esc(o.canonical)}">
<link rel="icon" href="/favicon.ico" sizes="32x32">
<link rel="icon" href="/assets/icons/icon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/assets/icons/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">
<meta name="tufu-version" content="${o.version}">
${o.extra || ""}${fonts}`;
}

function footer(c, home){
  const f = c.footer;
  return `<footer class="footer">
  ${LOGO(home ? "#" : "/")}
  ${home && f.tagline ? `<p class="muted">${esc(f.tagline)}</p>\n  ` : ""}<nav>
    ${f.links.map(l => `<a href="${url(l.href)}">${esc(l.label)}</a>`).join("")}
  </nav>
  ${f.payBand !== false ? `<img class="pay-band" src="/assets/iyzico/logo-band-white.svg" alt="iyzico ile öde, Visa, Mastercard, American Express, Troy" width="456" height="32" loading="lazy">\n  ` : ""}<p class="muted small">${esc(f.copyright)}</p>
</footer>`;
}

// ---------- ANASAYFA ----------
const sec = {
  koleksiyon: c => `<!-- KOLEKSİYON -->
<section id="koleksiyon" class="section shop">
  <header class="shop-head">
    <div><p class="kicker">${esc(c.collection.kicker)}</p><h2>${rich(c.collection.title)}</h2></div>
    <div class="rail-nav"><button class="icon-btn" data-rail="-1" aria-label="Önceki ürünler">←</button><button class="icon-btn" data-rail="1" aria-label="Sonraki ürünler">→</button></div>
  </header>
  <div class="rail" id="productRail"></div>
</section>`,

  videolar: c => !c.reels.items.length ? "" : `<!-- GECE ÇEKİMLERİ -->
<section class="section reels" id="videolar" aria-label="Işıklı kürk videoları">
  <header class="shop-head"><div><p class="kicker">${esc(c.reels.kicker)}</p><h2>${rich(c.reels.title)}</h2></div></header>
  <div class="reel-row">
${c.reels.items.map(r => `    <figure class="reel"><video data-src="${url(r.video)}"${r.poster ? ` poster="${url(r.poster)}"` : ""} muted loop playsinline preload="none" aria-label="${esc(r.alt || r.caption)}"></video><figcaption>${esc(r.caption)}</figcaption></figure>`).join("\n")}
  </div>
</section>`,

  vitrin: c => {
    const v = c.showcase, p = activeProducts(c).find(x => x.id === v.productId);
    const ctas = [p ? `<button class="btn btn-light" data-open-product="${esc(p.id)}">${esc(v.ctaLabel || p.name + " incele")} · ${price(p.price)}</button>` : "",
                  visible(c, "oyun") && v.gameCta ? `<a href="#oyun" class="btn btn-line" data-play>${esc(v.gameCta)}</a>` : ""].join("");
    return `<!-- VİTRİN -->
<section class="section look" id="vitrin" aria-label="TUFU vitrin">
  <header class="sec-head"><p class="kicker">${esc(v.kicker)}</p><h2>${rich(v.title)}</h2>
    ${v.text ? `<p class="muted">${rich(v.text)}</p>` : ""}</header>
  <div class="look-row">
${v.cards.map(k => `    <figure class="look-card"><img src="${url(k.image)}" alt="${esc(k.alt)}" loading="lazy" decoding="async" width="1024" height="1536">
      <figcaption><span>${esc(k.label)}</span><b>${esc(k.caption)}</b></figcaption></figure>`).join("\n")}
  </div>
  ${ctas ? `<div class="cta-row look-cta">${ctas}</div>` : ""}
</section>`;
  },

  oyun: c => { const g = c.game; return `<!-- TUFU GAME -->
<section id="oyun" class="section game">
  <header class="sec-head">
    <p class="kicker">${esc(g.kicker)}</p>
    <h2>${rich(g.title)}</h2>
  </header>
  <button class="game-launch" id="gLaunch" aria-expanded="false" aria-controls="gAcc">
    <div><h3>${rich(g.launchTitle)}</h3><p>${esc(g.launchText)}</p></div>
    <span class="btn btn-light"><span class="btn-txt">${esc(g.launchButton)}</span> ✦</span>
  </button>
  <div class="game-acc" id="gAcc"><div>
  <div class="game-wrap">
    <div class="g-stage scene-sehir" id="gStage">
      <div class="scene-fx" id="sceneFx"></div>
      <div class="g-model" id="gModel"></div>
      <p class="g-hint">✦ Kürkü sürükle, mankene bırak</p>
      <p class="g-toast" id="gToast"></p>
      <div class="g-stage-btns">
        <button class="pill" id="gLights" aria-pressed="false">🌙 Işıkları kapat</button>
        <button class="pill" id="gRandom">🎲 Rastgele</button>
      </div>
    </div>
    <div class="g-panel">
      <div class="g-tabs" role="tablist" id="gTabs">
        <button role="tab" data-tab="kurk" aria-selected="true">Kürk</button>
        <button role="tab" data-tab="isik">Işık</button>
        <button role="tab" data-tab="mod">Mod</button>
        <button role="tab" data-tab="mekan">Mekân</button>
      </div>
      <div class="g-opts" id="gOpts"></div>
      <div class="g-buy">
        <div><span class="muted small">Kombinin</span><strong id="gName">Bulut</strong></div>
        <button class="btn btn-light" id="gBuy">Bu kombini al</button>
      </div>
    </div>
  </div>
  </div></div>
</section>`; },

  detay: c => `<!-- DETAYLAR -->
<section id="detay" class="section">
  <header class="sec-head"><p class="kicker">${esc(c.features.kicker)}</p><h2>${rich(c.features.title)}</h2></header>
  <div class="feats">
${c.features.items.map((f, i) => `    <article><span>${String(i + 1).padStart(2, "0")}</span><h3>${esc(f.title)}</h3><p>${rich(f.text)}</p></article>`).join("\n")}
  </div>
</section>`,

  rehber: c => `<!-- REHBER (SEO/GEO) -->
<section id="isikli-kurk" class="section guide">
  <header class="sec-head"><p class="kicker">${esc(c.guide.kicker)}</p><h2>${rich(c.guide.title)}</h2></header>
  <div class="guide-grid">
${c.guide.items.map(g => `    <article><h3>${esc(g.title)}</h3><p>${rich(g.text)}</p></article>`).join("\n")}
  </div>
</section>`,

  sss: c => `<!-- SSS -->
<section id="sss" class="section faq">
  <header class="sec-head"><p class="kicker">${esc(c.faq.kicker)}</p><h2>${rich(c.faq.title)}</h2></header>
${c.faq.items.map(f => `  <details><summary>${esc(f.q)}</summary><p>${rich(f.a)}</p></details>`).join("\n")}
</section>`,

  pazaryeri: c => !c.market.stores.length ? "" : `<!-- PAZARYERLERİ -->
<section class="market" id="pazaryeri" aria-label="TUFU pazaryeri mağazaları">
  <p class="kicker">${esc(c.market.kicker)}</p>
  <h2>${rich(c.market.title)}</h2>
  <div class="market-row">
${c.market.stores.map(s => {
    const live = isSafeUrl(s.url) && s.url.trim() !== "#";
    return `    <a class="mp" href="${live ? url(s.url) : "#koleksiyon"}"${live ? ` target="_blank" rel="noopener"` : ` title="Mağaza linki yakında"`} style="--mp:${/^#[0-9a-f]{3,8}$/i.test(s.color) ? s.color : "#ff7ad1"}" aria-label="TUFU ${esc(s.name)} mağazası"><span>${esc(s.name)}</span></a>`; }).join("\n")}
  </div>
</section>`,
};

function renderIndex(c, opts = {}){
  const v = version(c), S = c.seo.siteUrl.replace(/\/$/, "") + "/", og = abs(S, c.seo.ogImage);
  const wa = String(c.contact.whatsapp || "").replace(/\D/g, "");
  const waMsg = c.contact.whatsappMessage ? "?text=" + encodeURIComponent(c.contact.whatsappMessage) : "";
  const h = c.hero;
  const navLinks = c.nav.filter(l => linkVisible(c, l.href));
  const order = (c.sections && c.sections.length ? c.sections : SECTION_IDS.map(id => ({ id, visible:true })))
    .filter(s => s.visible !== false && sec[s.id]);
  const body = order.map(s => sec[s.id](c)).filter(Boolean).join("\n\n");
  const productsTag = opts.inlineProducts ? `<script>${renderProductsJS(c).replace(/<\/script/gi, "<\\/script")}</script>` : `<script src="js/products.js?v=${v}"></script>`;

  return `<!DOCTYPE html>
<html lang="tr">
<head>
${head(c, { title:c.seo.title, description:c.seo.description, keywords:c.seo.keywords, canonical:S, version:v, robots:"index, follow, max-image-preview:large",
  extra:`<meta name="author" content="TUFU Collection">
<meta name="color-scheme" content="dark">
<link rel="alternate" hreflang="tr-TR" href="${esc(S)}">
<link rel="alternate" hreflang="x-default" href="${esc(S)}">
<meta name="geo.region" content="TR">
<meta name="geo.placename" content="Türkiye">
<meta name="language" content="Turkish">
<meta property="og:type" content="website">
<meta property="og:site_name" content="TUFU Collection">
<meta property="og:url" content="${esc(S)}">
<meta property="og:title" content="${esc(c.seo.ogTitle || c.seo.title)}">
<meta property="og:description" content="${esc(c.seo.ogDescription || c.seo.description)}">
<meta property="og:image" content="${esc(og)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="TUFU Collection ışıklı kürk yelek">
<meta property="og:locale" content="tr_TR">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(c.seo.ogTitle || c.seo.title)}">
<meta name="twitter:description" content="${esc(c.seo.ogDescription || c.seo.description)}">
<meta name="twitter:image" content="${esc(og)}">
<script type="application/ld+json">${schema(c)}</script>
` })}
<link rel="stylesheet" href="css/style.css">
</head>
<body>

${c.announce.enabled !== false && c.announce.text ? `<div class="announce">${esc(c.announce.text).split("✦").map(s => s.trim()).filter(Boolean).join(" <span>✦</span> ")}</div>\n\n` : ""}<header class="nav" id="nav">
  ${LOGO("#")}
  <nav class="nav-links">
${navLinks.map(l => `    <a href="${url(l.href)}">${esc(l.label)}</a>`).join("\n")}
  </nav>
  <div class="nav-actions">
  ${wa ? `<a class="icon-btn wa-head" href="https://wa.me/${wa}" target="_blank" rel="noopener" aria-label="WhatsApp ile yaz">${WA_SVG("currentColor", 19)}</a>\n  ` : ""}<button class="icon-btn" id="cartOpen" aria-label="Sepeti aç">
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M5.5 8h13l-1.2 12.5H6.7L5.5 8Z"/><path d="M9 8V6.5a3 3 0 0 1 6 0V8"/></svg>
    <span class="count" data-cart-count>0</span>
  </button>
  </div>
</header>
${c.snow !== false ? `<div class="snow" aria-hidden="true"><i></i><i></i></div>\n` : ""}
<main>
<!-- HERO -->
<section class="hero">
  <div class="hero-text">
    <p class="kicker">${esc(h.kicker)}</p>
    <h1>${rich(h.title)}</h1>
    <p class="lead">${rich(h.lead)}</p>
    <div class="cta-row">
      ${h.cta1 && h.cta1.label && linkVisible(c, h.cta1.href) ? `<a href="${url(h.cta1.href)}" class="btn btn-light">${esc(h.cta1.label)}</a>` : ""}
      ${h.cta2 && h.cta2.label && linkVisible(c, h.cta2.href) ? `<a href="${url(h.cta2.href)}" class="btn btn-line">${esc(h.cta2.label)}</a>` : ""}
    </div>
  </div>
  <div class="hero-stage" id="heroStage">
    <div class="aura"></div>
    <div class="hero-garment" id="heroGarment"></div>
    ${h.image ? `<img class="hero-model" id="heroModel" src="${url(h.image)}" alt="${esc(h.imageAlt)}" width="1024" height="1536" fetchpriority="high" onload="var g=document.getElementById('heroGarment');if(g)g.style.display='none'" onerror="this.remove()">` : ""}
    <div class="hero-controls">
      <div class="chips" id="heroModes" role="group" aria-label="Işık modu">
        <button data-mode="sabit">Sabit</button>
        <button data-mode="yanip">Yanıp sönen</button>
        <button data-mode="kayan" aria-pressed="true">Kayan</button>
      </div>
      <button class="lights" id="lightsBtn" aria-pressed="false"><span class="sw"></span>Işıkları kapat</button>
    </div>
  </div>
</section>
${c.marquee.enabled !== false && c.marquee.items.length ? `
<div class="marquee" aria-hidden="true"><div class="track">
${[0, 1].map(() => "  " + c.marquee.items.map(m => `<span>${esc(m)}</span><b>✦</b>`).join("")).join("\n")}
</div></div>
` : ""}
${body}
</main>

${footer(c, true)}

<!-- MOBİL ALT BAR -->
<div class="mbar" id="mbar">
  <span class="led-line" aria-hidden="true"></span>
  <a href="#koleksiyon" class="btn btn-line">Koleksiyon</a>
  <button class="btn btn-light" data-open-cart>Sepet · <span data-cart-total>₺0</span></button>
</div>
${wa ? `
<!-- WHATSAPP -->
<a class="wa" href="https://wa.me/${wa}${waMsg}" target="_blank" rel="noopener" aria-label="WhatsApp ile yaz">
  ${WA_SVG("#fff", 28)}
</a>
` : ""}
<!-- ÜRÜN -->
<dialog class="sheet" id="productSheet">
  <button class="x" data-close aria-label="Kapat"><svg viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
  <div id="sheetBody"></div>
</dialog>

<!-- SEPET -->
<div class="drawer-shell">
<aside class="drawer" id="drawer" aria-label="Sepet">
  <div class="drawer-head"><h3>Sepetin</h3><button class="x" id="cartClose" aria-label="Kapat">×</button></div>
  <div class="drawer-items" id="cartItems"></div>
  <div class="drawer-foot">
    <div class="total"><span>Toplam</span><strong data-cart-total>₺0</strong></div>
    <button class="btn btn-light full" id="checkout">Siparişi tamamla</button>
    <img class="pay-badge" src="assets/iyzico/iyzico-ile-ode-white.svg" alt="iyzico ile öde" width="210" height="31">
  </div>
</aside>
</div>
<div class="scrim" id="scrim"></div>

${productsTag}
<script src="js/garment.js"></script>
<script src="js/shop.js"></script>
<script src="js/game.js"></script>
</body>
</html>
`;
}

// ---------- js/products.js ----------
// Ürün metinleri sayfaya HTML olarak basıldığı için burada güvenli hale getirilir.
const t = s => esc(s);
function productOut(p){
  const o = { id:p.id, name:t(p.name), sub:t(p.sub), type:p.type, price:Number(p.price) || 0 };
  if (p.badge) o.badge = t(p.badge);
  if (p.soldOut) o.soldOut = true;
  o.led = p.led; o.mode = p.mode; o.video = p.video || "";
  const map = m => { if (!m) return null; const r = {}; Object.keys(m).forEach(k => { if (m[k]) r[k] = m[k]; }); return Object.keys(r).length ? r : null; };
  o.images = map(p.images);
  const models = map(p.models); if (models) o.models = models;
  if (p.overlay && p.overlay.src) o.overlay = { src:p.overlay.src, x:+p.overlay.x || 0, y:+p.overlay.y || 0, w:+p.overlay.w || 60 };
  if (p.gallery){ const g = {}; Object.keys(p.gallery).forEach(k => { const a = (p.gallery[k] || []).filter(Boolean); if (a.length) g[k] = a; }); if (Object.keys(g).length) o.gallery = g; }
  o.colors = p.colors.map(([n, h]) => [t(n), h]);
  o.sizes = p.sizes.map(t);
  o.desc = t(p.desc);
  o.feats = (p.feats || []).map(t);
  return o;
}
function renderProductsJS(c){
  const stores = {}; (c.market.stores || []).forEach(s => { stores[s.id || s.name.toLowerCase()] = s.url || ""; });
  const J = o => JSON.stringify(o).replace(/</g, "\\u003c").replace(/\u2028|\u2029/g, m => m === "\u2028" ? "\\u2028" : "\\u2029");
  return `// ====== TUFU AYARLAR ======
// BU DOSYA ADMIN PANELİNDEN OTOMATİK ÜRETİLİR (/admin). Elle yapılan değişiklikler bir sonraki kayıtta silinir.
window.TUFU_WHATSAPP = ${J(String(c.contact.whatsapp || "").replace(/\D/g, ""))};
window.TUFU_STORES = ${J(stores)};

// ====== ÜRÜNLER ======
window.PRODUCTS = [
${activeProducts(c).map(p => "  " + J(productOut(p))).join(",\n")}
];
`;
}

// ---------- Yasal / ek sayfalar ----------
function renderPage(c, pg){
  const S = c.seo.siteUrl.replace(/\/$/, "");
  return `<!DOCTYPE html>
<html lang="tr">
<head>
${head(c, { title:`${pg.title} | TUFU Collection`, description:pg.description, canonical:`${S}/${pg.slug}`, version:version(c) })}
<link rel="stylesheet" href="/css/style.css">
</head>
<body class="legal-page">
<header class="nav">
  ${LOGO("/")}
  <nav class="nav-links"><a href="/#koleksiyon">Koleksiyon</a>${visible(c, "oyun") ? `<a href="/#oyun">TUFU Game</a>` : ""}<a href="/iletisim">İletişim</a></nav>
  <a class="btn btn-line" href="/" style="min-height:42px;padding:0 18px">← Mağaza</a>
</header>
<main class="section legal">
  <p class="kicker">TUFU Collection</p>
  <h1>${esc(pg.heading || pg.title)}</h1>
  ${pg.updated ? `<p class="muted small">Son güncelleme: ${esc(pg.updated)}</p>` : ""}

${fillTokens(sanitizeHTML(pg.body), c)}
</main>
${footer(c, false)}
</body>
</html>
`;
}

// Sayfa gövdesi (zengin metin) için izin listesi temizleyici: script, stil, iframe, olay öznitelikleri ve tehlikeli linkler atılır.
const ALLOWED = { h2:[], h3:[], h4:[], p:[], br:[], strong:[], b:[], em:[], i:[], u:[], ul:[], ol:[], li:[], a:["href","target","rel","class"], table:["class"], thead:[], tbody:[], tr:[], th:[], td:[], blockquote:[], hr:[], span:[], small:[] };
function sanitizeHTML(html){
  let s = String(html == null ? "" : html);
  s = s.replace(/<!--[\s\S]*?-->/g, "");
  s = s.replace(/<(script|style|iframe|object|embed|template|noscript|svg|math|form|textarea|select)\b[\s\S]*?<\/\1\s*>/gi, "");
  return s.replace(/<\/?([a-zA-Z][a-zA-Z0-9]*)\b([^>]*)>/g, (m, tag, attrs) => {
    const name = tag.toLowerCase(), allow = ALLOWED[name];
    if (!allow) return "";
    if (m[1] === "/") return `</${name}>`;
    let out = "";
    attrs.replace(/([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*(?:=\s*("[^"]*"|'[^']*'|[^\s"'>]+))?/g, (_, an, av) => {
      an = an.toLowerCase(); if (!allow.includes(an)) return;
      let val = av == null ? "" : av.replace(/^["']|["']$/g, "");
      val = val.replace(/&quot;/g, '"').replace(/&amp;/g, "&");
      if (an === "href" && !isSafeUrl(val)) return;
      if (an === "target" && val !== "_blank") return;
      out += ` ${an}="${esc(val)}"`;
    });
    if (name === "a" && /target="_blank"/.test(out) && !/ rel=/.test(out)) out += ` rel="noopener"`;
    return `<${name}${out}>`;
  });
}

function renderSitemap(c, date){
  const S = c.seo.siteUrl.replace(/\/$/, "");
  const urls = [`  <url><loc>${S}/</loc><lastmod>${date}</lastmod><changefreq>weekly</changefreq><priority>1.0</priority></url>`]
    .concat((c.pages || []).map(p => `  <url><loc>${S}/${p.slug}</loc><lastmod>${date}</lastmod><changefreq>yearly</changefreq><priority>0.3</priority></url>`));
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`;
}

function render404(c){
  return `<!DOCTYPE html>
<html lang="tr">
<head>
${head(c, { title:"Sayfa bulunamadı | TUFU Collection", description:"Aradığınız sayfa bulunamadı.", robots:"noindex, follow", canonical:c.seo.siteUrl.replace(/\/$/, "") + "/", version:version(c) }).replace(/<link rel="canonical"[^>]*>\n?/, "")}
<link rel="stylesheet" href="/css/style.css">
</head>
<body class="legal-page">
<header class="nav">
  ${LOGO("/")}
  <a class="btn btn-line" href="/" style="min-height:42px;padding:0 18px">← Mağaza</a>
</header>
<main class="section legal" style="text-align:center;min-height:50vh">
  <p class="kicker">404</p>
  <h1>Bu sayfa <em>karanlıkta</em> kaldı.</h1>
  <p class="muted">Aradığınız sayfa taşınmış veya hiç var olmamış olabilir.</p>
  <p><a class="btn btn-light" href="/">Mağazaya dön</a> <a class="btn btn-line" href="/#koleksiyon">Koleksiyonu gör</a></p>
</main>
${footer(c, false)}
</body>
</html>
`;
}

function renderRobots(c){
  const S = c.seo.siteUrl.replace(/\/$/, "");
  const block = "Disallow: /admin\nDisallow: /api/\n";
  return `User-agent: *
Allow: /
${block}
# Yapay zekâ arama motorları (GEO) için açık
${["GPTBot", "OAI-SearchBot", "ClaudeBot", "PerplexityBot", "Google-Extended"].map(b => `User-agent: ${b}\nAllow: /\n${block}\n`).join("")}
Sitemap: ${S}/sitemap.xml
`;
}

function renderLlms(c){
  const S = c.seo.siteUrl.replace(/\/$/, ""), prods = activeProducts(c);
  const plain = t => String(t || "").replace(/\*+/g, "").replace(/\s+/g, " ").trim();
  return `# TUFU Collection

> ${plain(c.seo.orgDescription || c.seo.description)}

## Ürünler
${prods.map(p => `- ${plain(p.seoName || (p.name + " " + p.sub))}: ${price(p.price)}${p.soldOut ? " (tükendi)" : ""}. ${plain(p.seoDesc || p.desc)}`).join("\n")}

## Sipariş ve iletişim
- Sipariş WhatsApp üzerinden alınır: ${tokens(c).whatsapp_link || S}
- Türkiye geneline kargo${(c.pages || []).some(p => p.slug === "iade-ve-degisim") ? `, iade koşulları: ${S}/iade-ve-degisim` : ""}

## Sayfalar
- [Ana sayfa ve koleksiyon](${S}/)
${visible(c, "rehber") ? `- [Işıklı kürk rehberi](${S}/#isikli-kurk)\n` : ""}${visible(c, "sss") ? `- [Sık sorulan sorular](${S}/#sss)\n` : ""}${(c.pages || []).map(p => `- [${plain(p.title)}](${S}/${p.slug})`).join("\n")}
`;
}

// Tüm üretilen dosyalar: { "index.html": "...", ... }
function renderAll(c, date){
  const files = { "index.html":renderIndex(c), "js/products.js":renderProductsJS(c), "sitemap.xml":renderSitemap(c, date),
    "404.html":render404(c), "robots.txt":renderRobots(c), "llms.txt":renderLlms(c) };
  (c.pages || []).forEach(p => { files[p.slug + ".html"] = renderPage(c, p); });
  return files;
}

return { renderIndex, renderProductsJS, renderPage, render404, renderRobots, renderLlms, fillTokens, tokens, TOKEN_NAMES, phoneOf, renderSitemap, renderAll, sanitizeHTML, version, esc, rich, isSafeUrl, price, SECTION_IDS, SECTION_NAMES };
});
