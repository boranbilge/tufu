// TUFU mağaza: ürünler, ürün paneli, sepet
(function(){
const T = window.TUFU, P = window.PRODUCTS;
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const tl = n => "₺" + n.toLocaleString("tr-TR");
T.tl = tl;
const hexOf = (p, name) => (p.colors.find(c => c[0] === name) || p.colors[0])[1];

// Seçili renge ait gerçek fotoğraf (yoksa null)
T.photoOf = (p, colorName) => p.images ? (p.images[colorName] || p.images["*"] || null) : null;
T.modelOf = (p, colorName) => p.models ? (p.models[colorName] || p.models["*"] || null) : null;
function mediaHTML(p, color, opts = {}){
  // Çizim her zaman altta; gerçek fotoğraf/video yüklenirse çizimi kaldırır, yoksa kendini siler.
  const cname = (p.colors.find(c => c[1] === color) || p.colors[0])[0];
  const photo = T.photoOf(p, cname);
  const draw = T.garment({ type:p.type, color, led:p.led, mode:opts.mode || p.mode });
  const kill = `var g=this.parentNode.querySelector('.g-wrap');if(g)g.remove()`;
  let real = "";
  const gal = (p.gallery && (p.gallery[cname] || p.gallery["*"])) || null;
  if (opts.gallery && gal && gal.length > 1){
    return `<div class="gal" data-gal>${gal.map((g,i) => g.endsWith(".mp4")
        ? `<video src="${g}" muted loop playsinline autoplay preload="metadata" aria-label="${p.name} ışıklı kürk videosu"></video>`
        : `<img src="${g}" alt="${p.name} ${p.sub} ${cname} ışıklı kürk ${i+1}" decoding="async" ${i?'loading="lazy"':''}>`).join("")}</div>
      <div class="gal-dots">${gal.map((_,i) => `<i class="${i?"":"on"}"></i>`).join("")}</div>`;
  }
  if (photo) real += `<img class="real" src="${photo}" alt="${p.name} ${p.sub} ${cname} ışıklı kürk" loading="lazy" decoding="async" onload="${kill}" onerror="this.remove()">`;
  if (photo && gal && gal[1] && !opts.gallery) real += `<img class="real alt" src="${gal[1]}" alt="" loading="lazy" decoding="async" onerror="this.remove()">`;
  if (p.video && !opts.noVideo && cname === p.colors[0][0]) real += `<video class="real" src="${p.video}" muted loop playsinline autoplay preload="metadata" onloadeddata="${kill};this.parentNode.classList.add('has-video')" onerror="this.remove()"></video>`;
  return draw + real;
}
T.mediaHTML = mediaHTML;

document.addEventListener("DOMContentLoaded", () => {
  // ---- Hero
  let heroMode = "kayan";
  const drawHero = () => { $("#heroGarment").innerHTML = T.garment({ type:"yelek", color:"#f7f4ef", led:"gokkusagi", mode:heroMode }); };
  drawHero();
  $("#heroModes").addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return;
    $$("#heroModes button").forEach(x => x.setAttribute("aria-pressed", x === b));
    heroMode = b.dataset.mode; drawHero();
    $("#heroStage").dataset.mode = heroMode;
  });
  $("#lightsBtn").onclick = function(){
    const on = this.getAttribute("aria-pressed") !== "true";
    this.setAttribute("aria-pressed", on);
    this.lastChild.textContent = on ? "Işıkları aç" : "Işıkları kapat";
    $("#heroStage").classList.toggle("dark", on);
  };

  // ---- Ürün rafı (bölüm admin panelinden gizlenmiş olabilir)
  if ($("#productRail")) $("#productRail").innerHTML = P.map(p => `
    <button class="card" data-id="${p.id}" aria-label="${p.name} ${p.sub}">
      <div class="media" style="--tint:${p.colors[0][1]}22">
        ${mediaHTML(p, p.colors[0][1])}
        ${p.soldOut ? `<span class="tag">Tükendi</span>` : p.badge ? `<span class="tag">${p.badge}</span>` : ""}
      </div>
      <div class="card-meta">
        <div><h3>${p.name}</h3><p>${p.sub}</p><div class="swatches">${p.colors.map(c=>`<i style="background:${c[1]}"></i>`).join("")}</div></div>
        <span class="price">${tl(p.price)}</span>
      </div>
    </button>`).join("");
  if ($("#productRail")) $("#productRail").addEventListener("click", e => { const c = e.target.closest(".card"); if (c) openProduct(c.dataset.id); });
  document.querySelectorAll("[data-rail]").forEach(b => b.onclick = () => { const r = $("#productRail"); r.scrollBy({ left: +b.dataset.rail * r.clientWidth * .8, behavior:"smooth" }); });
  document.querySelectorAll("[data-open-product]").forEach(b => b.onclick = () => openProduct(b.dataset.openProduct));
  document.querySelectorAll("[data-play]").forEach(a => a.onclick = e => { e.preventDefault(); const sec = $("#oyun"); if (!sec) return; if (!sec.classList.contains("open")) $("#gLaunch").click(); else $("#gLaunch").scrollIntoView({ behavior:"smooth" }); });
  T.observe();

  // Oyundan / linkten gelen ürün: #urun=bulut&renk=Ekru
  const h = new URLSearchParams(location.hash.slice(1));
  if (h.get("urun")) openProduct(h.get("urun"), h.get("renk"));
});

