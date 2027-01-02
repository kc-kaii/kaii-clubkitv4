// Logika API Kaii Web Panel (dipakai oleh Vercel dan server lokal).
// Tanpa sesi di memori: login memakai cookie bertanda tangan (HMAC) supaya cocok dengan serverless.
const crypto = require("crypto");
const summit = require("./summit");
const github = require("./github");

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
// rentang bawaan, sama dengan DonationEffectConfig di kit (max 0 = tanpa batas)
const EFFECTS = [
  ["Effect1", 10, 49], ["Effect2", 50, 99], ["Effect3", 100, 499], ["Nuke", 500, 999], ["Smite", 1000, 1999], ["BlackHole", 2000, 2999],
  // efek sinematik: di game diperiksa lebih dulu, jadi menang kalau rentangnya sama
  ["GoldDust", 3000, 3999], ["SkyRift", 4000, 4999], ["GiantClock", 5000, 6999], ["ThunderFist", 7000, 9999], ["MagicCircle", 10000, 0],
];
// config lama yang belum menyimpan efek ini tetap memakai rentang web yang lama
const OLD_RANGE = { GoldDust: [10000, 24999], SkyRift: [25000, 49999], GiantClock: [50000, 74999], ThunderFist: [75000, 99999], MagicCircle: [100000, 0] };
const BOARDS = {
  like: { label: "Like", ods: "PlayerTotalLikes_V1" },
  level: { label: "Level", ods: "PlayerTopLevel_V1", ds: "PlayerLevel_V1", dsKey: (u) => String(u) },
  donate: { label: "Donasi", ods: "PlayerTotalDonations_V1", ds: "PlayerTotalDonations_V1", dsKey: (u) => "Player_" + u },
  cash: { label: "Donate Cash", ods: "DonateCashLeaderboard_V1" },
  time: { label: "Waktu main", ods: "GlobalPlayedTime_V1" },
};
// semua data kit untuk backup penuh (tanpa posisi sementara dan pengaturan web, yang sudah tersimpan di web)
const DB_GROUPS = [
  { id: "level", label: "Level dan waktu main", ds: ["PlayerLevel_V1"], ods: ["PlayerTopLevel_V1", "GlobalPlayedTime_V1"] },
  { id: "donasi", label: "Donasi, VIP hadiah, dan role", ds: ["PlayerTotalDonations_V1", "GiftedVIP_V1", "CustomRoles_V1", "LiveDonationRecord_V1"], ods: ["PlayerTotalDonations_V1", "DonateCashLeaderboard_V1"] },
  { id: "title", label: "Title dan frame kartu", ds: ["PlayerTitles_v1", "TitleSlotUnlocks_v1", "CardFrame_V1"], ods: [] },
  { id: "profil", label: "Like, profil, dan couple", ds: ["InteractStats_V1", "PlayerBackgrounds_V1", "KaiiProfile_V1", "KaiiCouple_V1"], ods: ["PlayerTotalLikes_V1"] },
  { id: "hadiah", label: "Daily Spin dan Absen", ds: ["DailySpin_V1", "DailyAbsen_V1", "DailyAbsenStock_V1"], ods: [] },
  { id: "clan", label: "Clan", ds: ["KaiiClans_V1"], ods: ["ClanPoints_V1"] },
  { id: "favorit", label: "Musik, favorit, stiker, dan menu", ds: ["KaiiMusicLibrary_v1", "MusicFavoritesStore_v1", "DanceFavoritesStore_v2", "FavoritedAnimations", "DanceLayoutStore_v1", "KaiiMenuMode_v1", "KaiiMenuColor_v1", "KaiiStickerRoda_V1"], ods: ["MusicPlays_v1"] },
  // dipulihkan hanya kalau dipilih: daftar lama bisa berisi hadiah yang sudah dibayar
  { id: "bayar", label: "Daftar hadiah yang belum dibayar", ds: ["DailySpinPayouts_V1", "DailyAbsenPayout_V1"], ods: [], careful: true },
];
const DB_READ_MAX = 3 * 1048576; // batas aman satu jawaban (Vercel ±4,5 MB)
const PAID_FRAMES =["raja_emas", "kristal_es", "neon_pelangi", "api_naga"];
const SPIN_W = [0.5, 9, 3, 18, 1, 1.5, 2, 18, 3, 18, 3, 18];
const SPIN_R = [2, 3, 4, 6, 8, 10, 12];
const defaultKit = () => ({
  absen: { on: false, days: 7, playMinutes: 120, requireGroup: false, type: "Robux", robux: 50, assetId: 0, name: "", stock: 30 },
  level: { on: false, minutesPerLevel: 1, freeVip: true, freeVipTarget: "Level", freeVipRank: 1, freeVipLevel: 1, sultanTarget: 1000 },
  spin: { on: false, startingSpins: 1, dupVip: 3, dupVvip: 5, rewards: [...SPIN_R], weights: [...SPIN_W] },
});
// pilihan menu utama, sama dengan MenuConfig di kit
const MENU_MODES = ["Kontrol", "Lobi", "Bento", "Dock", "Roda"];
const MENU_ITEMS = ["Shop", "Donate", "Absen", "Couple", "Clan", "Players", "Title", "Custom Name", "Stickers", "Cinematic", "FreeCam", "Frame", "Chill", "Server List", "GLights", "Settings", "Credits"];
const defaultRules = () => ({
  menu: { on: false, mode: "Kontrol", change: true, hidden: [] },
  names: { on: false, freeLimit: 3, unlimitedLevel: 50, customName: true, banned: [] },
  music: { on: false, title: "KAII MUSIC", cooldown: 5, voteSeconds: 20, votePercent: 50, maxQueue: 20, crossfade: 2.5, anyone: false },
});
function defaultConfig() {
  const staff = {};
  ROLES.forEach((r) => (staff[r] = []));
  const effects = {};
  EFFECTS.forEach(([n, a, b]) => (effects[n] = { enabled: true, min: a, max: b }));
  return {
    announcement: { enabled: false, text: "" }, staff, donateCash: { saweria: "", sociabuzz: "" }, game: { welcome: "" },
    effects, passes: { vip: 0, vvip: 0 }, titles: { shop: [], free: [] },
    credits: { text: "" }, screens: { liveScreen: 0, screenDonor: 0 },
    music: { tracks: [], removed: [], edits: {} },
    stickers: { items: [], removed: [] },
    kit: defaultKit(), rules: defaultRules(),
    shop: { giftVip: 0, giftVvip: 0, titleSlot: 0, clanSlot: 0, frameGift: 0, frameGiftPrice: 0, frames: Object.fromEntries(PAID_FRAMES.map((f) => [f, { passId: 0, price: 0 }])) },
  };
}
const cleanInt = (v, max = 1e12) => { const n = Math.floor(Number(v)); return Number.isFinite(n) && n > 0 ? Math.min(n, max) : 0; };
const cleanSpeed = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.round(Math.min(2, Math.max(0.25, Number(v))) * 100) / 100 : 1);
const cleanColor =(s) => (/^#[0-9a-fA-F]{6}$/.test(String(s || "")) ? String(s).toUpperCase() : "#FFC242");
const NAME_RE = /^[A-Za-z0-9_]{3,20}$/;
const cleanText = (s, max) => String(s ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max);
// teks banyak baris (catatan/deskripsi update): baris baru dipertahankan, karakter kontrol lain dibuang
const cleanMulti = (s, max) => String(s ?? "").replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f]/g, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, max);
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
    if (!e || typeof e !== "object") { if (input.effects && OLD_RANGE[n]) out.effects[n] = { enabled: true, min: OLD_RANGE[n][0], max: OLD_RANGE[n][1] }; continue; }
    const min = cleanInt(e.min, 1e9) || a, max = cleanInt(e.max, 1e9);
    out.effects[n] = { enabled: e.enabled !== false, min, max: max && max < min ? min : max };
  }
  out.passes.vip = cleanInt(input.passes?.vip, 1e15);
  out.passes.vvip = cleanInt(input.passes?.vvip, 1e15);
  const sh = input.shop || {};
  out.shop.giftVip = cleanInt(sh.giftVip, 1e15);
  out.shop.giftVvip = cleanInt(sh.giftVvip, 1e15);
  out.shop.titleSlot = cleanInt(sh.titleSlot, 1e15);
  out.shop.clanSlot = cleanInt(sh.clanSlot, 1e15);
  out.shop.frameGift = cleanInt(sh.frameGift, 1e15);
  out.shop.frameGiftPrice = cleanInt(sh.frameGiftPrice, 1e8);
  for (const f of PAID_FRAMES) out.shop.frames[f] = { passId: cleanInt(sh.frames?.[f]?.passId, 1e15), price: cleanInt(sh.frames?.[f]?.price, 1e8) };
  const k = input.kit || {}, kd = defaultKit(), num = (v, d, lo, hi) => { const n = v === "" || v === null || v === undefined ? NaN : Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
  const ka = k.absen || {}, kl = k.level || {}, ks = k.spin || {};
  out.kit = kd;
  out.kit.absen = { on: ka.on === true, days: Math.round(num(ka.days, 7, 1, 60)), playMinutes: Math.round(num(ka.playMinutes, 120, 0, 1440)), requireGroup: ka.requireGroup === true,
    type: ka.type === "UGC" ? "UGC" : "Robux", robux: Math.round(num(ka.robux, 50, 0, 1e6)), assetId: cleanInt(ka.assetId, 1e15), name: cleanText(ka.name, 60), stock: Math.round(num(ka.stock, 30, 0, 1e6)) };
  out.kit.level = { on: kl.on === true, minutesPerLevel: num(kl.minutesPerLevel, 1, 0.1, 600), freeVip: kl.freeVip !== false, freeVipTarget: kl.freeVipTarget === "Community" ? "Community" : "Level", freeVipRank: Math.round(num(kl.freeVipRank, 1, 0, 255)), freeVipLevel: Math.round(num(kl.freeVipLevel, 1, 0, 10000)), sultanTarget: Math.round(num(kl.sultanTarget, 1000, 1, 1e9)) };
  out.kit.spin = { on: ks.on === true, startingSpins: Math.round(num(ks.startingSpins, 1, 0, 1000)), dupVip: Math.round(num(ks.dupVip, 3, 0, 1000)), dupVvip: Math.round(num(ks.dupVvip, 5, 0, 1000)),
    rewards: SPIN_R.map((d, i) => Math.round(num(ks.rewards?.[i], d, 0, 1e6))), weights: SPIN_W.map((d, i) => Math.round(num(ks.weights?.[i], d, 0, 1000) * 100) / 100) };
  // config lama pernah tersimpan nol semua; selama sakelarnya mati, kembalikan ke nilai bawaan
  const fresh = defaultKit();
  if (!out.kit.absen.on && out.kit.absen.days === 1 && !out.kit.absen.playMinutes && !out.kit.absen.robux && !out.kit.absen.assetId) out.kit.absen = fresh.absen;
  if (!out.kit.level.on && out.kit.level.minutesPerLevel <= 0.1 && out.kit.level.sultanTarget <= 1) out.kit.level = fresh.level;
  if (!out.kit.spin.on && !out.kit.spin.weights.some((w) => w > 0)) out.kit.spin = fresh.spin;
  const r = input.rules || {}, rm = r.menu || {}, rn = r.names || {}, rs = r.music || {}, rd = defaultRules();
  out.rules.menu = { on: rm.on === true, mode: MENU_MODES.includes(rm.mode) ? rm.mode : rd.menu.mode, change: rm.change !== false, hidden: MENU_ITEMS.filter((n) => Array.isArray(rm.hidden) && rm.hidden.includes(n)) };
  out.rules.names = { on: rn.on === true, freeLimit: Math.round(num(rn.freeLimit, 3, 0, 1000)), unlimitedLevel: Math.round(num(rn.unlimitedLevel, 50, 0, 1e6)), customName: rn.customName !== false,
    banned: [...new Set((Array.isArray(rn.banned) ? rn.banned : []).map((w) => cleanText(w, 20).toLowerCase()).filter((w) => w.length >= 2))].slice(0, 100) };
  out.rules.music = { on: rs.on === true, title: cleanText(rs.title, 20) || rd.music.title, cooldown: Math.round(num(rs.cooldown, 5, 1, 120)), voteSeconds: Math.round(num(rs.voteSeconds, 20, 10, 60)), votePercent: Math.round(num(rs.votePercent, 50, 10, 100)),
    maxQueue: Math.round(num(rs.maxQueue, 20, 1, 50)), crossfade: Math.round(num(rs.crossfade, 2.5, 0, 10) * 10) / 10, anyone: rs.anyone === true };
  const titleList = (arr, seen = new Set()) => (Array.isArray(arr) ? arr : []).slice(0, 40).map((t) => {
    const name = cleanText(t?.name, 20);
    return { name, color: cleanColor(t?.color) };
  }).filter((t) => t.name && !seen.has(t.name.toLowerCase()) && seen.add(t.name.toLowerCase()));
  out.titles.shop = titleList(input.titles?.shop);
  out.titles.free = titleList(input.titles?.free);
  out.credits.text = cleanText(input.credits?.text, 160);
  out.screens.liveScreen = cleanInt(input.screens?.liveScreen, 1e15);
  out.screens.screenDonor = cleanInt(input.screens?.screenDonor, 1e15);
  const seenIds = new Set();
  out.music.tracks = (Array.isArray(input.music?.tracks) ? input.music.tracks : []).slice(0, 300).map((t) => ({
    id: cleanInt(t?.id, 1e15), name: cleanText(t?.name, 60),
    playlist: PLAYLISTS.includes(t?.playlist) ? t.playlist : PLAYLISTS[0],
    speed: cleanSpeed(t?.speed),
  })).filter((t) => t.id && t.name && !seenIds.has(t.id) && seenIds.add(t.id));
  // lagu bawaan system: yang dihapus (disembunyikan) dan yang diubah dari web
  out.music.removed = [...new Set((Array.isArray(input.music?.removed) ? input.music.removed : []).map((v) => cleanInt(v, 1e15)).filter(Boolean))].sort((a, b) => a - b).slice(0, 3000);
  const ed = input.music?.edits && typeof input.music.edits === "object" ? input.music.edits : {};
  for (const k of Object.keys(ed).filter((k) => /^\d{1,15}$/.test(k)).sort((a, b) => a - b).slice(0, 3000)) {
    const v = ed[k] || {}, name = cleanText(v.name, 60);
    if (!name) continue;
    // playlist lagu bawaan bisa bernama lain dari daftar web, jadi teks bebas tetap diterima
    out.music.edits[k] = { name, playlist: cleanText(v.playlist, 30) || PLAYLISTS[0], speed: cleanSpeed(v.speed) };
  }
  // stiker: tambahan dari web (ID gambar) dan stiker game yang disembunyikan (id stiker, bukan ID gambar)
  const seenSt = new Set();
  out.stickers.items = (Array.isArray(input.stickers?.items) ? input.stickers.items : []).map((s) => ({ id: cleanInt(s?.id, 1e15), name: cleanText(s?.name, STICKER_NAME) }))
    .filter((s) => s.id && s.name && !seenSt.has(s.id) && seenSt.add(s.id)).slice(0, STICKER_MAX);
  out.stickers.removed = [...new Set((Array.isArray(input.stickers?.removed) ? input.stickers.removed : []).filter((v) => typeof v === "string" && STICKER_ID.test(v)))].sort().slice(0, 500);
  return out;
}

