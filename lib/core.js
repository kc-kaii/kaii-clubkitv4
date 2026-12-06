// Logika API Kaii Web Panel (dipakai oleh Vercel dan server lokal).
// Tanpa sesi di memori: login memakai cookie bertanda tangan (HMAC) supaya cocok dengan serverless.
const crypto = require("crypto");

const ROLES = ["Owner", "Co Owner", "Developer", "HeadAdmin", "Admin", "Moderator", "SULTAN", "DJ", "STREAMER", "LEAD DANCE"];
const SESSION_HOURS = 12;

function secret() {
  const s = process.env.KAII_SECRET;
  if (!s || s.length < 16) throw new Error("KAII_SECRET belum diisi (minimal 16 karakter).");
  return s;
}
const aesKey = () => crypto.createHash("sha256").update("enc:" + secret()).digest();
const hmacKey = () => crypto.createHash("sha256").update("sig:" + secret()).digest();

function enc(text) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", aesKey(), iv);
  const body = Buffer.concat([c.update(text, "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString("base64");
}
function dec(b64) {
  const raw = Buffer.from(b64, "base64");
  const d = crypto.createDecipheriv("aes-256-gcm", aesKey(), raw.subarray(0, 12));
  d.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString("utf8");
}
function safeEq(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

// ----- sesi: cookie bertanda tangan -----
function sign(payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = crypto.createHmac("sha256", hmacKey()).update(body).digest("base64url");
  return body + "." + sig;
}
function verify(token) {
  if (!token || typeof token !== "string") return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const good = crypto.createHmac("sha256", hmacKey()).update(body).digest("base64url");
  if (!safeEq(sig, good)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString());
    return p.exp > Date.now() ? p : null;
  } catch { return null; }
}
function getSession(req, type) {
  const m = /(?:^|; )ks=([^;]+)/.exec(req.headers.cookie || "");
  const p = m && verify(m[1]);
  return p && p.t === type ? p : null;
}
function cookieFor(req, type, key) {
  const token = sign({ t: type, k: key, exp: Date.now() + SESSION_HOURS * 3600e3 });
  const secure = (req.headers["x-forwarded-proto"] || "").includes("https") ? "; Secure" : "";
  return `ks=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_HOURS * 3600}${secure}`;
}

// ----- validasi config -----
const EFFECTS = [
  ["Effect1", 100, 499], ["Effect2", 500, 999], ["Effect3", 1000, 4999],
  ["Nuke", 5000, 6999], ["Smite", 7000, 8999], ["BlackHole", 9000, 0], // max 0 = tanpa batas
];
function defaultConfig() {
  const staff = {};
  ROLES.forEach((r) => (staff[r] = []));
  const effects = {};
  EFFECTS.forEach(([n, a, b]) => (effects[n] = { enabled: true, min: a, max: b }));
  return {
    announcement: { enabled: false, text: "" }, staff, donateCash: { saweria: "", sociabuzz: "" }, game: { welcome: "" },
    effects, passes: { vip: 0, vvip: 0 }, titles: { shop: [], free: [] },
    credits: { text: "" }, screens: { liveScreen: 0, screenDonor: 0 },
  };
}
const cleanInt = (v, max = 1e12) => { const n = Math.floor(Number(v)); return Number.isFinite(n) && n > 0 ? Math.min(n, max) : 0; };
const cleanColor = (s) => (/^#[0-9a-fA-F]{6}$/.test(String(s || "")) ? String(s).toUpperCase() : "#FFC242");
const NAME_RE = /^[A-Za-z0-9_]{3,20}$/;
const cleanText = (s, max) => String(s ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max);
function cleanUrl(s) {
  s = cleanText(s, 200);
  if (!s) return "";
  try { const u = new URL(s); return u.protocol === "https:" ? u.toString() : ""; } catch { return ""; }
}
function sanitizeConfig(input) {
  const out = defaultConfig();
  if (!input || typeof input !== "object") return out;
  out.announcement.enabled = input.announcement?.enabled === true;
  out.announcement.text = cleanText(input.announcement?.text, 200);
  for (const r of ROLES) {
    const list = Array.isArray(input.staff?.[r]) ? input.staff[r] : [];
    out.staff[r] = [...new Set(list.map((n) => String(n).trim()).filter((n) => NAME_RE.test(n)))].slice(0, 100);
  }
  out.donateCash.saweria = cleanUrl(input.donateCash?.saweria);
  out.donateCash.sociabuzz = cleanUrl(input.donateCash?.sociabuzz);
  out.game.welcome = cleanText(input.game?.welcome, 120);
  for (const [n, a, b] of EFFECTS) {
    const e = input.effects?.[n];
    if (!e || typeof e !== "object") continue;
    const min = cleanInt(e.min, 1e9) || a, max = cleanInt(e.max, 1e9);
    out.effects[n] = { enabled: e.enabled !== false, min, max: max && max < min ? min : max };
  }
  out.passes.vip = cleanInt(input.passes?.vip, 1e13);
  out.passes.vvip = cleanInt(input.passes?.vvip, 1e13);
  const seen = new Set();
  const titleList = (arr, withPrice) => (Array.isArray(arr) ? arr : []).slice(0, 40).map((t) => {
    const name = cleanText(t?.name, 24);
    const o = { name, color: cleanColor(t?.color) };
    if (withPrice) o.price = cleanInt(t?.price, 1e8);
    return o;
  }).filter((t) => t.name && !seen.has(t.name.toLowerCase()) && seen.add(t.name.toLowerCase()));
  out.titles.shop = titleList(input.titles?.shop, true);
  out.titles.free = titleList(input.titles?.free, false);
  out.credits.text = cleanText(input.credits?.text, 160);
  out.screens.liveScreen = cleanInt(input.screens?.liveScreen, 1e13);
  out.screens.screenDonor = cleanInt(input.screens?.screenDonor, 1e13);
  return out;
}

// ----- Open Cloud -----
async function publishToGame(entry) {
  if (!entry.universeId || !entry.apiKeyEnc) throw new Error("Hubungkan Universe ID dan API Key dulu.");
  const apiKey = dec(entry.apiKeyEnc);
  // Open Cloud v2 (izin universe-datastores.objects:create / :update): ubah entri, kalau belum ada buat baru
  const base = `https://apis.roblox.com/cloud/v2/universes/${encodeURIComponent(entry.universeId)}/data-stores/KaiiWebConfig/entries`;
  const headers = { "x-api-key": apiKey, "content-type": "application/json" };
  const body = JSON.stringify({ value: { version: Date.now(), config: entry.config } });
  let res = await fetch(`${base}/config`, { method: "PATCH", headers, body });
  if (res.status === 404) res = await fetch(`${base}?id=config`, { method: "POST", headers, body });
  if (!res.ok) {
    let t = (await res.text()).replace(/\s+/g, " ").slice(0, 300);
    t = t.split(apiKey).join("[key]"); // jangan pernah menampilkan API key
    const hint = res.status === 401 ? "API key tidak dikenali (salah tempel / sudah dihapus / kedaluwarsa)." : res.status === 403 ? "Izin API key kurang, IP ditolak, atau key bukan untuk game ini." : "";
    throw new Error(`Roblox menolak (${res.status}). ${hint} Jawaban Roblox: ${t || "(kosong)"}`);
  }
}

const publicKey = (k, e) => ({
  key: k, label: e.label, created: e.created, revoked: !!e.revoked,
  universeId: e.universeId || "", connected: !!(e.universeId && e.apiKeyEnc), lastPublish: e.lastPublish || null,
});
const recKey = (k) => "kaii:key:" + k;

function reply(res, code, obj, headers = {}) {
  res.statusCode = code;
  res.setHeader("content-type", "application/json");
  res.setHeader("cache-control", "no-store");
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
  res.end(JSON.stringify(obj));
}

async function readBody(req) {
  if (req.method === "GET") return {};
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === "string") { try { return JSON.parse(req.body || "{}"); } catch { throw new Error("JSON tidak valid"); } }
    return req.body;
  }
  return new Promise((resolve, reject) => {
    let n = 0; const chunks = [];
    req.on("data", (c) => { n += c.length; if (n > 100_000) { reject(new Error("terlalu besar")); req.destroy(); } else chunks.push(c); });
    req.on("end", () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {}); } catch { reject(new Error("JSON tidak valid")); } });
  });
}

