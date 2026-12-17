// Gerçek tarayıcıyla A'dan Z'ye test (Chrome/Edge headless, Chrome DevTools Protocol ile; ek paket gerekmez).
// Tarayıcı bulunamazsa atlanır. Ekran görüntüsü için: TUFU_SHOTS=klasor npm test
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");
const { tempSite, startServer, CREDS, readContent } = require("./helpers.js");

const CANDIDATES = [process.env.CHROME_PATH,
  "C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"].filter(Boolean);
const CHROME = CANDIDATES.find(p => fs.existsSync(p));
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ---- minik CDP istemcisi
async function launch(){
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), "tufu-chrome-"));
  const proc = spawn(CHROME, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${prof}`, "--no-first-run", "--no-default-browser-check",
    "--disable-extensions", "--window-size=1440,900", "--disable-gpu", "about:blank"], { stdio:"ignore" });
  const portFile = path.join(prof, "DevToolsActivePort");
  for (let i = 0; i < 100 && !fs.existsSync(portFile); i++) await sleep(100);
  await sleep(200);
  const port = fs.readFileSync(portFile, "utf8").split("\n")[0].trim();
  const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const ws = new WebSocket(list.find(t => t.type === "page").webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const pending = new Map(), listeners = [];
  ws.onmessage = m => { const d = JSON.parse(m.data);
    if (d.id && pending.has(d.id)){ const p = pending.get(d.id); pending.delete(d.id); d.error ? p.rej(new Error(d.error.message)) : p.res(d.result); }
    else listeners.forEach(l => l(d)); };
  const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pending.set(i, { res, rej }); ws.send(JSON.stringify({ id:i, method, params })); });
  const errors = [];
  listeners.push(d => {
    if (d.method === "Runtime.exceptionThrown") errors.push(d.params.exceptionDetails.exception ? d.params.exceptionDetails.exception.description : d.params.exceptionDetails.text);
    if (d.method === "Runtime.consoleAPICalled" && d.params.type === "error") errors.push(d.params.args.map(a => a.value || a.description).join(" "));
    if (d.method === "Page.javascriptDialogOpening") send("Page.handleJavaScriptDialog", { accept:true });
  });
  await send("Page.enable"); await send("Runtime.enable");
  const b = {
    send, errors,
    async eval(expr){
      const r = await send("Runtime.evaluate", { expression:`(async () => { ${expr} })()`, awaitPromise:true, returnByValue:true });
      if (r.exceptionDetails) throw new Error("Sayfa hatası: " + (r.exceptionDetails.exception ? r.exceptionDetails.exception.description : r.exceptionDetails.text));
      return r.result.value;
    },
    async waitFor(expr, ms = 8000, label = expr){
      const t0 = Date.now();
      while (Date.now() - t0 < ms){ try { if (await b.eval(`return !!(${expr})`)) return; } catch {} await sleep(100); }
      throw new Error("Zaman aşımı: " + label);
    },
    async goto(url){ await send("Page.navigate", { url }); await sleep(150); await b.waitFor(`document.readyState === "complete" && location.href.startsWith(${JSON.stringify(url.split("#")[0])})`, 15000, "sayfa yüklenmesi: " + url); },
    async viewport(w, h, mobile = false){ await send("Emulation.setDeviceMetricsOverride", { width:w, height:h, deviceScaleFactor:1, mobile }); },
    async shot(name){ if (!process.env.TUFU_SHOTS) return; const r = await send("Page.captureScreenshot", { format:"png" }); fs.mkdirSync(process.env.TUFU_SHOTS, { recursive:true }); fs.writeFileSync(path.join(process.env.TUFU_SHOTS, name + ".png"), Buffer.from(r.data, "base64")); },
    async close(){ try { ws.close(); } catch {} proc.kill(); await sleep(300); try { fs.rmSync(prof, { recursive:true, force:true }); } catch {} },
  };
  return b;
}

// Panel içinde kullanılan yardımcılar (sayfaya enjekte edilir)
const HELPERS = `
window.T = {
  vis: e => !!(e && (e.offsetParent || e.getClientRects().length)),
  btn(text, root = document){ const b = [...root.querySelectorAll("button,a")].find(b => T.vis(b) && b.textContent.replace(/\\s+/g, " ").trim().startsWith(text)); if (!b) throw new Error("Buton yok: " + text); return b; },
  click(text, root){ T.btn(text, root).click(); },
  side(text){ [...document.querySelectorAll("#side button")].find(b => b.textContent.includes(text)).click(); },
  field(label, root = document.querySelector("#editor")){ const f = [...root.querySelectorAll(".field")].find(f => f.firstElementChild && f.firstElementChild.textContent.trim().startsWith(label)); if (!f) throw new Error("Alan yok: " + label); return f; },
  input(label, root){ return T.field(label, root).querySelector("input,textarea,select"); },
  set(label, v, root){ const i = T.input(label, root); i.value = v; i.dispatchEvent(new Event(i.tagName === "SELECT" ? "change" : "input", { bubbles:true })); return i; },
  pv(){ return document.querySelector("#pv").contentDocument; },
  status(){ return document.querySelector("#status").textContent; },
};`;

test("A'dan Z'ye: site + yönetim paneli gerçek tarayıcıda", { skip: !CHROME && "Chrome/Edge bulunamadı", timeout: 180000 }, async t => {
  const site = tempSite(); const srv = await startServer(site.dir); const b = await launch();
  const pageErrors = () => b.errors.filter(e => !/favicon|Failed to load resource/i.test(e));
  try {
    // ---------------- 1. Canlı site (masaüstü)
    await t.test("anasayfa hatasız açılır, ürünler ve sepet çalışır", async () => {
      await b.viewport(1440, 900); await b.goto(srv.base + "/");
      await b.waitFor(`document.querySelectorAll("#productRail .card").length === 8`);
      await b.eval(`document.querySelector('#productRail .card[data-id="bulut"]').click()`);
      await b.waitFor(`document.querySelector("#productSheet").open`);
      await b.eval(`document.querySelector('#sheetBody [data-size="M"]').click(); document.querySelector("#addBtn").click()`);
      assert.equal(await b.eval(`return document.querySelector("[data-cart-count]").textContent`), "1");
      assert.equal(await b.eval(`return document.querySelector("[data-cart-total]").textContent`), "₺1.490");
      await b.shot("01-site-masaustu");
      assert.deepEqual(pageErrors(), []);
    });
    await t.test("anasayfa mobilde yatay taşma yapmaz", async () => {
      await b.viewport(390, 844, true); await b.goto(srv.base + "/"); await sleep(400);
      const r = await b.eval(`return [document.documentElement.scrollWidth, innerWidth]`);
      assert.ok(r[0] <= r[1], "taşma: " + r);
      await b.shot("02-site-mobil");
    });
    await t.test("yasal sayfa açılır", async () => {
      await b.goto(srv.base + "/kvkk");
      assert.match(await b.eval(`return document.title`), /KVKK/);
    });

    // ---------------- 2. Giriş
    await b.viewport(1440, 900);
    await t.test("yanlış şifre hata gösterir, doğru şifreyle panel açılır", async () => {
      await b.goto(srv.base + "/admin");
      await b.waitFor(`!document.querySelector("#login").hidden`);
      await b.shot("03-giris");
      await b.eval(`lEmail.value = ${JSON.stringify(CREDS.email)}; lPass.value = "yanlis"; lBtn.click()`);
      await b.waitFor(`lErr.textContent.includes("hatalı")`, 5000);
      await b.eval(`lPass.value = ${JSON.stringify(CREDS.password)}; lBtn.click()`);
      await b.waitFor(`!document.querySelector("#app").hidden && document.querySelector("#editor h1")`);
      await b.eval(HELPERS);
      assert.match(await b.eval(`return T.status()`), /Kaydedildi|Yayında/);
      assert.equal(await b.eval(`return document.querySelector("#btnSave").disabled`), true);
    });

    // ---------------- 3. Düzenleme + canlı önizleme
    await t.test("hero başlığı değişince önizleme anında güncellenir", async () => {
      await b.eval(`T.side("Giriş alanı")`);
      await b.waitFor(`document.querySelector("#editor h1").textContent.includes("Giriş alanı")`);
      await b.eval(`T.set("Büyük başlık", "Gecenin\\n*ışığı sensin.*")`);
      await b.waitFor(`T.pv().querySelector(".hero h1") && T.pv().querySelector(".hero h1").innerHTML === "Gecenin<br><em>ışığı sensin.</em>"`, 5000, "önizleme hero başlığı");
      assert.equal(await b.eval(`return T.status()`), "Kaydedilmemiş değişiklik");
      assert.equal(await b.eval(`return document.querySelector("#btnSave").disabled`), false);
      await b.shot("04-panel-hero");
    });
    await t.test("kayan yazıya etiket eklenir", async () => {
      await b.eval(`const i = T.field("Kayan yazılar").querySelector("input"); i.value = "Yılbaşına özel"; i.dispatchEvent(new KeyboardEvent("keydown", { key:"Enter", bubbles:true }))`);
      await b.waitFor(`T.pv().querySelector(".marquee") && T.pv().querySelector(".marquee").textContent.includes("Yılbaşına özel")`);
    });

    await t.test("görsel yükleme: büyük resim küçültülür, önizlemede görünür", async () => {
      await b.eval(`T.click("Değiştir", T.field("Manken / ürün görseli"))`);
      await b.waitFor(`!document.querySelector("#modal").hidden && document.querySelector(".lib button")`, 8000, "medya kütüphanesi");
      await b.eval(`
        const c = document.createElement("canvas"); c.width = 3000; c.height = 2000; const x = c.getContext("2d");
        const g = x.createLinearGradient(0, 0, 3000, 2000); g.addColorStop(0, "#ff7ad1"); g.addColorStop(1, "#7fd6ff"); x.fillStyle = g; x.fillRect(0, 0, 3000, 2000);
        for (let i = 0; i < 4000; i++){ x.fillStyle = "hsl(" + (i % 360) + ",80%,60%)"; x.fillRect(Math.random()*3000, Math.random()*2000, 30, 30); }
        const blob = await new Promise(r => c.toBlob(r, "image/png"));
        const dt = new DataTransfer(); dt.items.add(new File([blob], "Büyük Çekim.png", { type:"image/png" }));
        document.querySelector("#modal .drop").dispatchEvent(new DragEvent("drop", { dataTransfer:dt, bubbles:true, cancelable:true }));`);
      await b.waitFor(`document.querySelector("#modal").hidden`, 20000, "yükleme bitişi");
      const img = await b.eval(`return __tufuAdmin.content.hero.image`);
      assert.match(img, /^media\/uploads\/\d{14}-buyuk-cekim\.webp$/);
      const up = await b.eval(`return __tufuAdmin.uploads[0]`);
      assert.ok(up.size < 4 * 1024 * 1024);
      await b.waitFor(`T.pv().querySelector("#heroModel") && T.pv().querySelector("#heroModel").src.startsWith("blob:")`, 5000, "önizlemede yeni görsel");
    });

    await t.test("ürün: fiyat, tükendi, yeni renk; önizleme kartı güncellenir", async () => {
      await b.eval(`T.side("Ürünler")`);
      await b.waitFor(`document.querySelectorAll(".prow").length === 8`);
      await b.eval(`document.querySelector(".prow").click()`);
      await b.waitFor(`document.querySelector("#editor h1").textContent === "Bulut"`);
      await b.eval(`T.set("Fiyat", "1750")`);
      await b.eval(`const s = [...document.querySelectorAll(".switch")].find(s => s.textContent.includes("Tükendi")).querySelector("input"); s.click()`);
      await b.waitFor(`T.pv().querySelector('#productRail .card[data-id="bulut"] .price') && T.pv().querySelector('#productRail .card[data-id="bulut"] .price').textContent === "₺1.750"`, 5000, "önizleme fiyatı");
      assert.equal(await b.eval(`return T.pv().querySelector('#productRail .card[data-id="bulut"] .tag').textContent`), "Tükendi");
      await b.eval(`T.click("+ Renk ekle")`);
      await b.waitFor(`__tufuAdmin.content.products[0].colors.length === 2`);
      await b.waitFor(`T.field("Yeni renk")`, 3000, "yeni renge görsel alanı");
      await b.shot("05-panel-urun");
    });

    await t.test("yeni ürün ekleme", async () => {
      await b.eval(`T.click("← Tüm ürünler")`);
      await b.eval(`T.click("+ Yeni ürün")`);
      await b.waitFor(`document.querySelector("#editor h1").textContent === "Yeni ürün"`);
      await b.eval(`T.set("Ürün adı", "Kuzey"); T.set("Fiyat", "2490"); T.set("Açıklama", "Test ürünü açıklaması.")`);
      await b.waitFor(`T.pv().querySelector('#productRail .card[data-id="yeni-urun"]')`, 5000, "önizlemede yeni ürün");
    });

    await t.test("bölüm gizleme: oyun bölümü ve linkleri önizlemeden kalkar", async () => {
      await b.eval(`T.side("Bölüm sırası")`);
      await b.waitFor(`document.querySelector("#editor h1").textContent === "Bölüm sırası"`);
      await b.eval(`[...document.querySelectorAll("#editor .item")].find(i => i.textContent.includes("TUFU Game")).querySelector("input").click()`);
      await b.waitFor(`T.pv().querySelector(".hero") && !T.pv().querySelector("#oyun") && !T.pv().querySelector('a[href="#oyun"]')`, 5000);
      assert.ok(await b.eval(`return [...document.querySelectorAll("#side button")].find(x => x.textContent.includes("TUFU Game")).textContent.includes("gizli")`));
    });

    await t.test("hatalı alan: kaydetmez, hatayı gösterir ve alana götürür", async () => {
      await b.eval(`T.side("Genel ayarlar")`);
      await b.waitFor(`document.querySelector("#editor h1").textContent === "Genel ayarlar"`);
      const before = fs.readFileSync(path.join(site.dir, "index.html"), "utf8");
      await b.eval(`T.set("WhatsApp numarası", "12345"); document.querySelector("#btnSave").click()`);
      await b.waitFor(`document.querySelector(".errbox")`, 8000, "hata kutusu");
      assert.match(await b.eval(`return document.querySelector(".errbox").textContent`), /WhatsApp numarası 90 ile başlayan/);
      assert.equal(await b.eval(`return T.status()`), "Hatalı alanlar var");
      assert.ok(await b.eval(`return T.field("WhatsApp numarası").classList.contains("has-err")`));
      assert.equal(fs.readFileSync(path.join(site.dir, "index.html"), "utf8"), before, "hatalıyken dosyalar değişmemeli");
      await b.shot("06-panel-hata");
      await b.eval(`T.set("WhatsApp numarası", "905325511991")`);
    });

    await t.test("Kaydet ve yayınla: dosyalar üretilir, yüklenen görsel diske yazılır", async () => {
      await b.eval(`document.querySelector("#btnSave").click()`);
      await b.waitFor(`/Kaydedildi/.test(T.status())`, 10000, "kayıt");
      assert.equal(await b.eval(`return document.querySelector(".errbox")`), null);
      const c = readContent(site.dir);
      assert.equal(c.hero.title, "Gecenin\n*ışığı sensin.*");
      assert.equal(c.products[0].price, 1750); assert.equal(c.products[0].soldOut, true);
      assert.ok(c.products.some(p => p.name === "Kuzey"));
      assert.equal(c.sections.find(s => s.id === "oyun").visible, false);
      assert.ok(fs.existsSync(path.join(site.dir, c.hero.image)), "yüklenen görsel diske yazılmalı");
      const html = fs.readFileSync(path.join(site.dir, "index.html"), "utf8");
      assert.ok(html.includes("<h1>Gecenin<br><em>ışığı sensin.</em></h1>"));
      assert.ok(!html.includes('id="gStage"'));
    });

    await t.test("kaydedilen site: tükenen ürün sepete eklenemez, oyun yok, hata yok", async () => {
      b.errors.length = 0;
      await b.goto(srv.base + "/");
      await b.waitFor(`document.querySelectorAll("#productRail .card").length === 9`);
      assert.equal(await b.eval(`return document.querySelector("#oyun")`), null);
      await b.eval(`document.querySelector('#productRail .card[data-id="bulut"]').click()`);
      await b.waitFor(`document.querySelector("#productSheet").open`);
      assert.equal(await b.eval(`return document.querySelector("#addBtn").disabled`), true);
      assert.match(await b.eval(`return document.querySelector("#addBtn").textContent`), /Tükendi/);
      assert.match(await b.eval(`return document.querySelector("#heroModel").getAttribute("src")`), /media\/uploads\//);
      assert.equal(await b.eval(`return document.querySelector("#heroModel").naturalWidth > 0`), true, "yüklenen görsel sitede açılmalı");
      assert.deepEqual(pageErrors(), []);
      await b.shot("07-site-kayit-sonrasi");
    });

    // ---------------- 4. Taslak kurtarma
    await t.test("kaydedilmemiş değişiklik sayfa yenilenince taslaktan geri gelir", async () => {
      await b.goto(srv.base + "/admin");
      await b.waitFor(`document.querySelector("#editor h1")`); await b.eval(HELPERS);
      await b.eval(`T.set("Duyuru metni", "Taslak duyuru")`);
      await sleep(900); // taslak kaydı
      await b.goto(srv.base + "/admin");
      await b.waitFor(`!document.querySelector("#modal").hidden && document.querySelector("#modal").textContent.includes("taslak")`, 8000, "taslak sorusu");
      await b.eval(HELPERS);
      await b.eval(`T.click("Taslağı geri yükle", document.querySelector("#modal"))`);
      await b.waitFor(`__tufuAdmin.content.announce.text === "Taslak duyuru" && T.status() === "Kaydedilmemiş değişiklik"`);
      await b.eval(`T.click("↺")`);
      await b.waitFor(`!document.querySelector("#modal").hidden`);
      await b.eval(`T.click("Değişiklikleri at", document.querySelector("#modal"))`);
      await b.waitFor(`__tufuAdmin.content.announce.text !== "Taslak duyuru" && document.querySelector("#btnSave").disabled`);
    });

    // ---------------- 5. Sayfalar
    await t.test("yeni sayfa oluşturma, zengin metin, alt bilgiye link, kaydetme", async () => {
      await b.eval(`T.side("Yasal ve ek sayfalar")`);
      await b.waitFor(`document.querySelectorAll(".prow").length === 5`);
      await b.eval(`T.click("+ Yeni sayfa")`);
      await b.waitFor(`!document.querySelector("#modal").hidden`);
      await b.eval(`document.querySelector("#modal input").value = "Beden Tablosu"; T.click("Oluştur", document.querySelector("#modal"))`);
      await b.waitFor(`document.querySelector(".rte-body")`);
      await b.eval(`const r = document.querySelector(".rte-body"); r.innerHTML = "<h2>Ölçüler</h2><p>S: göğüs 88 cm</p><img src=x onerror=alert(1)>"; r.dispatchEvent(new Event("input", { bubbles:true }))`);
      await b.waitFor(`T.pv().querySelector(".legal h2") && T.pv().querySelector(".legal h2").textContent === "Ölçüler"`, 5000, "sayfa önizlemesi");
      assert.equal(await b.eval(`return T.pv().querySelector(".legal img")`), null, "önizlemede bile zararlı etiket olmamalı");
      await b.eval(`T.click("+ Alt bilgiye link ekle")`);
      await b.eval(`document.querySelector("#btnSave").click()`);
      await b.waitFor(`/Kaydedildi/.test(T.status())`, 10000);
      const html = fs.readFileSync(path.join(site.dir, "beden-tablosu.html"), "utf8");
      assert.ok(html.includes("<h2>Ölçüler</h2>")); assert.ok(!html.includes("onerror"));
      assert.ok(fs.readFileSync(path.join(site.dir, "index.html"), "utf8").includes('href="/beden-tablosu"'));
      assert.equal((await fetch(srv.base + "/beden-tablosu")).status, 200);
    });

    // ---------------- 6. Geçmiş
    await t.test("geçmişten eski sürüme dönülebilir", async () => {
      await b.eval(`T.side("Geçmiş")`);
      await b.waitFor(`document.querySelectorAll(".hist .h").length >= 2`);
      await b.eval(`T.click("Bu sürüme dön")`);
      await b.waitFor(`T.status() === "Kaydedilmemiş değişiklik" && !__tufuAdmin.content.pages.some(p => p.slug === "beden-tablosu")`, 8000);
      await b.eval(`T.click("↺")`); await b.waitFor(`!document.querySelector("#modal").hidden`);
      await b.eval(`T.click("Değişiklikleri at", document.querySelector("#modal"))`);
    });

    await t.test("eksikler listesi firma bilgilerine götürür; firma bilgisi önizlemesiz kaydedilip sayfaya işlenir", async () => {
      await b.eval(`T.side("Genel ayarlar")`);
      await b.waitFor(`document.querySelector(".card.warn")`);
      assert.match(await b.eval(`return document.querySelector(".card.warn").textContent`), /Firma bilgileri eksik/);
      await b.eval(`[...document.querySelectorAll(".card.warn .linkish")].find(x => x.textContent.includes("Firma")).click()`);
      await b.waitFor(`document.activeElement === T.input("Unvan")`, 3000);
      await b.eval(`T.set("Unvan", "E2E Tekstil"); T.set("Açık adres", "Test Sk. 1"); T.set("Vergi dairesi", "Kadıköy"); T.set("Vergi no / TCKN", "12345678901"); T.set("E-posta", "e2e@tufu.test")`);
      await b.shot("09-panel-firma");
      await b.eval(`T.click("Kaydet ve yayınla")`);
      await b.waitFor(`/Kaydedildi|Yayında/.test(T.status())`, 10000);
      const html = fs.readFileSync(path.join(site.dir, "iletisim.html"), "utf8");
      assert.match(html, /<td>E2E Tekstil<\/td>/); assert.match(html, /<td>Kadıköy \/ 12345678901<\/td>/);
      await b.eval(`T.side("Genel ayarlar")`); await sleep(150);
      assert.ok(!(await b.eval(`return (document.querySelector(".card.warn") || {}).textContent || ""`)).includes("Firma"), "firma uyarısı kalkmalı");
    });

    await t.test("medya: kullanılmayan dosya silinir, kullanılan dosyada sil butonu yok", async () => {
      fs.writeFileSync(path.join(site.dir, "media/e2e-sil.png"), fs.readFileSync(path.join(site.dir, "assets/icons/icon-192.png")));
      await b.eval(`T.side("Medya kütüphanesi")`);
      await b.waitFor(`[...document.querySelectorAll(".lib .li")].some(x => x.textContent.includes("e2e-sil.png"))`, 5000);
      const r = await b.eval(`const li = n => [...document.querySelectorAll(".lib .li")].find(x => x.textContent.includes(n)); return [!!li("e2e-sil.png").querySelector(".del-m"), !!li("bulut.jpg").querySelector(".del-m")]`);
      assert.deepEqual(r, [true, false]);
      await b.shot("10-panel-medya");
      await b.eval(`[...document.querySelectorAll(".lib .li")].find(x => x.textContent.includes("e2e-sil.png")).querySelector(".del-m").click()`);
      await b.waitFor(`!document.querySelector("#modal").hidden`); await b.eval(`T.click("Sil", document.querySelector("#modal"))`);
      await b.waitFor(`![...document.querySelectorAll(".lib .li")].some(x => x.textContent.includes("e2e-sil.png"))`, 5000);
      assert.ok(!fs.existsSync(path.join(site.dir, "media/e2e-sil.png")));
    });

    await t.test("olmayan sayfa özel 404 gösterir", async () => {
      const r = await fetch(srv.base + "/boyle-bir-sayfa-yok"); assert.equal(r.status, 404);
      assert.match(await r.text(), /karanlıkta/);
    });

    // ---------------- 7. Mobil panel
    await t.test("panel mobilde kullanılabilir (taşma yok)", async () => {
      await b.viewport(390, 844, true); await sleep(300);
      await b.eval(`T.side("Ürünler")`); await sleep(300);
      const r = await b.eval(`return [document.documentElement.scrollWidth, innerWidth, T.vis(document.querySelector("#btnSave"))]`);
      assert.ok(r[0] <= r[1], "taşma: " + r); assert.ok(r[2], "kaydet butonu görünmeli");
      // panel içindeki hiçbir eleman ekrandan taşmamalı (her görünüm için)
      for (const v of ["Ürünler", "Genel ayarlar", "Giriş alanı", "Pazaryerleri", "Yasal ve ek sayfalar", "Medya kütüphanesi", "Yardım"]){
        await b.eval(`T.side(${JSON.stringify(v)})`); await sleep(200);
        if (v === "Ürünler"){ await b.eval(`document.querySelector(".prow").click()`); await sleep(200); }
        const over = await b.eval(`const ed = document.querySelector("#editor"); return [ed.scrollWidth - ed.clientWidth, [...ed.querySelectorAll("*")].filter(e => T.vis(e) && e.getBoundingClientRect().right > innerWidth + 1).map(e => e.className || e.tagName).slice(0, 5)]`);
        assert.ok(over[0] <= 1 && !over[1].length, v + " görünümünde taşma: " + JSON.stringify(over));
      }
      await b.shot("08-panel-mobil");
      await b.viewport(1440, 900);
    });

    // ---------------- 8. Çıkış
    await t.test("çıkış yapınca giriş ekranına döner ve API kapanır", async () => {
      await b.eval(`document.querySelector("#btnLogout").click()`);
      await sleep(500);
      await b.waitFor(`document.readyState === "complete" && document.querySelector("#login") && !document.querySelector("#login").hidden`, 8000);
      assert.equal(await b.eval(`return (await fetch("/api/admin?a=content")).status`), 401);
    });

    assert.deepEqual(pageErrors(), [], "panelde JavaScript hatası olmamalı");
  } finally {
    await b.close(); await srv.close(); site.cleanup();
  }
});
