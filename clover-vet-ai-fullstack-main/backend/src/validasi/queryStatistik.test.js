import test from 'node:test';
import assert from 'node:assert/strict';
import { validasiQueryStatistik, validasiQueryKunjungan } from './queryStatistik.js';

// 22 Nov 2026 pukul 02:00 UTC = 09:00 WIB (hari yang sama)
const sekarang = new Date('2026-11-22T02:00:00Z');

test('tanpa parameter: 30 hari terakhir sampai hari ini (WIB)', () => {
  const hasil = validasiQueryStatistik({}, sekarang);
  assert.deepEqual(hasil.data, { tanggal_dari: '2026-10-24', tanggal_sampai: '2026-11-22' });
});

test('hari ini dihitung menurut WIB, bukan UTC', () => {
  // 21 Nov 20:00 UTC = 22 Nov 03:00 WIB
  const hasil = validasiQueryStatistik({}, new Date('2026-11-21T20:00:00Z'));
  assert.equal(hasil.data.tanggal_sampai, '2026-11-22');
});

test('satu ujung dikirim: ujung lain dilengkapi 30 hari', () => {
  assert.equal(validasiQueryStatistik({ tanggal_dari: '2026-11-01' }).data.tanggal_sampai, '2026-11-30');
  assert.equal(validasiQueryStatistik({ tanggal_sampai: '2026-11-30' }).data.tanggal_dari, '2026-11-01');
});

test('rentang terbalik atau lebih dari 366 hari ditolak', () => {
  assert.equal(validasiQueryStatistik({ tanggal_dari: '2026-11-10', tanggal_sampai: '2026-11-01' }).ok, false);
  assert.equal(validasiQueryStatistik({ tanggal_dari: '2025-01-01', tanggal_sampai: '2026-11-22' }).ok, false);
  assert.equal(validasiQueryStatistik({ tanggal_dari: '2026-01-01', tanggal_sampai: '2026-12-31' }).ok, true);
});

test('tanggal tidak ada ditolak', () => {
  assert.equal(validasiQueryStatistik({ tanggal_dari: '2026-02-30' }).ok, false);
});

test('kunjungan: bulan bawaan = periode yang sedang berjalan (tgl 26 sudah periode berikutnya)', () => {
  assert.deepEqual(validasiQueryKunjungan({}, new Date('2026-11-22T02:00:00Z')).data,
    { bulan: '2026-11', tanggal_dari: '2026-10-26', tanggal_sampai: '2026-11-25' });
  assert.deepEqual(validasiQueryKunjungan({}, new Date('2026-11-26T02:00:00Z')).data,
    { bulan: '2026-12', tanggal_dari: '2026-11-26', tanggal_sampai: '2026-12-25' });
  assert.equal(validasiQueryKunjungan({}, new Date('2026-12-28T02:00:00Z')).data.bulan, '2027-01');
});

test('kunjungan: bulan dipilih sendiri, format salah ditolak', () => {
  assert.deepEqual(validasiQueryKunjungan({ bulan: '2027-01' }).data,
    { bulan: '2027-01', tanggal_dari: '2026-12-26', tanggal_sampai: '2027-01-25' });
  assert.equal(validasiQueryKunjungan({ bulan: '2026-13' }).ok, false);
  assert.equal(validasiQueryKunjungan({ bulan: 'november' }).ok, false);
});