import test from 'node:test';
import assert from 'node:assert/strict';
import { validasiQueryDaftarBooking } from './queryBooking.js';

const bidang = (hasil) => hasil.galat.map((g) => g.field);

test('tanpa parameter: memakai nilai bawaan', () => {
  const hasil = validasiQueryDaftarBooking({});
  assert.equal(hasil.ok, true);
  assert.equal(hasil.data.halaman, 1);
  assert.equal(hasil.data.per_halaman, 20);
  assert.equal(hasil.data.urut, 'jadwal_desc');
});

test('parameter kosong dianggap tidak dikirim', () => {
  const hasil = validasiQueryDaftarBooking({ status_booking: '', q: '' });
  assert.equal(hasil.ok, true);
  assert.equal(hasil.data.status_booking, undefined);
  assert.equal(hasil.data.q, undefined);
});

test('angka dalam bentuk teks diubah menjadi angka', () => {
  const hasil = validasiQueryDaftarBooking({ halaman: '2', per_halaman: '50' });
  assert.equal(hasil.data.halaman, 2);
  assert.equal(hasil.data.per_halaman, 50);
});

test('status yang tidak dikenal ditolak', () => {
  const hasil = validasiQueryDaftarBooking({ status_booking: 'selesai-banget' });
  assert.deepEqual(bidang(hasil), ['status_booking']);
});

test('per_halaman lebih dari 100 ditolak', () => {
  assert.deepEqual(bidang(validasiQueryDaftarBooking({ per_halaman: '500' })), ['per_halaman']);
});

test('halaman 0 ditolak', () => {
  assert.deepEqual(bidang(validasiQueryDaftarBooking({ halaman: '0' })), ['halaman']);
});

test('tanggal yang tidak ada di kalender ditolak', () => {
  assert.deepEqual(bidang(validasiQueryDaftarBooking({ tanggal_dari: '2026-02-30' })), ['tanggal_dari']);
});

test('rentang tanggal terbalik ditolak', () => {
  const hasil = validasiQueryDaftarBooking({ tanggal_dari: '2026-12-10', tanggal_sampai: '2026-12-01' });
  assert.deepEqual(bidang(hasil), ['tanggal_sampai']);
});