// ---- Ürün paneli
const sheet = () => $("#productSheet");
function openProduct(id, color){
  const p = P.find(x => x.id === id); if (!p) return;
  const st = { color: p.colors.some(c => c[0] === color) ? color : p.colors[0][0], size:null };
  const body = $("#sheetBody");
  const draw = () => {
    const box = body.querySelector(".media"); box.innerHTML = mediaHTML(p, hexOf(p, st.color), { gallery:true });
    const gal = box.querySelector("[data-gal]"); if (!gal) return;
    const dots = box.querySelectorAll(".gal-dots i");
    gal.addEventListener("scroll", () => { const i = Math.round(gal.scrollLeft / gal.clientWidth); dots.forEach((d,k) => d.classList.toggle("on", k===i)); }, { passive:true });
    dots.forEach((d,k) => d.onclick = () => gal.scrollTo({ left:k*gal.clientWidth, behavior:"smooth" }));
  };
  body.innerHTML = `<div class="sheet-grid">
    <div class="media" style="--tint:${hexOf(p,st.color)}22"></div>
    <div class="sheet-info">
      <div><h3>${p.name}</h3><p class="sub">${p.sub}</p><p class="price" style="font-size:20px;margin-top:10px">${tl(p.price)}</p></div>
      <p class="muted">${p.desc}</p>
      <div><p class="lbl">Renk · <span data-cl>${st.color}</span></p><div class="opts">${p.colors.map(([n,c])=>`<button class="opt" data-color="${n}" aria-pressed="${n===st.color}"><i style="background:${c}"></i>${n}</button>`).join("")}</div></div>
      <div><p class="lbl">Beden</p><div class="opts">${p.sizes.map(s=>`<button class="opt" data-size="${s}" aria-pressed="false">${s}</button>`).join("")}</div></div>
      <ul class="list">${p.feats.map(f=>`<li>${f}</li>`).join("")}</ul>
      <div class="sheet-cta"><button class="btn btn-light full" id="addBtn"${p.soldOut ? " disabled" : ""}>${p.soldOut ? "Tükendi · Yakında tekrar" : "Beden seç"}</button></div>
    </div></div>`;
  draw();
  body.onclick = e => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.color){ st.color = b.dataset.color; body.querySelectorAll("[data-color]").forEach(x => x.setAttribute("aria-pressed", x===b)); body.querySelector("[data-cl]").textContent = st.color; draw(); }
    if (b.dataset.size){ st.size = b.dataset.size; body.querySelectorAll("[data-size]").forEach(x => x.setAttribute("aria-pressed", x===b)); if (!p.soldOut) $("#addBtn").textContent = `Sepete ekle · ${tl(p.price)}`; }
    if (b.id === "addBtn" && !p.soldOut){
      if (!st.size){ b.textContent = "Önce bedenini seç ↑"; return; }
      add(p, st.color, st.size); sheet().close(); openCart();
    }
  };
  sheet().showModal();
  document.body.classList.add("no-scroll");
}
T.openProduct = openProduct;
document.addEventListener("DOMContentLoaded", () => {
  sheet().addEventListener("click", e => { if (e.target === sheet() || e.target.closest("[data-close]")) sheet().close(); });
  sheet().addEventListener("close", () => { document.body.classList.remove("no-scroll"); if (location.hash.includes("urun=")) history.replaceState(null, "", location.pathname); });
});

