import test from 'node:test';
import assert from 'node:assert/strict';
import { extractRows, parseWibHours, currentWibSlot, diffRowsByRawJson, isEkskulRombel } from '../src/dapodik-db.js';

test('extractRows menangani { rows: [...] }, { rows: {...} }, array, dan objek tunggal', () => {
  assert.deepEqual(extractRows({ results: 2, rows: [{ id: 1 }, { id: 2 }] }), [{ id: 1 }, { id: 2 }]);
  assert.deepEqual(extractRows({ rows: { npsn: '12345678', nama: 'SDN 1' } }), [{ npsn: '12345678', nama: 'SDN 1' }]);
  assert.deepEqual(extractRows([{ a: 1 }]), [{ a: 1 }]);
  assert.deepEqual(extractRows({ sekolah_id: 's1', nama: 'SMP 1' }), [{ sekolah_id: 's1', nama: 'SMP 1' }]);
  assert.deepEqual(extractRows(null), []);
});

test('parseWibHours menormalkan, mengurutkan, dan membuang jam tidak valid', () => {
  assert.deepEqual(parseWibHours('14:00, 7:00, 07:30, 25:00, abc'), ['07:00', '14:00']);
  assert.deepEqual(parseWibHours('00:00; 23:00'), ['00:00', '23:00']);
  assert.deepEqual(parseWibHours(''), []);
});

test('currentWibSlot menghitung UTC+7 dengan tepat', () => {
  // 2026-12-31T00:00:00Z = 2026-12-31 07:00 WIB
  const utcMs = Date.UTC(2026, 11, 31, 0, 15, 0);
  const slot = currentWibSlot(utcMs);
  assert.equal(slot.hhmm, '07:00');
  assert.equal(slot.dateSlot, '2026-12-31 07:00');
});

test('diffRowsByRawJson hanya upsert baris baru/berubah dan delete pk yang hilang', () => {
  const existing = new Map([
    ['id-1', '{"nama":"Budi"}'],
    ['id-2', '{"nama":"Siti"}'],
    ['id-3', '{"nama":"Andi"}'],
  ]);
  const incoming = [
    { pk: 'id-1', raw: '{"nama":"Budi"}' },        // sama -> skip
    { pk: 'id-2', raw: '{"nama":"Siti Rahma"}' },  // berubah -> upsert
    { pk: 'id-4', raw: '{"nama":"Dewi"}' },        // baru -> upsert
  ];
  const { toUpsert, toDelete } = diffRowsByRawJson(existing, incoming);
  assert.deepEqual(toUpsert.map((x) => x.pk), ['id-2', 'id-4']);
  assert.deepEqual(toDelete, ['id-3']);
});

test('isEkskulRombel menyaring rombel ekstrakurikuler (jenis_rombel 51) dan meloloskan kelas reguler', () => {
  assert.equal(isEkskulRombel({ nama: 'pramuka', jenis_rombel: '51', jenis_rombel_str: 'Ekstrakurikuler' }), true);
  assert.equal(isEkskulRombel({ nama: 'paskibra', jenis_rombel: 51 }), true);
  assert.equal(isEkskulRombel({ nama: 'kelas 1', jenis_rombel: '1', jenis_rombel_str: 'Kelas' }), false);
});