// ----- Open Cloud -----
async function publishToGame(entry, id = "config", value = { version: Date.now(), config: entry.config }, storeName = "KaiiWebConfig") {
  if (!entry.universeId || !entry.apiKeyEnc) throw new Error("Hubungkan Universe ID dan API Key dulu.");
  const apiKey = dec(entry.apiKeyEnc);
  // Open Cloud v2 (izin universe-datastores.objects:create / :update): ubah entri, kalau belum ada buat baru
  const base = `https://apis.roblox.com/cloud/v2/universes/${encodeURIComponent(entry.universeId)}/data-stores/${storeName}/entries`;
  const headers = { "x-api-key": apiKey, "content-type": "application/json" };
  const body = JSON.stringify({ value });
  let res = await fetch(`${base}/${id}`, { method: "PATCH", headers, body });
  if (res.status === 404) res = await fetch(`${base}?id=${id}`, { method: "POST", headers, body });
  if (!res.ok) {
    let t = (await res.text()).replace(/\s+/g, " ").slice(0, 300);
    t = t.split(apiKey).join("[key]"); // jangan pernah menampilkan API key
    const hint = res.status === 401 ? "API key tidak dikenali (salah tempel / sudah dihapus / kedaluwarsa)." : res.status === 403 ? "Izin API key kurang, IP ditolak, atau key bukan untuk game ini." : "";
    throw new Error(`Roblox menolak (${res.status}). ${hint} Jawaban Roblox: ${t || "(kosong)"}`);
  }
}

// Kirim pesan ke semua server game (izin universe-messaging-service: publish)
async function publishMessage(entry, topic, text) {
  if (!entry.universeId || !entry.apiKeyEnc) throw new Error("Hubungkan Universe ID dan API Key dulu.");
  const apiKey = dec(entry.apiKeyEnc);
  const r = await fetch(`https://apis.roblox.com/messaging-service/v1/universes/${encodeURIComponent(entry.universeId)}/topics/${topic}`, {
    method: "POST", headers: { "x-api-key": apiKey, "content-type": "application/json" }, body: JSON.stringify({ message: text }),
  });
  if (r.ok) return;
  const t = (await r.text()).replace(/\s+/g, " ").slice(0, 200).split(apiKey).join("[key]");
  const hint = r.status === 403 || r.status === 401 ? " Tambahkan izin API key: universe-messaging-service → publish." : "";
  throw new Error(`Roblox menolak (${r.status}).${hint} ${t}`);
}

