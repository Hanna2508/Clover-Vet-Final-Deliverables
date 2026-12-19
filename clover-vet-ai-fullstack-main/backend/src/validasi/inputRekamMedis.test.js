import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validasiBuatRekamMedis, validasiUbahRekamMedis, validasiQueryRekamMedis,
} from './inputRekamMedis.js';

const isi = { diagnosa: 'Infeksi saluran napas', perawatan: 'Antibiotik 5 hari' };

test('buat RM: lewat hewan_id, no_tagihan dibakukan huruf besar', () => {
  const hasil = validasiBuatRekamMedis({ hewan_id: 1, no_tagihan: 'tgh-0001', ...isi });
  assert.equal(hasil.ok, true);
  assert.equal(hasil.data.no_tagihan, 'TGH-0001');
});

test('buat RM: harus isi salah satu antara booking_id dan hewan_id', () => {
  assert.equal(validasiBuatRekamMedis({ ...isi }).ok, false);
  assert.equal(validasiBuatRekamMedis({ booking_id: 'CVB-0001', hewan_id: 1, ...isi }).ok, false);
  assert.equal(validasiBuatRekamMedis({ booking_id: 'cvb-0001', ...isi }).ok, true);
});

test('buat RM: diagnosa dan perawatan wajib, tanggal masa depan ditolak', () => {
  const kosong = validasiBuatRekamMedis({ hewan_id: 1, diagnosa: '  ', perawatan: '' });
  assert.deepEqual(kosong.galat.map((g) => g.field).sort(), ['diagnosa', 'perawatan']);
  const depan = validasiBuatRekamMedis({ hewan_id: 1, tanggal: '2099-01-01', ...isi });
  assert.equal(depan.ok, false);
  assert.equal(depan.galat[0].field, 'tanggal');
});

test('buat RM: dokter_id di atas batas SMALLINT ditolak', () => {
  assert.equal(validasiBuatRekamMedis({ hewan_id: 1, dokter_id: 99999, ...isi }).ok, false);
});

test('ubah RM: pasien dan booking terkunci', () => {
  const hasil = validasiUbahRekamMedis({ hewan_id: 2 });
  assert.equal(hasil.ok, false);
  assert.equal(hasil.galat[0].field, 'hewan_id');
});

test('ubah RM: null mengosongkan invoice dan dokter, body kosong ditolak', () => {
  const hasil = validasiUbahRekamMedis({ no_tagihan: null, dokter_id: null });
  assert.equal(hasil.ok, true);
  assert.deepEqual(hasil.data, { no_tagihan: null, dokter_id: null });
  assert.equal(validasiUbahRekamMedis({}).ok, false);
});

test('ubah RM: diagnosa tidak boleh dikosongkan', () => {
  assert.equal(validasiUbahRekamMedis({ diagnosa: '' }).ok, false);
});

test('query RM: urutan tanggal salah ditolak, bawaan terisi', () => {
  assert.equal(validasiQueryRekamMedis({ tanggal_dari: '2026-12-01', tanggal_sampai: '2026-11-01' }).ok, false);
  const hasil = validasiQueryRekamMedis({});
  assert.equal(hasil.data.halaman, 1);
  assert.equal(hasil.data.per_halaman, 20);
});
