// content/site.json'dan tüm sayfaları yeniden üretir (panel kullanmadan, elle düzenleme sonrası).
// Kullanım: npm run build:pages
"use strict";
const fs = require("fs"), path = require("path");
const { renderAll } = require("../lib/render.js");
const { validate } = require("../lib/schema.js");
const root = path.join(__dirname, "..");
const v = validate(JSON.parse(fs.readFileSync(path.join(root, "content/site.json"), "utf8")));
if (!v.ok){ console.error("İçerikte hata var:"); v.errors.forEach(e => console.error(" -", e.path, e.msg)); process.exit(1); }
const files = renderAll(v.value, new Date().toISOString().slice(0, 10));
for (const f in files){ fs.mkdirSync(path.dirname(path.join(root, f)), { recursive:true }); fs.writeFileSync(path.join(root, f), files[f]); console.log("yazıldı:", f); }
