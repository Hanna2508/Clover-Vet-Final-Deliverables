import test from 'node:test';
import assert from 'node:assert/strict';
import { validasiBuatBarang, validasiUbahBarang } from './inputBarang.js';

const namaField = (hasil) => hasil.galat.map((g) => g.field).sort();

test('buat barang: data lengkap diterima, aktif bawaan true', () => {
  const hasil = validasiBuatBarang({ nama: '  Amoxicillin 500 mg ', jenis: 'obat', harga: 15000 });
  assert.equal(hasil.ok, true);
  assert.deepEqual(hasil.data, { nama: 'Amoxicillin 500 mg', jenis: 'obat', harga: 15000, aktif: true });
});

test('buat barang: field wajib hilang dilaporkan semua', () => {
  const hasil = validasiBuatBarang({});
  assert.equal(hasil.ok, false);
  assert.deepEqual(namaField(hasil), ['harga', 'jenis', 'nama']);
});

test('buat barang: jenis di luar obat/alat/makanan ditolak', () => {
  const hasil = validasiBuatBarang({ nama: 'Kateter', jenis: 'layanan', harga: 1000 });
  assert.equal(hasil.ok, false);
  assert.deepEqual(namaField(hasil), ['jenis']);
});

test('buat barang: harga harus bilangan bulat tidak negatif', () => {
  for (const salah of [-1, 10.5, '5000', null]) {
    const hasil = validasiBuatBarang({ nama: 'Pakan', jenis: 'makanan', harga: salah });
    assert.equal(hasil.ok, false);
    assert.deepEqual(namaField(hasil), ['harga']);
  }
  assert.equal(validasiBuatBarang({ nama: 'Gratisan', jenis: 'alat', harga: 0 }).ok, true);
});

test('ubah barang: hanya field yang dikirim ikut', () => {
  const hasil = validasiUbahBarang({ harga: 20000, aktif: false });
  assert.equal(hasil.ok, true);
  assert.deepEqual(hasil.data, { harga: 20000, aktif: false });
});

test('ubah barang: body kosong dan jenis tidak boleh diubah', () => {
  assert.equal(validasiUbahBarang({}).ok, false);
  const hasil = validasiUbahBarang({ jenis: 'alat' });
  assert.equal(hasil.ok, false);
  assert.deepEqual(namaField(hasil), ['jenis']);
});

test('ubah barang: nama tidak boleh dikosongkan, harga tidak boleh null', () => {
  assert.equal(validasiUbahBarang({ nama: '   ' }).ok, false);
  assert.equal(validasiUbahBarang({ harga: null }).ok, false);
});