// ----- donasi Saweria / SociaBuzz: webhook → MessagingService topik "Donation" (dibaca DonateCashServer) -----
const DON_SOURCES = ["saweria", "sociabuzz"], DON_LOG = 20;
const hookKey = (t) => "kaii:hook:" + t, donLogKey = (k) => "kaii:donlog:" + k;
const cut = (s, n) => Array.from(cleanText(s, 1000)).slice(0, n).join(""); // potong per huruf supaya emoji tidak rusak
function readDonation(source, b) {
  const pick = (...keys) => { for (const k of keys) if (b[k] !== undefined && b[k] !== null && b[k] !== "" && typeof b[k] !== "object") return b[k]; };
  const cur = String(pick("currency") || "IDR").toUpperCase(), settled = String(pick("currency_settled") || "").toUpperCase();
  // donasi mata uang asing: pakai nilai rupiahnya kalau dikirim
  const amount = cur === "IDR" ? pick("amount_raw", "amount", "total", "price") : settled === "IDR" ? pick("amount_settled") : 0;
  const id = cut(pick("id", "transaction_id", "order_id", "invoice_id") ?? "", 80);
  return {
    source, id, currency: cur,
    test: /^0[0-]*$/.test(id), // tombol tes Saweria memakai id nol semua
    name: cut(pick("donator_name", "supporter_name", "supporter", "name", "donor_name") ?? "", 50) || "Anonim",
    amount: cleanInt(amount, 1e10),
    message: cut(pick("message", "supporter_message", "note", "content") ?? "", 200),
  };
}
function donationText(d) {
  const o = { id: d.id || crypto.randomUUID(), source: d.source, name: d.name, amount: d.amount, message: d.message };
  if (d.test) o.fake = true; // tampil di game, tidak masuk Top Cash
  // batas satu pesan Roblox 1 KB
  while (Buffer.byteLength(JSON.stringify(o)) > 950 && o.message) o.message = Array.from(o.message).slice(0, -10).join("");
  return JSON.stringify(o);
}
async function logDonation(store, k, d, error, fields) {
  const list = (await store.get(donLogKey(k))) || [];
  list.unshift({ at: Date.now(), source: d.source, name: d.name, amount: d.amount, test: !!d.test, error: error || "", ...(fields ? { fields } : {}) });
  await store.set(donLogKey(k), list.slice(0, DON_LOG));
}
async function newHook(store, k, e) {
  if (e.hook) await store.del(hookKey(e.hook));
  e.hook = crypto.randomBytes(18).toString("hex");
  await store.set(hookKey(e.hook), k);
  await store.set(recKey(k), e);
}
async function handleHook(req, res, store, p, body) {
  const [source, token] = p.slice("/api/hook/".length).split("/");
  const k = DON_SOURCES.includes(source) && /^[a-f0-9]{36}$/.test(token || "") ? await store.get(hookKey(token)) : null;
  const e = k && (await store.get(recKey(k)));
  if (!e || e.revoked || e.hook !== token) return reply(res, 404, { ok: false, error: "Alamat webhook tidak dikenal. Salin ulang dari web panel." });
  if (req.method !== "POST") return reply(res, 200, { ok: true, info: "Webhook aktif. Tempel alamat ini di dashboard donasi." });
  if ((await store.incr("kaii:donrate:" + token, 60)) > 60) return reply(res, 429, { ok: false, error: "Terlalu banyak kiriman." });
  const d = readDonation(source, body && typeof body === "object" ? body : {});
  if (!d.amount) {
    const why = d.currency !== "IDR" ? "Mata uang " + cut(d.currency, 5) + " tanpa nilai rupiah" : "Nominal tidak terbaca";
    await logDonation(store, k, d, why, Object.keys(body || {}).slice(0, 30).map((x) => cut(x, 30)));
    return reply(res, 200, { ok: true, sent: false, info: why });
  }
  // platform bisa mengirim ulang donasi yang sama: cukup sekali tampil
  const seen = d.id && !d.test ? `kaii:donseen:${k}:${source}:${d.id}` : null;
  if (seen && (await store.incr(seen, 172800)) > 1) return reply(res, 200, { ok: true, sent: false, info: "Sudah pernah dikirim" });
  try {
    await publishMessage(e, "Donation", donationText(d));
  } catch (err) {
    if (seen) await store.del(seen); // supaya kiriman ulang tetap diterima
    await logDonation(store, k, d, err.message);
    return reply(res, 502, { ok: false, error: "Gagal meneruskan ke game." });
  }
  await logDonation(store, k, d);
  return reply(res, 200, { ok: true, sent: true });
}

