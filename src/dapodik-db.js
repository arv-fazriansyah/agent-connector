// Helper penyimpanan, query, log, dan jadwal Dapodik di Cloudflare D1.

export const VALID_ENDPOINTS = new Set([
  'getSekolah',
  'getPesertaDidik',
  'getRombonganBelajar',
  'getGtk',
  'getPTK',
  'getPengguna',
]);

const LOG_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
const BATCH_CHUNK_SIZE = 250;

function s(val) {
  if (val === null || val === undefined) return '';
  return String(val).trim();
}

function pick(obj, ...keys) {
  if (!obj || typeof obj !== 'object') return '';
  for (const k of keys) {
    if (obj[k] !== undefined && obj[k] !== null && String(obj[k]).trim() !== '') {
      return String(obj[k]).trim();
    }
  }
  return '';
}

/**
 * Ekstrak array baris dari berbagai bentuk respons WebService Dapodik:
 * `{ rows: [...] }`, `{ rows: {...} }`, `[...]`, atau `{...}`.
 */
export function extractRows(payload) {
  if (!payload) return [];
  if (Array.isArray(payload)) {
    return payload.filter((r) => r && typeof r === 'object');
  }
  if (typeof payload === 'object') {
    if (Array.isArray(payload.rows)) {
      return payload.rows.filter((r) => r && typeof r === 'object');
    }
    if (payload.rows && typeof payload.rows === 'object') {
      return [payload.rows];
    }
    if (Array.isArray(payload.data)) {
      return payload.data.filter((r) => r && typeof r === 'object');
    }
    // Single object (mis. getSekolah langsung berupa objek sekolah)
    if (payload.sekolah_id || payload.npsn || payload.nama) {
      return [payload];
    }
  }
  return [];
}

/**
 * Normalisasi daftar jam WIB (mis. "07:00, 14:00") -> array unik terurut ["07:00", "14:00"].
 */
export function parseWibHours(raw) {
  const txt = typeof raw === 'string' ? raw : '';
  const set = new Set();
  for (const part of txt.split(/[,\s;]+/)) {
    const m = part.trim().match(/^(\d{1,2})(?::(\d{2}))?$/);
    if (!m) continue;
    const h = parseInt(m[1], 10);
    if (h >= 0 && h <= 23) {
      set.add(String(h).padStart(2, '0') + ':00');
    }
  }
  return Array.from(set).sort();
}

/**
 * Hitung slot jam WIB (UTC+7) saat ini: `{ hhmm: "07:00", dateSlot: "2026-12-31 07:00" }`.
 */
