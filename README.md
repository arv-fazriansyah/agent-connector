# agent-connector

Jembatan notifikasi Windows berbasis **Cloudflare Worker + Durable Object (DO)** dan **agent Rust**. Agent membuka koneksi **WebSocket keluar** ke Worker (tanpa port publik/tunnel), lalu menampilkan toast Windows saat ada notifikasi.

## Arsitektur
- `src/index.js` (Cloudflare Worker + DO `ClientSession`): routing, auth, antrian pesan, penyimpanan snapshot Dapodik.
- `agent/` (Rust, binary `agent-connector.exe`): koneksi WS ke Worker, tampilkan toast Windows, sync data Dapodik lokal saat connect/reconnect.
- 1 `client_id` = 1 Durable Object (`env.CLIENTS.getByName(client_id)`).
- State DO disimpan di SQLite DO (`new_sqlite_classes`), diakses via `this.state.storage.sql`.
- Tanpa KV, tanpa tunnel inbound.

## Alur notifikasi
1. Backend kirim `POST /send` (Bearer `WEBHOOK_TOKEN`).
2. Worker validasi payload lalu forward ke DO client.
3. DO kirim JSON ke koneksi WS aktif agent.
4. Agent tampilkan Windows toast.

Payload WS ke agent:
```json
{"title":"Notifikasi","message":"...","app_id":""}
```

Jika client offline: DO menyimpan **maks 1 pesan pending per client** (overwrite), TTL 24 jam (`src/pending.js`). Saat agent connect, pending dikirim lalu dihapus. Respons:
- online: `{"ok":true,"delivered":N}`
- offline (diantrekan): `{"ok":true,"delivered":0,"queued":1}`

## Alur Dapodik (tanpa polling)
- Agent membaca Web Service Lokal Dapodik via HTTP (`dapodik_base_url` + `dapodik_token`).
- Endpoint yang diambil saat WS connect/reconnect: `getSekolah`, `getPesertaDidik`, `getRombonganBelajar`, `getPTK`, `getPengguna`.
- Agent kirim ke Worker lewat WS yang sama: `{"type":"dapodik_sync","data":{...}}`.
- DO simpan snapshot terakhir per client (SQLite tabel `dapodik_snapshot`).
- Ambil snapshot: `GET /dapodik/latest?client_id=...` (Bearer `WEBHOOK_TOKEN`).

## Endpoint Worker
- `GET /health` (publik).
- `GET /agent/latest` (publik; info versi terbaru installer `{ available, version, url, sha256 }` dari env `AGENT_LATEST_VERSION`, `AGENT_LATEST_URL`, `AGENT_LATEST_SHA256`).
- `GET /admin` (GUI admin web; auth dilakukan di browser via token admin).
- `GET /ws` (upgrade WebSocket, header `Authorization: Bearer <client_token>`).
- `POST /send` (Bearer `WEBHOOK_TOKEN`) body `{"client_id","title?","message","app_id?"}`.
- `GET /status?client_id=...` (Bearer `WEBHOOK_TOKEN`).
- `GET /dapodik/latest?client_id=...` (Bearer `WEBHOOK_TOKEN`).
- `POST /admin/token` (Bearer `WEBHOOK_TOKEN`) body `{"client_id"}` -> mint token client.
- `POST /admin/client/revoke` (Bearer `WEBHOOK_TOKEN`) body `{"client_id","revoke":true|false,"clear"?:boolean}`.
- `POST /enroll` body `{"client_id","enroll_code"}` -> mint token client (butuh secret `ENROLL_CODE`).

