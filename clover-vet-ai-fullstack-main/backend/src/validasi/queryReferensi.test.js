import test from 'node:test';
import assert from 'node:assert/strict';
import { validasiQueryAktif } from './queryReferensi.js';

test('tanpa parameter: aktif tidak difilter', () => {
  const hasil = validasiQueryAktif({});
  assert.equal(hasil.ok, true);
  assert.equal(hasil.data.aktif, undefined);
});

test('aktif=true dan aktif=false diubah menjadi boolean', () => {
  assert.equal(validasiQueryAktif({ aktif: 'true' }).data.aktif, true);
  assert.equal(validasiQueryAktif({ aktif: 'false' }).data.aktif, false);
});

test('parameter kosong dianggap tidak dikirim', () => {
  assert.equal(validasiQueryAktif({ aktif: '' }).data.aktif, undefined);
});

test('nilai selain true atau false ditolak', () => {
  const hasil = validasiQueryAktif({ aktif: 'ya' });
  assert.equal(hasil.ok, false);
  assert.deepEqual(hasil.galat.map((g) => g.field), ['aktif']);
});