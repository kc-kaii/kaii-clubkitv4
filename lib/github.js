// Lisensi SUMMIT KIT: dibaca dan ditulis langsung di file GitHub yang dibaca kit saat server game mulai.
// Menulis butuh KAII_GITHUB_TOKEN (fine-grained token, hanya repo kc-summitkit, izin Contents: Read and write).
const REPO = process.env.KAII_SUMMIT_REPO || "kc-kaii/kc-summitkit", FILE = "licenses-obstacle.json", BRANCH = "main";
const LISTS = ["userIds", "usernames", "groupIds", "blocked"];
const api = `https://api.github.com/repos/${REPO}/contents/${FILE}`;
const token = () => (process.env.KAII_GITHUB_TOKEN || "").trim();
const headers = () => ({ accept: "application/vnd.github+json", "user-agent": "kaii-web-panel", "x-github-api-version": "2022-11-28", ...(token() ? { authorization: "Bearer " + token() } : {}) });

function explain(status) {
  if (status === 401) return "Token GitHub salah atau kedaluwarsa. Ganti KAII_GITHUB_TOKEN di Vercel.";
  if (status === 403 || status === 404) return `GitHub menolak (${status}). Pastikan KAII_GITHUB_TOKEN punya izin Contents: Read and write untuk ${REPO}.`;
  if (status === 409 || status === 422) return "File lisensi di GitHub baru saja berubah. Muat ulang halaman, lalu coba lagi.";
  return `GitHub tidak merespons dengan benar (${status}). Coba lagi.`;
}
// → { raw: isi file, sha }
async function read() {
  const r = await fetch(`${api}?ref=${BRANCH}`, { headers: headers(), cache: "no-store" });
  if (!r.ok) throw new Error(explain(r.status));
  const j = await r.json();
  let raw;
  try { raw = JSON.parse(Buffer.from(j.content, "base64").toString("utf8").replace(/^\uFEFF/, "")); } catch {}
  // jangan pernah menimpa file yang tidak terbaca: isinya daftar pembeli
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error(`Isi ${FILE} di GitHub bukan JSON yang benar. Perbaiki dulu di GitHub.`);
  return { raw, sha: j.sha };
}
// gaya tulisan sama dengan file aslinya: satu daftar satu baris
const format = (o) => "{\n" + Object.entries(o).map(([k, v]) => `  ${JSON.stringify(k)}: ${Array.isArray(v) ? "[" + v.map((x) => JSON.stringify(x)).join(", ") + "]" : JSON.stringify(v)}`).join(",\n") + "\n}\n";
async function write({ raw, sha }, lists) {
  const next = { ...raw };
  for (const k of LISTS) next[k] = lists[k];
  if (LISTS.every((k) => JSON.stringify(raw[k] || []) === JSON.stringify(next[k]))) return; // tidak ada yang berubah
  if (!token()) throw new Error("KAII_GITHUB_TOKEN belum diisi di Vercel, jadi lisensi belum bisa ditulis ke GitHub.");
  const r = await fetch(api, { method: "PUT", headers: { ...headers(), "content-type": "application/json" }, body: JSON.stringify({ message: "Update " + FILE, branch: BRANCH, sha, content: Buffer.from(format(next)).toString("base64") }) });
  if (!r.ok) throw new Error(explain(r.status));
}
module.exports = { read, write, format, url: `https://github.com/${REPO}/blob/${BRANCH}/${FILE}`, ready: () => !!token() };
