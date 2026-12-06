// Semua /api/* di Vercel masuk ke sini.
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
  return handle(req, res, store);
};
