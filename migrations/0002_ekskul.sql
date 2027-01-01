-- Tabel terpisah untuk Ekstrakurikuler (jenis_rombel = 51 dari getRombonganBelajar)
CREATE TABLE IF NOT EXISTS dapodik_ekskul (
  client_id TEXT NOT NULL,
  rombongan_belajar_id TEXT NOT NULL,
  nama TEXT NOT NULL DEFAULT '',
  semester_id TEXT NOT NULL DEFAULT '',
  ptk_id TEXT NOT NULL DEFAULT '',
  ptk_nama TEXT NOT NULL DEFAULT '',
  jumlah_anggota INTEGER NOT NULL DEFAULT 0,
  raw_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (client_id, rombongan_belajar_id)
);
CREATE INDEX IF NOT EXISTS idx_ekskul_client ON dapodik_ekskul(client_id, nama);
