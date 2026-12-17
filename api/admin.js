// Vercel sunucusuz fonksiyonu: /api/admin?a=... (tüm mantık lib/admin-api.js içinde)
const { handler } = require("../lib/admin-api.js");
module.exports = (req, res) => handler(req, res);