Admin API (cookie sesi login admin atau Bearer `WEBHOOK_TOKEN`):
- `POST /admin/login` body `{"password"}` -> set cookie sesi `HttpOnly; SameSite=Strict`.
- `POST /admin/logout` -> hapus cookie sesi.
- `GET /admin/api/me` -> cek sesi login aktif.
- `POST /admin/api/send` -> kirim notifikasi dari GUI admin (body sama dengan `/send`). Jika `client_id` kosong/tidak dikirim -> broadcast ke semua client registry (revoked dilewati, offline diantrekan); respons berisi ringkasan `total`, `delivered`, `queued`, `skipped_revoked`, `failed`, `results`.
- `GET /admin/api/clients` -> list registry + status online/revoked.
- `POST /admin/api/clients` body `{"client_id"}` -> buat/mint token.
- `GET /admin/api/clients/:id` -> detail + status + info snapshot Dapodik.
- `POST /admin/api/clients/:id/revoke` body `{"revoke":true|false,"clear"?:boolean}`.
- `POST /admin/api/clients/:id/clear` -> hapus pending+snapshot DO.
- `DELETE /admin/api/clients/:id?clear=1` -> hapus dari registry (opsional clear data DO).

Catatan: `/send`, `/status`, `/dapodik/latest`, dan `/admin/api/*` memerlukan auth (Bearer `WEBHOOK_TOKEN`, khusus `/admin/api/*` juga menerima cookie sesi login); `/ws` tanpa header Upgrade mengembalikan 426.

## Admin GUI
- Buka `https://<worker>/admin` -> tampil halaman login (password saja).
- Setelah login: dashboard dengan sidebar (Dashboard, Clients, Kirim Pesan) + tombol logout.
- Sesi disimpan di cookie `agent_connector_session` (HMAC, HttpOnly, SameSite=Strict, 8 jam). `WEBHOOK_TOKEN` tidak pernah diketik di browser.
- Fitur: statistik client, list client, buat token/lisensi, detail, kirim pesan (Client ID kosong = broadcast ke semua client), revoke/unrevoke, clear data, hapus dari registry.
- Registry client terpusat disimpan di DO singleton `__registry__` (binding DO yang sama). Client dicatat saat mint token admin, enroll, atau koneksi WS berhasil.

## Auth / token
- `WEBHOOK_TOKEN`: secret Worker untuk endpoint backend/admin (Bearer). Jangan diekspos ke browser.
- `AGENT_SECRET`: secret Worker untuk tanda tangan token client (HMAC-SHA256, format `<client_id>.<base64url(signature)>`).
- `ENROLL_CODE`: secret Worker untuk endpoint `/enroll`.
- `ADMIN_PASSWORD_HASH`, `ADMIN_SESSION_SECRET`: password admin (hash) + secret penanda tangan cookie sesi. Hash password:
  ```powershell
  node scripts/hash-password.mjs "<password>"
  ```
  Simpan hasilnya sebagai `ADMIN_PASSWORD_HASH` di `.dev.vars` (lokal) atau `wrangler secret put ADMIN_PASSWORD_HASH` (produksi).
- Generate token manual:
  ```powershell
  cd C:\Users\Fazriansyah\Project-AI\agent-connector
  node scripts/make-token.mjs <client_id>
  ```

Jangan commit/print secret. `.dev.vars` hanya lokal (gitignored). Token client bersifat stateless; revoke dilakukan dengan flag `revoked` di DO client (WS connect ditolak 403). Catatan: token client bersifat stateless; "revoke" dilakukan dengan flag revoked di DO client (koneksi WS ditolak 403).

## Konfigurasi agent (`client.json`)
Lokasi dibaca: folder exe → parent exe → `%LOCALAPPDATA%\AgentConnector\client.json` (fallback baca lama `%TEMP%\agent-connector\client.json`) → `CARGO_MANIFEST_DIR/../client.json`. Env override tersedia.

```json
{
  "worker_url": "https://agent-connector.arvib-fazriansyah.workers.dev",
  "client_token": "<TOKEN>",
  "app_id": "",
  "dapodik_base_url": "http://localhost:5774/WebService",
  "dapodik_token": "<TOKEN_DAPODIK>"
}
```

Env: `AGENT_CONNECTOR_WORKER_URL`, `AGENT_CONNECTOR_CLIENT_TOKEN`, `AGENT_CONNECTOR_APP_ID`, `DAPODIK_BASE_URL`, `DAPODIK_TOKEN`, `AGENT_CONNECTOR_ENROLL_CODE`, `AGENT_CONNECTOR_LICENSE`.

