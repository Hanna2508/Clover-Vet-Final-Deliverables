import test from 'node:test';
import assert from 'node:assert/strict';
import { validasiBuatKaryawan, validasiUbahKaryawan, cekJabatanDokter } from './inputKaryawan.js';

test('buat karyawan: gaji pokok bawaan 0, dokter_id jadi null', () => {
  const hasil = validasiBuatKaryawan({ nama: 'Rina', jabatan: 'paramedis' });
  assert.equal(hasil.ok, true);
  assert.equal(hasil.data.gaji_pokok, 0);
  assert.equal(hasil.data.dokter_id, null);
});

test('buat karyawan: dokter boleh tanpa dokter_id (dibuat otomatis), jabatan lain tidak boleh pakai dokter_id', () => {
  const tanpaId = validasiBuatKaryawan({ nama: 'Dr', jabatan: 'dokter' });
  assert.equal(tanpaId.ok, true);
  assert.equal(tanpaId.data.dokter_id, null);
  assert.equal(validasiBuatKaryawan({ nama: 'Dr', jabatan: 'dokter', dokter_id: 1 }).ok, true);
  assert.equal(validasiBuatKaryawan({ nama: 'Rina', jabatan: 'paramedis', dokter_id: 1 }).ok, false);
});

test('buat karyawan: jabatan salah, gaji negatif atau pecahan ditolak', () => {
  assert.equal(validasiBuatKaryawan({ nama: 'X', jabatan: 'satpam' }).ok, false);
  assert.equal(validasiBuatKaryawan({ nama: 'X', jabatan: 'lainnya', gaji_pokok: -1 }).ok, false);
  assert.equal(validasiBuatKaryawan({ nama: 'X', jabatan: 'lainnya', gaji_pokok: 100.5 }).ok, false);
});

test('ubah karyawan: hanya field yang dikirim, aktif harus boolean', () => {
  assert.deepEqual(validasiUbahKaryawan({ aktif: false }).data, { aktif: false });
  assert.equal(validasiUbahKaryawan({ aktif: 'false' }).ok, false);
  assert.equal(validasiUbahKaryawan({}).ok, false);
});

test('cekJabatanDokter', () => {
  assert.equal(cekJabatanDokter('dokter', 1), null);
  assert.ok(cekJabatanDokter('dokter', null));
  assert.ok(cekJabatanDokter('groomer', 3));
  assert.equal(cekJabatanDokter('groomer', null), null);
});