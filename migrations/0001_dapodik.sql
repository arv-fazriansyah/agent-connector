-- Skema relasional Dapodik di Cloudflare D1 (agent-connector-dapodik)
-- Setiap tabel menyimpan kolom terindeks untuk integrasi (absensi, rapor, dll.)
-- serta kolom raw_json agar seluruh field asli Dapodik tetap terjaga.

CREATE TABLE IF NOT EXISTS dapodik_sekolah (
  client_id TEXT PRIMARY KEY,
  sekolah_id TEXT NOT NULL DEFAULT '',
  npsn TEXT NOT NULL DEFAULT '',
  nama TEXT NOT NULL DEFAULT '',
  bentuk_pendidikan TEXT NOT NULL DEFAULT '',
  status_sekolah TEXT NOT NULL DEFAULT '',
  alamat TEXT NOT NULL DEFAULT '',
  kecamatan TEXT NOT NULL DEFAULT '',
  kabupaten TEXT NOT NULL DEFAULT '',
  provinsi TEXT NOT NULL DEFAULT '',
  raw_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sekolah_npsn ON dapodik_sekolah(npsn);

CREATE TABLE IF NOT EXISTS dapodik_peserta_didik (
  client_id TEXT NOT NULL,
  peserta_didik_id TEXT NOT NULL,
  registrasi_id TEXT NOT NULL DEFAULT '',
  nisn TEXT NOT NULL DEFAULT '',
  nipd TEXT NOT NULL DEFAULT '',
  nama TEXT NOT NULL DEFAULT '',
  jenis_kelamin TEXT NOT NULL DEFAULT '',
  tempat_lahir TEXT NOT NULL DEFAULT '',
  tanggal_lahir TEXT NOT NULL DEFAULT '',
  agama TEXT NOT NULL DEFAULT '',
  rombongan_belajar_id TEXT NOT NULL DEFAULT '',
  nama_rombel TEXT NOT NULL DEFAULT '',
  tingkat_pendidikan TEXT NOT NULL DEFAULT '',
  semester_id TEXT NOT NULL DEFAULT '',
  raw_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (client_id, peserta_didik_id)
);
CREATE INDEX IF NOT EXISTS idx_pd_nisn ON dapodik_peserta_didik(nisn);
CREATE INDEX IF NOT EXISTS idx_pd_rombel ON dapodik_peserta_didik(client_id, rombongan_belajar_id);
CREATE INDEX IF NOT EXISTS idx_pd_nama ON dapodik_peserta_didik(client_id, nama);

CREATE TABLE IF NOT EXISTS dapodik_rombel (
  client_id TEXT NOT NULL,
  rombongan_belajar_id TEXT NOT NULL,
  nama TEXT NOT NULL DEFAULT '',
  tingkat_pendidikan_id TEXT NOT NULL DEFAULT '',
  semester_id TEXT NOT NULL DEFAULT '',
  ptk_id TEXT NOT NULL DEFAULT '',
  ptk_nama TEXT NOT NULL DEFAULT '',
  kurikulum TEXT NOT NULL DEFAULT '',
  jumlah_anggota INTEGER NOT NULL DEFAULT 0,
  raw_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (client_id, rombongan_belajar_id)
);
CREATE INDEX IF NOT EXISTS idx_rombel_client ON dapodik_rombel(client_id, nama);

CREATE TABLE IF NOT EXISTS dapodik_ptk (
  client_id TEXT NOT NULL,
  ptk_id TEXT NOT NULL,
  nuptk TEXT NOT NULL DEFAULT '',
  nip TEXT NOT NULL DEFAULT '',
  nama TEXT NOT NULL DEFAULT '',
  jenis_kelamin TEXT NOT NULL DEFAULT '',
  tempat_lahir TEXT NOT NULL DEFAULT '',
  tanggal_lahir TEXT NOT NULL DEFAULT '',
  jenis_ptk TEXT NOT NULL DEFAULT '',
  status_kepegawaian TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  raw_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (client_id, ptk_id)
);
CREATE INDEX IF NOT EXISTS idx_ptk_nuptk ON dapodik_ptk(nuptk);
CREATE INDEX IF NOT EXISTS idx_ptk_nip ON dapodik_ptk(nip);
CREATE INDEX IF NOT EXISTS idx_ptk_nama ON dapodik_ptk(client_id, nama);

CREATE TABLE IF NOT EXISTS dapodik_pengguna (
  client_id TEXT NOT NULL,
  pengguna_id TEXT NOT NULL,
  username TEXT NOT NULL DEFAULT '',
  nama TEXT NOT NULL DEFAULT '',
  peran TEXT NOT NULL DEFAULT '',
  ptk_id TEXT NOT NULL DEFAULT '',
  peserta_didik_id TEXT NOT NULL DEFAULT '',
  raw_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (client_id, pengguna_id)
);
CREATE INDEX IF NOT EXISTS idx_pengguna_username ON dapodik_pengguna(client_id, username);

CREATE TABLE IF NOT EXISTS dapodik_sync_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  client_id TEXT NOT NULL,
  trigger_source TEXT NOT NULL DEFAULT 'manual',
  status TEXT NOT NULL DEFAULT 'ok',
  counts_json TEXT NOT NULL DEFAULT '{}',
  errors_json TEXT NOT NULL DEFAULT '[]',
  synced_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sync_logs_client_time ON dapodik_sync_logs(client_id, synced_at DESC);

CREATE TABLE IF NOT EXISTS dapodik_schedule (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  enabled INTEGER NOT NULL DEFAULT 0,
  hours_wib TEXT NOT NULL DEFAULT '07:00,14:00',
  last_run_slot TEXT NOT NULL DEFAULT '',
  updated_at INTEGER NOT NULL DEFAULT 0
);
INSERT OR IGNORE INTO dapodik_schedule (id, enabled, hours_wib, last_run_slot, updated_at)
VALUES (1, 0, '07:00,14:00', '', 0);