`app_id` adalah Windows AppUserModelID untuk icon toast. Jika kosong, agent otomatis mendeteksi default browser Windows user (Chrome, Edge, Brave, Firefox, Opera, Vivaldi; fallback `MSEdge`).

`dapodik_base_url` terisi otomatis default `http://localhost:5774/WebService` bila tidak di-set via `client.json`/env; yang perlu diisi hanya `dapodik_token` (token aplikasi yang dibuat Dapodik). Sesuaikan port bila instalasi Dapodik memakai port lain.

## Menjalankan agent
```powershell
# Mode interaktif: tampilkan MENU di terminal (double-click juga bisa)
.\agent-connector.exe

# Mode daemon/headless: tanpa menu, auto-connect, window tersembunyi (untuk background/autostart)
.\agent-connector.exe --daemon

# Daftar autostart user (agent jalan otomatis saat login, headless) -- lalu keluar
.\agent-connector.exe --autostart
# Hapus autostart -- lalu keluar
.\agent-connector.exe --remove-autostart

# aktivasi via argumen (token per-PC atau kode enroll)
.\agent-connector.exe --license "<TOKEN_ATAU_KODE_ENROLL>"

# enroll eksplisit
.\agent-connector.exe --enroll "<KODE_ENROLL>"

# set token Dapodik (bisa digabung argumen lain; persist ke client.json)
.\agent-connector.exe --dapodik-token "<DAPODIK_TOKEN>"
```

### Menu interaktif (tanpa `--daemon`)
Menu berperan sebagai **pengendali worker background**: ia tidak menjalankan WebSocket
sendiri. `[1]` mem-`spawn` worker `--daemon` terpisah (proses **detached**, tanpa window)
sehingga **menutup jendela menu tidak menghentikan agent**; `[2]` menghentikannya.
PID worker disimpan di `%LOCALAPPDATA%\AgentConnector\agent.pid`.
```
=== Agent Connector ===
Status   : aktif (PID 1234) | Dapodik token: diset
 [1] Start   – nyalakan background + daftarkan autostart
 [2] Stop    – hentikan background + hapus autostart
 [3] Dapodik – set token Dapodik (persist, aktif saat sambungan berikutnya)
 [4] Exit    – tutup menu (background tetap jalan bila [1] sudah ditekan)
```
`[1]` start worker sekaligus daftarkan autostart (persist tiap login). `[2]` stop worker
sekaligus hapus autostart (simetris: off = benar-benar tak auto-run lagi). Karena worker
jalan sebagai proses `DETACHED` terpisah, menutup/keluar dari menu tidak mematikannya;
hentikan lewat `[2]` atau `--remove-autostart` + matikan prosesnya. Auto-reconnect tetap
aktif sepanjang worker hidup.

Perilaku aktivasi:
- Jika config sudah ada: argumen `--license/--enroll` tidak menimpa; agent langsung jalan.
- Jika config belum ada: token/kode dipakai untuk aktivasi, config disimpan ke `client.json` di `%LOCALAPPDATA%\AgentConnector\client.json`.
- Agent reconnect otomatis saat koneksi putus.

