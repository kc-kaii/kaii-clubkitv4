// Server LOKAL untuk mencoba website (di Vercel dipakai folder api/ + public/, file ini tidak dipakai).
// Jalankan: node server.js  → http://localhost:3000  (induk: /induk)
const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const DATA_DIR = path.join(__dirname, "data");
fs.mkdirSync(DATA_DIR, { recursive: true });
function ensure(file, make) {
  const f = path.join(DATA_DIR, file);
  if (!fs.existsSync(f)) fs.writeFileSync(f, make());
  return fs.readFileSync(f, "utf8").trim();
}
// Rahasia lokal dibuat otomatis (di Vercel isi lewat Environment Variables).
process.env.KAII_SECRET = process.env.KAII_SECRET || ensure("secret.txt", () => crypto.randomBytes(32).toString("hex"));
if (!process.env.KAII_MASTER) {
  process.env.KAII_MASTER = ensure("master.txt", () => crypto.randomBytes(9).toString("base64url"));
  console.log("Kata sandi induk lokal ada di file: " + path.join(DATA_DIR, "master.txt"));
}

const { handle } = require("./lib/core");
const { pickStore } = require("./lib/store");
const store = pickStore();

const PUB = path.join(__dirname, "public");
const MIME = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".png": "image/png", ".svg": "image/svg+xml", ".ico": "image/x-icon", ".jpg": "image/jpeg", ".webp": "image/webp" };

http.createServer((req, res) => {
  const url = new URL(req.url, "http://x");
  if (url.pathname === "/licenses.json") req.url = "/api/license";
  if (req.url.startsWith("/api/")) return handle(req, res, store);
  const file = url.pathname === "/" ? "index.html" : (url.pathname === "/induk" || url.pathname === "/admin") ? "induk.html" : url.pathname === "/summit" ? "summit.html" : url.pathname.slice(1);
  const full = path.join(PUB, file);
  if (!full.startsWith(PUB) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) { res.writeHead(404); return res.end("404"); }
  res.writeHead(200, { "content-type": MIME[path.extname(full)] || "application/octet-stream", "x-content-type-options": "nosniff" });
  fs.createReadStream(full).pipe(res);
}).listen(process.env.PORT || 3000, () => console.log(`Kaii Web Panel: http://localhost:${process.env.PORT || 3000}  (induk: /induk, penyimpanan: ${store.kind})`));
