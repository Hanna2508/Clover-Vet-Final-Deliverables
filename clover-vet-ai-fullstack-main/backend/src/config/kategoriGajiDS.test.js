import test from 'node:test';
import assert from 'node:assert/strict';
import { kodeKategoriGajiDS } from './kategoriGajiDS.js';

test('kategori DS yang punya kategori gaji', () => {
  assert.equal(kodeKategoriGajiDS('grooming', 'Grooming kucing sehat'), 'grooming');
  assert.equal(kodeKategoriGajiDS('rawat_inap', 'Rawat inap kucing observasi'), 'rawat_inap');
  assert.equal(kodeKategoriGajiDS('tindakan_bedah', 'Jahit luka'), 'operasi');
  assert.equal(kodeKategoriGajiDS('antar_jemput', 'Antar-jemput hewan (<3 km)'), 'antar_jemput');
});

test('grooming tambahan: hanya yang bernama Cukur dihitung cukur', () => {
  assert.equal(kodeKategoriGajiDS('grooming_tambahan', 'Cukur rapih'), 'cukur');
  assert.equal(kodeKategoriGajiDS('grooming_tambahan', 'Cukur gimbal'), 'cukur');
  assert.equal(kodeKategoriGajiDS('grooming_tambahan', 'Lion Cut'), null);
  assert.equal(kodeKategoriGajiDS('grooming_tambahan', 'Gosok gigi'), null);
});

test('kategori lain tidak punya kategori gaji', () => {
  for (const k of ['sterilisasi', 'pet_hotel', 'vaksinasi', 'laboratorium', 'tindakan_poli', 'barang_kateter_urin']) {
    assert.equal(kodeKategoriGajiDS(k, 'apa saja'), null);
  }
});
