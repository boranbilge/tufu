// TUFU Yönetim Paneli
(function(){
"use strict";
const R = window.TufuRender;
const $ = (s, r = document) => r.querySelector(s);

// ---------- durum ----------
const S = {
  content:null, saved:"", base:null, storage:"", uploads:[], media:null,
  view:"genel", sub:null, errors:[], previewOn: window.innerWidth > 1100, pvSize:"desktop", publishing:null,
};
const dirty = () => S.content && JSON.stringify(S.content) !== S.saved;

// ---------- DOM yardımcısı ----------
function el(tag, props, ...kids){
  const n = document.createElement(tag);
  for (const k in props || {}){
    const v = props[k];
    if (v == null || v === false) continue;
    if (k === "class") n.className = v;
    else if (k === "style" && typeof v === "object") Object.assign(n.style, v);
    else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else if (k === "html") n.innerHTML = v;
    else if (k in n && typeof v !== "string") n[k] = v;
    else n.setAttribute(k, v === true ? "" : v);
  }
  kids.flat(Infinity).forEach(c => { if (c == null || c === false) return; n.append(c.nodeType ? c : document.createTextNode(String(c))); });
  return n;
}
const get = (o, p) => p.split(".").reduce((a, k) => a == null ? undefined : a[k], o);
function set(o, p, v){ const ks = p.split("."); let a = o; ks.slice(0, -1).forEach((k, i) => { if (a[k] == null) a[k] = /^\d+$/.test(ks[i + 1]) ? [] : {}; a = a[k]; }); a[ks[ks.length - 1]] = v; }
const clone = o => JSON.parse(JSON.stringify(o));
const fmtSize = b => b > 1048576 ? (b / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(b / 1024)) + " KB";
const isVideo = p => /\.(mp4|webm)$/i.test(p || "");
const src = p => { if (!p) return ""; const u = S.uploads.find(x => x.path === p); return u && u.url ? u.url : /^https?:/i.test(p) ? p : "/" + p; };

// ---------- API ----------
class ApiError extends Error { constructor(m, status, data){ super(m); this.status = status; this.data = data; } }
async function api(action, { method = "GET", body, query = {} } = {}){
  const opts = { method, headers:{}, credentials:"same-origin" };
  if (method === "POST"){ opts.headers["x-tufu-admin"] = "1"; opts.headers["Content-Type"] = "application/json"; opts.body = JSON.stringify(body || {}); }
  let r;
  try { r = await fetch("/api/admin?" + new URLSearchParams({ a:action, ...query }), opts); }
  catch { throw new ApiError("Sunucuya ulaşılamadı. İnternet bağlantınızı kontrol edin.", 0); }
  let d = null; try { d = await r.json(); } catch {}
  if (r.status === 401 && action !== "login"){ showLogin("Oturumunuzun süresi doldu. Tekrar giriş yapın; değişiklikleriniz kaybolmadı."); throw new ApiError("Oturum süresi doldu", 401, d); }
  if (!r.ok || !d || !d.ok) throw new ApiError((d && d.error) || `Sunucu hatası (${r.status})`, r.status, d);
  return d;
}

// ---------- bildirim, modal ----------
let toastT;
function toast(msg, err){ const t = $("#toast"); t.textContent = msg; t.className = "toast show" + (err ? " err" : ""); clearTimeout(toastT); toastT = setTimeout(() => t.className = "toast", err ? 6000 : 2800); }
function modal(build, { wide } = {}){
  return new Promise(res => {
    const m = $("#modal"), card = $("#modalCard"); card.className = "modal-card" + (wide ? " wide" : ""); card.innerHTML = "";
    const close = v => { m.hidden = true; card.innerHTML = ""; document.removeEventListener("keydown", esc); res(v); };
    const esc = e => { if (e.key === "Escape") close(null); };
    document.addEventListener("keydown", esc);
    m.onclick = e => { if (e.target === m) close(null); };
    card.append(build(close)); m.hidden = false;
    const f = card.querySelector("input,button.primary"); if (f) setTimeout(() => f.focus(), 30);
  });
}
function ask(title, text, { ok = "Tamam", cancel = "Vazgeç", danger, input } = {}){
  return modal(close => {
    const inp = input ? el("input", { type:"text", value:input.value || "", placeholder:input.placeholder || "" }) : null;
    const done = () => close(inp ? inp.value : true);
    if (inp) inp.addEventListener("keydown", e => { if (e.key === "Enter") done(); });
    return el("div", null, el("h3", null, title), text ? el("p", null, text) : null, inp,
      el("div", { class:"modal-actions" }, cancel ? el("button", { class:"btn", onclick:() => close(null) }, cancel) : null,
        el("button", { class:"btn primary" + (danger ? " danger" : ""), onclick:done }, ok)));
  });
}

// ---------- durum çubuğu ----------
function setStatus(s, text){ const e = $("#status"); e.dataset.s = s; e.textContent = text; }
function refreshStatus(){
  const d = dirty();
  $("#btnSave").disabled = !d; $("#btnDiscard").disabled = !d;
  if (S.publishing) return;
  if (d) setStatus("dirty", "Kaydedilmemiş değişiklik");
  else if (S.errors.length) setStatus("err", "Hatalı alanlar var");
  else setStatus("ok", S.storage === "local" ? "Kaydedildi (yerel)" : "Yayında");
}

// ---------- değişiklik akışı ----------
let draftT;
function changed(opts = {}){
  refreshStatus(); schedulePreview();
  clearTimeout(draftT); draftT = setTimeout(saveDraft, 600);
  if (opts.rerender) renderView();
  if (opts.side) renderSide();
}
const DRAFT = "tufu-admin-draft";
function saveDraft(){
  try {
    if (!dirty()){ localStorage.removeItem(DRAFT); return; }
    localStorage.setItem(DRAFT, JSON.stringify({ base:S.base, time:Date.now(), content:S.content, uploads:S.uploads.map(({ path, sha, size }) => ({ path, sha, size })) }));
  } catch {}
}
const clearDraft = () => { try { localStorage.removeItem(DRAFT); } catch {} };

// ---------- ÖNİZLEME ----------
const ANCHORS = { hero:".hero", menu:".nav", urunler:"#koleksiyon", koleksiyon:"#koleksiyon", videolar:"#videolar", vitrin:"#vitrin", oyun:"#oyun", detay:"#detay", rehber:"#isikli-kurk", sss:"#sss", pazaryeri:"#pazaryeri", footer:".footer" };
let pvT, pvAnchor = null;
function schedulePreview(anchor){ if (anchor) pvAnchor = anchor; clearTimeout(pvT); pvT = setTimeout(renderPreview, 350); }
function renderPreview(){
  if (!S.previewOn || !S.content) return;
  const page = S.view === "sayfalar" && S.sub != null ? S.content.pages[S.sub] : null;
  let html;
  try { html = page ? R.renderPage(S.content, page) : R.renderIndex(S.content, { inlineProducts:true }); }
  catch (e){ html = `<pre style="color:#f88;padding:20px">Önizleme hatası: ${R.esc(e.message)}</pre>`; }
  html = html.replace("<head>", '<head><base href="/">');
  S.uploads.forEach(u => { if (u.url) html = html.split(u.path).join(u.url); });
  const f = $("#pv"); let y = 0; try { y = f.contentWindow.scrollY; } catch {}
  const anchor = pvAnchor; pvAnchor = null;
  f.onload = () => {
    try {
      const w = f.contentWindow, d = w.document;
      // sitenin "smooth scroll" ayarı konumu bozmasın: anında kaydır
      d.documentElement.style.scrollBehavior = "auto";
      if (anchor){ const t = d.querySelector(anchor); if (t) w.scrollTo(0, t.getBoundingClientRect().top + w.scrollY - (anchor === "body" ? 0 : 70)); } else w.scrollTo(0, y);
      setTimeout(() => { d.documentElement.style.scrollBehavior = ""; }, 50);
      // Önizleme içinden başka sayfaya gidilmesin
      d.addEventListener("click", e => {
        const a = e.target.closest("a[href]"); if (!a) return;
        const href = a.getAttribute("href");
        if (href.startsWith("#")){ e.preventDefault(); const t = href.length > 1 && d.querySelector(href.split("&")[0]); if (t) t.scrollIntoView({ behavior:"smooth" }); return; }
        e.preventDefault(); if (/^https?:/i.test(href)) window.open(a.href, "_blank", "noopener"); else toast("Önizlemede sayfalar arası geçiş kapalı");
      }, true);
    } catch {}
  };
  f.srcdoc = html;
}
function togglePreview(on){
  S.previewOn = on == null ? !S.previewOn : on;
  $("#app").classList.toggle("no-preview", !S.previewOn);
  $("#btnPreview").setAttribute("aria-pressed", S.previewOn);
  if (S.previewOn) renderPreview();
}

// ---------- ALANLAR ----------
const errOf = path => S.errors.filter(e => e.path === path || e.path.startsWith(path + "."));
function wrapField(path, label, input, { hint, max } = {}){
  const errs = path ? S.errors.filter(e => e.path === path) : [];
  // Tek bir form elemanıysa <label>, karmaşık alanlarda <div> (tıklamalar yanlış düğmeye gitmesin)
  const simple = /^(INPUT|TEXTAREA|SELECT)$/.test(input.tagName);
  const f = el(simple ? "label" : "div", { class:"field" + (errs.length ? " has-err" : ""), "data-path":path || null }, el("span", null, label), input);
  if (max && input.value != null){
    const c = el("div", { class:"count" }); const up = () => { const n = input.value.length; c.textContent = `${n} / ${max}`; c.classList.toggle("over", n > max); };
    input.addEventListener("input", up); up(); f.append(c);
  }
  if (hint) f.append(el("div", { class:"hint" }, hint));
  errs.forEach(e => f.append(el("div", { class:"hint", style:{ color:"var(--err)" } }, "⚠ " + e.msg)));
  return f;
}
const RICH_HINT = "*yıldız arası* altın italik · **çift yıldız** kalın · Enter yeni satır";
function text(path, label, o = {}){
  const v = get(S.content, path) ?? "";
  const inp = o.area || o.rich && o.lines
    ? el("textarea", { rows:o.rows || 3, placeholder:o.placeholder || "" })
    : el("input", { type:o.type || "text", placeholder:o.placeholder || "", inputmode:o.inputmode || null });
  inp.value = v;
  inp.addEventListener("input", () => { set(S.content, path, o.type === "number" ? (inp.value === "" ? "" : Number(inp.value)) : inp.value); o.onchange ? o.onchange(inp.value) : null; changed(o.side ? { side:true } : {}); });
  return wrapField(path, label, inp, { hint: o.hint || (o.rich ? RICH_HINT : null), max:o.max });
}
function toggle(path, label, hint, o = {}){
  const inp = el("input", { type:"checkbox" }); inp.checked = o.invert ? get(S.content, path) === true : get(S.content, path) !== false;
  inp.addEventListener("change", () => { set(S.content, path, inp.checked); changed({ rerender:o.rerender, side:o.side }); });
  return el("label", { class:"switch" }, inp, label, hint ? el("small", null, hint) : null);
}
function select(path, label, options, o = {}){
  const s = el("select", null, options.map(([v, l]) => el("option", { value:v }, l)));
  s.value = get(S.content, path) ?? options[0][0];
  s.addEventListener("change", () => { set(S.content, path, s.value); changed({ rerender:o.rerender }); });
  return wrapField(path, label, s, { hint:o.hint });
}
function colorF(path, label){
  const v = get(S.content, path) || "#ffffff";
  const pick = el("input", { type:"color", value:/^#[0-9a-f]{6}$/i.test(v) ? v : "#ffffff" });
  const hex = el("input", { type:"text", class:"hex", value:v });
  pick.addEventListener("input", () => { hex.value = pick.value; set(S.content, path, pick.value); changed(); });
  hex.addEventListener("input", () => { set(S.content, path, hex.value.trim()); if (/^#[0-9a-f]{6}$/i.test(hex.value.trim())) pick.value = hex.value.trim(); changed(); });
  return wrapField(path, label, el("div", { class:"color-row" }, pick, hex));
}
const card = (title, ...kids) => el("section", { class:"card" }, title ? el("h3", null, title) : null, kids);
const grid = (n, ...kids) => el("div", { class:n === 3 ? "grid3" : "grid2" }, kids);

// Metin etiketleri (beden, kayan yazı, özellik)
function chips(path, label, o = {}){
  const arr = () => get(S.content, path) || [];
  const box = el("div", { class:"chips" });
  const inp = el("input", { type:"text", placeholder:o.placeholder || "Yaz ve Enter'a bas" });
  const draw = () => {
    box.innerHTML = "";
    arr().forEach((t, i) => box.append(el("span", { class:"chip" }, el("span", null, t),
      el("button", { type:"button", title:"Sil", "aria-label":"Sil: " + t, onclick:e => { e.preventDefault(); arr().splice(i, 1); draw(); changed(); } }, "×"))));
    box.append(inp);
  };
  const add = () => { const v = inp.value.trim(); if (!v) return; if (!get(S.content, path)) set(S.content, path, []); arr().push(v); inp.value = ""; draw(); changed(); inp.focus(); };
  inp.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === ","){ e.preventDefault(); add(); } else if (e.key === "Backspace" && !inp.value && arr().length){ arr().pop(); draw(); changed(); inp.focus(); } });
  inp.addEventListener("blur", add);
  draw();
  return wrapField(path, label, box, { hint:o.hint });
}
// Satır satır metin listesi (özellikler)
function lines(path, label, o = {}){
  const wrap = el("div", { class:"lines" });
  const draw = () => {
    wrap.innerHTML = "";
    const a = get(S.content, path) || [];
    a.forEach((t, i) => {
      const inp = el("input", { type:"text", value:t });
      inp.addEventListener("input", () => { a[i] = inp.value; changed(); });
      wrap.append(el("div", { class:"line" }, inp,
        el("button", { type:"button", class:"mini", title:"Yukarı", disabled:i === 0, onclick:() => { [a[i - 1], a[i]] = [a[i], a[i - 1]]; draw(); changed(); } }, "↑"),
        el("button", { type:"button", class:"mini del", title:"Sil", onclick:() => { a.splice(i, 1); draw(); changed(); } }, "✕")));
    });
    wrap.append(el("button", { type:"button", class:"btn small", onclick:() => { if (!get(S.content, path)) set(S.content, path, []); get(S.content, path).push(""); draw(); changed(); wrap.querySelector(".line:last-of-type input").focus(); } }, "+ " + (o.add || "Satır ekle")));
  };
  draw();
  return wrapField(path, label, wrap, { hint:o.hint });
}

// Sıralanabilir nesne listesi
function list(path, o){
  const wrap = el("div", { class:"list" });
  const arr = () => get(S.content, path) || [];
  const open = new Set(o.open || []);
  const draw = () => {
    wrap.innerHTML = "";
    const a = arr();
    if (!a.length) wrap.append(el("div", { class:"empty" }, o.empty || "Henüz öğe yok"));
    a.forEach((it, i) => {
      const p = `${path}.${i}`, bad = errOf(p).length;
      const item = el("div", { class:"item" + (open.has(i) || bad ? "" : " closed") });
      const mv = (d, e) => { e.stopPropagation(); const j = i + d; [a[i], a[j]] = [a[j], a[i]]; const oi = open.has(i), oj = open.has(j); open.delete(i); open.delete(j); if (oi) open.add(j); if (oj) open.add(i); draw(); changed(); };
      item.append(el("div", { class:"item-head", onclick:() => { open.has(i) ? open.delete(i) : open.add(i); item.classList.toggle("closed"); } },
        el("span", { class:"num" }, i + 1), el("b", null, (o.title(it) || "(boş)") + (bad ? " ⚠" : "")),
        el("button", { type:"button", class:"mini", title:"Yukarı taşı", disabled:i === 0, onclick:e => mv(-1, e) }, "↑"),
        el("button", { type:"button", class:"mini", title:"Aşağı taşı", disabled:i === a.length - 1, onclick:e => mv(1, e) }, "↓"),
        el("button", { type:"button", class:"mini del", title:"Sil", onclick:async e => { e.stopPropagation(); if (await ask("Silinsin mi?", `"${o.title(it) || "Bu öğe"}" listeden kaldırılacak.`, { ok:"Sil", danger:true })){ a.splice(i, 1); open.clear(); draw(); changed(); } } }, "✕")),
        el("div", { class:"item-body" }, o.fields(p, it)));
      wrap.append(item);
    });
    if (!o.max || a.length < o.max) wrap.append(el("button", { type:"button", class:"btn small add", onclick:() => { if (!get(S.content, path)) set(S.content, path, []); arr().push(o.newItem()); open.add(arr().length - 1); draw(); changed(); } }, "+ " + (o.add || "Ekle")));
  };
  draw();
  return wrap;
}

// ---------- MEDYA ----------
function thumb(p, empty = "＋"){
  if (!p) return el("div", { class:"thumb" }, empty);
  return el("div", { class:"thumb" }, isVideo(p) ? el("video", { src:src(p), muted:true, preload:"metadata" }) : el("img", { src:src(p), alt:"", loading:"lazy", onerror:function(){ this.replaceWith("?"); } }));
}
function mediaField(path, label, o = {}){
  const draw = box => {
    const v = get(S.content, path) || "";
    box.innerHTML = "";
    box.append(thumb(v), el("div", { class:"path" }, el("b", null, v ? v.split("/").pop() : "Seçilmedi"), v ? v : (o.empty || "Dosya seçin veya yükleyin")),
      el("div", { class:"acts" },
        el("button", { type:"button", class:"btn small", onclick:async () => { const r = await pickMedia({ accept:o.accept }); if (r){ set(S.content, path, r); draw(box); changed({ rerender:o.rerender }); } } }, v ? "Değiştir" : "Seç / yükle"),
        v && !o.required ? el("button", { type:"button", class:"mini del", title:"Kaldır", onclick:() => { set(S.content, path, ""); draw(box); changed({ rerender:o.rerender }); } }, "✕") : null));
  };
  const box = el("div", { class:"media-field" }); draw(box);
  return wrapField(path, label, box, { hint:o.hint });
}
function galleryField(path, label, o = {}){
  const box = el("div", { class:"gal" });
  const draw = () => {
    box.innerHTML = "";
    const a = get(S.content, path) || [];
    a.forEach((p, i) => box.append(el("div", { class:"g" }, isVideo(p) ? el("video", { src:src(p), muted:true, preload:"metadata" }) : el("img", { src:src(p), alt:"", loading:"lazy" }),
      isVideo(p) ? el("span", { class:"vid-badge" }, "VİDEO") : null,
      el("div", { class:"gb" },
        el("button", { type:"button", title:"Sola", onclick:() => { if (i){ [a[i - 1], a[i]] = [a[i], a[i - 1]]; draw(); changed(); } } }, "←"),
        el("button", { type:"button", title:"Kaldır", onclick:() => { a.splice(i, 1); draw(); changed(); } }, "✕"),
        el("button", { type:"button", title:"Sağa", onclick:() => { if (i < a.length - 1){ [a[i + 1], a[i]] = [a[i], a[i + 1]]; draw(); changed(); } } }, "→")))));
    box.append(el("button", { type:"button", class:"addg", title:"Ekle", onclick:async () => { const r = await pickMedia({ accept:"any" }); if (r){ if (!get(S.content, path)) set(S.content, path, []); get(S.content, path).push(r); draw(); changed(); } } }, "＋"));
  };
  draw();
  return wrapField(path, label, box, { hint:o.hint });
}

async function loadMedia(force){ if (!S.media || force){ const d = await api("media"); S.media = d.files; } return S.media; }
function allMedia(){
  const pend = S.uploads.map(u => ({ path:u.path, size:u.size, pending:true }));
  return pend.concat((S.media || []).filter(m => !S.uploads.some(u => u.path === m.path)));
}
function pickMedia({ accept = "image", title } = {}){
  return modal(close => {
    const ok = p => accept === "any" || (accept === "video" ? isVideo(p) : !isVideo(p));
    const grid = el("div", { class:"lib" }, el("div", { class:"hint" }, "Yükleniyor…"));
    const q = el("input", { type:"search", placeholder:"Dosya ara…" });
    const draw = () => {
      grid.innerHTML = "";
      const items = allMedia().filter(m => ok(m.path) && m.path.toLowerCase().includes(q.value.toLowerCase().trim()));
      if (!items.length) grid.append(el("div", { class:"empty", style:{ gridColumn:"1/-1" } }, "Dosya bulunamadı. Yukarıdan yükleyebilirsiniz."));
      items.forEach(m => grid.append(el("button", { type:"button", onclick:() => close(m.path), title:m.path },
        el("div", { class:"lt" }, isVideo(m.path) ? el("video", { src:src(m.path), muted:true, preload:"metadata" }) : el("img", { src:src(m.path), alt:"", loading:"lazy" }), isVideo(m.path) ? el("span", { class:"vid-badge" }, "VİDEO") : null),
        el("small", null, m.path.split("/").pop()), el("small", null, (m.pending ? "Yeni · " : "") + fmtSize(m.size || 0)))));
    };
    q.addEventListener("input", draw);
    const up = uploader(accept, p => close(p));
    loadMedia().then(draw).catch(e => { grid.innerHTML = ""; grid.append(el("div", { class:"empty" }, e.message)); });
    return el("div", null, el("h3", null, title || (accept === "video" ? "Video seç" : accept === "any" ? "Görsel veya video seç" : "Görsel seç")),
      up, el("div", { class:"lib-tools" }, q), grid,
      el("div", { class:"modal-actions" }, el("button", { class:"btn", onclick:() => close(null) }, "Kapat")));
  }, { wide:true });
}
// Sürükle-bırak + dosya seçici; resimler tarayıcıda küçültülür
function uploader(accept, done){
  const acc = accept === "video" ? "video/mp4,video/webm" : accept === "any" ? "image/*,video/mp4,video/webm" : "image/*";
  const file = el("input", { type:"file", accept:acc, hidden:true });
  const bar = el("div", { class:"progress", hidden:true }, el("i"));
  const msg = el("span", null, "Dosyayı buraya sürükleyin veya ");
  const drop = el("div", { class:"drop" }, msg, el("button", { type:"button", class:"btn small", onclick:() => file.click() }, "Bilgisayardan seç"), file, bar,
    el("div", { class:"hint", style:{ marginTop:"6px" } }, accept === "image" ? "JPG, PNG, WEBP · büyük resimler otomatik küçültülür" : "Görsel veya MP4/WEBM video · en fazla 4 MB"));
  const go = async f => {
    if (!f) return;
    bar.hidden = false; msg.textContent = "Yükleniyor: " + f.name + " ";
    try { const p = await uploadFile(f, x => bar.firstChild.style.width = Math.round(x * 100) + "%"); toast("Yüklendi ✓ Kaydedince yayına girer"); done(p); }
    catch (e){ toast(e.message, true); msg.textContent = "Dosyayı buraya sürükleyin veya "; bar.hidden = true; }
  };
  file.addEventListener("change", () => go(file.files[0]));
  drop.addEventListener("dragover", e => { e.preventDefault(); drop.classList.add("on"); });
  drop.addEventListener("dragleave", () => drop.classList.remove("on"));
  drop.addEventListener("drop", e => { e.preventDefault(); drop.classList.remove("on"); go(e.dataTransfer.files[0]); });
  return drop;
}
async function compressImage(f){
  if (!/^image\/(jpeg|png|webp)$/.test(f.type)) return f;
  let bmp; try { bmp = await createImageBitmap(f); } catch { return f; }
  const max = 2000, sc = Math.min(1, max / Math.max(bmp.width, bmp.height));
  if (sc === 1 && f.size < 700 * 1024) return f;
  const cv = document.createElement("canvas"); cv.width = Math.round(bmp.width * sc); cv.height = Math.round(bmp.height * sc);
  cv.getContext("2d").drawImage(bmp, 0, 0, cv.width, cv.height);
  const webp = cv.toDataURL("image/webp").startsWith("data:image/webp");
  const type = webp ? "image/webp" : "image/jpeg";
  const blob = await new Promise(r => cv.toBlob(r, type, .86));
  if (!blob || (blob.size >= f.size && sc === 1)) return f;
  return new File([blob], f.name.replace(/\.[^.]+$/, "") + (webp ? ".webp" : ".jpg"), { type });
}
async function uploadFile(f, progress){
  if (!/^(image\/(jpeg|png|webp|gif|avif)|video\/(mp4|webm))$/.test(f.type)) throw new Error("Bu dosya türü desteklenmiyor (JPG, PNG, WEBP, GIF, AVIF, MP4, WEBM).");
  const file = await compressImage(f);
  if (file.size > 4 * 1024 * 1024) throw new Error(`Dosya çok büyük (${fmtSize(file.size)}). En fazla 4 MB. Videoları kısaltıp sıkıştırın (720p, 5–10 sn).`);
  const d = await new Promise((res, rej) => {
    const x = new XMLHttpRequest();
    x.open("POST", "/api/admin?a=upload&name=" + encodeURIComponent(file.name));
    x.setRequestHeader("x-tufu-admin", "1"); x.setRequestHeader("Content-Type", "application/octet-stream");
    x.upload.onprogress = e => e.lengthComputable && progress(e.loaded / e.total);
    x.onload = () => { let j = null; try { j = JSON.parse(x.responseText); } catch {}
      if (x.status === 401){ showLogin("Oturum süresi doldu, tekrar giriş yapın."); return rej(new Error("Oturum süresi doldu")); }
      if (x.status !== 200 || !j || !j.ok) return rej(new Error((j && j.error) || "Yükleme başarısız (" + x.status + ")")); res(j); };
    x.onerror = () => rej(new Error("Yükleme sırasında bağlantı koptu"));
    x.send(file);
  });
  S.uploads.push({ path:d.path, sha:d.sha, size:d.size, url:URL.createObjectURL(file) });
  saveDraft();
  return d.path;
}

// ---------- ZENGİN METİN (sayfalar) ----------
function rte(path, label){
  const body = el("div", { class:"rte-body", contenteditable:"true", html:R.sanitizeHTML(get(S.content, path) || "") });
  const code = el("textarea", { hidden:true, spellcheck:false });
  const sync = () => { set(S.content, path, body.innerHTML.replace(/&nbsp;/g, " ")); changed(); };
  body.addEventListener("input", sync);
  body.addEventListener("paste", e => { e.preventDefault(); const t = (e.clipboardData || window.clipboardData).getData("text/plain"); document.execCommand("insertText", false, t); });
  code.addEventListener("input", () => { set(S.content, path, code.value); changed(); });
  const cmd = (c, v) => () => { if (!code.hidden) return; body.focus(); document.execCommand(c, false, v); sync(); };
  const B = (t, title, fn) => el("button", { type:"button", title, onmousedown:e => e.preventDefault(), onclick:fn }, t);
  const bar = el("div", { class:"rte-bar" },
    B("Başlık", "Büyük başlık", cmd("formatBlock", "<h2>")), B("Alt başlık", "Küçük başlık", cmd("formatBlock", "<h3>")), B("Paragraf", "Normal metin", cmd("formatBlock", "<p>")),
    el("span", { class:"sep" }), B("K", "Kalın", cmd("bold")), B("İ", "İtalik", cmd("italic")),
    B("• Liste", "Madde işaretli liste", cmd("insertUnorderedList")), B("1. Liste", "Numaralı liste", cmd("insertOrderedList")),
    B("🔗 Link", "Seçili metne link ver", async () => { const sel = window.getSelection(); const range = sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null;
      const u = await ask("Link ekle", "Seçtiğiniz metin bu adrese gidecek. Site içi sayfalar için /kvkk gibi yazın.", { ok:"Ekle", input:{ placeholder:"https://… veya /sayfa" } });
      if (!u) return; if (!R.isSafeUrl(u)) return toast("Geçerli bir link girin", true);
      body.focus(); if (range){ sel.removeAllRanges(); sel.addRange(range); } document.execCommand("createLink", false, u.trim()); sync(); }),
    B("Linki kaldır", "Linki kaldır", cmd("unlink")), B("Biçimi temizle", "Biçimi temizle", cmd("removeFormat")),
    el("span", { class:"sep" }),
    B("</> HTML", "HTML kodunu düzenle", () => {
      if (code.hidden){ code.value = get(S.content, path) || ""; code.hidden = false; body.hidden = true; }
      else { body.innerHTML = R.sanitizeHTML(code.value); code.hidden = true; body.hidden = false; sync(); }
    }));
  return wrapField(path, label, el("div", { class:"rte" }, bar, body, code), { hint:"Word'den yapıştırırken biçim temizlenir. Tablo gibi özel düzenler için </> HTML modunu kullanın." });
}

// ---------- GÖRÜNÜMLER ----------
const NAV = [
  ["Genel", [["genel", "⚙️", "Genel ayarlar"], ["menu", "☰", "Üst menü"], ["hero", "✦", "Giriş alanı (hero)"], ["bolumler", "↕", "Bölüm sırası"]]],
  ["Mağaza", [["urunler", "🧥", "Ürünler"], ["koleksiyon", "🛍", "Koleksiyon başlığı"], ["vitrin", "🌟", "Vitrin"]]],
  ["Anasayfa bölümleri", [["videolar", "🎬", "Gece çekimleri"], ["oyun", "🎮", "TUFU Game"], ["detay", "◆", "Detaylar"], ["rehber", "📖", "Rehber"], ["sss", "❓", "SSS"], ["pazaryeri", "🏬", "Pazaryerleri"], ["footer", "▁", "Alt bilgi"]]],
  ["Sayfalar", [["sayfalar", "📄", "Yasal ve ek sayfalar"]]],
  ["Sistem", [["medya", "🖼", "Medya kütüphanesi"], ["gecmis", "🕘", "Geçmiş / geri al"], ["yardim", "💡", "Yardım"]]],
];
const SEC_OF = { koleksiyon:"koleksiyon", videolar:"videolar", vitrin:"vitrin", oyun:"oyun", detay:"detay", rehber:"rehber", sss:"sss", pazaryeri:"pazaryeri" };
function viewOfPath(p){
  const [a, b] = p.split(".");
  const m = { seo:"genel", contact:"genel", announce:"genel", snow:"genel", nav:"menu", hero:"hero", marquee:"hero", sections:"bolumler", collection:"koleksiyon", reels:"videolar", showcase:"vitrin", game:"oyun", features:"detay", guide:"rehber", faq:"sss", market:"pazaryeri", footer:"footer" };
  if (a === "products") return ["urunler", +b];
  if (a === "pages") return ["sayfalar", +b];
  return [m[a] || "genel", null];
}
function renderSide(){
  const side = $("#side"); side.innerHTML = "";
  const bad = new Set(S.errors.map(e => viewOfPath(e.path)[0]));
  NAV.forEach(([g, items]) => {
    side.append(el("h6", null, g));
    items.forEach(([id, ic, name]) => {
      const off = SEC_OF[id] && (S.content.sections.find(s => s.id === SEC_OF[id]) || {}).visible === false;
      side.append(el("button", { "aria-current":S.view === id ? "true" : "false", onclick:() => go(id) }, el("span", null, ic), name,
        bad.has(id) ? el("span", { class:"err-dot", title:"Bu bölümde hata var" }) : off ? el("span", { class:"off" }, "gizli") : null));
    });
  });
}
function go(view, sub = null){
  S.view = view; S.sub = sub;
  renderSide(); renderView(true);
  if (window.innerWidth <= 760 && S.previewOn) togglePreview(false);
  schedulePreview(ANCHORS[view] || (view === "sayfalar" ? null : "body"));
}
function errBox(){
  if (!S.errors.length) return null;
  return el("div", { class:"errbox" }, el("b", null, `Kaydedilemedi: ${S.errors.length} alanda düzeltme gerekiyor`),
    el("ul", null, S.errors.slice(0, 12).map(e => el("li", null, el("a", { onclick:() => { const [v, s] = viewOfPath(e.path); go(v, s); } }, e.msg)))));
}
function sectionToggle(id){
  const i = S.content.sections.findIndex(s => s.id === id);
  if (i < 0) return null;
  return toggle(`sections.${i}.visible`, "Bu bölüm anasayfada görünsün", null, { side:true });
}
// Sitede eksik kalanlar: panel açılışında gösterilir, tıklayınca ilgili yere gider
function missing(){
  const c = S.content, k = c.company || {}, out = [];
  const req = [["name", "unvan"], ["address", "adres"], ["taxOffice", "vergi dairesi"], ["taxNo", "vergi no / TCKN"], ["email", "e-posta"]].filter(([f]) => !String(k[f] || "").trim()).map(x => x[1]);
  if (req.length) out.push({ t:"Firma bilgileri eksik: " + req.join(", ") + ". Yasal sayfalar için gerekli.", go:["genel"], field:"company.name" });
  const noPhoto = c.products.filter(p => p.active !== false && !pThumb(p));
  if (noPhoto.length) out.push({ t:`${noPhoto.length} üründe fotoğraf yok (${noPhoto.map(p => p.name).join(", ")}). Sitede çizim gösteriliyor.`, go:["urunler", c.products.indexOf(noPhoto[0])] });
  const ytext = new Date().getFullYear() + "";
  if (c.footer && c.footer.copyright && /\b20\d\d\b/.test(c.footer.copyright) && !c.footer.copyright.includes(ytext)) out.push({ t:"Alt bilgideki telif yılı eski: " + c.footer.copyright, go:["footer"] });
  return out;
}
function checklist(){
  const m = missing();
  if (!m.length) return card(null, el("p", { style:{ margin:0, color:"#3ecf8e" } }, "✓ Sitede eksik bilgi görünmüyor."));
  return el("section", { class:"card warn" }, el("h3", null, "Tamamlanması gerekenler"),
    el("ul", { class:"todo" }, m.map(x => el("li", null, el("button", { type:"button", class:"linkish", onclick:() => { go(...x.go); if (x.field) setTimeout(() => { const f = document.querySelector(`[data-path="${x.field}"] input, [data-path="${x.field}"] textarea`); f && (f.scrollIntoView({ block:"center" }), f.focus()); }, 60); } }, x.t)))));
}
function header(t, lead){ return [el("h1", null, t), lead ? el("p", { class:"lead" }, lead) : null]; }

const VIEWS = {
  genel: () => [
    header("Genel ayarlar", "Google'da görünen başlık, WhatsApp numarası, firma bilgileri ve üst duyuru."),
    checklist(),
    card("Duyuru çubuğu (en üst)", toggle("announce.enabled", "Duyuru görünsün"), text("announce.text", "Duyuru metni", { max:160, hint:"Bölmek için ✦ kullanın. Ör: Kış 2026 koleksiyonu yayında ✦ Sınırlı üretim" })),
    card("WhatsApp ve sipariş",
      text("contact.whatsapp", "WhatsApp numarası", { placeholder:"905321234567", inputmode:"numeric", hint:"90 ile başlayan, boşluksuz 12 hane. Sepetteki siparişler bu numaraya gelir." }),
      text("contact.whatsappMessage", "Sağ alttaki WhatsApp butonunun hazır mesajı", { area:true, rows:2, max:300 })),
    card("Firma bilgileri (yasal sayfalarda görünür)",
      el("p", { class:"hint", style:{ marginTop:0 } }, "Mesafeli satış sözleşmesi, KVKK ve İletişim sayfalarında otomatik kullanılır. Yasal olarak doldurulması gerekir; boş olanlar sitede “—” görünür."),
      text("company.name", "Unvan / ad soyad", { max:200, placeholder:"Örn. Tuğkan Çetin veya TUFU Tekstil Ltd. Şti." }),
      text("company.address", "Açık adres", { area:true, rows:2, max:300 }),
      grid(2, text("company.taxOffice", "Vergi dairesi", { max:100 }), text("company.taxNo", "Vergi no / TCKN", { max:20, inputmode:"numeric", hint:"Şahıs şirketinde TCKN" })),
      grid(2, text("company.email", "E-posta", { max:120, placeholder:"info@tufucollection.com.tr", inputmode:"email" }), text("company.mersis", "MERSİS no", { max:30, hint:"Varsa" })),
      grid(2, text("company.phone", "Telefon", { max:30, hint:"Boşsa WhatsApp numarası kullanılır" }), text("company.hours", "Çalışma saatleri", { max:200 }))),
    card("Google / SEO",
      text("seo.title", "Sayfa başlığı", { max:120, hint:"Google sonuçlarında mavi başlık. 50–60 karakter ideal." }),
      text("seo.description", "Açıklama", { area:true, max:320, hint:"Google sonuçlarında başlığın altındaki yazı. 140–160 karakter ideal." }),
      text("seo.keywords", "Anahtar kelimeler", { max:400, hint:"Virgülle ayırın" }),
      text("seo.orgDescription", "Marka açıklaması", { max:320 })),
    card("Sosyal medya paylaşımı (WhatsApp, Instagram linki)",
      text("seo.ogTitle", "Paylaşım başlığı", { max:120 }), text("seo.ogDescription", "Paylaşım açıklaması", { area:true, max:320 }),
      mediaField("seo.ogImage", "Paylaşım görseli", { hint:"1200×630 yatay görsel önerilir" })),
    card("Efektler", toggle("snow", "Kar efekti", "Sayfanın üstünde hafif kar yağışı")),
    card("Gelişmiş", text("seo.siteUrl", "Site adresi", { hint:"Alan adı değişmedikçe dokunmayın" })),
  ],
  menu: () => [
    header("Üst menü", "Sayfanın üstündeki menü linkleri. Gizlenen bölümlere giden linkler otomatik saklanır."),
    card(null, list("nav", { title:l => l.label, add:"Menü linki ekle", max:8, newItem:() => ({ label:"Yeni link", href:"#koleksiyon" }),
      fields:p => grid(2, text(p + ".label", "Yazı", { max:40 }), text(p + ".href", "Link", { hint:"#koleksiyon, #oyun, #detay, #sss, #isikli-kurk, /iletisim veya https://…" })) })),
  ],
  hero: () => [
    header("Giriş alanı (hero)", "Sitenin açılışında ilk görülen büyük alan."),
    card("Metinler",
      text("hero.kicker", "Üst küçük yazı", { max:100 }),
      text("hero.title", "Büyük başlık", { area:true, rows:2, rich:true, max:80 }),
      text("hero.lead", "Alt metin", { area:true, max:300 })),
    card("Butonlar", grid(2, text("hero.cta1.label", "1. buton yazısı"), text("hero.cta1.href", "1. buton linki"), text("hero.cta2.label", "2. buton yazısı", { hint:"Boş bırakılırsa buton gizlenir" }), text("hero.cta2.href", "2. buton linki"))),
    card("Görsel", mediaField("hero.image", "Manken / ürün görseli", { hint:"Dikey, arka planı şeffaf veya koyu görsel. Boşsa çizim gösterilir." }), text("hero.imageAlt", "Görsel açıklaması (SEO ve erişilebilirlik)")),
    card("Kayan yazı şeridi", toggle("marquee.enabled", "Kayan yazı görünsün"), chips("marquee.items", "Kayan yazılar", { placeholder:"Yeni yazı ekle, Enter" })),
  ],
  bolumler: () => {
    const a = S.content.sections, wrap = el("div", { class:"list" });
    const draw = () => { wrap.innerHTML = ""; a.forEach((s, i) => {
      const chk = el("input", { type:"checkbox" }); chk.checked = s.visible !== false;
      chk.addEventListener("change", () => { s.visible = chk.checked; changed({ side:true }); });
      wrap.append(el("div", { class:"item" }, el("div", { class:"item-head", style:{ cursor:"default" } }, el("span", { class:"num" }, i + 1), el("b", null, R.SECTION_NAMES[s.id] || s.id),
        el("label", { class:"switch", style:{ margin:0 } }, chk, el("small", null, s.visible !== false ? "Görünür" : "Gizli")),
        el("button", { class:"mini", title:"Yukarı", disabled:i === 0, onclick:() => { [a[i - 1], a[i]] = [a[i], a[i - 1]]; draw(); changed(); } }, "↑"),
        el("button", { class:"mini", title:"Aşağı", disabled:i === a.length - 1, onclick:() => { [a[i + 1], a[i]] = [a[i], a[i + 1]]; draw(); changed(); } }, "↓"))));
    }); };
    draw();
    return [header("Bölüm sırası", "Anasayfadaki bölümlerin sırasını değiştirin veya gizleyin. Giriş alanı her zaman en üstte, alt bilgi en altta kalır."), card(null, wrap)];
  },
  koleksiyon: () => [header("Koleksiyon", "Ürün rafının başlığı. Ürünleri “Ürünler” menüsünden yönetin."), card(null, sectionToggle("koleksiyon"), text("collection.kicker", "Üst küçük yazı"), text("collection.title", "Başlık", { rich:true })),
    el("button", { class:"btn", onclick:() => go("urunler") }, "Ürünleri düzenle →")],
  videolar: () => [header("Gece çekimleri", "Dikey videolar; ekrana gelince sessiz oynar."), card(null, sectionToggle("videolar"), text("reels.kicker", "Üst küçük yazı"), text("reels.title", "Başlık", { rich:true })),
    card("Videolar", list("reels.items", { title:r => r.caption || r.video, add:"Video ekle", max:12, newItem:() => ({ video:"", poster:"", caption:"", alt:"" }),
      fields:p => [mediaField(p + ".video", "Video (MP4)", { accept:"video", hint:"Dikey, 5–10 sn, sessiz, en fazla 4 MB" }), mediaField(p + ".poster", "Kapak görseli", { hint:"Video yüklenene kadar görünür" }), text(p + ".caption", "Alt yazı", { max:80 }), text(p + ".alt", "Açıklama (SEO)")] }))],
  vitrin: () => [header("Vitrin", "Büyük manken fotoğraflarıyla öne çıkan ürün."), card(null, sectionToggle("vitrin"), text("showcase.kicker", "Üst küçük yazı"), text("showcase.title", "Başlık", { rich:true }), text("showcase.text", "Metin", { area:true, max:400 })),
    card("Butonlar", select("showcase.productId", "Öne çıkan ürün", [["", "— Ürün butonu yok —"]].concat(S.content.products.map(p => [p.id, `${p.name} · ${R.price(p.price)}`])), { hint:"Butonun yanındaki fiyat ürün fiyatından otomatik gelir" }),
      grid(2, text("showcase.ctaLabel", "Ürün butonu yazısı"), text("showcase.gameCta", "Oyun butonu yazısı", { hint:"Boşsa gizlenir" }))),
    card("Fotoğraflar", list("showcase.cards", { title:k => `${k.label} · ${k.caption}`, add:"Fotoğraf ekle", max:6, newItem:() => ({ image:"", alt:"", label:"", caption:"" }),
      fields:p => [mediaField(p + ".image", "Fotoğraf", { hint:"Dikey 2:3 önerilir" }), grid(2, text(p + ".label", "Küçük etiket"), text(p + ".caption", "Alt yazı")), text(p + ".alt", "Açıklama (SEO)")] }))],
  oyun: () => [header("TUFU Game", "Mankeni giydirme oyunu. Oyundaki kürkler ürünlerin “oyun” görsellerinden otomatik gelir."), card(null, sectionToggle("oyun"), text("game.kicker", "Üst küçük yazı"), text("game.title", "Başlık", { rich:true }),
    text("game.launchTitle", "Kart başlığı", { rich:true }), text("game.launchText", "Kart metni", { area:true, max:300 }), text("game.launchButton", "Başlat butonu"))],
  detay: () => [header("Detaylar", "Numaralı özellik kartları (01, 02…). Numaralar otomatik verilir."), card(null, sectionToggle("detay"), text("features.kicker", "Üst küçük yazı"), text("features.title", "Başlık", { area:true, rows:2, rich:true })),
    card("Kartlar", list("features.items", { title:f => f.title, add:"Kart ekle", max:12, newItem:() => ({ title:"", text:"" }), fields:p => [text(p + ".title", "Başlık", { max:60 }), text(p + ".text", "Metin", { area:true, max:300 })] }))],
  rehber: () => [header("Rehber", "Google ve yapay zekâ aramaları için açıklayıcı metinler. **kalın** ile anahtar kelimeleri vurgulayın."), card(null, sectionToggle("rehber"), text("guide.kicker", "Üst küçük yazı"), text("guide.title", "Başlık", { rich:true })),
    card("Yazılar", list("guide.items", { title:f => f.title, add:"Yazı ekle", max:12, newItem:() => ({ title:"", text:"" }), fields:p => [text(p + ".title", "Başlık", { max:80 }), text(p + ".text", "Metin", { area:true, rows:5, rich:true, max:1500 })] }))],
  sss: () => [header("Sık sorulan sorular", "Google'da soru-cevap olarak da görünür."), card(null, sectionToggle("sss"), text("faq.kicker", "Üst küçük yazı"), text("faq.title", "Başlık", { rich:true })),
    card("Sorular", list("faq.items", { title:f => f.q, add:"Soru ekle", max:40, newItem:() => ({ q:"", a:"" }), fields:p => [text(p + ".q", "Soru", { max:200 }), text(p + ".a", "Cevap", { area:true, rows:4, max:1500 })] }))],
  pazaryeri: () => [header("Pazaryerleri", "Linki boş olan mağaza “yakında” olarak görünür."), card(null, sectionToggle("pazaryeri"), text("market.kicker", "Üst küçük yazı"), text("market.title", "Başlık", { rich:true })),
    card("Mağazalar", list("market.stores", { title:s => s.name + (s.url ? "" : " (link yok)"), add:"Mağaza ekle", max:10, newItem:() => ({ name:"Yeni mağaza", url:"", color:"#ff7ad1" }),
      fields:p => [grid(2, text(p + ".name", "Mağaza adı", { max:30 }), colorF(p + ".color", "Marka rengi")), text(p + ".url", "Mağaza linki", { placeholder:"https://www.trendyol.com/magaza/…" })] }))],
  footer: () => [header("Alt bilgi", "Sayfanın en altındaki linkler ve yazılar (tüm sayfalarda ortak)."), card(null, text("footer.tagline", "Slogan"), text("footer.copyright", "Telif yazısı"), toggle("footer.payBand", "iyzico / kart logoları görünsün")),
    card("Linkler", list("footer.links", { title:l => l.label, add:"Link ekle", max:12, newItem:() => ({ label:"", href:"/" }), fields:p => grid(2, text(p + ".label", "Yazı"), text(p + ".href", "Link", { hint:"/kvkk gibi site içi veya https://…" })) }))],

  urunler: () => S.sub != null && S.content.products[S.sub] ? productForm(S.sub) : productList(),
  sayfalar: () => S.sub != null && S.content.pages[S.sub] ? pageForm(S.sub) : pageList(),

  medya: () => {
    const grid = el("div", { class:"lib" }, el("div", { class:"hint" }, "Yükleniyor…"));
    const q = el("input", { type:"search", placeholder:"Dosya ara…" });
    const used = p => JSON.stringify(S.content).includes(`"${p}"`) || (S.saved || "").includes(`"${p}"`);
    const del = async m => {
      if (!await ask("Dosya silinsin mi?", `"${m.path.split("/").pop()}" kalıcı olarak silinecek. Eski bir sürüme dönerseniz bu görsel o sürümde görünmez.`, { ok:"Sil", danger:true })) return;
      try { await api("deleteMedia", { method:"POST", body:{ path:m.path } }); S.media = S.media.filter(x => x.path !== m.path); draw(); toast("Dosya silindi. Yaklaşık 1 dakikada siteden kalkar."); }
      catch (e){ toast(e.message, true); }
    };
    const draw = () => { grid.innerHTML = ""; allMedia().filter(m => m.path.includes(q.value.trim().toLowerCase())).forEach(m => {
      const canDel = !m.pending && m.path.startsWith("media/") && !used(m.path);
      grid.append(el("div", { class:"li" }, el("button", { type:"button", title:"Yolu kopyala", onclick:() => { navigator.clipboard && navigator.clipboard.writeText(m.path); toast("Dosya yolu kopyalandı: " + m.path); } },
        el("div", { class:"lt" }, isVideo(m.path) ? el("video", { src:src(m.path), muted:true, preload:"metadata" }) : el("img", { src:src(m.path), alt:"", loading:"lazy" }), isVideo(m.path) ? el("span", { class:"vid-badge" }, "VİDEO") : null),
        el("small", null, m.path.split("/").pop()), el("small", null, (m.pending ? "Kaydedilmeyi bekliyor · " : used(m.path) ? "Kullanılıyor · " : "") + fmtSize(m.size || 0))),
        canDel ? el("button", { type:"button", class:"del-m", title:"Sil", "aria-label":"Sil: " + m.path, onclick:() => del(m) }, "🗑") : null)); }); };
    q.addEventListener("input", draw);
    loadMedia(true).then(draw).catch(e => { grid.innerHTML = ""; grid.append(el("div", { class:"empty" }, e.message)); });
    return [header("Medya kütüphanesi", "Sitedeki tüm görsel ve videolar. Yeni yüklenenler, bir alanda kullanılıp kaydedildiğinde yayına girer. Hiçbir yerde kullanılmayan dosyaları 🗑 ile silebilirsiniz."),
      card(null, uploader("any", () => draw()), el("div", { class:"lib-tools" }, q), grid)];
  },
  gecmis: () => {
    const box = el("div", { class:"hist" }, el("div", { class:"hint" }, "Yükleniyor…"));
    api("history").then(d => {
      box.innerHTML = "";
      if (!d.items.length) return box.append(el("div", { class:"empty" }, "Henüz panelden kayıt yapılmamış."));
      d.items.forEach((h, i) => box.append(el("div", { class:"h" }, el("div", null, el("b", null, h.message), el("span", null, new Date(h.date).toLocaleString("tr-TR") + (i === 0 ? " · şu anki sürüm" : ""))),
        i === 0 ? null : el("button", { class:"btn small", onclick:async () => {
          if (dirty() && !await ask("Kaydedilmemiş değişiklikler var", "Bu sürümü yüklerseniz kaydedilmemiş değişiklikleriniz kaybolur.", { ok:"Yine de yükle", danger:true })) return;
          try { const r = await api("content", { query:{ ref:h.id } }); S.content = r.content; S.errors = []; go("genel"); changed({ side:true });
            toast("Eski sürüm yüklendi. Önizlemeyi kontrol edip “Kaydet ve yayınla” deyin."); } catch (e){ toast(e.message, true); }
        } }, "Bu sürüme dön"))));
    }).catch(e => { box.innerHTML = ""; box.append(el("div", { class:"empty" }, e.message)); });
    return [header("Geçmiş", "Panelden yapılan her kayıt saklanır. Eski bir sürüme dönmek için yükleyin, kontrol edin, sonra kaydedin."), box];
  },
  yardim: () => [header("Yardım", "Paneli kullanırken bilmeniz gerekenler."),
    card("Bağlantı testi", (() => { const out = el("div", { class:"lead", style:{ margin:"10px 0 0" } });
      const row = (k, v, good) => el("p", null, el("b", null, k + ": "), el("span", { style:{ color: good == null ? "" : good ? "#3ecf8e" : "#ff6b81" } }, String(v)));
      return el("div", null, el("p", { class:"hint" }, "Kaydetme çalışmazsa buna basın. Sitenin GitHub'a yazıp yazamadığını kontrol eder."),
        el("button", { class:"btn", id:"diagBtn", onclick: async ev => { const b = ev.currentTarget; b.disabled = true; out.innerHTML = "Kontrol ediliyor…";
          try { const d = await api("diag", { method:"POST" }); out.innerHTML = "";
            if (d.kind !== "github"){ out.append(row("Depolama", "Yerel disk (geliştirme modu)", true)); return; }
            out.append(row("Depo", d.repo + " / " + d.branch), row("Kullanılan token", d.token + (d.tokenSpace ? " (başında/sonunda boşluk var!)" : ""), !d.tokenSpace),
              row("Okuma", d.read === "ok" ? "Başarılı" : d.read, d.read === "ok"), row("Dal", d.branchOk === "ok" ? "Bulundu" : d.branchOk, d.branchOk === "ok"),
              row("Yazma", d.write === "ok" ? "Başarılı — kaydetme çalışmalı" : d.write, d.write === "ok"),
              row("Yayın", d.deploy.env + (d.deploy.commit ? " · " + d.deploy.commit : "")));
          } catch (e){ out.innerHTML = ""; out.append(row("Hata", e.message, false)); } finally { b.disabled = false; } } }, "GitHub bağlantısını test et"), out); })()),
    card("Nasıl çalışır?", el("div", { class:"lead", style:{ margin:0 }, html:
      "<p>1. Soldan bölüm seçin, değişikliği yapın. Sağdaki önizleme anında güncellenir.</p><p>2. <b>Kaydet ve yayınla</b>'ya basın (veya Ctrl+S). Değişiklikler yaklaşık <b>1 dakika</b> içinde canlı sitede olur. Üstteki durum “Yayında” olunca tamamdır.</p><p>3. Bir şey ters giderse <b>Geçmiş</b>'ten eski sürüme dönebilirsiniz.</p><p>Tarayıcı kapanırsa kaydedilmemiş değişiklikler bu cihazda taslak olarak saklanır; tekrar girince geri yüklemeniz istenir.</p>" })),
    card("Yazı biçimleri", el("div", { class:"lead", style:{ margin:0 }, html:
      "<p>Başlıklarda <code>*kelime*</code> o kelimeyi <em style='color:var(--gold)'>altın italik</em> yapar. <code>**kelime**</code> <b>kalın</b> yapar. Enter ile yeni satıra geçilir.</p><p>Metinlerde HTML (&lt; &gt;) kullanılamaz; güvenlik için engellenir.</p>" })),
    card("Görseller", el("div", { class:"lead", style:{ margin:0 }, html:
      "<p>Büyük fotoğraflar yüklenirken otomatik küçültülür. Videolar en fazla 4 MB olmalı (720p, 5–10 sn önerilir).</p><p>Ürün fotoğrafı: dikey 4:5, koyu arka plan. Manken fotoğrafı: oyunda ve vitrinde kullanılır, arka planı şeffaf WEBP/PNG olmalı.</p>" })),
  ],
};

// ---- Ürünler
const TYPE_OPTS = [["ceket", "Ceket / kaban"], ["yelek", "Yelek"], ["crop", "Kısa (crop) / tozluk"], ["powerbank", "Aksesuar / powerbank"]];
const LED_OPTS = [["gokkusagi", "Gökkuşağı (RGB)"], ["pembe", "Pembe"], ["buz", "Buz mavisi"], ["altin", "Altın"], ["lila", "Lila"]];
const MODE_OPTS = [["kayan", "Kayan"], ["sabit", "Sabit"], ["yanip", "Yanıp sönen"]];
const pThumb = p => { const m = x => x && Object.values(x).find(Boolean); const g = p.gallery && Object.values(p.gallery).find(a => a && a.length); return m(p.images) || m(p.models) || (g && g[0]) || null; };
function newProductId(base = "yeni-urun"){ let i = 1, id = base; while (S.content.products.some(p => p.id === id)) id = `${base}-${++i}`; return id; }
function productList(){
  const a = S.content.products, wrap = el("div", { class:"plist" });
  const draw = () => { wrap.innerHTML = ""; a.forEach((p, i) => {
    const bad = errOf(`products.${i}`).length;
    wrap.append(el("div", { class:"prow", onclick:() => go("urunler", i) }, thumb(pThumb(p), "🧥"),
      el("div", { class:"pi" }, el("b", null, p.name || "(adsız)", bad ? " ⚠" : ""), el("span", null, p.sub)),
      p.active === false ? el("span", { class:"pill" }, "Gizli") : null, p.soldOut ? el("span", { class:"pill red" }, "Tükendi") : null, p.badge ? el("span", { class:"pill yel" }, p.badge) : null,
      el("span", { class:"pr" }, R.price(p.price)),
      el("button", { class:"mini", title:"Yukarı", disabled:i === 0, onclick:e => { e.stopPropagation(); [a[i - 1], a[i]] = [a[i], a[i - 1]]; draw(); changed(); } }, "↑"),
      el("button", { class:"mini", title:"Aşağı", disabled:i === a.length - 1, onclick:e => { e.stopPropagation(); [a[i + 1], a[i]] = [a[i], a[i + 1]]; draw(); changed(); } }, "↓")));
  }); };
  draw();
  return [header("Ürünler", "Sıra, sitedeki sırayla aynıdır. Düzenlemek için ürüne tıklayın."),
    el("div", { class:"row-actions" }, el("button", { class:"btn primary", onclick:() => {
      a.push({ id:newProductId(), active:true, soldOut:false, name:"Yeni ürün", sub:"Işıklı Kürk", seoName:"", seoDesc:"", category:"Işıklı kürk", type:"ceket", price:0, badge:"Yeni",
        led:"gokkusagi", mode:"kayan", video:"", images:{}, models:{}, gallery:{}, overlay:null, colors:[["Beyaz", "#f7f4ef"]], sizes:["S", "M", "L"], desc:"", feats:[] });
      changed(); go("urunler", a.length - 1); } }, "+ Yeni ürün")),
    wrap];
}
function productForm(i){
  const P = `products.${i}`, p = S.content.products[i];
  let curId = p.id; // vitrin bağlantısını ürün kodu değişince güncel tutmak için
  const keys = () => [["*", "Tüm renkler"]].concat(p.colors.map(c => [c[0], c[0]]));
  const perColor = (field, label, hint) => card(label, el("p", { class:"hint", style:{ marginBottom:"12px" } }, hint),
    keys().map(([k, l]) => mediaField(`${P}.${field}.${k}`, l)));
  // renk adı değişince görsel eşleşmelerini taşı
  const renameColor = (oldN, newN) => ["images", "models", "gallery"].forEach(f => { const m = p[f]; if (m && oldN in m && oldN !== newN){ m[newN] = m[oldN]; delete m[oldN]; } });
  const colors = el("div", { class:"lines" });
  const drawColors = () => { colors.innerHTML = ""; p.colors.forEach((c, k) => {
    const name = el("input", { type:"text", value:c[0], placeholder:"Renk adı" });
    let prev = c[0];
    name.addEventListener("change", () => { renameColor(prev, name.value.trim()); prev = name.value.trim(); c[0] = prev; changed({ rerender:true }); });
    name.addEventListener("input", () => { c[0] = name.value; changed(); });
    const pick = el("input", { type:"color", value:/^#[0-9a-f]{6}$/i.test(c[1]) ? c[1] : "#ffffff" });
    pick.addEventListener("input", () => { c[1] = pick.value; changed(); });
    colors.append(el("div", { class:"line color-row" }, pick, name,
      el("button", { type:"button", class:"mini del", title:"Rengi sil", disabled:p.colors.length < 2, onclick:() => { p.colors.splice(k, 1); changed({ rerender:true }); } }, "✕")));
  }); colors.append(el("button", { type:"button", class:"btn small", onclick:() => { p.colors.push(["Yeni renk", "#f4c2da"]); changed({ rerender:true }); } }, "+ Renk ekle")); };
  drawColors();
  const ov = () => p.overlay || (p.overlay = { src:"", x:20, y:0, w:60 });
  return [
    el("button", { class:"back", onclick:() => go("urunler") }, "← Tüm ürünler"),
    header(p.name || "Yeni ürün"),
    el("div", { class:"row-actions" },
      el("button", { class:"btn small", onclick:() => { const c = clone(p); c.id = newProductId(p.id + "-kopya"); c.name = p.name + " (kopya)"; S.content.products.splice(i + 1, 0, c); changed(); go("urunler", i + 1); } }, "⧉ Kopyala"),
      el("button", { class:"btn small", onclick:() => { const pv = $("#pv"); if (!S.previewOn) togglePreview(true); setTimeout(() => { try { pv.contentWindow.TUFU.openProduct(p.id); } catch { toast("Önizleme hazır değil, tekrar deneyin"); } }, 500); } }, "👁 Önizlemede aç"),
      el("button", { class:"btn small danger", onclick:async () => { if (await ask("Ürün silinsin mi?", `"${p.name}" kalıcı olarak silinecek. Sadece geçici olarak kaldırmak için “Sitede görünsün” anahtarını kapatın.`, { ok:"Sil", danger:true })){
        S.content.products.splice(i, 1); if (S.content.showcase.productId === p.id) S.content.showcase.productId = ""; changed(); go("urunler"); } } }, "Ürünü sil")),
    card("Durum", toggle(P + ".active", "Sitede görünsün", "Kapalıysa ürün sitede hiç görünmez"), toggle(P + ".soldOut", "Tükendi", "Ürün görünür ama sepete eklenemez", { invert:true })),
    card("Temel bilgiler",
      grid(2, text(P + ".name", "Ürün adı", { max:40, side:true }), text(P + ".price", "Fiyat (₺)", { type:"number", inputmode:"numeric" })),
      text(P + ".sub", "Alt başlık", { max:80 }),
      grid(2, text(P + ".badge", "Etiket", { max:20, hint:"Ör: Yeni, Sınırlı, İkon. Boşsa gizli." }), wrapField(P + ".category", "Kategori", (() => { const s = el("input", { type:"text", value:p.category || "", list:"catList" }); s.addEventListener("input", () => { p.category = s.value; changed(); }); return el("div", null, s, el("datalist", { id:"catList" }, ["Işıklı kürk", "Işıklı ceket", "Aksesuar"].map(v => el("option", { value:v })))); })())),
      text(P + ".desc", "Açıklama", { area:true, rows:4, max:1000 }),
      lines(P + ".feats", "Özellikler (madde madde)", { add:"Özellik ekle" })),
    card("Renkler ve bedenler", wrapField(P + ".colors", "Renkler", colors, { hint:"Fotoğraflar renge göre eşleşir" }), chips(P + ".sizes", "Bedenler", { placeholder:"S, M, L… yaz ve Enter" })),
    perColor("images", "Ürün fotoğrafı (kart)", "Ürün kartında görünen ana fotoğraf. Renge özel fotoğraf yoksa “Tüm renkler” kullanılır. Hiç yoksa çizim gösterilir."),
    card("Galeri (ürün sayfası)", el("p", { class:"hint", style:{ marginBottom:"12px" } }, "Ürüne tıklanınca kaydırılan fotoğraflar ve videolar. 2. fotoğraf kartın üzerine gelince görünür."),
      keys().map(([k, l]) => galleryField(`${P}.gallery.${k}`, l))),
    perColor("models", "Manken fotoğrafı (oyun ve vitrin)", "Mankenin bu ürünü giydiği şeffaf arka planlı fotoğraf. TUFU Game'de seçenek olarak çıkar."),
    card("Oyun kürk katmanı (isteğe bağlı)", el("p", { class:"hint", style:{ marginBottom:"12px" } }, "Kürksüz mankenin üstüne giydirilen şeffaf kürk görseli. Konum ve genişlik manken görseline göre yüzdedir."),
      mediaField(P + ".overlay.src", "Kürk görseli (şeffaf PNG/WEBP)", { rerender:true }),
      p.overlay && p.overlay.src ? grid(3, ...["x", "y", "w"].map(k => { const s = el("input", { type:"number", step:"0.1", value:ov()[k] }); s.addEventListener("input", () => { ov()[k] = Number(s.value); changed(); }); return wrapField(null, { x:"Soldan %", y:"Üstten %", w:"Genişlik %" }[k], s); })) : null),
    card("Video ve görünüm",
      mediaField(P + ".video", "Kart videosu (isteğe bağlı)", { accept:"video", hint:"Kartta fotoğraf yerine oynar. İlk renk için." }),
      grid(3, select(P + ".type", "Çizim şekli", TYPE_OPTS, { hint:"Fotoğraf yokken" }), select(P + ".led", "LED rengi", LED_OPTS), select(P + ".mode", "Işık modu", MODE_OPTS))),
    card("Google (isteğe bağlı)", text(P + ".seoName", "Google'da görünen ad", { max:120, hint:"Boşsa “Ad + alt başlık” kullanılır" }), text(P + ".seoDesc", "Google açıklaması", { area:true, max:300 })),
    card("Gelişmiş", text(P + ".id", "Ürün kodu", { hint:"Linklerde kullanılır (#urun=kod). Değiştirirseniz eski paylaşılan linkler çalışmaz.", onchange:v => { if (S.content.showcase.productId === curId) S.content.showcase.productId = v; curId = v; } })),
  ];
}

// ---- Sayfalar
function pageList(){
  const a = S.content.pages, wrap = el("div", { class:"plist" });
  a.forEach((p, i) => wrap.append(el("div", { class:"prow", onclick:() => go("sayfalar", i) }, el("div", { class:"thumb" }, "📄"),
    el("div", { class:"pi" }, el("b", null, p.title, errOf(`pages.${i}`).length ? " ⚠" : ""), el("span", null, "/" + p.slug)), el("span", { class:"hint" }, p.updated || ""))));
  return [header("Sayfalar", "Mesafeli satış sözleşmesi, KVKK, iade, iletişim gibi sayfalar."),
    el("div", { class:"row-actions" }, el("button", { class:"btn primary", onclick:async () => {
      const t = await ask("Yeni sayfa", "Sayfanın başlığını yazın.", { ok:"Oluştur", input:{ placeholder:"Ör: Beden Tablosu" } }); if (!t || !t.trim()) return;
      let slug = t.toLowerCase().replace(/[çğıöşü]/g, c => ({ ç:"c", ğ:"g", ı:"i", ö:"o", ş:"s", ü:"u" }[c])).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "sayfa";
      while (a.some(p => p.slug === slug)) slug += "-2";
      a.push({ slug, title:t.trim(), description:"", heading:t.trim(), updated:new Date().toLocaleDateString("tr-TR", { day:"numeric", month:"long", year:"numeric" }), body:"<p>Metni buraya yazın.</p>" });
      changed(); go("sayfalar", a.length - 1); } }, "+ Yeni sayfa")), wrap];
}
function pageForm(i){
  const P = `pages.${i}`, p = S.content.pages[i];
  const linked = S.content.footer.links.some(l => l.href === "/" + p.slug);
  return [
    el("button", { class:"back", onclick:() => go("sayfalar") }, "← Tüm sayfalar"),
    header(p.title),
    el("div", { class:"row-actions" },
      el("a", { class:"btn small", href:"/" + p.slug, target:"_blank", rel:"noopener" }, "Canlı sayfayı aç ↗"),
      linked ? null : el("button", { class:"btn small", onclick:() => { S.content.footer.links.push({ label:p.title, href:"/" + p.slug }); changed({ rerender:true }); toast("Alt bilgiye link eklendi"); } }, "+ Alt bilgiye link ekle"),
      el("button", { class:"btn small danger", onclick:async () => { if (await ask("Sayfa silinsin mi?", `"${p.title}" sayfası kaydettiğinizde siteden kaldırılır.`, { ok:"Sil", danger:true })){
        a_del(i); } } }, "Sayfayı sil")),
    card("Bilgiler", grid(2, text(P + ".title", "Sayfa başlığı (sekme ve Google)", { max:120 }), text(P + ".slug", "Adres", { hint:"tufucollection.com.tr/" + p.slug })),
      text(P + ".heading", "Sayfadaki büyük başlık", { max:150 }), grid(2, text(P + ".updated", "Son güncelleme tarihi", { placeholder:"6 Aralık 2026" }), text(P + ".description", "Google açıklaması", { max:320 }))),
    card("İçerik", rte(P + ".body", "Sayfa metni"),
      el("p", { class:"hint" }, "Otomatik doldurulan etiketler (Genel ayarlar → Firma bilgileri): ", R.TOKEN_NAMES.map(t => el("code", { style:{ marginRight:"6px" } }, "{{" + t + "}}")))),
  ];
}
function a_del(i){ const p = S.content.pages[i]; S.content.pages.splice(i, 1); S.content.footer.links = S.content.footer.links.filter(l => l.href !== "/" + p.slug); changed(); go("sayfalar"); }

function renderView(top){
  const ed = $("#editor"), y = ed.scrollTop;
  ed.innerHTML = "";
  ed.append(errBox() || "", ...[].concat(VIEWS[S.view]()).flat(Infinity).filter(Boolean));
  ed.scrollTop = top ? 0 : y;
}

// ---------- KAYDET & YAYIN ----------
async function save(force){
  if (!dirty() && !force) return;
  // Odaktaki alanın son değişikliğini al
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  S.publishing = "save"; setStatus("busy", "Kaydediliyor…"); $("#btnSave").disabled = true;
  try {
    const d = await api("save", { method:"POST", body:{ content:S.content, base:S.base, force:!!force, uploads:S.uploads.map(({ path, sha }) => ({ path, sha })) } });
    S.errors = []; S.base = d.base; S.content = d.content; S.saved = JSON.stringify(d.content); clearDraft();
    S.publishing = null; renderSide(); renderView(); schedulePreview();
    if (!d.changed){ toast("Değişiklik yok, site zaten güncel"); refreshStatus(); return; }
    if (S.media) S.uploads.forEach(u => { if (d.content && JSON.stringify(d.content).includes(u.path) && !S.media.some(m => m.path === u.path)) S.media.unshift({ path:u.path, size:u.size }); });
    waitPublish(d.version);
  } catch (e){
    S.publishing = null;
    if (e.status === 422 && e.data && e.data.errors){ S.errors = e.data.errors; renderSide(); renderView(true); setStatus("err", "Hatalı alanlar var"); toast(`${S.errors.length} alanı düzeltmeniz gerekiyor`, true); $("#btnSave").disabled = false; return; }
    if (e.status === 409){
      refreshStatus();
      const ok = await ask("Başka bir değişiklik var", "Siz düzenlerken içerik başka bir cihazdan/sekmeden kaydedilmiş. Kendi sürümünüzü kaydederseniz o değişikliklerin üzerine yazılır.", { ok:"Benimkini kaydet", danger:true });
      if (ok) return save(true); return;
    }
    if (e.status !== 401) toast(e.message, true);
    refreshStatus(); if (dirty()) setStatus("err", "Kaydedilemedi");
  }
}
async function waitPublish(version){
  if (S.storage === "local"){ toast("Kaydedildi ✓"); refreshStatus(); return; }
  S.publishing = version; setStatus("busy", "Yayınlanıyor… (~1 dk)");
  toast("Kaydedildi ✓ Site birazdan güncellenecek");
  const t0 = Date.now();
  while (S.publishing === version && Date.now() - t0 < 5 * 60000){
    await new Promise(r => setTimeout(r, 6000));
    if (S.publishing !== version) return;
    try { const h = await (await fetch("/?_v=" + Date.now(), { cache:"no-store" })).text();
      const m = /<meta name="tufu-version" content="([0-9a-f]+)">/.exec(h);
      if (m && m[1] === version){ S.publishing = null; setStatus("ok", "Yayında ✓"); toast("Değişiklikler canlı sitede ✓"); refreshStatus(); return; }
    } catch {}
  }
  if (S.publishing === version){ S.publishing = null; refreshStatus(); setStatus("dirty", "Kaydedildi, yayın gecikiyor"); }
}

// ---------- GİRİŞ ----------
function showLogin(msg){
  $("#login").hidden = false; $("#lErr").textContent = msg || "";
  if (!S.content) $("#app").hidden = true;
  setTimeout(() => ($("#lEmail").value ? $("#lPass") : $("#lEmail")).focus(), 50);
}
$("#lEye").onclick = () => { const p = $("#lPass"); p.type = p.type === "password" ? "text" : "password"; };
$("#loginForm").addEventListener("submit", async e => {
  e.preventDefault();
  const b = $("#lBtn"); b.disabled = true; b.textContent = "Giriş yapılıyor…"; $("#lErr").textContent = "";
  try {
    await api("login", { method:"POST", body:{ email:$("#lEmail").value, password:$("#lPass").value } });
    $("#lPass").value = ""; $("#login").hidden = true;
    if (!S.content) await boot(); else { $("#app").hidden = false; toast("Tekrar hoş geldiniz"); }
  } catch (err){ $("#lErr").textContent = err.message; }
  finally { b.disabled = false; b.textContent = "Giriş yap"; }
});

async function boot(){
  const d = await api("content");
  S.content = d.content; S.saved = JSON.stringify(d.content); S.base = d.base; S.storage = d.storage;
  $("#app").hidden = false;
  togglePreview(S.previewOn);
  go("genel");
  refreshStatus();
  // kaydedilmemiş taslak var mı?
  let dr = null; try { dr = JSON.parse(localStorage.getItem(DRAFT)); } catch {}
  if (dr && dr.content && JSON.stringify(dr.content) !== S.saved){
    const old = dr.base !== S.base;
    const ok = await ask("Kaydedilmemiş taslak bulundu", `${new Date(dr.time).toLocaleString("tr-TR")} tarihli, kaydedilmemiş değişiklikleriniz var.${old ? " Dikkat: o tarihten sonra site başka bir yerden güncellenmiş." : ""} Taslağı geri yüklemek ister misiniz?`, { ok:"Taslağı geri yükle", cancel:"Sil" });
    if (ok){ S.content = dr.content; S.uploads = (dr.uploads || []).map(u => ({ ...u, url:null })); changed({ rerender:true, side:true }); toast("Taslak geri yüklendi"); }
    else clearDraft();
  }
}

// ---------- olaylar ----------
$("#btnSave").onclick = () => save();
$("#btnDiscard").onclick = async () => {
  if (!await ask("Değişiklikler atılsın mı?", "Kaydetmediğiniz tüm değişiklikler silinecek ve son kaydedilen hale dönülecek.", { ok:"Değişiklikleri at", danger:true })) return;
  S.content = JSON.parse(S.saved); S.errors = []; clearDraft();
  if (S.view === "urunler" && S.sub != null && !S.content.products[S.sub]) S.sub = null;
  if (S.view === "sayfalar" && S.sub != null && !S.content.pages[S.sub]) S.sub = null;
  renderSide(); renderView(); refreshStatus(); schedulePreview();
};
$("#btnLogout").onclick = async () => {
  if (dirty() && !await ask("Çıkış yapılsın mı?", "Kaydedilmemiş değişiklikler bu cihazda taslak olarak saklanacak.", { ok:"Çıkış yap" })) return;
  saveDraft();
  try { await api("logout", { method:"POST" }); } catch {}
  location.reload();
};
$("#btnPreview").onclick = () => togglePreview();
$("#pvSize").onclick = e => { const b = e.target.closest("button"); if (!b) return; S.pvSize = b.dataset.w; $("#pvFrame").dataset.w = b.dataset.w; $("#pvSize").querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", x === b)); };
document.addEventListener("keydown", e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s"){ e.preventDefault(); if (S.content && $("#modal").hidden) save(); } });
window.addEventListener("beforeunload", e => { if (dirty()){ saveDraft(); e.preventDefault(); e.returnValue = ""; } });

// başlat
(async () => {
  try {
    const s = await api("session");
    if (!s.configured){ showLogin("Sunucuda admin bilgileri henüz ayarlanmamış (ADMIN_EMAIL / ADMIN_PASSWORD)."); return; }
    if (s.authed) await boot(); else showLogin();
  } catch (e){ showLogin(e.message); }
})();
window.__tufuAdmin = S; // testler için
})();