export function currentWibSlot(nowMs = Date.now()) {
  const wib = new Date(nowMs + 7 * 60 * 60 * 1000);
  const yyyy = wib.getUTCFullYear();
  const mm = String(wib.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(wib.getUTCDate()).padStart(2, '0');
  const hh = String(wib.getUTCHours()).padStart(2, '0');
  const hhmm = `${hh}:00`;
  return { hhmm, dateSlot: `${yyyy}-${mm}-${dd} ${hhmm}` };
}

async function runChunkedBatch(db, statements) {
  for (let i = 0; i < statements.length; i += BATCH_CHUNK_SIZE) {
    const slice = statements.slice(i, i + BATCH_CHUNK_SIZE);
    if (slice.length > 0) {
      await db.batch(slice);
    }
  }
}

/**
 * True bila baris rombel adalah Ekstrakurikuler (jenis_rombel = 51 / "Ekstrakurikuler").
 */
export function isEkskulRombel(row) {
  if (!row || typeof row !== 'object') return false;
  const jenis = s(row.jenis_rombel);
  const jenisStr = s(row.jenis_rombel_str).toLowerCase();
  return jenis === '51' || jenisStr.includes('ekstra');
}

/**
 * Helper Row-Level Diff: bandingkan baris baru vs `existingMap (pk -> raw_json)` di D1.
 * Hanya menghasilkan statement INSERT OR REPLACE untuk baris baru/berubah, dan DELETE
 * untuk pk yang hilang -> ubah 1 siswa dari 1.000 siswa = 1 D1 write (bukan 2.000!).
 */
export function diffRowsByRawJson(existingMap, incomingItems) {
  const toUpsert = [];
  const seen = new Set();
  for (const item of incomingItems) {
    seen.add(item.pk);
    if (existingMap.get(item.pk) !== item.raw) {
      toUpsert.push(item);
    }
  }
  const toDelete = [];
  for (const oldPk of existingMap.keys()) {
    if (!seen.has(oldPk)) {
      toDelete.push(oldPk);
    }
  }
  return { toUpsert, toDelete };
}

async function loadExistingRawMap(db, table, pkCol, clientId) {
  const res = await db
    .prepare(`SELECT ${pkCol} AS pk, raw_json FROM ${table} WHERE client_id = ?`)
    .bind(clientId)
    .all();
  const map = new Map();
  for (const row of (res?.results || [])) {
    map.set(String(row.pk), String(row.raw_json || ''));
  }
  return map;
}

/**
 * Simpan 1 endpoint Dapodik ke tabel relasional D1 dengan Row-Level Diff
 * (hemat hingga 2000x D1 row writes saat hanya sebagian kecil baris berubah).
 */
export async function saveEndpointToD1(db, clientId, endpoint, payload, now = Date.now()) {
  if (!VALID_ENDPOINTS.has(endpoint)) {
    throw new Error(`endpoint tidak dikenal: ${endpoint}`);
  }
  const rows = extractRows(payload);

  if (endpoint === 'getSekolah') {
    const first = rows[0];
    const existing = await db
      .prepare('SELECT raw_json FROM dapodik_sekolah WHERE client_id = ? LIMIT 1')
      .bind(clientId)
      .first();
    if (!first) {
      if (existing) {
        await db.prepare('DELETE FROM dapodik_sekolah WHERE client_id = ?').bind(clientId).run();
        return { count: 0, written: 1 };
      }
      return { count: 0, written: 0 };
    }
    const rawStr = JSON.stringify(first);
    if (existing && existing.raw_json === rawStr) {
      return { count: 1, written: 0 };
    }
    await db
      .prepare(
        `INSERT OR REPLACE INTO dapodik_sekolah (
          client_id, sekolah_id, npsn, nama, bentuk_pendidikan, status_sekolah,
          alamat, kecamatan, kabupaten, provinsi, raw_json, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        clientId,
        pick(first, 'sekolah_id'),
        pick(first, 'npsn'),
        pick(first, 'nama'),
        pick(first, 'bentuk_pendidikan_id_str', 'bentuk_pendidikan'),
        pick(first, 'status_sekolah_str', 'status_sekolah'),
        pick(first, 'alamat_jalan', 'alamat'),
        pick(first, 'kecamatan'),
        pick(first, 'kabupaten_kota', 'kabupaten'),
        pick(first, 'provinsi'),
        rawStr,
        now,
      )
      .run();
    return { count: 1, written: 1 };
  }

  if (endpoint === 'getPesertaDidik') {
    const existingMap = await loadExistingRawMap(db, 'dapodik_peserta_didik', 'peserta_didik_id', clientId);
    let idx = 0;
    const incoming = rows.map((r) => {
      idx += 1;
      return { pk: pick(r, 'peserta_didik_id', 'registrasi_id', 'nisn') || `row-${idx}`, row: r, raw: JSON.stringify(r) };
    });
    const { toUpsert, toDelete } = diffRowsByRawJson(existingMap, incoming);
    const stmts = [];
    for (const delPk of toDelete) {
      stmts.push(db.prepare('DELETE FROM dapodik_peserta_didik WHERE client_id = ? AND peserta_didik_id = ?').bind(clientId, delPk));
    }
    const insertSql = `INSERT OR REPLACE INTO dapodik_peserta_didik (
      client_id, peserta_didik_id, registrasi_id, nisn, nipd, nama,
      jenis_kelamin, tempat_lahir, tanggal_lahir, agama,
      rombongan_belajar_id, nama_rombel, tingkat_pendidikan, semester_id,
      raw_json, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
    for (const { pk, row: r, raw } of toUpsert) {
      stmts.push(
        db
          .prepare(insertSql)
          .bind(
            clientId,
            pk,
            pick(r, 'registrasi_id'),
            pick(r, 'nisn'),
            pick(r, 'nipd'),
            pick(r, 'nama'),
            pick(r, 'jenis_kelamin'),
            pick(r, 'tempat_lahir'),
            pick(r, 'tanggal_lahir'),
            pick(r, 'agama_id_str', 'agama'),
            pick(r, 'rombongan_belajar_id'),
            pick(r, 'nama_rombel'),
            pick(r, 'tingkat_pendidikan_id', 'tingkat_pendidikan_id_str', 'tingkat_pendidikan'),
            pick(r, 'semester_id'),
            raw,
            now,
          ),
      );
    }
    await runChunkedBatch(db, stmts);
    return { count: rows.length, written: stmts.length };
  }

  if (endpoint === 'getRombonganBelajar') {
    const regularRows = rows.filter((r) => !isEkskulRombel(r));
    const ekskulRows = rows.filter((r) => isEkskulRombel(r));

    const [existingRombel, existingEkskul] = await Promise.all([
      loadExistingRawMap(db, 'dapodik_rombel', 'rombongan_belajar_id', clientId),
      loadExistingRawMap(db, 'dapodik_ekskul', 'rombongan_belajar_id', clientId),
    ]);

    const stmts = [];

    // 1. Rombel reguler -> dapodik_rombel
    let idx = 0;
    const incomingReg = regularRows.map((r) => {
      idx += 1;
      return { pk: pick(r, 'rombongan_belajar_id') || `row-${idx}`, row: r, raw: JSON.stringify(r) };
    });
    const diffReg = diffRowsByRawJson(existingRombel, incomingReg);
    for (const delPk of diffReg.toDelete) {
      stmts.push(db.prepare('DELETE FROM dapodik_rombel WHERE client_id = ? AND rombongan_belajar_id = ?').bind(clientId, delPk));
    }
    const insertRombelSql = `INSERT OR REPLACE INTO dapodik_rombel (
      client_id, rombongan_belajar_id, nama, tingkat_pendidikan_id, semester_id,
      ptk_id, ptk_nama, kurikulum, jumlah_anggota, raw_json, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
    for (const { pk, row: r, raw } of diffReg.toUpsert) {
      const anggota = Array.isArray(r.anggota_rombel)
        ? r.anggota_rombel.length
        : Number(r.jumlah_anggota || 0) || 0;
      stmts.push(
        db
          .prepare(insertRombelSql)
          .bind(
            clientId,
            pk,
            pick(r, 'nama'),
            pick(r, 'tingkat_pendidikan_id', 'tingkat_pendidikan_id_str'),
            pick(r, 'semester_id'),
            pick(r, 'ptk_id'),
            pick(r, 'ptk_id_str', 'ptk_nama'),
            pick(r, 'kurikulum_id_str', 'kurikulum'),
            anggota,
            raw,
            now,
          ),
      );
    }

    // 2. Ekstrakurikuler (jenis_rombel = 51) -> dapodik_ekskul
    let eIdx = 0;
    const incomingEks = ekskulRows.map((r) => {
      eIdx += 1;
      return { pk: pick(r, 'rombongan_belajar_id') || `ekskul-${eIdx}`, row: r, raw: JSON.stringify(r) };
    });
    const diffEks = diffRowsByRawJson(existingEkskul, incomingEks);
    for (const delPk of diffEks.toDelete) {
      stmts.push(db.prepare('DELETE FROM dapodik_ekskul WHERE client_id = ? AND rombongan_belajar_id = ?').bind(clientId, delPk));
    }
    const insertEkskulSql = `INSERT OR REPLACE INTO dapodik_ekskul (
      client_id, rombongan_belajar_id, nama, semester_id, ptk_id, ptk_nama,
      jumlah_anggota, raw_json, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`;
    for (const { pk, row: r, raw } of diffEks.toUpsert) {
      const anggota = Array.isArray(r.anggota_rombel)
        ? r.anggota_rombel.length
        : Number(r.jumlah_anggota || 0) || 0;
      stmts.push(
        db
          .prepare(insertEkskulSql)
          .bind(
            clientId,
            pk,
            pick(r, 'nama'),
            pick(r, 'semester_id'),
            pick(r, 'ptk_id'),
            pick(r, 'ptk_id_str', 'ptk_nama'),
            anggota,
            raw,
            now,
          ),
      );
    }

    await runChunkedBatch(db, stmts);
    return { count: regularRows.length, ekskul_count: ekskulRows.length, written: stmts.length };
  }

  if (endpoint === 'getGtk' || endpoint === 'getPTK') {
    const existingMap = await loadExistingRawMap(db, 'dapodik_ptk', 'ptk_id', clientId);
    let idx = 0;
    const incoming = rows.map((r) => {
      idx += 1;
      return { pk: pick(r, 'ptk_id', 'nuptk', 'nip') || `row-${idx}`, row: r, raw: JSON.stringify(r) };
    });
    const { toUpsert, toDelete } = diffRowsByRawJson(existingMap, incoming);
    const stmts = [];
    for (const delPk of toDelete) {
      stmts.push(db.prepare('DELETE FROM dapodik_ptk WHERE client_id = ? AND ptk_id = ?').bind(clientId, delPk));
    }
    const insertSql = `INSERT OR REPLACE INTO dapodik_ptk (
      client_id, ptk_id, nuptk, nip, nama, jenis_kelamin,
      tempat_lahir, tanggal_lahir, jenis_ptk, status_kepegawaian, email,
      raw_json, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
    for (const { pk, row: r, raw } of toUpsert) {
      stmts.push(
        db
          .prepare(insertSql)
          .bind(
            clientId,
            pk,
            pick(r, 'nuptk'),
            pick(r, 'nip'),
            pick(r, 'nama'),
            pick(r, 'jenis_kelamin'),
            pick(r, 'tempat_lahir'),
            pick(r, 'tanggal_lahir'),
            pick(r, 'jenis_ptk_id_str', 'jenis_ptk'),
            pick(r, 'status_kepegawaian_id_str', 'status_kepegawaian'),
            pick(r, 'email'),
            raw,
            now,
          ),
      );
    }
    await runChunkedBatch(db, stmts);
    return { count: rows.length, written: stmts.length };
  }

  if (endpoint === 'getPengguna') {
    const existingMap = await loadExistingRawMap(db, 'dapodik_pengguna', 'pengguna_id', clientId);
    let idx = 0;
    const incoming = rows.map((r) => {
      idx += 1;
      return { pk: pick(r, 'pengguna_id', 'username') || `row-${idx}`, row: r, raw: JSON.stringify(r) };
    });
    const { toUpsert, toDelete } = diffRowsByRawJson(existingMap, incoming);
    const stmts = [];
    for (const delPk of toDelete) {
      stmts.push(db.prepare('DELETE FROM dapodik_pengguna WHERE client_id = ? AND pengguna_id = ?').bind(clientId, delPk));
    }
    const insertSql = `INSERT OR REPLACE INTO dapodik_pengguna (
      client_id, pengguna_id, username, nama, peran, ptk_id, peserta_didik_id,
      raw_json, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`;
    for (const { pk, row: r, raw } of toUpsert) {
      stmts.push(
        db
          .prepare(insertSql)
          .bind(
            clientId,
            pk,
            pick(r, 'username'),
            pick(r, 'nama'),
            pick(r, 'peran_id_str', 'peran'),
            pick(r, 'ptk_id'),
            pick(r, 'peserta_didik_id'),
            raw,
            now,
          ),
      );
    }
    await runChunkedBatch(db, stmts);
    return { count: rows.length, written: stmts.length };
  }

  return { count: 0, written: 0 };
}

export async function recordSyncLog(db, clientId, { trigger = 'manual', status = 'ok', counts = {}, errors = [], syncedAt = Date.now() }) {
  const safeTrigger = ['manual', 'schedule', 'connect'].includes(trigger) ? trigger : 'manual';
  const safeStatus = ['ok', 'partial', 'error'].includes(status) ? status : 'ok';
  await db.batch([
    db
      .prepare(
        `INSERT INTO dapodik_sync_logs (client_id, trigger_source, status, counts_json, errors_json, synced_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        clientId,
        safeTrigger,
        safeStatus,
        JSON.stringify(counts || {}),
        JSON.stringify(Array.isArray(errors) ? errors.slice(0, 20) : []),
        syncedAt,
      ),
    db.prepare('DELETE FROM dapodik_sync_logs WHERE synced_at < ?').bind(syncedAt - LOG_RETENTION_MS),
  ]);
}

export async function getSchedule(db) {
  const row = await db
    .prepare('SELECT enabled, hours_wib, last_run_slot, updated_at FROM dapodik_schedule WHERE id = 1')
    .first();
  if (!row) {
    return { enabled: false, hours_wib: '07:00,14:00', hours: ['07:00', '14:00'], last_run_slot: '', updated_at: 0 };
  }
  const hours = parseWibHours(row.hours_wib);
  return {
    enabled: !!row.enabled,
    hours_wib: hours.join(','),
    hours,
    last_run_slot: s(row.last_run_slot),
    updated_at: Number(row.updated_at || 0),
  };
}

export async function saveSchedule(db, { enabled, hoursWib, now = Date.now() }) {
  const hours = parseWibHours(hoursWib);
  if (enabled && hours.length === 0) {
    throw new Error('Minimal isi 1 jam jadwal WIB yang valid (contoh: 07:00,14:00)');
  }
  const normalized = hours.length > 0 ? hours.join(',') : '07:00,14:00';
  await db
    .prepare(
      `INSERT INTO dapodik_schedule (id, enabled, hours_wib, last_run_slot, updated_at)
       VALUES (1, ?, ?, '', ?)
       ON CONFLICT(id) DO UPDATE SET enabled = excluded.enabled, hours_wib = excluded.hours_wib, updated_at = excluded.updated_at`,
    )
    .bind(enabled ? 1 : 0, normalized, now)
    .run();
  return getSchedule(db);
}

export async function markScheduleSlot(db, dateSlot, now = Date.now()) {
  await db
    .prepare('UPDATE dapodik_schedule SET last_run_slot = ?, updated_at = ? WHERE id = 1')
    .bind(dateSlot, now)
    .run();
}

export async function clearDapodikLogs(db) {
  await db.prepare('DELETE FROM dapodik_sync_logs').run();
}

export async function deleteClientFromD1(db, clientId) {
  await db.batch([
    db.prepare('DELETE FROM dapodik_sekolah WHERE client_id = ?').bind(clientId),
    db.prepare('DELETE FROM dapodik_peserta_didik WHERE client_id = ?').bind(clientId),
    db.prepare('DELETE FROM dapodik_rombel WHERE client_id = ?').bind(clientId),
    db.prepare('DELETE FROM dapodik_ekskul WHERE client_id = ?').bind(clientId),
    db.prepare('DELETE FROM dapodik_ptk WHERE client_id = ?').bind(clientId),
    db.prepare('DELETE FROM dapodik_pengguna WHERE client_id = ?').bind(clientId),
    db.prepare('DELETE FROM dapodik_sync_logs WHERE client_id = ?').bind(clientId),
  ]);
}

export async function getClientDapodikStatus(db, clientId) {
  const [sek, pd, rb, ptk, log] = await Promise.all([
    db.prepare('SELECT npsn, nama, updated_at FROM dapodik_sekolah WHERE client_id = ?').bind(clientId).first(),
    db.prepare('SELECT COUNT(*) AS n FROM dapodik_peserta_didik WHERE client_id = ?').bind(clientId).first(),
    db.prepare('SELECT COUNT(*) AS n FROM dapodik_rombel WHERE client_id = ?').bind(clientId).first(),
    db.prepare('SELECT COUNT(*) AS n FROM dapodik_ptk WHERE client_id = ?').bind(clientId).first(),
    db.prepare('SELECT status, synced_at FROM dapodik_sync_logs WHERE client_id = ? ORDER BY synced_at DESC LIMIT 1').bind(clientId).first(),
  ]);
  const counts = {
    sekolah: sek ? 1 : 0,
    peserta_didik: Number(pd?.n || 0),
    rombel: Number(rb?.n || 0),
    ptk: Number(ptk?.n || 0),
  };
  const hasData = counts.sekolah > 0 || counts.peserta_didik > 0 || counts.rombel > 0 || counts.ptk > 0;
  return {
    has_data: hasData,
    sekolah: sek ? `${sek.nama} (${sek.npsn})` : null,
    counts,
    last_status: log?.status || null,
    updated_at: log?.synced_at || sek?.updated_at || null,
  };
}

export async function getDapodikSummary(db) {
  const [cSek, cPd, cRb, cPtk, cPg, schools, logs, schedule] = await Promise.all([
    db.prepare('SELECT COUNT(*) AS n FROM dapodik_sekolah').first(),
    db.prepare('SELECT COUNT(*) AS n FROM dapodik_peserta_didik').first(),
    db.prepare('SELECT COUNT(*) AS n FROM dapodik_rombel').first(),
    db.prepare('SELECT COUNT(*) AS n FROM dapodik_ptk').first(),
    db.prepare('SELECT COUNT(*) AS n FROM dapodik_pengguna').first(),
    db
      .prepare(
        `SELECT s.client_id, s.npsn, s.nama, s.bentuk_pendidikan, s.kabupaten, s.updated_at,
                (SELECT COUNT(*) FROM dapodik_peserta_didik p WHERE p.client_id = s.client_id) AS siswa_count,
                (SELECT COUNT(*) FROM dapodik_rombel r WHERE r.client_id = s.client_id) AS rombel_count,
                (SELECT COUNT(*) FROM dapodik_ptk t WHERE t.client_id = s.client_id) AS ptk_count
         FROM dapodik_sekolah s
         ORDER BY s.updated_at DESC
         LIMIT 200`,
      )
      .all(),
    db
      .prepare(
        `SELECT id, client_id, trigger_source, status, counts_json, errors_json, synced_at
         FROM dapodik_sync_logs
         ORDER BY synced_at DESC
         LIMIT 30`,
      )
      .all(),
    getSchedule(db),
  ]);

  return {
    totals: {
      sekolah: Number(cSek?.n || 0),
      peserta_didik: Number(cPd?.n || 0),
      rombel: Number(cRb?.n || 0),
      ptk: Number(cPtk?.n || 0),
      pengguna: Number(cPg?.n || 0),
    },
    schools: schools?.results || [],
    logs: (logs?.results || []).map((l) => {
      let counts = {};
      let errors = [];
      try { counts = JSON.parse(l.counts_json || '{}'); } catch {}
      try { errors = JSON.parse(l.errors_json || '[]'); } catch {}
      return {
        id: l.id,
        client_id: l.client_id,
        trigger: l.trigger_source,
        status: l.status,
        counts,
        errors,
        synced_at: l.synced_at,
      };
    }),
    schedule,
  };
}

export async function getDapodikVersionTag(db, { clientId = '', npsn = '' } = {}) {
  const cid = s(clientId);
  const n = s(npsn);
  let row;
  if (n) {
    row = await db
      .prepare(
        `SELECT MAX(synced_at) AS v FROM dapodik_sync_logs
         WHERE client_id IN (SELECT client_id FROM dapodik_sekolah WHERE npsn = ?)`,
      )
      .bind(n)
      .first();
    if (!row?.v) {
      row = await db.prepare('SELECT MAX(updated_at) AS v FROM dapodik_sekolah WHERE npsn = ?').bind(n).first();
    }
  } else if (cid) {
    row = await db.prepare('SELECT MAX(synced_at) AS v FROM dapodik_sync_logs WHERE client_id = ?').bind(cid).first();
    if (!row?.v) {
      row = await db.prepare('SELECT MAX(updated_at) AS v FROM dapodik_sekolah WHERE client_id = ?').bind(cid).first();
    }
  } else {
    row = await db.prepare('SELECT MAX(synced_at) AS v FROM dapodik_sync_logs').first();
    if (!row?.v) {
      row = await db.prepare('SELECT MAX(updated_at) AS v FROM dapodik_sekolah').first();
    }
  }
  const v = Number(row?.v || 0);
  return v > 0 ? String(v) : '';
}

export async function getSchoolBundleByNpsn(db, npsnRaw, includeRaw = false) {
  const npsn = s(npsnRaw);
  if (!npsn) return null;
  const parseRaw = (rows) =>
    (rows || []).map((row) => {
      if (includeRaw && typeof row.raw_json === 'string') {
        try { return { ...row, raw_json: JSON.parse(row.raw_json) }; } catch { return row; }
      }
      return row;
    });

  const sekCols = 'client_id, sekolah_id, npsn, nama, bentuk_pendidikan, status_sekolah, alamat, kecamatan, kabupaten, provinsi, updated_at' + (includeRaw ? ', raw_json' : '');
  const sekRow = await db.prepare(`SELECT ${sekCols} FROM dapodik_sekolah WHERE npsn = ? LIMIT 1`).bind(npsn).first();
  if (!sekRow) return null;

  const cid = sekRow.client_id;
  const pdCols = 'peserta_didik_id, registrasi_id, nisn, nipd, nama, jenis_kelamin, tempat_lahir, tanggal_lahir, agama, rombongan_belajar_id, nama_rombel, tingkat_pendidikan, semester_id, updated_at' + (includeRaw ? ', raw_json' : '');
  const rbCols = 'rombongan_belajar_id, nama, tingkat_pendidikan_id, semester_id, ptk_id, ptk_nama, kurikulum, jumlah_anggota, updated_at' + (includeRaw ? ', raw_json' : '');
  const ekCols = 'rombongan_belajar_id, nama, semester_id, ptk_id, ptk_nama, jumlah_anggota, updated_at' + (includeRaw ? ', raw_json' : '');
  const ptkCols = 'ptk_id, nuptk, nip, nama, jenis_kelamin, tempat_lahir, tanggal_lahir, jenis_ptk, status_kepegawaian, email, updated_at' + (includeRaw ? ', raw_json' : '');
  const pgCols = 'pengguna_id, username, nama, peran, ptk_id, peserta_didik_id, updated_at' + (includeRaw ? ', raw_json' : '');

  const [pdRes, rbRes, ekRes, ptkRes, pgRes] = await Promise.all([
    db.prepare(`SELECT ${pdCols} FROM dapodik_peserta_didik WHERE client_id = ? ORDER BY CASE WHEN CAST(tingkat_pendidikan AS INTEGER) > 0 THEN CAST(tingkat_pendidikan AS INTEGER) ELSE 999 END ASC, nama_rombel ASC, nama ASC`).bind(cid).all(),
    db.prepare(`SELECT ${rbCols} FROM dapodik_rombel WHERE client_id = ? ORDER BY CASE WHEN CAST(tingkat_pendidikan_id AS INTEGER) > 0 THEN CAST(tingkat_pendidikan_id AS INTEGER) ELSE 999 END ASC, nama ASC`).bind(cid).all(),
    db.prepare(`SELECT ${ekCols} FROM dapodik_ekskul WHERE client_id = ? ORDER BY nama ASC`).bind(cid).all(),
    db.prepare(`SELECT ${ptkCols} FROM dapodik_ptk WHERE client_id = ? ORDER BY nama ASC`).bind(cid).all(),
    db.prepare(`SELECT ${pgCols} FROM dapodik_pengguna WHERE client_id = ? ORDER BY nama ASC`).bind(cid).all(),
  ]);

  const sekolah = parseRaw([sekRow])[0];
  const peserta_didik = parseRaw(pdRes?.results);
  const rombel = parseRaw(rbRes?.results);
  const ekskul = parseRaw(ekRes?.results);
  const ptk = parseRaw(ptkRes?.results);
  const pengguna = parseRaw(pgRes?.results);

  return {
    ok: true,
    npsn,
    client_id: cid,
    counts: {
      peserta_didik: peserta_didik.length,
      rombel: rombel.length,
      ekskul: ekskul.length,
      ptk: ptk.length,
      pengguna: pengguna.length,
    },
    sekolah,
    peserta_didik,
    rombel,
    ekskul,
    ptk,
    pengguna,
  };
}

/**
 * Query tabel relasional untuk API integrasi (absensi, rapor, Admin UI).
 */
export async function queryDapodikResource(db, resource, params = {}) {
  const clientId = s(params.clientId);
  const npsn = s(params.npsn);
  const q = s(params.q);
  const nisn = s(params.nisn);
  const rombelId = s(params.rombelId);
  const includeRaw = params.includeRaw === true || params.includeRaw === '1';
  const limit = Math.max(1, Math.min(500, parseInt(params.limit || '100', 10) || 100));
  const offset = Math.max(0, parseInt(params.offset || '0', 10) || 0);

  const where = [];
  const binds = [];
  if (clientId) {
    where.push('client_id = ?');
    binds.push(clientId);
  }
  if (npsn) {
    if (resource === 'sekolah') {
      where.push('npsn = ?');
      binds.push(npsn);
    } else {
      where.push('client_id IN (SELECT client_id FROM dapodik_sekolah WHERE npsn = ?)');
      binds.push(npsn);
    }
  }

  let table = '';
  let cols = '';
  let orderBy = 'updated_at DESC';

  if (resource === 'sekolah') {
    table = 'dapodik_sekolah';
    cols = 'client_id, sekolah_id, npsn, nama, bentuk_pendidikan, status_sekolah, alamat, kecamatan, kabupaten, provinsi, updated_at';
    if (q) {
      where.push('(nama LIKE ? OR npsn LIKE ? OR client_id LIKE ?)');
      binds.push(`%${q}%`, `%${q}%`, `%${q}%`);
    }
  } else if (resource === 'peserta-didik') {
    table = 'dapodik_peserta_didik';
    cols = 'client_id, peserta_didik_id, registrasi_id, nisn, nipd, nama, jenis_kelamin, tempat_lahir, tanggal_lahir, agama, rombongan_belajar_id, nama_rombel, tingkat_pendidikan, semester_id, updated_at';
    orderBy = 'CASE WHEN CAST(tingkat_pendidikan AS INTEGER) > 0 THEN CAST(tingkat_pendidikan AS INTEGER) ELSE 999 END ASC, nama_rombel ASC, nama ASC';
    if (nisn) {
      where.push('nisn = ?');
      binds.push(nisn);
    }
    if (rombelId) {
      where.push('rombongan_belajar_id = ?');
      binds.push(rombelId);
    }
    if (q) {
      where.push('(nama LIKE ? OR nisn LIKE ? OR nipd LIKE ? OR nama_rombel LIKE ?)');
      binds.push(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`);
    }
  } else if (resource === 'rombel') {
    table = 'dapodik_rombel';
    cols = 'client_id, rombongan_belajar_id, nama, tingkat_pendidikan_id, semester_id, ptk_id, ptk_nama, kurikulum, jumlah_anggota, updated_at';
    orderBy = 'CASE WHEN CAST(tingkat_pendidikan_id AS INTEGER) > 0 THEN CAST(tingkat_pendidikan_id AS INTEGER) ELSE 999 END ASC, nama ASC';
    if (q) {
      where.push('(nama LIKE ? OR ptk_nama LIKE ?)');
      binds.push(`%${q}%`, `%${q}%`);
    }
  } else if (resource === 'ekskul') {
    table = 'dapodik_ekskul';
    cols = 'client_id, rombongan_belajar_id, nama, semester_id, ptk_id, ptk_nama, jumlah_anggota, updated_at';
    orderBy = 'nama ASC';
    if (q) {
      where.push('(nama LIKE ? OR ptk_nama LIKE ?)');
      binds.push(`%${q}%`, `%${q}%`);
    }
  } else if (resource === 'ptk') {
    table = 'dapodik_ptk';
    cols = 'client_id, ptk_id, nuptk, nip, nama, jenis_kelamin, tempat_lahir, tanggal_lahir, jenis_ptk, status_kepegawaian, email, updated_at';
    orderBy = 'nama ASC';
    if (q) {
      where.push('(nama LIKE ? OR nuptk LIKE ? OR nip LIKE ? OR jenis_ptk LIKE ?)');
      binds.push(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`);
    }
  } else if (resource === 'pengguna') {
    table = 'dapodik_pengguna';
    cols = 'client_id, pengguna_id, username, nama, peran, ptk_id, peserta_didik_id, updated_at';
    orderBy = 'nama ASC';
    if (q) {
      where.push('(nama LIKE ? OR username LIKE ? OR peran LIKE ?)');
      binds.push(`%${q}%`, `%${q}%`, `%${q}%`);
    }
  } else if (resource === 'logs') {
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const rows = await db
      .prepare(`SELECT id, client_id, trigger_source, status, counts_json, errors_json, synced_at FROM dapodik_sync_logs ${whereSql} ORDER BY synced_at DESC LIMIT ? OFFSET ?`)
      .bind(...binds, limit, offset)
      .all();
    return {
      ok: true,
      resource,
      count: (rows?.results || []).length,
      limit,
      offset,
      rows: (rows?.results || []).map((l) => {
        let counts = {};
        let errors = [];
        try { counts = JSON.parse(l.counts_json || '{}'); } catch {}
        try { errors = JSON.parse(l.errors_json || '[]'); } catch {}
        return { id: l.id, client_id: l.client_id, trigger: l.trigger_source, status: l.status, counts, errors, synced_at: l.synced_at };
      }),
    };
  } else {
    return null;
  }

  const selectCols = includeRaw ? `${cols}, raw_json` : cols;
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const [totalRow, listRes] = await Promise.all([
    db.prepare(`SELECT COUNT(*) AS n FROM ${table} ${whereSql}`).bind(...binds).first(),
    db.prepare(`SELECT ${selectCols} FROM ${table} ${whereSql} ORDER BY ${orderBy} LIMIT ? OFFSET ?`).bind(...binds, limit, offset).all(),
  ]);

  const outRows = (listRes?.results || []).map((row) => {
    if (includeRaw && typeof row.raw_json === 'string') {
      try {
        return { ...row, raw_json: JSON.parse(row.raw_json) };
      } catch {
        return row;
      }
    }
    return row;
  });

  return {
    ok: true,
    resource,
    total: Number(totalRow?.n || 0),
    count: outRows.length,
    limit,
    offset,
    rows: outRows,
  };
}