async function handle(req, res, store) {
  try {
    const url = new URL(req.url, "http://x");
    const p = url.pathname.replace(/\/+$/, "");
    const ip = String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "?").split(",")[0].trim();

    if (req.method !== "GET") {
      const o = req.headers.origin;
      if (o && new URL(o).host !== req.headers.host) return reply(res, 403, { error: "origin ditolak" });
    }
    const body = await readBody(req);
    const failKey = "kaii:fail:" + ip;
    const blocked = async () => (await store.peek(failKey)) >= 5;
    const loginFail = async () => { await store.incr(failKey, 600); };

    if (p === "/api/logout") {
      return reply(res, 200, { ok: true }, { "set-cookie": "ks=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0" });
    }

    // ----- induk -----
    if (p === "/api/induk/login") {
      if (await blocked()) return reply(res, 429, { error: "Terlalu banyak percobaan. Coba lagi 10 menit." });
      const master = process.env.KAII_MASTER;
      if (!master) return reply(res, 500, { error: "KAII_MASTER belum diisi di server." });
      if (!safeEq(body.password || "", master)) { await loginFail(); return reply(res, 401, { error: "Kata sandi salah" }); }
      await store.del(failKey);
      return reply(res, 200, { ok: true }, { "set-cookie": cookieFor(req, "induk") });
    }
    if (p.startsWith("/api/induk/")) {
      if (!getSession(req, "induk")) return reply(res, 401, { error: "Belum login" });
      if (p === "/api/induk/keys" && req.method === "GET") {
        const list = [];
        for (const k of await store.allKeys()) { const e = await store.get(recKey(k)); if (e) list.push(publicKey(k, e)); }
        return reply(res, 200, list);
      }
      if (p === "/api/induk/keys" && req.method === "POST") {
        const key = "KAII-" + crypto.randomBytes(10).toString("hex").toUpperCase().match(/.{5}/g).join("-");
        const e = { label: cleanText(body.label, 60) || "Pembeli", created: Date.now(), revoked: false, config: defaultConfig() };
        await store.set(recKey(key), e);
        await store.addKey(key);
        return reply(res, 200, publicKey(key, e));
      }
      if (p === "/api/induk/revoke") {
        const k = String(body.key || "");
        const e = await store.get(recKey(k));
        if (!e) return reply(res, 404, { error: "Key tidak ada" });
        e.revoked = body.revoked !== false;
        await store.set(recKey(k), e);
        return reply(res, 200, { ok: true });
      }
      if (p === "/api/induk/reset") {
        const k = String(body.key || "");
        const e = await store.get(recKey(k));
        if (!e) return reply(res, 404, { error: "Key tidak ada" });
        if (e.universeId) await store.del("kaii:uni:" + e.universeId);
        delete e.universeId; delete e.apiKeyEnc; delete e.lastPublish;
        await store.set(recKey(k), e);
        return reply(res, 200, { ok: true });
      }
      return reply(res, 404, { error: "tidak ada" });
    }

    // ----- anak -----
    if (p === "/api/anak/login") {
      if (await blocked()) return reply(res, 429, { error: "Terlalu banyak percobaan. Coba lagi 10 menit." });
      const key = String(body.key || "").trim().toUpperCase();
      const e = /^KAII-[0-9A-F-]{20,40}$/.test(key) ? await store.get(recKey(key)) : null;
      if (!e || e.revoked) { await loginFail(); return reply(res, 401, { error: "Key tidak valid atau dinonaktifkan" }); }
      await store.del(failKey);
      return reply(res, 200, { ok: true }, { "set-cookie": cookieFor(req, "anak", key) });
    }
    if (p.startsWith("/api/anak/")) {
      const s = getSession(req, "anak");
      const e = s && (await store.get(recKey(s.k)));
      if (!e || e.revoked) return reply(res, 401, { error: "Belum login atau key dinonaktifkan" });
      if (p === "/api/anak/me") return reply(res, 200, { ...publicKey(s.k, e), config: e.config, roles: ROLES });
      if (p === "/api/anak/config" && req.method === "PUT") {
        e.config = sanitizeConfig(body.config);
        await store.set(recKey(s.k), e);
        return reply(res, 200, { config: e.config });
      }
      if (p === "/api/anak/connect") {
        const uid = String(body.universeId || "").trim();
        if (!/^\d{5,15}$/.test(uid)) return reply(res, 400, { error: "Universe ID harus angka" });
        // 1 key = 1 game: terkunci ke Universe ID pertama, dan satu Universe ID hanya boleh dipakai satu key
        if (e.universeId && e.universeId !== uid) return reply(res, 409, { error: "Key ini sudah terkunci ke game lain. Minta pembuat system untuk mereset." });
        const owner = await store.get("kaii:uni:" + uid);
        if (owner && owner !== s.k) return reply(res, 409, { error: "Universe ID ini sudah dipakai key lain." });
        e.universeId = uid;
        await store.set("kaii:uni:" + uid, s.k);
        if (body.apiKey) {
          const k = String(body.apiKey).trim();
          if (k.length < 20 || k.length > 4000) return reply(res, 400, { error: "API key tidak valid" });
          e.apiKeyEnc = enc(k);
        }
        await store.set(recKey(s.k), e);
        return reply(res, 200, publicKey(s.k, e));
      }
      if (p === "/api/anak/publish") {
        try {
          e.config = sanitizeConfig(body.config || e.config);
          await publishToGame(e);
          e.lastPublish = Date.now();
          await store.set(recKey(s.k), e);
          return reply(res, 200, { ok: true, at: e.lastPublish });
        } catch (err) {
          return reply(res, 400, { error: err.message });
        }
      }
      if (p === "/api/anak/restart") {
        // Restart semua server game lewat MessagingService (butuh izin universe.messaging-service:publish)
        if (String(body.confirm || "").trim().toUpperCase() !== "RESTART") return reply(res, 400, { error: "Ketik RESTART untuk konfirmasi." });
        if (!e.universeId || !e.apiKeyEnc) return reply(res, 400, { error: "Hubungkan Universe ID dan API Key dulu." });
        const rk = "kaii:restart:" + s.k;
        if ((await store.peek(rk)) >= 1) return reply(res, 429, { error: "Tunggu 2 menit sebelum restart lagi." });
        const apiKey = dec(e.apiKeyEnc);
        const r = await fetch(`https://apis.roblox.com/messaging-service/v1/universes/${encodeURIComponent(e.universeId)}/topics/KaiiRestart`, {
          method: "POST", headers: { "x-api-key": apiKey, "content-type": "application/json" },
          body: JSON.stringify({ message: JSON.stringify({ t: Date.now(), delay: 30 }) }),
        });
        if (!r.ok) {
          const t = (await r.text()).replace(/\s+/g, " ").slice(0, 200).split(apiKey).join("[key]");
          const hint = r.status === 403 || r.status === 401 ? " Tambahkan izin API key: universe.messaging-service → publish." : "";
          return reply(res, 400, { error: `Roblox menolak (${r.status}).${hint} ${t}` });
        }
        await store.incr(rk, 120);
        return reply(res, 200, { ok: true });
      }
      return reply(res, 404, { error: "tidak ada" });
    }
    return reply(res, 404, { error: "tidak ada" });
  } catch (err) {
    return reply(res, 500, { error: err.message });
  }
}

module.exports = { handle, sanitizeConfig, sign, verify };
