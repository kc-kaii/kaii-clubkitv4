// Penyimpanan data. Di Vercel: Upstash Redis (REST, tanpa dependensi). Lokal: file JSON.
const fs = require("fs");
const path = require("path");

function redisStore(url, token) {
  async function cmd(...args) {
    const r = await fetch(url, {
      method: "POST",
      headers: { Authorization: "Bearer " + token, "content-type": "application/json" },
      body: JSON.stringify(args),
    });
    const j = await r.json();
    if (j.error) throw new Error("Redis: " + j.error);
    return j.result;
  }
  return {
    kind: "redis",
    async get(k) { const v = await cmd("GET", k); return v == null ? null : JSON.parse(v); },
    async set(k, v) { await cmd("SET", k, JSON.stringify(v)); },
    async addKey(k) { await cmd("SADD", "kaii:keys", k); },
    async allKeys() { return (await cmd("SMEMBERS", "kaii:keys")) || []; },
    async incr(k, ttl) { const n = await cmd("INCR", k); if (n === 1) await cmd("EXPIRE", k, ttl); return n; },
    async peek(k) { const v = await cmd("GET", k); return Number(v) || 0; },
    async del(k) { await cmd("DEL", k); },
  };
}

function fileStore(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, "db.json");
  let db = { kv: {}, keys: [], counters: {} };
  if (fs.existsSync(file)) db = JSON.parse(fs.readFileSync(file, "utf8"));
  const flush = () => { fs.writeFileSync(file + ".tmp", JSON.stringify(db, null, 2)); fs.renameSync(file + ".tmp", file); };
  return {
    kind: "file",
    async get(k) { return db.kv[k] ?? null; },
    async set(k, v) { db.kv[k] = v; flush(); },
    async addKey(k) { if (!db.keys.includes(k)) { db.keys.push(k); flush(); } },
    async allKeys() { return db.keys.slice(); },
    async incr(k, ttl) {
      const c = db.counters[k];
      if (!c || c.exp < Date.now()) db.counters[k] = { n: 0, exp: Date.now() + ttl * 1000 };
      db.counters[k].n += 1;
      return db.counters[k].n;
    },
    async peek(k) { const c = db.counters[k]; return c && c.exp > Date.now() ? c.n : 0; },
    async del(k) { delete db.counters[k]; if (k in db.kv) { delete db.kv[k]; flush(); } },
  };
}

function pickStore() {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (url && token) return redisStore(url, token);
  if (process.env.VERCEL) throw new Error("Database belum dipasang. Pasang Upstash Redis di Vercel (Storage).");
  return fileStore(path.join(__dirname, "..", "data"));
}

module.exports = { redisStore, fileStore, pickStore };

