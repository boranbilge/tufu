// Admin API uçtan uca testleri (gerçek HTTP sunucusu + geçici site kopyası, yerel depolama)
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { tempSite, startServer, client, readContent, CREDS } = require("./helpers.js");

let site, srv, c;
test.before(async () => { site = tempSite(); srv = await startServer(site.dir); c = client(srv.base); });
test.after(async () => { await srv.close(); site.cleanup(); });

const PNG = Buffer.from("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a8f00000000049454e44ae426082", "hex");
const MP4 = Buffer.concat([Buffer.from("0000001866747970", "hex"), Buffer.from("isom0000isomavc1"), Buffer.alloc(64)]);

test("giriş yapmadan içerik okunamaz ve kaydedilemez", async () => {
  const anon = client(srv.base);
  assert.equal((await anon.req("session")).data.authed, false);
  assert.equal((await anon.req("content")).status, 401);
  assert.equal((await anon.req("media")).status, 401);
  assert.equal((await anon.req("save", { method:"POST", body:{ content:{} } })).status, 401);
  assert.equal((await anon.req("upload", { method:"POST", raw:PNG, query:{ name:"a.png" } })).status, 401);
});

test("sahte çerez reddedilir", async () => {
  const r = await fetch(srv.base + "/api/admin?a=content", { headers:{ Cookie:"tufu_admin=v1.9999999999.abc.def" } });
  assert.equal(r.status, 401);
});

test("CSRF: özel başlık yoksa veya köken farklıysa POST reddedilir", async () => {
  assert.equal((await c.req("login", { method:"POST", body:CREDS, csrf:false })).status, 403);
  assert.equal((await c.req("login", { method:"POST", body:CREDS, headers:{ Origin:"https://evil.example" } })).status, 403);
  assert.equal((await c.req("content", { method:"DELETE" })).status, 405);
});

test("yanlış şifre reddedilir, doğru şifreyle giriş yapılır", async () => {
  const bad = client(srv.base);
  const r = await bad.login({ email:CREDS.email, password:"yanlis" });
  assert.equal(r.status, 401); assert.match(r.data.error, /hatalı/);
  const ok = await c.login();
  assert.equal(ok.status, 200);
  assert.match(ok.headers.get("set-cookie"), /HttpOnly; SameSite=Strict/);
  assert.equal((await c.req("session")).data.authed, true);
});

test("içerik okunur; sürüm (base) döner", async () => {
  const r = await c.req("content");
  assert.equal(r.status, 200); assert.equal(r.data.storage, "local");
  assert.match(r.data.base, /^[0-9a-f]{40}$/);
  assert.deepEqual(r.data.content, readContent(site.dir));
});

test("kaydet: sayfalar yeniden üretilir, geçmişe yazılır", async () => {
  const { data:{ content, base } } = await c.req("content");
  content.hero.lead = "Test: yeni alt metin";
  content.products[0].price = 1999;
  content.announce.text = "Yeni duyuru ✦ test";
  const r = await c.req("save", { method:"POST", body:{ content, base, note:"test kaydı" } });
  assert.equal(r.status, 200, JSON.stringify(r.data)); assert.equal(r.data.changed, true);
  assert.notEqual(r.data.base, base);
  const html = fs.readFileSync(path.join(site.dir, "index.html"), "utf8");
  assert.ok(html.includes("Test: yeni alt metin"));
  assert.ok(html.includes('<div class="announce">Yeni duyuru <span>✦</span> test</div>'));
  assert.ok(html.includes(`content="${r.data.version}"`), "yayın kontrolü için sürüm etiketi");
  assert.ok(fs.readFileSync(path.join(site.dir, "js/products.js"), "utf8").includes('"price":1999'));
  assert.equal(readContent(site.dir).hero.lead, "Test: yeni alt metin");
  const h = await c.req("history");
  assert.equal(h.data.items[0].message, "Admin paneli: test kaydı");
});

test("değişiklik yoksa kayıt yapılmaz", async () => {
  const { data:{ content, base } } = await c.req("content");
  const r = await c.req("save", { method:"POST", body:{ content, base } });
  assert.equal(r.status, 200); assert.equal(r.data.changed, false);
});