// paket: 4 = v4Plus (bawaan, termasuk semua key lama), 5 = v5Plus. File v5 hanya untuk key paket 5.
const keyPlan = (e) => (e.plan === 5 ? 5 : 4);
// jenis kit: "club" (bawaan, termasuk semua key dan file lama) atau "summit". Paket v4/v5 hanya ada di CLUB KIT.
const kitOf = (x) => (x && x.kit === "summit" ? "summit" : "club");
const KIT_NAME = { club: "CLUB KIT", summit: "SUMMIT KIT" };
const cleanConfig = (e, c) => (kitOf(e) === "summit" ? summit.sanitize(c) : sanitizeConfig(c));
const updPlan = (u) => (kitOf(u) === "summit" ? 4 : u.plan === 5 || Number((String(u.version || "").match(/\d+/) || [0])[0]) >= 5 || /v5/i.test(u.name || "") ? 5 : 4);
const canGet = (e, u) => kitOf(e) === kitOf(u) && keyPlan(e) >= updPlan(u);
const getUpgrade = async (store) => (await store.get("kaii:upgrade")) || { text: "", link: "" };
const publicKey = (k, e) => ({
  key: k, kit: kitOf(e), label: e.label, created: e.created, revoked: !!e.revoked,
  plan: keyPlan(e), universeId: e.universeId || "", connected: !!(e.universeId && e.apiKeyEnc), lastPublish: e.lastPublish || null,
});
const recKey = (k) => "kaii:key:" + k;
const UPD_MAX = 4 * 1048576; // batas respons serverless Vercel ±4,5 MB
const UPD_CHUNK = 512 * 1024;
const STICKER_MAX = 100, STICKER_NAME = 20, STICKER_ID = /^[A-Za-z0-9_]{1,30}$/;
const IMG_MAX = 2 * 1048576; // gambar stiker sudah dikecilkan di browser, jadi muat dalam satu permintaan
const AUD_MAX = 12 * 1048576; // audio Roblox maks 20 MB; dibatasi 12 MB agar muat di penyimpanan sementara
const PLAYLISTS = ["ORIGINAL TRACK", "DJ", "BKB", "FUNKOT", "Dubstep", "Indobounce", "Hardstyle", "TIMOR", "EDM", "BREAKBEAT"];
const getUpdIndex = async (store) => (await store.get("kaii:upd:index")) || [];
// CLUB KIT: daftar di database. SUMMIT KIT: daftar di file GitHub (lib/github.js), database hanya menyimpan catatannya.
const getLic = async (store, kit) => {
  let L = (await store.get("kaii:lic")) || {}, file = null;
  if (kit === "summit") { file = await github.read(); L = { ...structuredClone(file.raw), notes: (await store.get("kaii:lic:summit")) || {} }; }
  const out = { userIds: L.userIds || [], usernames: L.usernames || [], groupIds: L.groupIds || [], blocked: L.blocked || [], notes: L.notes || {} };
  if (file) Object.defineProperty(out, "file", { value: file }); // tidak ikut terkirim ke browser
  return out;
};
const setLic = async (store, L) => {
  if (!L.file) return store.set("kaii:lic", L);
  await github.write(L.file, L);
  await store.set("kaii:lic:summit", L.notes);
};
const getMaint = async (store) => (await store.get("kaii:maint")) || { on: false, message: "", at: 0 };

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
    req.on("data", (c) => { n += c.length; if (n > 4_300_000) { reject(new Error("terlalu besar")); req.destroy(); } else chunks.push(c); });
    req.on("end", () => { if (/urlencoded/i.test(req.headers["content-type"] || "")) return resolve(Object.fromEntries(new URLSearchParams(Buffer.concat(chunks).toString()))); try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {}); } catch { reject(new Error("JSON tidak valid")); } });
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

    // daftar lisensi publik (format sama dengan licenses.json); dikelola dari web induk
    if (p === "/api/license" && req.method === "GET") {
      const L = await getLic(store);
      return reply(res, 200, { userIds: L.userIds, usernames: L.usernames, groupIds: L.groupIds, blocked: L.blocked }, { "cache-control": "public, max-age=30" });
    }

    // logo web (login, sidebar, favicon): yang diunggah di Kaii Admin, kalau belum ada pakai /logo.png bawaan
    if (p === "/api/logo" && req.method === "GET") {
      const L = await store.get("kaii:logo");
      if (!L || !L.data) { res.statusCode = 302; res.setHeader("location", "/logo.png"); res.setHeader("cache-control", "no-store"); return res.end(); }
      res.statusCode = 200;
      res.setHeader("content-type", L.type);
      res.setHeader("cache-control", "public, max-age=60");
      return res.end(Buffer.from(L.data, "base64"));
    }

    if (p.startsWith("/api/hook/")) return await handleHook(req, res, store, p, body);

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
        if (body.kit !== undefined && !KIT_NAME[body.kit]) return reply(res, 400, { error: "Jenis kit tidak dikenal." });
        const kit = kitOf(body);
        const key = (kit === "summit" ? "SUMMIT-" : "KAII-") + crypto.randomBytes(10).toString("hex").toUpperCase().match(/.{5}/g).join("-");
        const e = { label: cleanText(body.label, 60) || "Pembeli", created: Date.now(), revoked: false, kit, plan: kit === "club" && body.plan === 5 ? 5 : 4, config: kit === "summit" ? summit.sanitize() : defaultConfig() };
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
      if (p === "/api/induk/plan") {
        const k = String(body.key || "");
        const e = await store.get(recKey(k));
        if (!e) return reply(res, 404, { error: "Key tidak ada" });
        if (kitOf(e) === "summit") return reply(res, 400, { error: "SUMMIT KIT tidak memakai paket v4Plus/v5Plus." });
        if (body.plan !== 4 && body.plan !== 5) return reply(res, 400, { error: "Paket tidak dikenal." });
        e.plan = body.plan;
        await store.set(recKey(k), e);
        return reply(res, 200, publicKey(k, e));
      }
      // info upgrade (harga / cara bayar + link kontak) yang dilihat pembeli v4Plus
      if (p === "/api/induk/upgrade" && req.method === "GET") return reply(res, 200, await getUpgrade(store));
      if (p === "/api/induk/upgrade") {
        const link = cleanUrl(body.link);
        if (String(body.link || "").trim() && !link) return reply(res, 400, { error: "Link harus diawali https://" });
        const U = { text: cleanMulti(body.text, 500), link };
        await store.set("kaii:upgrade", U);
        return reply(res, 200, U);
      }
      // ----- lisensi -----
      const licKit = kitOf({ kit: req.method === "GET" ? url.searchParams.get("kit") : body.kit });
      if (p === "/api/induk/lic" && req.method === "GET") return reply(res, 200, await getLic(store, licKit));
      if (p === "/api/induk/lic/add") {
        const type = String(body.type || ""), value = String(body.value || "").trim();
        const note = cleanText(body.note, 60);
        const L = await getLic(store, licKit);
        const list = { userId: "userIds", groupId: "groupIds", blocked: "blocked" }[type];
        if (type === "username") {
          if (!NAME_RE.test(value)) return reply(res, 400, { error: "Username Roblox tidak valid (3–20 huruf/angka/_)." });
          if (!L.usernames.some((x) => x.toLowerCase() === value.toLowerCase())) L.usernames.push(value);
        } else if (list) {
          if (!/^\d{1,15}$/.test(value)) return reply(res, 400, { error: "ID harus angka." });
          const n = Number(value);
          if (!L[list].some((x) => Number(x) === n)) L[list].push(n);
        } else return reply(res, 400, { error: "Jenis tidak dikenal." });
        if (note) L.notes[type + ":" + value.toLowerCase()] = note;
        if (L.userIds.length + L.usernames.length + L.groupIds.length + L.blocked.length > 2000) return reply(res, 400, { error: "Daftar terlalu panjang (maks 2000)." });
        await setLic(store, L);
        return reply(res, 200, L);
      }
      if (p === "/api/induk/lic/remove") {
        const type = String(body.type || ""), value = String(body.value || "").trim();
        const L = await getLic(store, licKit);
        const list = { userId: "userIds", groupId: "groupIds", blocked: "blocked" }[type];
        if (type === "username") L.usernames = L.usernames.filter((x) => x.toLowerCase() !== value.toLowerCase());
        else if (list) L[list] = L[list].filter((x) => String(x) !== value);
        else return reply(res, 400, { error: "Jenis tidak dikenal." });
        delete L.notes[type + ":" + value.toLowerCase()];
        await setLic(store, L);
        return reply(res, 200, L);
      }
      // ----- maintenance -----
      if (p === "/api/induk/maint") {
        if (req.method === "GET") return reply(res, 200, await getMaint(store));
        const m = { on: body.on === true, message: cleanText(body.message, 200) || "Panel sedang maintenance. Coba lagi nanti.", at: Date.now() };
        await store.set("kaii:maint", m);
        return reply(res, 200, m);
      }
      // ----- logo web -----
      if (p === "/api/induk/logo" && req.method === "GET") {
        const L = await store.get("kaii:logo");
        return reply(res, 200, { custom: !!(L && L.data), at: L ? L.at : 0, size: L && L.data ? Math.floor(L.data.length * 3 / 4) : 0 });
      }
      if (p === "/api/induk/logo") {
        const m = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(body.data || ""));
        if (!m) return reply(res, 400, { error: "Gambar harus PNG, JPG, atau WEBP." });
        const buf = Buffer.from(m[2], "base64");
        if (buf.length > 400 * 1024) return reply(res, 400, { error: "Gambar terlalu besar (maks 400 KB)." });
        const magic = buf.subarray(0, 12).toString("hex");
        const okMagic = m[1] === "image/png" ? magic.startsWith("89504e47") : m[1] === "image/jpeg" ? magic.startsWith("ffd8ff") : magic.startsWith("52494646") && magic.slice(16, 24) === "57454250";
        if (!okMagic) return reply(res, 400, { error: "Isi file bukan gambar yang valid." });
        await store.set("kaii:logo", { type: m[1], data: m[2], at: Date.now() });
        return reply(res, 200, { ok: true });
      }
      if (p === "/api/induk/logo/reset") {
        await store.del("kaii:logo");
        return reply(res, 200, { ok: true });
      }

      // ----- file update (UPD) -----
      if (p === "/api/induk/upd" && req.method === "GET") return reply(res, 200, (await getUpdIndex(store)).map((u) => ({ ...u, kit: kitOf(u), plan: updPlan(u) })));
      if (p === "/api/induk/upd/start") {
        const size = Math.floor(Number(body.size)), link = cleanUrl(body.link);
        const name = cleanText(body.name, 80).replace(/[\\/:*?"<>|]/g, "_");
        if (!link && !(size > 0 && size <= UPD_MAX)) return reply(res, 400, { error: `Ukuran file harus 1 byte – ${UPD_MAX / 1048576} MB (untuk file lebih besar, isi link unduhan).` });
        if (!link && !name) return reply(res, 400, { error: "Nama file kosong." });
        const id = crypto.randomBytes(8).toString("hex");
        const e = { id, kit: kitOf(body), name: name || "Link unduhan", version: cleanText(body.version, 30) || "-", notes: cleanMulti(body.notes, 1500), desc: cleanMulti(body.desc, 2000), size: link ? 0 : size, n: link ? 0 : Math.ceil(size / UPD_CHUNK), link, plan: body.plan === 5 ? 5 : 4, created: Date.now(), ready: !!link };
        const idx = await getUpdIndex(store);
        idx.unshift(e);
        await store.set("kaii:upd:index", idx.slice(0, 50));
        return reply(res, 200, { id, chunk: UPD_CHUNK, n: e.n });
      }
      if (p === "/api/induk/upd/chunk") {
        const id = String(body.id || ""), i = Math.floor(Number(body.i)), data = String(body.data || "");
        if (!/^[a-f0-9]{16}$/.test(id) || !(i >= 0) || !/^[A-Za-z0-9+/=]+$/.test(data) || data.length > UPD_CHUNK * 1.4) return reply(res, 400, { error: "Potongan file tidak valid." });
        const idx = await getUpdIndex(store);
        const e = idx.find((x) => x.id === id);
        if (!e || e.ready || i >= e.n) return reply(res, 404, { error: "Sesi unggah tidak ditemukan." });
        await store.set(`kaii:upd:c:${id}:${i}`, data);
        return reply(res, 200, { ok: true });
      }
      if (p === "/api/induk/upd/finish") {
        const id = String(body.id || "");
        const idx = await getUpdIndex(store);
        const e = idx.find((x) => x.id === id);
        if (!e) return reply(res, 404, { error: "Tidak ada." });
        for (let i = 0; i < e.n; i++) if (!(await store.get(`kaii:upd:c:${id}:${i}`))) return reply(res, 400, { error: `Potongan ${i + 1}/${e.n} belum masuk. Ulangi unggah.` });
        e.ready = true;
        await store.set("kaii:upd:index", idx);
        return reply(res, 200, e);
      }
      // ubah versi / deskripsi / catatan file yang sudah diunggah
      if (p === "/api/induk/upd/edit") {
        const id = String(body.id || "");
        const idx = await getUpdIndex(store);
        const e = idx.find((x) => x.id === id);
        if (!e) return reply(res, 404, { error: "Tidak ada." });
        e.version = cleanText(body.version, 30) || "-";
        e.notes = cleanMulti(body.notes, 1500);
        e.desc = cleanMulti(body.desc, 2000);
        if (body.plan === 4 || body.plan === 5) e.plan = body.plan;
        e.edited = Date.now();
        await store.set("kaii:upd:index", idx);
        return reply(res, 200, e);
      }
      if (p === "/api/induk/upd/delete") {
        const id = String(body.id || "");
        const idx = await getUpdIndex(store);
        const e = idx.find((x) => x.id === id);
        if (!e) return reply(res, 404, { error: "Tidak ada." });
        for (let i = 0; i < e.n; i++) await store.del(`kaii:upd:c:${id}:${i}`);
        await store.set("kaii:upd:index", idx.filter((x) => x.id !== id));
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
      const e = /^(?:KAII|SUMMIT)-[0-9A-F-]{20,40}$/.test(key) ? await store.get(recKey(key)) : null;
      if (!e || e.revoked) { await loginFail(); return reply(res, 401, { error: "Key tidak valid atau dinonaktifkan" }); }
      await store.del(failKey);
      return reply(res, 200, { ok: true, kit: kitOf(e) }, { "set-cookie": cookieFor(req, "anak", key) });
    }
    if (p.startsWith("/api/anak/")) {
      const s = getSession(req, "anak");
      const e = s && (await store.get(recKey(s.k)));
      if (!e || e.revoked) return reply(res, 401, { error: "Belum login atau key dinonaktifkan" });
      const isSummit = kitOf(e) === "summit";
      if (isSummit && !summit.allowed(p)) return reply(res, 403, { error: "Fitur ini khusus CLUB KIT." });
      if (!isSummit && (p === "/api/anak/event" || p === "/api/anak/users")) return reply(res, 403, { error: "Fitur ini khusus SUMMIT KIT." });
      const maint = await getMaint(store);
      if (p === "/api/anak/me" && isSummit) return reply(res, 200, { ...publicKey(s.k, e), config: summit.sanitize(e.config), roles: summit.ROLES, event: e.event || null, maintenance: maint.on ? maint : null });
      if (p === "/api/anak/me") return reply(res, 200, { ...publicKey(s.k, e), config: sanitizeConfig(e.config), roles: ROLES, maintenance: maint.on ? maint : null, upgrade: keyPlan(e) < 5 ? await getUpgrade(store) : null });
      if (p === "/api/anak/upd" && req.method === "GET") {
        const idx = (await getUpdIndex(store)).filter((x) => x.ready && kitOf(x) === kitOf(e));
        return reply(res, 200, idx.map((u) => {
          const locked = !canGet(e, u);
          return { id: u.id, name: u.name, version: u.version, notes: u.notes, desc: u.desc || "", size: u.size, link: locked ? "" : u.link, created: u.created, locked };
        }));
      }
      if (p.startsWith("/api/anak/upd/get/")) {
        const id = p.slice("/api/anak/upd/get/".length);
        const e2 = /^[a-f0-9]{16}$/.test(id) && (await getUpdIndex(store)).find((x) => x.id === id && x.ready && !x.link);
        if (!e2 || kitOf(e2) !== kitOf(e)) return reply(res, 404, { error: "File tidak ada." });
        if (!canGet(e, e2)) return reply(res, 403, { error: "File ini khusus paket v5Plus. Hubungi penjual untuk upgrade." });
        const parts = [];
        for (let i = 0; i < e2.n; i++) { const c = await store.get(`kaii:upd:c:${id}:${i}`); if (!c) return reply(res, 500, { error: "File rusak. Hubungi penjual." }); parts.push(Buffer.from(c, "base64")); }
        const buf = Buffer.concat(parts);
        res.statusCode = 200;
        res.setHeader("content-type", "application/octet-stream");
        res.setHeader("content-disposition", `attachment; filename="${e2.name.replace(/[^\w.\- ()]/g, "_")}"`);
        res.setHeader("cache-control", "no-store");
        return res.end(buf);
      }
      // saat maintenance: panel hanya bisa dilihat, tidak bisa mengubah atau mengirim
      if (maint.on && (["/api/anak/config", "/api/anak/connect", "/api/anak/publish", "/api/anak/restart", "/api/anak/event", "/api/anak/audio/start", "/api/anak/audio/send", "/api/anak/stickers/upload", "/api/anak/donasi/baru", "/api/anak/donasi/tes"].includes(p) || p.startsWith("/api/anak/data/") || (p.startsWith("/api/anak/live/") && req.method === "POST"))) {
        return reply(res, 503, { error: "Maintenance: " + maint.message });
      }
      if (p === "/api/anak/config" && req.method === "PUT") {
        e.config = cleanConfig(e, body.config);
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
          e.config = cleanConfig(e, body.config || e.config);
          await publishToGame(e);
          e.lastPublish = Date.now();
          await store.set(recKey(s.k), e);
          return reply(res, 200, { ok: true, at: e.lastPublish });
        } catch (err) {
          return reply(res, 400, { error: err.message });
        }
      }
      // ----- SUMMIT KIT: cari pemain dan event bonus summit -----
      if (p === "/api/anak/users" && req.method === "POST") {
        if ((await store.incr("kaii:usrrate:" + s.k, 60)) > 30) return reply(res, 429, { error: "Terlalu banyak pencarian. Tunggu 1 menit." });
        try { return reply(res, 200, await summit.findUsers(body.list)); } catch (err) { return reply(res, 400, { error: err.message }); }
      }
      if (p === "/api/anak/event" && req.method === "POST") {
        const bonus = Math.floor(Number(body.bonus)), minutes = Math.floor(Number(body.minutes)), stop = body.stop === true;
        if (!stop && !(bonus >= 1 && bonus <= 10000)) return reply(res, 400, { error: "Bonus summit harus 1 sampai 10.000." });
        if (!stop && !(minutes >= 1 && minutes <= 1440)) return reply(res, 400, { error: "Durasi harus 1 sampai 1440 menit." });
        const at = Date.now(), ev = stop ? { at, bonus: 0, until: 0 } : { at, bonus, until: Math.floor(at / 1000) + minutes * 60 };
        try { await publishToGame(e, "event", ev); } catch (err) { return reply(res, 400, { error: err.message }); }
        e.event = ev;
        await store.set(recKey(s.k), e);
        // pesan langsung supaya semua server mulai saat itu juga; kalau izinnya belum ada, server membacanya sendiri dalam ±1 menit
        let instant = true;
        try { await publishMessage(e, "KaiiSummitEvent", JSON.stringify(ev)); } catch { instant = false; }
        return reply(res, 200, { event: ev, instant });
      }
      // ----- status versi kit di game (ditulis server game ke DataStore KaiiWebConfig key "kitStatus") -----
      if (p === "/api/anak/status" && req.method === "GET") {
        if (!e.universeId || !e.apiKeyEnc) return reply(res, 200, { connected: false });
        const apiKey = dec(e.apiKeyEnc), uni = encodeURIComponent(e.universeId);
        const out = { connected: true, universeId: e.universeId, name: "", icon: "", version: "", placeId: 0, at: 0, servers: 0, studio: null, error: "" };
        const [ds, info, icon] = await Promise.allSettled([
          fetch(`https://apis.roblox.com/cloud/v2/universes/${uni}/data-stores/KaiiWebConfig/entries/kitStatus`, { headers: { "x-api-key": apiKey } }),
          fetch(`https://games.roblox.com/v1/games?universeIds=${uni}`),
          fetch(`https://thumbnails.roblox.com/v1/games/icons?universeIds=${uni}&size=150x150&format=Png&isCircular=false`),
        ]);
        try {
          const r = ds.value;
          if (r.status === 404) out.error = "Game belum melapor versi. Publish game dengan script terbaru, lalu buka game sekali.";
          else if (!r.ok) out.error = `Roblox menolak (${r.status}).` + (r.status === 401 || r.status === 403 ? " Tambahkan izin API key: Data Stores → universe-datastores.objects:read." : "");
          else {
            const v = (await r.json()).value || {}, now = Date.now() / 1000;
            out.version = cleanText(v.version, 20); out.placeId = cleanInt(v.placeId, 1e15); out.at = Number(v.at) || 0;
            out.servers = Object.values(v.servers && typeof v.servers === "object" ? v.servers : {}).filter((t) => now - Number(t) < 900).length;
            if (v.studio && typeof v.studio === "object") out.studio = { version: cleanText(v.studio.version, 20), at: Number(v.studio.at) || 0 };
          }
        } catch { out.error = out.error || "Gagal membaca status dari Roblox."; }
        try { const j = await info.value.json(); out.name = cleanText(j.data?.[0]?.name, 80); } catch {}
        try { const j = await icon.value.json(); const u = j.data?.[0]?.imageUrl; if (/^https:\/\/[a-z0-9.-]+\.rbxcdn\.com\//i.test(u || "")) out.icon = u; } catch {}
        return reply(res, 200, out);
      }
      // ----- daftar lagu / gerakan bawaan system (ditulis game ke DataStore KaiiWebConfig key "systemMusic" / "systemDance") -----
      if ((p === "/api/anak/music/system" || p === "/api/anak/dance/system") && req.method === "GET") {
        const dance = p === "/api/anak/dance/system";
        if (!e.universeId || !e.apiKeyEnc) return reply(res, 400, { error: "Hubungkan Universe ID dan API Key dulu." });
        const apiKey = dec(e.apiKeyEnc);
        const r = await fetch(`https://apis.roblox.com/cloud/v2/universes/${encodeURIComponent(e.universeId)}/data-stores/KaiiWebConfig/entries/${dance ? "systemDance" : "systemMusic"}`, { headers: { "x-api-key": apiKey } });
        const t = (await r.text()).split(apiKey).join("[key]");
        if (r.status === 404) return reply(res, 404, { error: (dance ? "Daftar gerakan" : "Daftar musik system") + " belum ada. Publish game dengan script terbaru, lalu buka game (atau Play di Studio) sekali." });
        if (!r.ok) {
          const hint = r.status === 401 || r.status === 403 ? " Tambahkan izin API key: Data Stores → universe-datastores.objects:read untuk game ini." : "";
          return reply(res, 400, { error: `Roblox menolak (${r.status}).${hint} ${t.replace(/\s+/g, " ").slice(0, 200)}` });
        }
        let j = {}; try { j = JSON.parse(t); } catch {}
        const v = j.value || {};
        if (dance) return reply(res, 200, { items: (Array.isArray(v.items) ? v.items : []).map((x) => ({ id: cleanInt(x?.id, 1e15), name: cleanText(x?.name, 60), tab: x?.tab === "Emote" ? "Emote" : "Dance" })).filter((x) => x.id), at: Number(v.version) || 0 });
        const tracks = (Array.isArray(v.tracks) ? v.tracks : []).map((x) => ({ id: cleanInt(x?.id, 1e15), name: cleanText(x?.name, 60), playlist: cleanText(x?.playlist, 30), speed: cleanSpeed(x?.speed) })).filter((x) => x.id);
        return reply(res, 200, { tracks, at: Number(v.version) || 0 });
      }
      // ----- stiker: daftar dari game (ditulis game ke DataStore KaiiWebConfig key "stickerList") -----
      if (p === "/api/anak/stickers/system" && req.method === "GET") {
        if (!e.universeId || !e.apiKeyEnc) return reply(res, 400, { error: "Hubungkan Universe ID dan API Key dulu." });
        const apiKey = dec(e.apiKeyEnc);
        const r = await fetch(`https://apis.roblox.com/cloud/v2/universes/${encodeURIComponent(e.universeId)}/data-stores/KaiiWebConfig/entries/stickerList`, { headers: { "x-api-key": apiKey } });
        const t = (await r.text()).split(apiKey).join("[key]");
        if (r.status === 404) return reply(res, 404, { error: "Daftar stiker belum ada. Publish game dengan script terbaru, lalu buka game (atau Play di Studio) sekali." });
        if (!r.ok) {
          const hint = r.status === 401 || r.status === 403 ? " Tambahkan izin API key: Data Stores → universe-datastores.objects:read untuk game ini." : "";
          return reply(res, 400, { error: `Roblox menolak (${r.status}).${hint} ${t.replace(/\s+/g, " ").slice(0, 200)}` });
        }
        let list = []; try { list = JSON.parse(JSON.parse(t).value.text); } catch {}
        const stickers = (Array.isArray(list) ? list : []).slice(0, 500).filter((s) => s && typeof s.id === "string" && STICKER_ID.test(s.id))
          .map((s) => ({ id: s.id, name: cleanText(s.name, 40), image: cleanInt(s.image, 1e15) }));
        return reply(res, 200, { stickers });
      }
      // alamat gambar kecil dari Roblox untuk pratinjau di panel
      if (p === "/api/anak/stickers/thumbs") {
        const ids = [...new Set((Array.isArray(body.ids) ? body.ids : []).map((v) => cleanInt(v, 1e15)).filter(Boolean))].slice(0, 100), out = {};
        if (!ids.length) return reply(res, 200, out);
        try {
          const j = await (await fetch(`https://thumbnails.roblox.com/v1/assets?assetIds=${ids.join(",")}&size=150x150&format=Png&isCircular=false`)).json();
          for (const x of j.data || []) if (x.state === "Completed" && /^https:\/\/[a-z0-9.-]+\.rbxcdn\.com\//i.test(x.imageUrl || "")) out[x.targetId] = x.imageUrl;
        } catch {}
        return reply(res, 200, out);
      }
      // unggah gambar stiker milik pembeli ke Roblox (Open Cloud Assets); statusnya dicek lewat /api/anak/audio/status/
      if (p === "/api/anak/stickers/upload") {
        if (body.rights !== true) return reply(res, 400, { error: "Centang pernyataan: gambar ini milikmu atau berlisensi." });
        const data = String(body.data || ""), name = cleanText(body.name, STICKER_NAME), cid = String(body.creatorId || "").trim();
        if (!name) return reply(res, 400, { error: "Isi nama stikernya." });
        if (!/^\d{1,15}$/.test(cid)) return reply(res, 400, { error: "ID pembuat (User ID / Group ID) harus angka." });
        if (!data || data.length > IMG_MAX * 1.4 || !/^[A-Za-z0-9+/=]+$/.test(data)) return reply(res, 400, { error: "Gambar tidak valid atau terlalu besar." });
        const buf = Buffer.from(data, "base64");
        if (buf.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") return reply(res, 400, { error: "Gambar harus PNG." });
        if (!e.universeId || !e.apiKeyEnc) return reply(res, 400, { error: "Hubungkan Universe ID dan API Key dulu." });
        if ((await store.incr("kaii:imgrate:" + s.k, 3600)) > 40) return reply(res, 429, { error: "Terlalu banyak unggahan. Coba lagi 1 jam." });
        const apiKey = dec(e.apiKeyEnc), fd = new FormData();
        fd.append("request", JSON.stringify({
          assetType: "Image", displayName: "Stiker " + name, description: "Diunggah lewat Kaii Panel",
          creationContext: { creator: body.creatorType === "group" ? { groupId: cid } : { userId: cid } },
        }));
        fd.append("fileContent", new Blob([buf], { type: "image/png" }), "stiker.png");
        const r = await fetch("https://apis.roblox.com/assets/v1/assets", { method: "POST", headers: { "x-api-key": apiKey }, body: fd });
        const text = (await r.text()).split(apiKey).join("[key]");
        if (!r.ok) {
          const hint = r.status === 401 || r.status === 403 ? " Pastikan API key punya izin assets (Read + Write) dan ID pembuat benar." : "";
          return reply(res, 400, { error: `Roblox menolak (${r.status}).${hint} ${text.replace(/\s+/g, " ").slice(0, 300)}` });
        }
        let j = {}; try { j = JSON.parse(text); } catch {}
        const opId = String(j.path || "").replace(/^operations\//, "") || String(j.operationId || "");
        if (!opId) return reply(res, 400, { error: "Roblox tidak mengirim ID operasi." });
        return reply(res, 200, { operationId: opId });
      }
      // ----- unggah audio milik pembeli ke Roblox (Open Cloud Assets) -----
      if (p === "/api/anak/audio/start") {
        if (body.rights !== true) return reply(res, 400, { error: "Centang pernyataan: audio ini milikmu atau berlisensi." });
        const size = Math.floor(Number(body.size));
        const name = cleanText(body.name, 80).replace(/[\\/:*?"<>|]/g, "_");
        const ext = (/\.(mp3|ogg|wav|flac)$/i.exec(name) || [])[1];
        const ctype = String(body.creatorType) === "group" ? "group" : "user";
        const cid = String(body.creatorId || "").trim();
        if (!ext) return reply(res, 400, { error: "Format harus .mp3, .ogg, .wav, atau .flac." });
        if (!(size > 0 && size <= AUD_MAX)) return reply(res, 400, { error: `Ukuran file maksimal ${AUD_MAX / 1048576} MB.` });
        if (!/^\d{1,15}$/.test(cid)) return reply(res, 400, { error: "ID pembuat (User ID / Group ID) harus angka." });
        if (!e.universeId || !e.apiKeyEnc) return reply(res, 400, { error: "Hubungkan Universe ID dan API Key dulu." });
        if ((await store.incr("kaii:audrate:" + s.k, 3600)) > 20) return reply(res, 429, { error: "Terlalu banyak unggahan. Coba lagi 1 jam." });
        const id = crypto.randomBytes(8).toString("hex");
        const n = Math.ceil(size / UPD_CHUNK);
        await store.set("kaii:aud:m:" + id, { owner: s.k, n, size, name, ext: ext.toLowerCase(), ctype, cid, title: cleanText(body.title, 50) || name.replace(/\.[^.]+$/, "") });
        return reply(res, 200, { id, chunk: UPD_CHUNK, n });
      }
      if (p === "/api/anak/audio/chunk") {
        const id = String(body.id || ""), i = Math.floor(Number(body.i)), data = String(body.data || "");
        const m = /^[a-f0-9]{16}$/.test(id) && (await store.get("kaii:aud:m:" + id));
        if (!m || m.owner !== s.k || !(i >= 0 && i < m.n) || !/^[A-Za-z0-9+/=]+$/.test(data) || data.length > UPD_CHUNK * 1.4) return reply(res, 400, { error: "Potongan audio tidak valid." });
        await store.set(`kaii:aud:c:${id}:${i}`, data);
        return reply(res, 200, { ok: true });
      }
      if (p === "/api/anak/audio/send") {
        const id = String(body.id || "");
        const m = /^[a-f0-9]{16}$/.test(id) && (await store.get("kaii:aud:m:" + id));
        if (!m || m.owner !== s.k) return reply(res, 404, { error: "Sesi unggah tidak ditemukan." });
        const parts = [];
        for (let i = 0; i < m.n; i++) { const c = await store.get(`kaii:aud:c:${id}:${i}`); if (!c) return reply(res, 400, { error: `Potongan ${i + 1}/${m.n} belum masuk. Ulangi unggah.` }); parts.push(Buffer.from(c, "base64")); }
        const buf = Buffer.concat(parts);
        const apiKey = dec(e.apiKeyEnc);
        const types = { mp3: "audio/mpeg", ogg: "audio/ogg", wav: "audio/wav", flac: "audio/flac" };
        const fd = new FormData();
        fd.append("request", JSON.stringify({
          assetType: "Audio", displayName: m.title, description: "Diunggah lewat Kaii Panel",
          creationContext: { creator: m.ctype === "group" ? { groupId: m.cid } : { userId: m.cid } },
        }));
        fd.append("fileContent", new Blob([buf], { type: types[m.ext] }), m.name);
        const r = await fetch("https://apis.roblox.com/assets/v1/assets", { method: "POST", headers: { "x-api-key": apiKey }, body: fd });
        const text = (await r.text()).split(apiKey).join("[key]");
        for (let i = 0; i < m.n; i++) await store.del(`kaii:aud:c:${id}:${i}`);
        await store.del("kaii:aud:m:" + id);
        if (!r.ok) {
          const hint = r.status === 401 || r.status === 403 ? " Pastikan API key punya izin assets (Read + Write) dan ID pembuat benar." : "";
          return reply(res, 400, { error: `Roblox menolak (${r.status}).${hint} ${text.replace(/\s+/g, " ").slice(0, 300)}` });
        }
        let j = {}; try { j = JSON.parse(text); } catch {}
        const opId = String(j.path || "").replace(/^operations\//, "") || String(j.operationId || "");
        if (!opId) return reply(res, 400, { error: "Roblox tidak mengirim ID operasi." });
        return reply(res, 200, { operationId: opId });
      }
      if (p.startsWith("/api/anak/audio/status/")) {
        const opId = p.slice("/api/anak/audio/status/".length);
        if (!/^[A-Za-z0-9_-]{6,100}$/.test(opId) || !e.apiKeyEnc) return reply(res, 400, { error: "Operasi tidak valid." });
        const apiKey = dec(e.apiKeyEnc);
        const r = await fetch("https://apis.roblox.com/assets/v1/operations/" + opId, { headers: { "x-api-key": apiKey } });
        const text = (await r.text()).split(apiKey).join("[key]");
        if (!r.ok) return reply(res, 400, { error: `Roblox menolak (${r.status}). ${text.replace(/\s+/g, " ").slice(0, 200)}` });
        let j = {}; try { j = JSON.parse(text); } catch {}
        if (!j.done) return reply(res, 200, { done: false });
        if (j.error || (j.response && j.response.moderationResult && /reject/i.test(String(j.response.moderationResult.moderationState)))) {
          return reply(res, 200, { done: true, error: j.error?.message || "Ditolak moderasi Roblox. File ini tidak bisa dipakai." });
        }
        const a = j.response || {};
        return reply(res, 200, { done: true, assetId: String(a.assetId || ""), moderation: a.moderationResult?.moderationState || "" });
      }
      // ----- alat data (leaderboard & data pemain) lewat Open Cloud -----
      if (p.startsWith("/api/anak/data/")) {
        if (!e.universeId || !e.apiKeyEnc) return reply(res, 400, { error: "Hubungkan Universe ID dan API Key dulu." });
        const apiKey = dec(e.apiKeyEnc), uni = encodeURIComponent(e.universeId);
        const rbx = async (url, opt = {}) => {
          const r = await fetch(url, { ...opt, headers: { "x-api-key": apiKey, "content-type": "application/json" } });
          const t = (await r.text()).split(apiKey).join("[key]");
          if (!r.ok) {
            const hint = r.status === 401 || r.status === 403 ? " Tambahkan izin API key: Ordered Data Stores (read, write, delete) dan Data Stores (list, read, create, update, delete) untuk game ini." : "";
            const err = new Error(`Roblox menolak (${r.status}).${hint} ${t.replace(/\s+/g, " ").slice(0, 160)}`); err.status = r.status; throw err;
          }
          try { return JSON.parse(t); } catch { return {}; }
        };
        const odsBase = (ds) => `https://apis.roblox.com/ordered-data-stores/v1/universes/${uni}/orderedDataStores/${encodeURIComponent(ds)}/scopes/global/entries`;
        const odsList = async (ds, size, token, order = "desc") => {
          const q = new URLSearchParams({ max_page_size: String(size) }); if (order === "desc") q.set("order_by", "desc"); if (token) q.set("page_token", token);
          const j = await rbx(odsBase(ds) + "?" + q);
          return { entries: (j.entries || []).map((x) => [String(x.id), Number(x.value)]), next: j.nextPageToken || "" };
        };
        const pool = async (items, n, fn) => { const out = []; let i = 0; await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const it = items[i++]; out.push(await fn(it)); } })); return out; };
        const boards = isSummit ? summit.BOARDS : BOARDS, board = Object.hasOwn(boards, String(body.board || "")) ? boards[body.board] : null;
        const bkIndex = async () => (await store.get("kaii:bk:" + s.k)) || [];
        try {
          // ----- backup penuh: browser menarik data sedikit demi sedikit lalu menyimpannya sebagai file -----
          if (p === "/api/anak/data/full/groups") return reply(res, 200, DB_GROUPS);
          if (p.startsWith("/api/anak/data/full/")) {
            const act = p.slice("/api/anak/data/full/".length), name = String(body.store || ""), ods = body.kind === "ods";
            if (!DB_GROUPS.some((g) => (ods ? g.ods : g.ds).includes(name))) return reply(res, 400, { error: "Data tidak dikenal." });
            const base = ods ? odsBase(name) : `https://apis.roblox.com/cloud/v2/universes/${uni}/data-stores/${encodeURIComponent(name)}/entries`;
            const okId = (id) => typeof id === "string" && id.length > 0 && id.length <= (ods ? 63 : 50);
            const token = cleanText(body.token, 2000);
            // penuh (429) atau gangguan Roblox: dicoba lagi oleh browser setelah jeda
            const retryable = (err) => !err.status || err.status === 429 || err.status >= 500;
            if (act === "list") {
              try {
                if (ods) return reply(res, 200, await odsList(name, 100, token));
                const q = new URLSearchParams({ maxPageSize: "100" }); if (token) q.set("pageToken", token);
                const j = await rbx(base + "?" + q);
                return reply(res, 200, { ids: (j.dataStoreEntries || []).filter((x) => x.state !== "DELETED").map((x) => String(x.id)), next: j.nextPageToken || "" });
              } catch (err) {
                if (err.status === 404) return reply(res, 200, { ids: [], entries: [], next: "" }); // belum pernah dipakai di game ini
                if (retryable(err)) return reply(res, 429, { error: err.message });
                throw err;
              }
            }
            if (act === "read" && !ods) {
              const ids = (Array.isArray(body.ids) ? body.ids : []).filter(okId).slice(0, 25), entries = [], rest = [];
              let bytes = 0, wait = false;
              for (let i = 0; i < ids.length; i += 5) {
                if (bytes > DB_READ_MAX || wait) { rest.push(...ids.slice(i)); break; }
                await pool(ids.slice(i, i + 5), 5, async (id) => {
                  try {
                    const j = await rbx(base + "/" + encodeURIComponent(id));
                    if (j.state === "DELETED" || j.value === undefined) return;
                    const row = { id, value: j.value };
                    if (Array.isArray(j.users) && j.users.length) row.users = j.users;
                    if (j.attributes && Object.keys(j.attributes).length) row.attributes = j.attributes;
                    const size = Buffer.byteLength(JSON.stringify(row));
                    if (entries.length && bytes + size > DB_READ_MAX) return rest.push(id);
                    bytes += size; entries.push(row);
                  } catch (err) {
                    if (err.status === 404) return;
                    if (!retryable(err)) throw err;
                    wait = true; rest.push(id);
                  }
                });
              }
              return reply(res, 200, { entries, rest, wait });
            }
            if (act === "write") {
              if (String(body.confirm || "").trim().toUpperCase() !== "RESTORE") return reply(res, 400, { error: "Ketik RESTORE untuk konfirmasi." });
              const items = (Array.isArray(body.entries) ? body.entries : []).slice(0, 25), rest = [], failed = [];
              const fill = body.mode === "kosong";
              let written = 0, skipped = 0, wait = false;
              await pool(items, 5, async (it) => {
                const id = it && it.id;
                if (!okId(id) || it.value === undefined || it.value === null || (ods && !Number.isSafeInteger(it.value))) { failed.push(String(id).slice(0, 60)); return; }
                if (wait) return rest.push(id);
                try {
                  const data = { value: it.value };
                  if (!ods && Array.isArray(it.users)) data.users = it.users.filter((u) => /^users\/\d{1,15}$/.test(u));
                  if (!ods && it.attributes && typeof it.attributes === "object") data.attributes = it.attributes;
                  // nomor clan berikutnya tidak boleh mundur, supaya clan baru tidak menimpa clan lama
                  if (name === "KaiiClans_V1" && !ods && id === "NextId" && !fill) {
                    try { const cur = await rbx(base + "/NextId"); data.value = Math.max(Number(cur.value) || 0, Number(data.value) || 0); } catch (err) { if (err.status !== 404) throw err; }
                  }
                  if (fill) await rbx(`${base}?id=${encodeURIComponent(id)}`, { method: "POST", body: JSON.stringify(data) });
                  else await rbx(`${base}/${encodeURIComponent(id)}?${ods ? "allow_missing" : "allowMissing"}=true`, { method: "PATCH", body: JSON.stringify(data) });
                  written++;
                } catch (err) {
                  if (fill && (err.status === 409 || (err.status === 400 && /exist/i.test(err.message)))) { skipped++; return; }
                  if (retryable(err)) { wait = true; rest.push(id); return; }
                  if (err.status === 401 || err.status === 403) throw err;
                  failed.push(id);
                }
              });
              return reply(res, 200, { written, skipped, failed, rest, wait });
            }
            return reply(res, 404, { error: "tidak ada" });
          }
          if (p === "/api/anak/data/boards") return reply(res, 200, Object.entries(boards).map(([id, b]) => ({ id, label: b.label, hasPlayerData: !!b.ds, ms: !!b.ms })));
          if (p === "/api/anak/data/top") {
            if (!board) return reply(res, 400, { error: "Papan tidak dikenal." });
            const top = (await odsList(board.ods, 20, "", board.asc ? "asc" : "desc")).entries;
            if (!isSummit) return reply(res, 200, top);
            const names = {};
            try { for (const u of (await summit.findUsers(top.map((x) => x[0]))).users) names[u.id] = u.name; } catch {}
            return reply(res, 200, top.map(([id, v]) => [id, v, names[id] || ""]));
          }
          if (p === "/api/anak/data/backups") return reply(res, 200, await bkIndex());
          if (p === "/api/anak/data/backup") {
            if (!board) return reply(res, 400, { error: "Papan tidak dikenal." });
            let all = [], token = "", pages = 0;
            do { const r = await odsList(board.ods, 100, token); all = all.concat(r.entries); token = r.next; pages++; } while (token && pages < 30);
            const id = crypto.randomBytes(6).toString("hex");
            const idx = await bkIndex();
            idx.unshift({ id, board: body.board, label: board.label, at: Date.now(), count: all.length, partial: !!token });
            for (const old of idx.splice(15)) await store.del("kaii:bkd:" + old.id);
            await store.set("kaii:bkd:" + id, all);
            await store.set("kaii:bk:" + s.k, idx);
            return reply(res, 200, { id, count: all.length, partial: !!token });
          }
          if (p === "/api/anak/data/restore") {
            if (String(body.confirm || "").trim().toUpperCase() !== "RESTORE") return reply(res, 400, { error: "Ketik RESTORE untuk konfirmasi." });
            const meta = (await bkIndex()).find((x) => x.id === String(body.id || ""));
            if (!meta) return reply(res, 404, { error: "Backup tidak ditemukan." });
            const data = (await store.get("kaii:bkd:" + meta.id)) || [], off = Math.max(0, Math.floor(Number(body.offset) || 0));
            const slice = data.slice(off, off + 50);
            await pool(slice, 10, ([id, v]) => rbx(`${odsBase(BOARDS[meta.board].ods)}/${encodeURIComponent(id)}?allow_missing=true`, { method: "PATCH", body: JSON.stringify({ value: v }) }));
            const next = off + slice.length;
            return reply(res, 200, { done: next >= data.length, next, total: data.length });
          }
          if (p === "/api/anak/data/reset") {
            if (!board) return reply(res, 400, { error: "Papan tidak dikenal." });
            if (String(body.confirm || "").trim().toUpperCase() !== "RESET") return reply(res, 400, { error: "Ketik RESET untuk konfirmasi." });
            const meta = (await bkIndex()).find((x) => x.id === String(body.backupId || "") && x.board === body.board && Date.now() - x.at < 3600e3);
            if (!meta) return reply(res, 400, { error: "Buat backup papan ini dulu (maksimal 1 jam sebelumnya)." });
            if (meta.partial) return reply(res, 400, { error: "Backup terpotong karena data terlalu banyak; reset diblokir demi keamanan." });
            const phase = body.phase === "ds" ? "ds" : "ods";
            if (phase === "ods") {
              const r = await odsList(board.ods, 100);
              await pool(r.entries, 10, ([id]) => rbx(`${odsBase(board.ods)}/${encodeURIComponent(id)}`, { method: "DELETE" }));
              return reply(res, 200, { phase, deleted: r.entries.length, more: r.entries.length >= 100 });
            }
            if (!board.ds || body.withPlayer !== true) return reply(res, 200, { phase, deleted: 0, more: false });
            const j = await rbx(`https://apis.roblox.com/cloud/v2/universes/${uni}/data-stores/${encodeURIComponent(board.ds)}/entries?maxPageSize=50`);
            const items = j.dataStoreEntries || [];
            await pool(items, 10, (it) => rbx(`https://apis.roblox.com/cloud/v2/universes/${uni}/data-stores/${encodeURIComponent(board.ds)}/entries/${encodeURIComponent(String(it.id))}`, { method: "DELETE" }));
            return reply(res, 200, { phase, deleted: items.length, more: items.length >= 50 });
          }
          if (p === "/api/anak/data/player") {
            const uid = String(body.userId || "").trim();
            if (!/^\d{1,15}$/.test(uid)) return reply(res, 400, { error: "User ID harus angka." });
            if (String(body.confirm || "").trim().toUpperCase() !== "HAPUS") return reply(res, 400, { error: "Ketik HAPUS untuk konfirmasi." });
            const before = {}, removed = [];
            for (const [bid, b] of Object.entries(BOARDS)) {
              if (bid === "cash") continue;
              try { const j = await rbx(`${odsBase(b.ods)}/${uid}`); before[bid] = j.value; await rbx(`${odsBase(b.ods)}/${uid}`, { method: "DELETE" }); removed.push(b.label); }
              catch (err) { if (err.status !== 404) throw err; }
              if (b.ds) { try { await rbx(`https://apis.roblox.com/cloud/v2/universes/${uni}/data-stores/${encodeURIComponent(b.ds)}/entries/${encodeURIComponent(b.dsKey(uid))}`, { method: "DELETE" }); } catch (err) { if (err.status !== 404) throw err; } }
            }
            return reply(res, 200, { ok: true, removed, before });
          }
          return reply(res, 404, { error: "tidak ada" });
        } catch (err) {
          return reply(res, 400, { error: err.message });
        }
      }
      // ----- alamat webhook donasi, tes, dan riwayat -----
      if (p === "/api/anak/donasi" && req.method === "GET") {
        if (!e.hook) await newHook(store, s.k, e);
        return reply(res, 200, { hook: e.hook, log: (await store.get(donLogKey(s.k))) || [] });
      }
      if (p === "/api/anak/donasi/baru" && req.method === "POST") {
        await newHook(store, s.k, e);
        return reply(res, 200, { hook: e.hook });
      }
      if (p === "/api/anak/donasi/tes" && req.method === "POST") {
        if ((await store.incr("kaii:dontes:" + s.k, 10)) > 1) return reply(res, 429, { error: "Tunggu 10 detik sebelum tes lagi." });
        const d = { source: "test", test: true, name: "Tester", amount: 10000, message: "Ini donasi percobaan!" };
        try { await publishMessage(e, "Donation", donationText(d)); } catch (err) { return reply(res, 400, { error: err.message }); }
        return reply(res, 200, { ok: true });
      }
      // ----- kontrol langsung: pengumuman staff, waktu, dan cuaca di semua server -----
      if (p === "/api/anak/live/umum" && req.method === "POST") {
        const text = cleanText(body.text, 200), mode = body.mode === "Center" ? "Center" : "Top";
        if (!text) return reply(res, 400, { error: "Tulis pengumumannya dulu." });
        const msg = JSON.stringify({ web: true, text, mode });
        if (Buffer.byteLength(msg) > 950) return reply(res, 400, { error: "Pengumuman terlalu panjang. Kurangi emoji atau pendekkan teksnya." });
        if ((await store.incr("kaii:umum:" + s.k, 15)) > 1) return reply(res, 429, { error: "Tunggu 15 detik sebelum mengirim lagi." });
        try { await publishMessage(e, "KaiiGlobalAnnounce", msg); } catch (err) { return reply(res, 400, { error: err.message }); }
        return reply(res, 200, { ok: true });
      }
      if (p === "/api/anak/live/dunia") {
        const world = async () => {
          const r = await fetch(`https://apis.roblox.com/cloud/v2/universes/${encodeURIComponent(e.universeId)}/data-stores/KaiiWorldControl_v1/entries/Global`, { headers: { "x-api-key": dec(e.apiKeyEnc) } });
          if (r.status === 404) return {};
          if (!r.ok) throw new Error(`Roblox menolak (${r.status}).` + (r.status === 401 || r.status === 403 ? " Tambahkan izin API key: universe-datastores → objects:read." : ""));
          const v = (await r.json()).value;
          return v && typeof v === "object" ? v : {};
        };
        if (!e.universeId || !e.apiKeyEnc) return reply(res, 400, { error: "Hubungkan Universe ID dan API Key dulu." });
        try {
          if (req.method === "GET") { const w = await world(); return reply(res, 200, { jam: String(w.jam ?? ""), cuaca: String(w.cuaca ?? "") }); }
          const kind = body.kind, n = Number(body.value);
          const value = kind === "cuaca" && ["", "Sunny", "Cloudy", "Foggy", "Rain", "Snow"].includes(body.value) ? body.value
            : kind === "jam" && (body.value === "" || body.value === "live") ? body.value
            : kind === "jam" && typeof body.value === "number" && n >= 0 && n <= 24 ? String(Math.round(n * 100) / 100) : null;
          if (value === null) return reply(res, 400, { error: "Nilai tidak dikenal." });
          if ((await store.incr("kaii:dunia:" + s.k, 10)) > 5) return reply(res, 429, { error: "Terlalu cepat. Tunggu 10 detik." });
          const next = { ...(await world()), [kind]: value };
          await publishToGame(e, "Global", next, "KaiiWorldControl_v1");
          // server yang sedang buka diberi tahu lewat pesan; server baru membaca DataStore
          let instant = true;
          try { await publishMessage(e, "KaiiWorldControl", JSON.stringify({ kind, value })); } catch { instant = false; }
          return reply(res, 200, { jam: String(next.jam ?? ""), cuaca: String(next.cuaca ?? ""), instant });
        } catch (err) { return reply(res, 400, { error: err.message }); }
      }
      if (p === "/api/anak/restart") {
        // Restart semua server game lewat MessagingService (butuh izin universe.messaging-service:publish)
        if (String(body.confirm || "").trim().toUpperCase() !== "RESTART") return reply(res, 400, { error: "Ketik RESTART untuk konfirmasi." });
        if (!e.universeId || !e.apiKeyEnc) return reply(res, 400, { error: "Hubungkan Universe ID dan API Key dulu." });
        const rk = "kaii:restart:" + s.k;
        if ((await store.peek(rk)) >= 1) return reply(res, 429, { error: "Tunggu 2 menit sebelum restart lagi." });
        try { await publishMessage(e, "KaiiRestart", JSON.stringify({ t: Date.now(), delay: 30 })); } catch (err) { return reply(res, 400, { error: err.message }); }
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

