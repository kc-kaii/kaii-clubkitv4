// Pengaturan khusus SUMMIT KIT. Dibaca di game oleh modul KaiiWebSummit (lihat roblox/pasang-summit.lua).
// Tiap bagian punya sakelar "on": kalau mati, game memakai nilai asli di dalam kit.
const ROLES = ["Owner", "Co. Owner", "Developer", "Head Admin", "Admin", "Moderator"];
const EFFECTS = [["Hammer", 100, 499, 90], ["Nuke", 500, 999, 110], ["BlackHole", 1000, 0, 110]]; // max 0 = tanpa batas
const BOARDS = {
  summit: { label: "Top Summit", ods: "GlobalSummitLeaderboard_V1" },
  speedrun: { label: "Speedrun tercepat", ods: "GlobalSpeedrun_V3", asc: true, ms: true },
  donate: { label: "Top Donasi", ods: "GlobalDonation_Live_v1" },
};
// endpoint /api/anak/* yang boleh dipakai key SUMMIT KIT; sisanya khusus CLUB KIT
const ALLOWED = new Set(["me", "upd", "config", "connect", "publish", "status", "restart", "users", "event", "data/boards", "data/top"].map((x) => "/api/anak/" + x));
const allowed = (p) => ALLOWED.has(p) || p.startsWith("/api/anak/upd/get/");

const text = (s, max) => String(s ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max);
const id = (v) => { const n = Math.floor(Number(v)); return Number.isSafeInteger(n) && n > 0 && n <= 1e15 ? n : 0; };
const num = (v, d, lo, hi) => { const n = v === "" || v === null || v === undefined ? NaN : Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
const int = (v, d, lo, hi) => Math.round(num(v, d, lo, hi));
const webhook = (s) => { s = text(s, 300); return /^https:\/\/(?:\w+\.)?(?:discord|discordapp)\.com\/api\/webhooks\/\d+\/[\w-]+$/.test(s) ? s : ""; };

function sanitize(input) {
  const c = input && typeof input === "object" ? input : {};
  const s = c.staff || {}, p = c.passes || {}, k = c.checkpoint || {}, d = c.donation || {}, o = c.coil || {}, r = c.streamer || {};
  const roles = {}, seen = new Set(); // satu orang satu role, yang paling tinggi menang
  for (const role of ROLES) {
    roles[role] = (Array.isArray(s.roles?.[role]) ? s.roles[role] : []).map((u) => ({ id: id(u?.id), name: text(u?.name, 20) }))
      .filter((u) => u.id && !seen.has(u.id) && seen.add(u.id)).slice(0, 100);
  }
  const effects = {};
  for (const [n, a, b, t] of EFFECTS) {
    const e = d.effects?.[n] || {}, min = int(e.min, a, 1, 1e9), max = int(e.max, b, 0, 1e9);
    effects[n] = { enabled: e.enabled !== false, min, max: max && max < min ? min : max, duration: int(e.duration, t, 5, 600) };
  }
  return {
    announcement: { enabled: c.announcement?.enabled === true, text: text(c.announcement?.text, 200) },
    game: { welcome: text(c.game?.welcome, 120) },
    staff: { on: s.on === true, roles },
    passes: { vip: id(p.vip), giftVip: id(p.giftVip), tool1: id(p.tool1), tool2: id(p.tool2) }, // 0 = pakai ID di dalam kit
    checkpoint: { on: k.on === true, allowSkip: k.allowSkip === true, easy: int(k.easy, 1, 0, 100000), hard: int(k.hard, 1, 0, 100000), soundCheckpoint: id(k.soundCheckpoint), soundSummit: id(k.soundSummit) },
    donation: { on: d.on === true, globalMinimum: int(d.globalMinimum, 1000, 1, 1e9), effects, fireworks: d.fireworks !== false },
    coil: { on: o.on === true, walk: int(o.walk, 16, 1, 200), coil: int(o.coil, 42, 1, 500), community: int(o.community, 47, 1, 500), vip: int(o.vip, 50, 1, 500) },
    streamer: { on: r.on === true, cooldown: num(r.cooldown, 1.5, 0, 60), defaultValue: int(r.defaultValue, 5, 1, 999), maxValue: int(r.maxValue, 999, 1, 9999), allowSpam: r.allowSpam !== false },
    discord: { webhook: webhook(c.discord?.webhook) },
  };
}

// username atau User ID → { id, name } lewat API publik Roblox
async function findUsers(list) {
  const items = [...new Set((Array.isArray(list) ? list : []).map((x) => text(x, 20).replace(/^@/, "")).filter(Boolean))].slice(0, 100);
  const ids = items.filter((x) => /^\d{1,15}$/.test(x)).map(Number), names = items.filter((x) => !/^\d+$/.test(x) && /^\w{3,20}$/.test(x));
  const ask = async (path, body) => {
    const r = await fetch("https://users.roblox.com/v1/" + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...body, excludeBannedUsers: false }) });
    if (!r.ok) throw new Error(`Roblox tidak bisa mencari pemain (${r.status}). Coba lagi sebentar.`);
    return (await r.json()).data || [];
  };
  const [a, b] = await Promise.all([ids.length ? ask("users", { userIds: ids }) : [], names.length ? ask("usernames/users", { usernames: names }) : []]);
  const users = [...a, ...b].map((u) => ({ id: u.id, name: u.name, asked: u.requestedUsername || String(u.id) }));
  const found = new Set(users.map((u) => u.asked.toLowerCase()));
  return { users: users.map(({ id, name }) => ({ id, name })), missing: items.filter((x) => !found.has(x.toLowerCase())) };
}

module.exports = { ROLES, BOARDS, allowed, sanitize, findUsers };