test("hatalı içerik kaydedilmez, alan alan hata döner, dosyalar değişmez", async () => {
  const before = fs.readFileSync(path.join(site.dir, "index.html"), "utf8");
  const { data:{ content, base } } = await c.req("content");
  content.seo.title = ""; content.contact.whatsapp = "123"; content.products[0].price = "abc";
  const r = await c.req("save", { method:"POST", body:{ content, base } });
  assert.equal(r.status, 422);
  const paths = r.data.errors.map(e => e.path);
  for (const p of ["seo.title", "contact.whatsapp", "products.0.price"]) assert.ok(paths.includes(p), p);
  assert.equal(fs.readFileSync(path.join(site.dir, "index.html"), "utf8"), before);
});

test("çakışma: eski sürümle kayıt 409 döner, force ile yazılır", async () => {
  const { data:{ content, base } } = await c.req("content");
  const a = JSON.parse(JSON.stringify(content)); a.hero.kicker = "Sekme A";
  assert.equal((await c.req("save", { method:"POST", body:{ content:a, base } })).status, 200);
  const b = JSON.parse(JSON.stringify(content)); b.hero.kicker = "Sekme B";
  const r = await c.req("save", { method:"POST", body:{ content:b, base } });
  assert.equal(r.status, 409); assert.equal(r.data.conflict, true);
  assert.equal(readContent(site.dir).hero.kicker, "Sekme A");
  const f = await c.req("save", { method:"POST", body:{ content:b, base, force:true } });
  assert.equal(f.status, 200); assert.equal(readContent(site.dir).hero.kicker, "Sekme B");
});

test("yükleme: dosya türü içerikten doğrulanır, adı temizlenir", async () => {
  const fake = await c.req("upload", { method:"POST", raw:Buffer.from("<script>alert(1)</script>"), query:{ name:"resim.png" } });
  assert.equal(fake.status, 400); assert.match(fake.data.error, /uyuşmuyor/);
  assert.equal((await c.req("upload", { method:"POST", raw:PNG, query:{ name:"x.svg" } })).status, 400);
  assert.equal((await c.req("upload", { method:"POST", raw:PNG, query:{ name:"x.html" } })).status, 400);
  assert.equal((await c.req("upload", { method:"POST", raw:Buffer.alloc(0), query:{ name:"x.png" } })).status, 400);
  const ok = await c.req("upload", { method:"POST", raw:PNG, query:{ name:"Işıklı Kürk Çekimi!! (1).PNG" } });
  assert.equal(ok.status, 200);
  assert.match(ok.data.path, /^media\/uploads\/\d{14}-isikli-kurk-cekimi-1\.png$/);
  assert.match(ok.data.sha, /^[0-9a-f]{40}$/);
  assert.ok(!fs.existsSync(path.join(site.dir, ok.data.path)), "kaydedilene kadar yayına girmemeli");
  const mp4 = await c.req("upload", { method:"POST", raw:MP4, query:{ name:"gece.mp4" } });
  assert.equal(mp4.status, 200);
});

test("yükleme: 4 MB üstü reddedilir", async () => {
  const big = Buffer.concat([PNG, Buffer.alloc(4 * 1024 * 1024)]);
  const r = await c.req("upload", { method:"POST", raw:big, query:{ name:"buyuk.png" } });
  assert.equal(r.status, 413);
});

