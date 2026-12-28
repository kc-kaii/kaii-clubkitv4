// Semua /api/* di Vercel diarahkan ke sini lewat vercel.json (rewrite → /api?p=<sisa path>).
const { handle } = require("../lib/core");
const { pickStore } = require("../lib/store");

let store;
module.exports = async (req, res) => {
  try {
    store = store || pickStore();
  } catch (err) {
    res.statusCode = 500;
    res.setHeader("content-type", "application/json");
    return res.end(JSON.stringify({ error: err.message }));
  }
  // Pulihkan path asli (/api/induk/login) dari parameter ?p=
  const u = new URL(req.url, "http://x");
  const p = u.searchParams.get("p");
  if (p !== null) {
    u.searchParams.delete("p"); // parameter lain (misalnya ?kit=summit) tetap diteruskan
    const q = u.searchParams.toString();
    req.url = "/api/" + p.replace(/^\/+/, "") + (q ? "?" + q : "");
  }
  return handle(req, res, store);
};
