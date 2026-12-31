<div align="center">

<img src="docs/screenshots/icon.png" alt="Agent Connector" width="84" />

# Agent Connector

**Jembatan Desktop Windows ↔ Cloud untuk Notifikasi Realtime & Sinkronisasi Data Dapodik**

![Windows](https://img.shields.io/badge/Platform-Windows%2010%2F11-0078D6?style=flat-square&logo=windows&logoColor=white)
![Rust](https://img.shields.io/badge/Agent-Rust%20%2B%20WebView2-000000?style=flat-square&logo=rust&logoColor=white)
![Cloudflare Workers](https://img.shields.io/badge/Backend-Cloudflare%20Workers%20%2B%20D1-F38020?style=flat-square&logo=cloudflare&logoColor=white)
![Auto Update](https://img.shields.io/badge/Update-Silent%20Auto--Update-16A34A?style=flat-square)

</div>

---

**Agent Connector** adalah aplikasi desktop ringan untuk Windows yang menghubungkan PC lokal (misalnya PC operator sekolah/Dapodik) ke server **Cloudflare Workers + D1** melalui WebSocket persisten. Dirancang untuk mengirim notifikasi desktop Windows secara realtime dan menarik data WebService Dapodik lokal ke database cloud relasional yang siap diintegrasikan ke berbagai aplikasi lain (absensi, rapor, dashboard sekolah, Google Apps Script, dll.).

## Tampilan

### Admin Panel (`/admin`)
<p align="center">
  <img src="docs/screenshots/admin-dashboard.png" alt="Admin Panel Dashboard" width="100%" />
</p>

### Aplikasi Desktop Windows (WebView2 + System Tray)
<p align="center">
  <img src="docs/screenshots/agent-desktop.png" alt="Agent Connector Desktop" width="400" />
</p>

---

## Fitur Utama

| Kategori | Fitur |
| :--- | :--- |
| **Desktop Agent** | Ringan (`~4,4 MB`), berjalan di **System Tray**, auto-start saat Windows menyala, auto-detect browser default untuk notifikasi Toast Windows. |
| **Keamanan & Lisensi** | Autentikasi token **HMAC-SHA256**, **Device-Lock (Machine ID)** mengunci 1 lisensi untuk 1 PC (bisa di-reset dari Admin), tolak duplikat `client_id`. |
| **Silent Auto-Update** | Cek rilis otomatis dari GitHub Releases + verifikasi **SHA-256**, update diam-diam di background tanpa pop-up, dan auto-cleanup installer lama. |
| **Sinkronisasi Dapodik (D1)** | Tarik 5 endpoint Dapodik (`getSekolah`, `getPesertaDidik`, `getRombonganBelajar`, `getPTK`, `getPengguna`) via HTTP upload ke **Cloudflare D1** relasional (`+ raw_json`). |
| **Jadwal & Trigger** | Tombol **Tarik Data** per client / semua client, antrean otomatis untuk PC yang sedang offline, serta **Jadwal Otomatis (WIB)** terpusat via Cloudflare Cron. |
| **Admin Panel** | Antarmuka modern bergaya *shadcn-admin* (mode terang/gelap, collapsible sidebar, `Ctrl+K` Command Palette, preview & export JSON, riwayat sync). |

---

## Arsitektur Singkat

```mermaid
flowchart LR
    A["Aplikasi Eksternal\n(Absensi / Rapor / Webhook)"] -->|REST API + Bearer Token| W["Cloudflare Worker\n(Durable Objects + D1 + Cron)"]
    AD["Admin Panel\n(/admin)"] <--> W
    W <-->|WebSocket\nNotifikasi & Perintah Pull| AG["Agent Connector\n(Windows Tray App)"]
    AG -->|HTTP Upload per Endpoint| W
    AG <-->|localhost:5774| DP["WebService Dapodik Lokal"]
```

---

## Panduan Instalasi untuk Pengguna (Windows)

1. Unduh installer terbaru **`AgentConnector-Setup-<versi>.exe`** dari halaman [**Releases**](../../releases/latest).
2. Klik dua kali installer tersebut — instalasi berjalan otomatis per-user (tanpa perlu hak Administrator) ke `%LOCALAPPDATA%\Programs\AgentConnector` dan membuat shortcut di Desktop & Start Menu.
3. Saat jendela **Agent Connector** terbuka pertama kali:
   - Masukkan **License Token** atau **Enroll Code** yang diberikan oleh Administrator.
   - *(Opsional)* Masukkan **Token WebService Dapodik** — bisa juga diisi atau diubah kapan saja di halaman utama.
4. Klik **Aktivasi & Jalankan**. Status akan berubah menjadi **Online**.
5. Tutup jendela (`X`) — aplikasi tetap aktif di **System Tray** dan otomatis berjalan kembali saat PC dinyalakan.

> **Tips System Tray:** Klik kanan ikon **Agent Connector** di pojok kanan bawah taskbar untuk melihat status koneksi, membuka jendela (`Open`), menjalankan/menghentikan agent (`Start` / `Stop`), atau keluar (`Exit`).

---

## Panduan Deploy Server (Administrator)

Prasyarat: **Node.js 18+**, akun **Cloudflare**, dan **Wrangler CLI**.

### 1. Clone & Install Dependency
```bash
git clone https://github.com/arv-fazriansyah/agent-connector.git
cd agent-connector
npm install
```

### 2. Login Cloudflare & Buat Database D1
```bash
npx wrangler login
npx wrangler d1 create agent-connector-dapodik
```
Salin `database_id` yang muncul ke `wrangler.toml` pada blok `[[d1_databases]]`, lalu jalankan migrasi skema:
```bash
npx wrangler d1 execute agent-connector-dapodik --remote --file=migrations/0001_dapodik.sql --yes
```

### 3. Set Secrets di Cloudflare Worker
```bash
npx wrangler secret put WEBHOOK_TOKEN        # Token untuk API eksternal (/send, /api/dapodik/*)
npx wrangler secret put AGENT_SECRET         # Secret penandatangan lisensi HMAC client
npx wrangler secret put ENROLL_CODE          # Kode enroll cepat untuk aktivasi agent
npx wrangler secret put ADMIN_SESSION_SECRET # Secret cookie sesi Admin Panel
npx wrangler secret put ADMIN_PASSWORD_HASH  # Hash PBKDF2 password Admin Panel
```

### 4. Deploy Worker
```bash
npx wrangler deploy
```
Buka **`https://<worker-anda>.workers.dev/admin`** di browser untuk mulai membuat lisensi client, mengatur jadwal tarik Dapodik, dan memantau status koneksi.

---

## API Integrasi (Notifikasi & Dapodik)

Semua endpoint integrasi menggunakan header `Authorization: Bearer <WEBHOOK_TOKEN>`.

### Kirim Notifikasi Desktop
```bash
curl -X POST "https://<worker-anda>.workers.dev/send" \
  -H "Authorization: Bearer <WEBHOOK_TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{
    "client_id": "sdn-01-nusantara",
    "title": "Informasi",
    "message": "Sinkronisasi data berhasil."
  }'
```

### Ambil Data Dapodik (Untuk Absensi, Rapor, dll.)
```bash
# Ambil SEMUA data 1 sekolah sekaligus berdasarkan NPSN (sekolah + siswa + rombel + PTK + pengguna)
curl -H "Authorization: Bearer <WEBHOOK_TOKEN>" \
  "https://<worker-anda>.workers.dev/api/dapodik/sekolah?npsn=20212345"

# Daftar seluruh sekolah
curl -H "Authorization: Bearer <WEBHOOK_TOKEN>" \
  "https://<worker-anda>.workers.dev/api/dapodik/sekolah"

# Filter peserta didik berdasarkan NPSN / client_id / NISN / nama
curl -H "Authorization: Bearer <WEBHOOK_TOKEN>" \
  "https://<worker-anda>.workers.dev/api/dapodik/peserta-didik?npsn=20212345&q=budi&limit=50"

# Endpoint lain yang tersedia (semua mendukung filter ?npsn=... dan ?client_id=...):
# GET /api/dapodik/rombel?npsn=20212345
# GET /api/dapodik/ptk?npsn=20212345
# GET /api/dapodik/pengguna?npsn=20212345
# GET /api/dapodik/logs?npsn=20212345
# GET /api/dapodik/summary
```
Tambahkan query `?include_raw=1` jika membutuhkan seluruh field JSON asli dari WebService Dapodik.

---

## Build Lokal dari Source (Opsional)

Prasyarat: **Rust stable** (`cargo`), **Inno Setup 6** (untuk membuat installer `.exe`).

```powershell
# Jalankan unit test Worker & Rust
npm run test:unit
cd agent
cargo test

# Build release binary Windows (static CRT)
$env:RUSTFLAGS = "-C target-feature=+crt-static"
cargo build --release

# Kompilasi installer Windows
cd ..
& "$env:LOCALAPPDATA\Programs\Inno Setup 6\ISCC.exe" /DMyAppVersion=1.0.0 installer\agent-connector.iss
```

Hasil installer tersimpan di `dist/AgentConnector-Setup-1.0.0.exe`.
Rilis otomatis juga tersedia melalui **GitHub Actions** setiap kali push tag berformat `v*.*.*`.