test("yüklenen dosya yalnızca içerikte kullanılıyorsa yayına girer", async () => {
  const used = (await c.req("upload", { method:"POST", raw:PNG, query:{ name:"kullanilan.png" } })).data;
  const unused = (await c.req("upload", { method:"POST", raw:PNG, query:{ name:"kullanilmayan.png" } })).data;
  const { data:{ content, base } } = await c.req("content");
  content.products[0].images = { "*":used.path };
  content.showcase.cards[0].image = used.path;
  const r = await c.req("save", { method:"POST", body:{ content, base, uploads:[used, unused, { path:"../index.html", sha:used.sha }, { path:"media/uploads/x.png", sha:"zz" }] } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.ok(fs.existsSync(path.join(site.dir, used.path)));
  assert.ok(!fs.existsSync(path.join(site.dir, unused.path)));
  assert.deepEqual(fs.readFileSync(path.join(site.dir, used.path)), PNG);
  const media = await c.req("media");
  assert.ok(media.data.files.some(f => f.path === used.path));
  assert.ok(fs.readFileSync(path.join(site.dir, "js/products.js"), "utf8").includes(used.path));
});

test("sayfa ekleme, silme ve geri alma", async () => {
  let { data:{ content, base } } = await c.req("content");
  content.pages.push({ slug:"beden-tablosu", title:"Beden Tablosu", description:"", heading:"Beden Tablosu", updated:"17 Aralık 2026", body:"<h2>S</h2><p>Göğüs 90</p><script>x</script>" });
  let r = await c.req("save", { method:"POST", body:{ content, base } });
  assert.equal(r.status, 200);
  const file = path.join(site.dir, "beden-tablosu.html");
  assert.ok(fs.existsSync(file));
  assert.ok(!fs.readFileSync(file, "utf8").includes("<script>x"), "sayfa gövdesi temizlenmeli");
  assert.ok(fs.readFileSync(path.join(site.dir, "sitemap.xml"), "utf8").includes("/beden-tablosu"));
  const pageRes = await fetch(srv.base + "/beden-tablosu"); assert.equal(pageRes.status, 200);

  ({ data:{ content, base } } = await c.req("content"));
  content.pages = content.pages.filter(p => p.slug !== "beden-tablosu");
  r = await c.req("save", { method:"POST", body:{ content, base, note:"sayfa silindi" } });
  assert.equal(r.status, 200);
  assert.ok(!fs.existsSync(file), "silinen sayfanın dosyası kaldırılmalı");
  assert.ok(fs.existsSync(path.join(site.dir, "kvkk.html")), "diğer sayfalar kalmalı");

  // geçmişten eski sürüme dön
  const h = (await c.req("history")).data.items;
  const prev = h.find(x => x.message.includes("içerik güncellendi"));
  const old = await c.req("content", { query:{ ref:h[1].id } });
  assert.equal(old.status, 200);
  assert.ok(old.data.content.pages.some(p => p.slug === "beden-tablosu"), "önceki sürüm sayfayı içermeli");
  assert.equal(old.data.base, r.data.base, "base her zaman güncel sürümü göstermeli");
  assert.ok(prev);
  assert.equal((await c.req("content", { query:{ ref:"../../etc" } })).status, 400);
  assert.equal((await c.req("content", { query:{ ref:"yokboylebirsurum" } })).status, 404);
});

test("bozuk JSON ve büyük istek düzgün hata verir", async () => {
  const r = await fetch(srv.base + "/api/admin?a=save", { method:"POST", headers:{ "x-tufu-admin":"1", Cookie:c.cookie, "Content-Type":"application/json" }, body:"{bozuk" });
  assert.equal(r.status, 400);
  assert.equal((await c.req("bilinmeyen")).status, 404);
});

test("geliştirme sunucusu gizli dosyaları ve dizin dışını vermez", async () => {
  fs.writeFileSync(path.join(site.dir, ".env.local"), "ADMIN_PASSWORD=gizli");
  for (const p of ["/.env.local", "/.admin-tmp/history", "/..%2f..%2fwindows/win.ini", "/.git/config"]){
    const r = await fetch(srv.base + p); assert.notEqual(r.status, 200, p);
  }
  assert.equal((await fetch(srv.base + "/admin")).status, 200);
  assert.equal((await fetch(srv.base + "/kvkk")).status, 200);
});

test("çıkış yapınca oturum kapanır; 5 hatalı denemede kilitlenir", async () => {
  await c.req("logout", { method:"POST" });
  assert.equal((await c.req("content")).status, 401);
  const x = client(srv.base);
  const { handler } = require("../lib/admin-api.js");
  const auth = require("../lib/auth.js"); auth._fails.clear();
  // gecikmeyi kısaltmak için doğrudan işleyici üzerinden
  const call = async (body) => { const res = { headers:{}, setHeader(k, v){ this.headers[k] = v; }, end(b){ this.body = JSON.parse(b); } };
    await handler(Object.assign(require("stream").Readable.from([Buffer.from(JSON.stringify(body))]), { url:"/api/admin?a=login", method:"POST", headers:{ "x-tufu-admin":"1", "x-forwarded-for":"9.9.9.9", host:"x" } }), res, { failDelay:0 }); return res; };
  for (let i = 0; i < 5; i++) assert.equal((await call({ email:CREDS.email, password:"yanlis" })).statusCode, 401);
  const locked = await call(CREDS);
  assert.equal(locked.statusCode, 429, "doğru şifre bile kilit süresince reddedilmeli");
  auth._fails.clear();
  assert.equal((await call(CREDS)).statusCode, 200);
  void x;
});

test("firma bilgileri kaydedilince yasal sayfalara, 404, robots ve llms dosyalarına işlenir", async () => {
  await c.login();
  const { data:{ content, base } } = await c.req("content");
  content.company = { ...content.company, name:"TUFU Tekstil & Ltd", address:"Atatürk Cd. No:1 Ankara", taxOffice:"Çankaya", taxNo:"1234567890", email:"info@tufu.test", mersis:"" };
  const r = await c.req("save", { method:"POST", body:{ content, base } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const ilt = fs.readFileSync(path.join(site.dir, "iletisim.html"), "utf8");
  assert.match(ilt, /<td>TUFU Tekstil &amp; Ltd<\/td>/); assert.match(ilt, /<td>Çankaya \/ 1234567890<\/td>/);
  assert.match(ilt, /<td>info@tufu\.test<\/td>/); assert.match(ilt, /<th>MERSİS<\/th><td>—<\/td>/);
  assert.ok(!/\{\{|\[ŞİRKET|\[AÇIK ADRES/.test(ilt), "doldurulmamış etiket kalmamalı");
  assert.match(fs.readFileSync(path.join(site.dir, "404.html"), "utf8"), /noindex/);
  assert.match(fs.readFileSync(path.join(site.dir, "robots.txt"), "utf8"), /Sitemap: https:\/\/www\.tufucollection\.com\.tr\/sitemap\.xml/);
  assert.match(fs.readFileSync(path.join(site.dir, "llms.txt"), "utf8"), /## Ürünler/);
  assert.match(fs.readFileSync(path.join(site.dir, "index.html"), "utf8"), /"email":"info@tufu\.test"/);
  const bad = await c.req("save", { method:"POST", body:{ content:{ ...content, company:{ ...content.company, email:"yanlis", taxNo:"12" } }, base:r.data.base } });
  assert.equal(bad.status, 422);
  assert.deepEqual(bad.data.errors.map(e => e.path).sort(), ["company.email", "company.taxNo"]);
});

test("medya silme: sadece kullanılmayan media dosyaları silinebilir", async () => {
  await c.login();
  fs.writeFileSync(path.join(site.dir, "media/kullanilmayan.png"), PNG);
  const del = p => c.req("deleteMedia", { method:"POST", body:{ path:p } });
  const anon = client(srv.base);
  assert.equal((await anon.req("deleteMedia", { method:"POST", body:{ path:"media/kullanilmayan.png" } })).status, 401);
  assert.equal((await del("media/bulut.jpg")).status, 409, "içerikte kullanılan");
  assert.equal((await del("media/model-base.webp")).status, 409, "oyun kodunda kullanılan");
  assert.equal((await del("assets/og.jpg")).status, 400, "assets silinemez");
  assert.equal((await del("media/../content/site.json")).status, 400);
  assert.equal((await del("media/../index.html")).status, 400);
  assert.equal((await del("media/yok.png")).status, 404);
  assert.ok(fs.existsSync(path.join(site.dir, "media/bulut.jpg")));
  const ok = await del("media/kullanilmayan.png");
  assert.equal(ok.status, 200, JSON.stringify(ok.data)); assert.equal(ok.data.changed, true);
  assert.ok(!fs.existsSync(path.join(site.dir, "media/kullanilmayan.png")));
  assert.ok(!(await c.req("media")).data.files.some(f => f.path === "media/kullanilmayan.png"));
});
