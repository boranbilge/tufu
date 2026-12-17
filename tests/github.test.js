// GitHub adaptörü testleri (sahte GitHub API ile; ağa çıkmaz)
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { github, fromEnv, StorageError } = require("../lib/storage.js");

// Bellekte çalışan mini GitHub
function fakeGitHub({ raceOnce = false, status } = {}){
  const calls = [];
  let head = "c1", trees = { t1:{} }, commits = { c1:{ tree:"t1" } }, blobs = {}, n = 100, raced = false;
  trees.t1["content/site.json"] = '{"a":1}';
  const res = (code, body) => ({ status:code, ok:code < 300, statusText:"x", json: async () => body });
  const fetchImpl = async (url, opts) => {
    const u = new URL(url), p = u.pathname.replace("/repos/o/r", ""), m = opts.method, body = opts.body && JSON.parse(opts.body);
    calls.push(`${m} ${p}`);
    assert.equal(opts.headers.Authorization, "Bearer TOKEN");
    if (status) return res(status, { message:"nope" });
    if (m === "GET" && p.startsWith("/contents/")){
      const path = decodeURIComponent(p.slice(10)), ref = u.searchParams.get("ref");
      const tree = trees[commits[ref === "main" ? head : ref] ? commits[ref === "main" ? head : ref].tree : null];
      if (!tree || !(path in tree)) return res(404, {});
      return res(200, { sha:"sha-" + tree[path].length, encoding:"base64", content:Buffer.from(tree[path]).toString("base64") });
    }
    if (m === "GET" && p === "/git/ref/heads/main") return res(200, { object:{ sha:head } });
    if (m === "GET" && p.startsWith("/git/commits/")) return res(200, { tree:{ sha:commits[p.split("/").pop()].tree } });
    if (m === "POST" && p === "/git/blobs"){ const s = "b" + (++n); blobs[s] = Buffer.from(body.content, "base64").toString(); return res(201, { sha:s }); }
    if (m === "POST" && p === "/git/trees"){
      const t = { ...trees[body.base_tree] };
      body.tree.forEach(e => { if (e.sha === null) delete t[e.path]; else t[e.path] = e.content != null ? e.content : blobs[e.sha]; });
      const same = JSON.stringify(t) === JSON.stringify(trees[body.base_tree]);
      if (same) return res(201, { sha:body.base_tree });
      const s = "t" + (++n); trees[s] = t; return res(201, { sha:s });
    }
    if (m === "POST" && p === "/git/commits"){ const s = "c" + (++n); commits[s] = { tree:body.tree, parents:body.parents, message:body.message }; return res(201, { sha:s }); }
    if (m === "PATCH" && p === "/git/refs/heads/main"){
      if (raceOnce && !raced){ raced = true; const s = "c" + (++n); commits[s] = { tree:commits[head].tree }; head = s; return res(422, { message:"Update is not a fast forward" }); }
      if (commits[body.sha].parents[0] !== head) return res(422, { message:"not ff" });
      head = body.sha; return res(200, {});
    }
    if (m === "GET" && p === "/git/trees/main") return res(200, { tree:Object.keys(trees[commits[head].tree]).map(k => ({ path:k, type:"blob", size:1 })) });
    if (m === "GET" && p === "/commits") return res(200, [{ sha:head, commit:{ message:"Admin paneli: x\n\nayrıntı", committer:{ date:"2026-12-17T10:00:00Z" } } }]);
    return res(404, {});
  };
  return { fetchImpl, calls, state:() => ({ head, tree:trees[commits[head].tree] }) };
}
const mk = f => github({ token:"TOKEN", repo:"o/r", branch:"main", fetchImpl:f.fetchImpl });

test("dosya okuma ve yokken null", async () => {
  const f = fakeGitHub(), s = mk(f);
  assert.deepEqual(await s.readText("content/site.json"), { text:'{"a":1}', sha:"sha-7" });
  assert.equal(await s.readText("yok.txt"), null);
});

