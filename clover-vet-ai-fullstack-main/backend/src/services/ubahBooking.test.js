import test from 'node:test';
import assert from 'node:assert/strict';
import { periksaPerpindahan } from './ubahBooking.js';

const sekarang = new Date('2026-12-10T03:00:00Z'); // 10 Des 2026, 10:00 WIB

test('menunggu boleh ke dikonfirmasi atau dibatalkan', () => {
  assert.equal(periksaPerpindahan('menunggu', 'dikonfirmasi', '2026-12-12', sekarang), null);
  assert.equal(periksaPerpindahan('menunggu', 'dibatalkan', '2026-12-12', sekarang), null);
});

test('dikonfirmasi ke selesai: boleh untuk hari ini dan tanggal yang sudah lewat', () => {
  assert.equal(periksaPerpindahan('dikonfirmasi', 'selesai', '2026-12-10', sekarang), null);
  assert.equal(periksaPerpindahan('dikonfirmasi', 'selesai', '2026-12-01', sekarang), null);
});

test('selesai untuk tanggal yang belum tiba ditolak', () => {
  const galat = periksaPerpindahan('dikonfirmasi', 'selesai', '2026-12-11', sekarang);
  assert.equal(galat.status, 422);
  assert.equal(galat.kode, 'DATA_TIDAK_VALID');
});

test('status final (selesai, dibatalkan) tidak bisa diubah lagi', () => {
  for (const dari of ['selesai', 'dibatalkan']) {
    for (const ke of ['menunggu', 'dikonfirmasi', 'selesai', 'dibatalkan']) {
      const galat = periksaPerpindahan(dari, ke, '2026-12-01', sekarang);
      assert.equal(galat.kode, 'PERPINDAHAN_STATUS_TIDAK_VALID');
    }
  }
});

test('tidak boleh mundur atau tetap di status yang sama', () => {
  assert.equal(periksaPerpindahan('dikonfirmasi', 'menunggu', '2026-12-12', sekarang).status, 422);
  assert.equal(periksaPerpindahan('menunggu', 'menunggu', '2026-12-12', sekarang).status, 422);
  assert.equal(periksaPerpindahan('menunggu', 'selesai', '2026-12-01', sekarang).status, 422);
});