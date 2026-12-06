// TUFU Game: fotoğraf mankene ışıklı kürk giydir
(function(){
const T = window.TUFU, P = window.PRODUCTS;
const $ = s => document.querySelector(s);

const LEDS  = [["Gökkuşağı","rainbow"],["Pembe","#ff7ad1"],["Buz mavisi","#7fd6ff"],["Altın","#ffd36e"],["Lila","#b79bff"],["Yeşil","#5dff8a"],["Kırmızı","#ff4d5e"]];
const HUE = { "#ff7ad1":285, "#7fd6ff":160, "#ffd36e":8, "#b79bff":225, "#5dff8a":95, "#ff4d5e":-38 }; // kürk tek renk tonu
const MODES = [["Sabit","sabit","Hep açık"],["Yanıp sönen","yanip","Ritmik"],["Kayan","kayan","Akan ışık"]];
const SCENES= [["Şehir gecesi","sehir","#1c1530"],["Konser","konser","#5b1f6e"],["Karlı gece","kar","#17304a"]];
const LINES = ["Festival kraliçesi ✦","Herkes sana bakıyor","Gecenin yıldızı sensin","Bu kombin parlıyor","Işık sende, gerisi gölge","Kalabalıkta kaybolmazsın"];

// Fotoğrafı olan her ürün+renk bir "look". Yeni foto eklendikçe otomatik çoğalır.
let LOOKS = [];
const BASE = "media/model-base.webp";
const st = { look:-1, led:"rainbow", mode:"kayan", scene:"sehir", dark:false };
let tab = "kurk";

function loadLooks(){
  const cands = [];
  P.forEach(p => { if (p.overlay) cands.push({ p, color:p.colors[0][0], photo:p.overlay.src, kind:"overlay", ...p.overlay }); });
  P.forEach(p => p.colors.forEach(([c]) => { const ph = T.modelOf(p, c); if (ph && !cands.some(x => x.photo === ph)) cands.push({ p, color:c, photo:ph }); }));
  return Promise.all(cands.map(x => new Promise(res => { const i = new Image(); i.onload = () => res(x); i.onerror = () => res(null); i.src = x.photo; })))
    .then(r => r.filter(Boolean));
}

let lastLook = -1;
function draw(){
  const L = LOOKS[st.look], m = $("#gModel"), fresh = st.look !== lastLook; lastLook = st.look;
  const coat = L && L.kind === "overlay", rb = st.led === "rainbow";
  m.className = `g-model photo m-${st.mode}${rb ? " aura-rainbow" : " tint"}${L && !coat ? " dressed" : ""}${coat ? " coated" : ""}${fresh ? " fresh" : ""}`;
  m.innerHTML = `<div class="g-aura" style="${rb ? "" : `--aura:${st.led}`}"></div>
    <div class="fig"><img class="g-photo g-base" src="${BASE}" alt="TUFU manken">
      ${coat ? `<span class="coat-wrap" style="left:${L.x}%;top:${L.y}%;width:${L.w}%"><img class="g-coat" src="${L.src}" style="--hue:${HUE[st.led] || 0}deg" alt="${L.p.name} ${L.p.sub} giymiş manken"></span>` : ""}
    </div>
    ${L && !coat ? `<img class="g-photo g-dress" src="${L.photo}" alt="${L.p.name} ${L.p.sub} ${L.color} giymiş manken">` : ""}`;
  $("#gName").textContent = L ? `${L.p.name} · ${L.color} · ${T.tl(L.p.price)}` : "Henüz kürk yok";
  $("#gBuy").textContent = L ? "Bu kombini al" : "Kürk seç ↓";
}
function toast(){
  const t = $("#gToast"); t.textContent = LINES[Math.floor(Math.random()*LINES.length)];
  t.classList.add("show"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("show"), 1600);
}
function scene(){
  const s = $("#gStage"), fx = $("#sceneFx");
  s.className = `g-stage scene-${st.scene}${st.dark ? " dark" : ""}`;
  const r = (a,b) => a + Math.random()*(b-a);
  let h = "";
  if (st.scene === "sehir"){
    for (let i=0;i<40;i++) h += `<span class="sky-dot" style="left:${r(0,100)}%;top:${r(0,55)}%;width:${r(1,2.4)}px;height:${r(1,2.4)}px;opacity:${r(.3,.9)}"></span>`;
    let b = "", x = 0;
    while (x < 400){ const w = r(26,60), hh = r(40,150); b += `<rect x="${x}" y="${200-hh}" width="${w}" height="${hh}" fill="#0a0912"/>`;
      for (let k=0;k<5;k++) if (Math.random()>.45) b += `<rect x="${x+r(4,w-8)}" y="${200-hh+r(8,hh-10)}" width="3" height="4" fill="#ffd36e" opacity=".7"/>`; x += w + 2; }
    h += `<svg class="skyline" viewBox="0 0 400 200" preserveAspectRatio="none">${b}</svg>`;
  }
  if (st.scene === "konser"){
    h += `<span class="beam" style="left:15%"></span><span class="beam" style="left:65%;animation-delay:-2.5s"></span>`;
    const cs = ["#ff7ad1","#7fd6ff","#ffd36e","#b79bff"];
    for (let i=0;i<14;i++){ const z = r(14,46); h += `<span class="bokeh" style="left:${r(0,95)}%;top:${r(50,95)}%;width:${z}px;height:${z}px;background:${cs[i%4]};opacity:${r(.25,.6)};animation-delay:-${r(0,6)}s"></span>`; }
  }
  if (st.scene === "kar"){
    for (let i=0;i<45;i++) h += `<span class="flake" style="left:${r(-5,100)}%;animation-duration:${r(5,11)}s;animation-delay:-${r(0,11)}s;transform:scale(${r(.4,1.2)})"></span>`;
  }
  fx.innerHTML = h;
}

const tile = (label, sub, vis, pressed, data) =>
  `<button class="opt-tile" ${data} aria-pressed="${pressed}"><div class="ot-vis">${vis}</div><b>${label}</b>${sub?`<small>${sub}</small>`:""}</button>`;
function opts(){
  let h = "";
  if (tab === "kurk") h = tile("Kürksüz", "Mankeni sıfırla", `<img src="${BASE}" alt="" loading="lazy">`, st.look === -1, `data-look="-1"`) + LOOKS.map((L,i) => tile(`${L.p.name} · ${L.color}`, L.kind === "overlay" ? "Sürükle, giydir ✦" : L.p.sub, `<img src="${L.photo}" alt="" loading="lazy" class="${L.kind === "overlay" ? "contain" : ""}">`, i===st.look, `data-look="${i}"`)).join("");
  if (tab === "isik") h = LEDS.map(([n,v]) => tile(n, "LED rengi", `<div class="dot" style="background:${v==="rainbow"?"linear-gradient(90deg,#ff7ad1,#7fd6ff,#ffd36e,#b79bff)":v};box-shadow:inset 0 0 20px rgba(0,0,0,.4)"></div>`, v===st.led, `data-led="${v}"`)).join("");
  if (tab === "mod") h = MODES.map(([n,v,s]) => tile(n, s, `<div class="dot mode-dot md-${v}"></div>`, v===st.mode, `data-mode="${v}"`)).join("");
  if (tab === "mekan") h = SCENES.map(([n,v,c]) => tile(n, "", `<div class="dot" style="background:linear-gradient(${c},#08070b)"></div>`, v===st.scene, `data-scene="${v}"`)).join("");
  $("#gOpts").innerHTML = h;
}

function apply(d){
  if (d.look !== undefined){ st.look = +d.look; }
  if (d.led) st.led = d.led;
  if (d.mode) st.mode = d.mode;
  if (d.scene){ st.scene = d.scene; scene(); }
  draw(); opts(); toast();
}

function start(){
  scene(); draw();
  loadLooks().then(L => { LOOKS = L; draw(); opts(); });

  $("#gTabs").addEventListener("click", e => {
    const b = e.target.closest("[data-tab]"); if (!b) return;
    tab = b.dataset.tab; document.querySelectorAll("#gTabs button").forEach(x => x.setAttribute("aria-selected", x===b)); opts();
  });
  let suppress = false;
  $("#gOpts").addEventListener("click", e => { if (suppress) return; const b = e.target.closest(".opt-tile"); if (b) apply(b.dataset); });

  // ---- Sürükle & bırak ile giydir (mouse + dokunmatik)
  const stage = $("#gStage");
  const inside = (r, e) => e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
  let drag = null;
  $("#gOpts").addEventListener("pointerdown", e => {
    const t = e.target.closest(".opt-tile"); if (!t || e.button > 0) return;
    drag = { t, x:e.clientX, y:e.clientY, id:e.pointerId, active:false, ghost:null };
  });
  window.addEventListener("pointermove", e => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.active){
      if (Math.hypot(dx, dy) < 8) return;
      if (e.pointerType !== "mouse" && Math.abs(dx) > Math.abs(dy)) { drag = null; return; }
      drag.active = true; suppress = true;
      const g = drag.t.querySelector(".ot-vis").cloneNode(true); g.className = "drag-ghost";
      document.body.appendChild(g); drag.ghost = g;
      stage.classList.add("drop-ready"); document.body.classList.add("dragging");
    }
    e.preventDefault();
    drag.ghost.style.transform = `translate(${e.clientX - 60}px, ${e.clientY - 60}px) rotate(${Math.max(-12, Math.min(12, dx / 20))}deg)`;
    stage.classList.toggle("drop-over", inside(stage.getBoundingClientRect(), e));
  }, { passive:false });
  const end = (e, ok) => {
    if (!drag) return;
    if (drag.active){
      drag.ghost.remove(); stage.classList.remove("drop-ready", "drop-over"); document.body.classList.remove("dragging");
      if (ok && inside(stage.getBoundingClientRect(), e)){ apply(drag.t.dataset); $("#gModel").classList.add("wear"); }
      setTimeout(() => suppress = false, 0);
    }
    drag = null;
  };
  window.addEventListener("pointerup", e => end(e, true));
  window.addEventListener("pointercancel", e => end(e, false));

  $("#gLights").onclick = function(){
    st.dark = !st.dark; this.setAttribute("aria-pressed", st.dark);
    this.textContent = st.dark ? "☀️ Işıkları aç" : "🌙 Işıkları kapat";
    $("#gStage").classList.toggle("dark", st.dark);
  };
  $("#gRandom").onclick = () => {
    const pick = a => a[Math.floor(Math.random()*a.length)];
    if (LOOKS.length) st.look = Math.floor(Math.random()*LOOKS.length);
    st.led = pick(LEDS)[1]; st.mode = pick(MODES)[1]; st.scene = pick(SCENES)[1];
    draw(); scene(); opts(); toast();
  };
  $("#gBuy").onclick = () => {
    const L = LOOKS[st.look];
    if (L) return T.openProduct(L.p.id, L.color);
    tab = "kurk"; document.querySelectorAll("#gTabs button").forEach(x => x.setAttribute("aria-selected", x.dataset.tab === "kurk")); opts();
    const t = $("#gToast"); t.textContent = "Önce bir kürk giydir ✦"; t.classList.add("show"); setTimeout(() => t.classList.remove("show"), 1600);
  };
}

let started = false;
document.addEventListener("DOMContentLoaded", () => {
  if (!$("#gStage")) return;
  const sec = $("#oyun"), btn = $("#gLaunch");
  btn.onclick = () => {
    const open = !sec.classList.contains("open");
    sec.classList.toggle("open", open); btn.setAttribute("aria-expanded", open);
    if (open && !started){ started = true; start(); }
    if (open) setTimeout(() => btn.scrollIntoView({ behavior:"smooth", block:"start" }), 50);
  };
  if (location.hash === "#oyun") btn.click();
});
})();