test("çok dosyalı tek commit: ekle, ikili dosya, sil", async () => {
  const f = fakeGitHub(), s = mk(f);
  const b = await s.createBlob(Buffer.from("PNGDATA"));
  const r = await s.commit([{ path:"index.html", content:"<h1>yeni</h1>" }, { path:"media/uploads/a.png", blobSha:b }, { path:"content/site.json", delete:true }], "Admin paneli: test");
  assert.equal(r.changed, true);
  const st = f.state();
  assert.equal(st.head, r.commit);
  assert.equal(st.tree["index.html"], "<h1>yeni</h1>");
  assert.equal(st.tree["media/uploads/a.png"], "PNGDATA");
  assert.ok(!("content/site.json" in st.tree));
  assert.equal(f.calls.filter(c => c.startsWith("PATCH")).length, 1, "tek commit olmalı");
});

test("içerik aynıysa boş commit atılmaz", async () => {
  const f = fakeGitHub(), s = mk(f);
  const r = await s.commit([{ path:"content/site.json", content:'{"a":1}' }], "x");
  assert.equal(r.changed, false);
  assert.ok(!f.calls.some(c => c.startsWith("PATCH")));
});

test("araya başka commit girerse yeniden dener ve kaybetmez", async () => {
  const f = fakeGitHub({ raceOnce:true }), s = mk(f);
  const r = await s.commit([{ path:"index.html", content:"v2" }], "x");
  assert.equal(r.changed, true);
  assert.equal(f.state().tree["index.html"], "v2");
  assert.equal(f.calls.filter(c => c.startsWith("PATCH")).length, 2);
});

test("medya listesi ve geçmiş", async () => {
  const f = fakeGitHub(), s = mk(f);
  await s.commit([{ path:"media/a.jpg", content:"x" }, { path:"media/b.txt", content:"x" }, { path:"js/x.js", content:"x" }], "x");
  assert.deepEqual((await s.listMedia()).map(x => x.path), ["media/a.jpg"]);
  const h = await s.history("content/site.json");
  assert.equal(h[0].message, "Admin paneli: x");
});

test("anlaşılır hata mesajları", async () => {
  await assert.rejects(mk(fakeGitHub({ status:401 })).readText("a"), e => e instanceof StorageError && /GITHUB_TOKEN/.test(e.message));
  await assert.rejects(mk(fakeGitHub({ status:403 })).readText("a"), /yazma izni/);
});

test("ortam seçimi: Vercel'de token yoksa açık hata; token varsa GitHub", () => {
  assert.throws(() => fromEnv({ VERCEL:"1" }), /GITHUB_TOKEN/);
  assert.equal(fromEnv({ GITHUB_TOKEN:"x" }).kind, "github");
  assert.equal(fromEnv({}).kind, "local");
});

test("diag: okuma ve yazma izinlerini adım adım raporlar, token'ı maskeler", async () => {
  const mk = writeStatus => async (url, opts) => {
    const p = new URL(url).pathname.replace("/repos/o/r", ""), m = opts.method;
    const res = (code, body) => ({ status:code, ok:code < 300, statusText:"x", json: async () => body });
    if (m === "GET" && p === "") return res(200, { private:false });
    if (m === "GET" && p === "/git/ref/heads/main") return res(200, { object:{ sha:"c1" } });
    if (m === "POST" && p === "/git/blobs") return writeStatus === 201 ? res(201, { sha:"b1" }) : res(writeStatus, { message:"Resource not accessible by personal access token" });
    return res(404, {});
  };
  const good = await github({ token:"github_pat_ABCDEFGH1234", repo:"o/r", fetchImpl:mk(201) }).diag();
  assert.equal(good.read, "ok"); assert.equal(good.branchOk, "ok"); assert.equal(good.write, "ok");
  assert.equal(good.token, "github_pat_…1234"); assert.ok(!JSON.stringify(good).includes("ABCDEFGH"));
  const bad = await github({ token:"github_pat_X9", repo:"o/r", fetchImpl:mk(403) }).diag();
  assert.equal(bad.read, "ok"); assert.match(bad.write, /yazma izni yok.*POST \/git\/blobs/);
});

test("fromEnv: ortam değişkenlerindeki boşlukları temizler", () => {
  const s = fromEnv({ GITHUB_TOKEN:" github_pat_abc\n", GITHUB_REPO:"o/r " });
  assert.equal(s.kind, "github");
});
