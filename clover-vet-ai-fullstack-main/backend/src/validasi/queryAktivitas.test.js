import test from 'node:test';
import assert from 'node:assert/strict';
import { validasiQueryAktivitas } from './queryAktivitas.js';

test('tanpa filter: nilai bawaan halaman 1 dan 20 per halaman', () => {
  const h = validasiQueryAktivitas({});
  assert.equal(h.ok, true);
  assert.equal(h.data.halaman, 1);
  assert.equal(h.data.per_halaman, 20);
});

test('semua filter yang benar diterima dan diubah ke tipe yang tepat', () => {
  const h = validasiQueryAktivitas({
    pengguna_id: '3', aksi: 'Tagihan.', tanggal_dari: '2026-12-01', tanggal_sampai: '2026-12-13',
    halaman: '2', per_halaman: '50',
  });
  assert.equal(h.ok, true);
  assert.equal(h.data.pengguna_id, 3);
  assert.equal(h.data.aksi, 'tagihan.');
  assert.equal(h.data.per_halaman, 50);
});

test('parameter kosong dianggap tidak dikirim', () => {
  const h = validasiQueryAktivitas({ pengguna_id: '', aksi: '', tanggal_dari: '' });
  assert.equal(h.ok, true);
  assert.equal(h.data.pengguna_id, undefined);
});

test('aksi dengan karakter aneh ditolak', () => {
  const h = validasiQueryAktivitas({ aksi: "x'; DROP TABLE aktivitas;--" });
  assert.equal(h.ok, false);
  assert.equal(h.galat[0].field, 'aksi');
});

test('tanggal tidak valid dan rentang terbalik ditolak', () => {
  assert.equal(validasiQueryAktivitas({ tanggal_dari: '2026-02-30' }).ok, false);
  const h = validasiQueryAktivitas({ tanggal_dari: '2026-12-10', tanggal_sampai: '2026-12-01' });
  assert.equal(h.ok, false);
  assert.equal(h.galat[0].field, 'tanggal_sampai');
});

test('per_halaman di atas 100 dan halaman 0 ditolak', () => {
  assert.equal(validasiQueryAktivitas({ per_halaman: '101' }).ok, false);
  assert.equal(validasiQueryAktivitas({ halaman: '0' }).ok, false);
});

test('pengguna_id bukan bilangan bulat ditolak', () => {
  assert.equal(validasiQueryAktivitas({ pengguna_id: 'abc' }).ok, false);
  assert.equal(validasiQueryAktivitas({ pengguna_id: '1.5' }).ok, false);
});
