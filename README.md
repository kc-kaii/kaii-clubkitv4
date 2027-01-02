# Kaii Web Panel (GitHub + Vercel)

- **Admin** (`/admin`, alamat lama `/induk` tetap bisa): pembuat system — buat dan nonaktifkan key pembeli.
- **Anak CLUB KIT** (`/`): pembeli login dengan key `KAII-…`, atur config, tekan "Kirim ke game".
- **Anak SUMMIT KIT** (`/summit`): sama, untuk key `SUMMIT-…`. Key yang dipakai di halaman kit lain otomatis diarahkan.

Jenis kit dipilih di admin saat membuat key (`kit`: `club` atau `summit`). Key, file, dan lisensi lama tanpa `kit` dianggap CLUB KIT.
Pengaturan SUMMIT KIT ada di `lib/summit.js`; di game dipasang lewat `roblox/pasang-summit.lua`.
Lisensi CLUB: `/licenses.json`. Lisensi SUMMIT: admin membaca dan menulis langsung `licenses-obstacle.json` di repo `kc-kaii/kc-summitkit` (`lib/github.js`).
Untuk itu isi `KAII_GITHUB_TOKEN` di Vercel: fine-grained token, hanya repo `kc-summitkit`, izin **Contents: Read and write**.

## Struktur
- `public/` tampilan (index.html = anak, induk.html = induk)
- `api/[...slug].js` semua endpoint API (fungsi Vercel)
- `lib/core.js` logika, `lib/store.js` penyimpanan (Upstash Redis di Vercel, file JSON di lokal)
- `server.js` hanya untuk mencoba di komputer sendiri (`node server.js`)

## Coba di komputer
`node server.js` → http://localhost:3000 (admin: /admin). Kata sandi induk lokal ada di `data/master.txt`.

## Deploy ke Vercel
1. Buat repo **Private** di GitHub, unggah isi folder ini (folder `data/` otomatis diabaikan oleh `.gitignore`).
2. vercel.com → Add New → Project → pilih repo → Deploy (Framework: Other, tanpa build command).
3. Project → **Storage** → Create/Connect **Upstash Redis** (Marketplace) → hubungkan ke project. Variabel `KV_REST_API_URL` dan `KV_REST_API_TOKEN` terisi otomatis.
4. Project → Settings → **Environment Variables**, tambah:
   - `KAII_MASTER` = kata sandi induk pilihan Anda
   - `KAII_SECRET` = teks acak minimal 32 karakter (jangan diganti setelah dipakai, kalau diganti API key pembeli tersimpan tidak bisa dibaca lagi)
5. **Redeploy** (Deployments → ⋯ → Redeploy). Buka `https://nama-project.vercel.app/admin`.

## Game
Script `ServerScriptService.Kaii_Server.KaiiWebConfig` membaca DataStore `KaiiWebConfig` key `config` tiap 1 menit.
Pembeli membuat API key Open Cloud dengan izin DataStore → Entry Write untuk game-nya sendiri.
Untuk menu "Musik bawaan system" API key juga perlu izin DataStore → Entry Read: server game menulis daftar lagu
bawaan ke key `systemMusic`, panel membacanya, lalu lagu yang dihapus/diubah dikirim lewat `config.music.removed` / `config.music.edits`
(diterapkan oleh modul `ReplicatedStorage.Kaii_Module.KaiiModule.KaiiWebMusic`).

Halaman "Donate Cash": setiap key punya alamat webhook sendiri (`/api/hook/saweria/<token>` dan `/api/hook/sociabuzz/<token>`).
Donasi yang masuk diteruskan ke topik MessagingService `Donation` memakai API key pembeli (izin `universe-messaging-service` → `publish`)
dan dibaca `DonateCashServer`. Donasi dengan ID yang sama hanya diteruskan sekali; 20 kiriman terakhir disimpan tanpa email dan isi pesan.

Halaman "Stiker" memakai izin DataStore yang sama: game menulis daftar stikernya ke key `stickerList`, dan pilihan web dikirim lewat `config.stickers`
(`items` = tambahan, `removed` = disembunyikan), diterapkan oleh `StickerServer`.

Halaman "Menu Game", "VIP & Title", dan "Musik" menyimpan aturan di `config.rules` (`menu`, `names`, `music`, masing-masing punya `on`)
serta `config.shop.titleSlot` / `config.shop.clanSlot`. Di game diterapkan oleh modul `KaiiWebRules`.

Halaman "Kontrol Langsung" tidak lewat `config`:
- `POST /api/anak/live/umum` mengirim pengumuman ke topik `KaiiGlobalAnnounce` (dibaca `AnnounceServerHandler`, disensor di game).
- `GET/POST /api/anak/live/dunia` membaca dan menulis DataStore `KaiiWorldControl_v1` key `Global`, lalu memberi tahu topik `KaiiWorldControl`.

Tampilan Liquid Glass: `public/tema.css` (dimuat paling akhir) dan `public/liquid.js` (efek lensa, hanya Chrome dan Edge).

Semua pengaturan web tersimpan di web dan di DataStore, bukan di script. Kalau kit di-update atau script diganti
(ID bawaan script berbeda), `KaiiWebConfig` tetap membaca DataStore yang sama dan menimpa ID/role script dengan nilai dari web.