// ---- Sepet
let cart = [];
try { cart = JSON.parse(localStorage.getItem("tufu-cart")) || []; } catch(e){}
cart = cart.filter(i => P.some(p => p.id === i.id));
const save = () => { try { localStorage.setItem("tufu-cart", JSON.stringify(cart)); } catch(e){} render(); };
const total = () => cart.reduce((a,i) => a + i.qty * i.price, 0);
function add(p, color, size){
  if (p.soldOut) return;
  const key = `${p.id}|${color}|${size}`, hit = cart.find(i => i.key === key);
  hit ? hit.qty++ : cart.push({ key, id:p.id, name:p.name, sub:p.sub, price:p.price, color, size, qty:1 });
  save();
}
function render(){
  const n = cart.reduce((a,i) => a + i.qty, 0);
  $$("[data-cart-count]").forEach(e => e.textContent = n);
  $$("[data-cart-total]").forEach(e => e.textContent = tl(total()));
  $("#cartItems").innerHTML = cart.length ? cart.map((i,ix) => {
    const p = P.find(x => x.id === i.id);
    return `<div class="ci"><div class="ci-vis">${T.garment({ type:p.type, color:hexOf(p,i.color), led:p.led, mode:"sabit" })}</div>
      <div class="ci-info"><strong>${i.name}</strong>${i.sub} · ${i.color} · ${i.size}
        <div class="qty"><button data-dec="${ix}" aria-label="Azalt">−</button>${i.qty}<button data-inc="${ix}" aria-label="Arttır">+</button></div></div>
      <span class="price">${tl(i.price * i.qty)}</span></div>`; }).join("")
    : `<p class="empty">Sepetin henüz karanlık.<br><em>Biraz ışık ekle ✦</em></p>`;
  $("#checkout").disabled = !cart.length;
}
const openCart = () => { $("#drawer").classList.add("open"); $("#scrim").classList.add("show"); document.body.classList.add("no-scroll"); };
const closeCart = () => { $("#drawer").classList.remove("open"); $("#scrim").classList.remove("show"); document.body.classList.remove("no-scroll"); };

document.addEventListener("DOMContentLoaded", () => {
  render();
  $("#cartOpen").onclick = openCart;
  $$("[data-open-cart]").forEach(b => b.onclick = openCart);
  $("#cartClose").onclick = closeCart; $("#scrim").onclick = closeCart;
  document.addEventListener("keydown", e => { if (e.key === "Escape") closeCart(); });
  $("#cartItems").addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.inc !== undefined) cart[b.dataset.inc].qty++;
    if (b.dataset.dec !== undefined && --cart[b.dataset.dec].qty <= 0) cart.splice(b.dataset.dec, 1);
    save();
  });
  // Ödeme: iyzico sanal POS bağlanana kadar WhatsApp ile sipariş
  $("#checkout").onclick = () => {
    if (!cart.length) return;
    const lines = cart.map(i => `• ${i.name} ${i.sub} (${i.color}, ${i.size}) x${i.qty} = ${tl(i.price*i.qty)}`);
    const msg = `Merhaba TUFU! Sipariş vermek istiyorum:\n${lines.join("\n")}\nToplam: ${tl(total())}`;
    window.open(`https://wa.me/${window.TUFU_WHATSAPP}?text=${encodeURIComponent(msg)}`, "_blank", "noopener");
  };
  // Pazaryeri linkleri
  document.querySelectorAll("[data-store]").forEach(a => { const u = (window.TUFU_STORES || {})[a.dataset.store];
    if (u) a.href = u; else { a.removeAttribute("target"); a.href = "#koleksiyon"; a.title = "Mağaza linki yakında"; } });
  // Gece çekimleri: görünür olunca yükle ve oynat
  const vio = new IntersectionObserver(es => es.forEach(e => { const v = e.target;
    if (e.isIntersecting){ if (!v.src) v.src = v.dataset.src; v.play().catch(()=>{}); } else v.pause(); }), { threshold:.25 });
  document.querySelectorAll("video[data-src]").forEach(v => vio.observe(v));
  // Mobil alt bar: hero geçilince görünür
  const bar = $("#mbar"), hero = document.querySelector(".hero");
  new IntersectionObserver(([e]) => bar.classList.toggle("show", !e.isIntersecting)).observe(hero);
});
})();
