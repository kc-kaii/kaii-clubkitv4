// Pengaturan khusus SUMMIT KIT. Dibaca di game oleh modul KaiiWebSummit (lihat roblox/pasang-summit.lua).
// Tiap bagian punya sakelar "on": kalau mati, game memakai nilai asli di dalam kit.
const ROLES = ["Owner", "Co. Owner", "Developer", "Head Admin", "Admin", "Moderator"];
const EFFECTS = [["Hammer", 100, 499, 90], ["Nuke", 500, 999, 110], ["BlackHole", 1000, 0, 110]]; // max 0 = tanpa batas
const BOARDS = {
  summit: { label: "Top Summit", ods: "GlobalSummitLeaderboard_V1" },
  speedrun: { label: "Speedrun tercepat", ods: "GlobalSpeedrun_V3", asc: true, ms: true },
  donate: { label: "Top Donasi", ods: "GlobalDonation_Live_v1" },
};
const MENU = ["dance", "spectate", "sticker", "updateLog", "freecam", "leaderboard", "backToBase", "shop", "avatar", "title", "sky", "donate", "autoCarry"];
const AIR = ["Mobile", "Linear", "Mumbul"];
const MODES = ["Solo", "Team", "Liga Solo", "Liga Team"];
const POINTS = [100, 80, 60, 50, 40, 30, 20, 15, 10, 5], TEAMS = ["Tim Kaii", "Tim KC"];
const CARRY = ["Piggyback", "BridalCarry", "GandenganKiri", "GandenganKanan"]; // nama modul di KaiiCarry.CarryChoices
const THEMES = 14, SLOTS = 6, MAX_SONGS = 200;
// endpoint /api/anak/* yang boleh dipakai key SUMMIT KIT; sisanya khusus CLUB KIT
const ALLOWED = new Set(["me", "upd", "config", "connect", "publish", "status", "restart", "users", "event", "data/boards", "data/top", "music/system", "dance/system", "stickers/thumbs"].map((x) => "/api/anak/" + x));
const allowed = (p) => ALLOWED.has(p) || p.startsWith("/api/anak/upd/get/");

const text = (s, max) => String(s ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max);
const id = (v) => { const n = Math.floor(Number(v)); return Number.isSafeInteger(n) && n > 0 && n <= 1e15 ? n : 0; };
const num = (v, d, lo, hi) => { const n = v === "" || v === null || v === undefined ? NaN : Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
const int = (v, d, lo, hi) => Math.round(num(v, d, lo, hi));
const webhook = (s) => { s = text(s, 300); return /^https:\/\/(?:\w+\.)?(?:discord|discordapp)\.com\/api\/webhooks\/\d+\/[\w-]+$/.test(s) ? s : ""; };

// daftar dari web bisa berupa array atau teks (tim: satu per baris, poin: dipisah koma)
const list = (v, sep) => Array.isArray(v) ? v : typeof v === "string" ? v.split(sep).filter((x) => x.trim()) : [];
const ids = (v, max) => [...new Set((Array.isArray(v) ? v : []).map(id).filter(Boolean))].slice(0, max);
const points = (v) => v === undefined || v === null ? [...POINTS] : list(v, /[\s,;]+/).slice(0, 20).map((x) => int(x, 0, 0, 100000));
function teams(v) {
  const names = [...new Set(list(v, /\n/).map((x) => text(x, 24)).filter(Boolean))].slice(0, 20);
  return names.length ? names : [...TEAMS];
}
function moves(v) {
  const seen = new Set();
  return (Array.isArray(v) ? v : []).map((x) => ({ id: id(x?.id), name: text(x?.name, 50), tab: x?.tab === "Emote" ? "Emote" : "Dance" }))
    .filter((x) => x.id && !seen.has(x.id) && seen.add(x.id)).slice(0, 100).map((x) => ({ ...x, name: x.name || "Gerakan " + x.id }));
}

function sanitize(input) {
  const c = input && typeof input === "object" ? input : {};
  const s = c.staff || {}, p = c.passes || {}, k = c.checkpoint || {}, d = c.donation || {}, o = c.coil || {}, r = c.streamer || {};
  const g = c.community || {}, m = c.music || {}, t = c.stickers || {}, n = c.menu || {}, l = c.look || {}, q = c.race || {}, w = c.dance || {}, y = c.carry || {};
  const songs = new Set();
  const extra = (Array.isArray(m.extra) ? m.extra : []).map((x) => ({ id: id(x?.id), name: text(x?.name, 60), artist: text(x?.artist, 40) }))
    .filter((x) => x.id && !songs.has(x.id) && songs.add(x.id)).slice(0, MAX_SONGS).map((x) => ({ ...x, name: x.name || "Lagu " + x.id }));
  const hidden = ids(m.hidden, 500);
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
    community: { on: g.on === true, group: id(g.group) }, // 0 = pakai ID di dalam kit
    music: { on: m.on === true, extra, hidden },
    stickers: { on: t.on === true, slots: Array.from({ length: SLOTS }, (_, i) => ({ image: id(t.slots?.[i]?.image), sound: id(t.slots?.[i]?.sound) })) },
    menu: { on: n.on === true, ...Object.fromEntries(MENU.map((k) => [k, n[k] !== false])) },
    look: { on: l.on === true, theme: int(l.theme, 1, 1, THEMES), air: AIR.includes(l.air) ? l.air : "Mobile" },
    race: { on: q.on === true, mode: MODES.includes(q.mode) ? q.mode : "Solo", laps: int(q.laps, 3, 1, 20), speed: int(q.speed, 50, 1, 300), register: int(q.register, 30, 0, 600), countdown: int(q.countdown, 5, 1, 30), winners: int(q.winners, 3, 1, 50), ligaWinners: int(q.ligaWinners, 10, 1, 50), teams: teams(q.teams), ligaPoints: points(q.ligaPoints), teamPoints: points(q.teamPoints) },
    dance: { on: w.on === true, sync: w.sync !== false, extra: moves(w.extra), hidden: ids(w.hidden, 1000) },
    carry: { on: y.on === true, ...Object.fromEntries(CARRY.map((k) => [k, y[k] !== false])), distance: int(y.distance, 8, 4, 50), timeout: int(y.timeout, 8, 5, 60) },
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