Menyetel `dapodik_token` (untuk sync Dapodik) bisa lewat salah satu, prioritas tertinggi ke terendah:
1. Argumen `--dapodik-token "<TOKEN>"` / `--dapodik-token=<TOKEN>` / `--token-dapodik`.
2. Env `DAPODIK_TOKEN`.
3. File `dapodik_token.txt` (isi token, boleh di folder exe atau `%LOCALAPPDATA%\AgentConnector\`).
4. Saat aktivasi interaktif (double-click, config belum ada): agent bertanya `Token Dapodik (opsional, Enter untuk lewati)`.

Nilai dari sumber 1–3 langsung ditambahkan ke `client.json` saat agent start, jadi dipakai di run berikutnya. `dapodik_base_url` tetap default otomatis; bila port Dapodik berbeda, sesuaikan via `client.json`/env `DAPODIK_BASE_URL`.

### Background / autostart (tanpa script bantu)
- `--daemon`: agent jalan headless (tanpa menu, auto-connect, window tersembunyi via WinAPI). Cocok untuk dijalankan di background.
- `--autostart`: mendaftarkan `"<path-exe>" --daemon` ke registry `HKCU\Software\Microsoft\Windows\CurrentVersion\Run` sehingga agent **otomatis** berjalan (headless) setiap user login. Tidak membuat file script/shortcut.
- `--remove-autostart`: hapus entri autostart tersebut.
- Menu `[1]`/`[2]` juga mengelola worker background: `[1]` menjalankan `"<path-exe>" --daemon`
  sebagai proses **detached** (PID di `%LOCALAPPDATA%\AgentConnector\agent.pid`) sekaligus mendaftarkan
  autostart; `[2]` menghentikan worker tersebut (kill via PID) dan menghapus autostart.
  Dengan ini agent tetap jalan walau jendela menu ditutup.

Mengapa bukan service Windows: service jalan di Session 0 (terisolasi dari desktop) sehingga tidak bisa menampilkan toast di desktop user. Autostart per-user (registry `Run`) justru cara yang benar untuk agent notifikasi desktop — ia jalan di session user saat login.

## Build & test
Worker (Node):
```powershell
cd C:\Users\Fazriansyah\Project-AI\agent-connector
node --test tests/pending.test.mjs tests/protocol.test.mjs
node --test tests/integration.test.mjs
```

Agent (Rust):
```powershell
cd C:\Users\Fazriansyah\Project-AI\agent-connector\agent
$env:PATH="$env:USERPROFILE\.cargo\bin;$env:PATH"
cargo test
$env:RUSTFLAGS="-C target-feature=+crt-static"; cargo build --release
```
Binary release: `agent/target/release/agent-connector.exe` (copy ke `dist/` bila perlu).

Installer Windows (Inno Setup):
```powershell
ISCC.exe /DMyAppVersion=0.1.0 installer\agent-connector.iss
```
Output installer: `dist/AgentConnector-Setup-0.1.0.exe` (install per-user ke `%LOCALAPPDATA%\Programs\AgentConnector`, autostart, `AppMutex`, dan uninstaller resmi).

### Silent Auto-Update
Saat merilis versi baru (mis. `0.2.0`):
1. Naikkan `version` di `agent/Cargo.toml` dan `agent/assets/icon.rc`.
2. Build `agent-connector.exe` lalu buat installer `AgentConnector-Setup-0.2.0.exe`.
3. Hitung SHA-256: `(Get-FileHash dist\AgentConnector-Setup-0.2.0.exe -Algorithm SHA256).Hash.ToLower()`.
4. Upload installer ke GitHub Releases (`v0.2.0`).
5. Set variabel Worker (`AGENT_LATEST_VERSION`, `AGENT_LATEST_URL`, `AGENT_LATEST_SHA256`) lalu deploy. Agent `--daemon` akan cek otomatis (30 detik setelah start + tiap 6 jam), verifikasi SHA-256, dan upgrade silent tanpa menghapus `client.json`.

## Deploy / secrets (manual, perlu persetujuan)
```powershell
cd C:\Users\Fazriansyah\Project-AI\agent-connector
wrangler secret put WEBHOOK_TOKEN
wrangler secret put AGENT_SECRET
wrangler secret put ENROLL_CODE
wrangler deploy
```

Jangan push/deploy tanpa persetujuan eksplisit. Sebelum push, buat backup lokal di luar repo.

## Catatan penting
- `dist/`, `.dev.vars`, `agent/client.json`, log, dan `secrets.json` di-ignore (`.gitignore`).
- Dapodik lokal adalah HTTP lokal (bukan WebSocket). Asumsi auth saat ini: `Authorization: Bearer <dapodik_token>`; sesuaikan bila instalasi Dapodik berbeda.
- Integrasi Dapodik mengirim snapshot saat connect/reconnect saja (tanpa polling). Perubahan di tengah sesi butuh reconnect/trigger baru.
- Worker produksi: `https://agent-connector.arvib-fazriansyah.workers.dev`.
