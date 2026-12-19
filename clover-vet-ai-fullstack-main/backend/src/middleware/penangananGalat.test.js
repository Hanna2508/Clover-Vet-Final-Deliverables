import test from 'node:test';
import assert from 'node:assert/strict';
import { penangananGalat } from './penangananGalat.js';
import { galat } from '../utils/galat.js';

function resPalsu() {
  return {
    kode: null,
    isi: null,
    status(k) { this.kode = k; return this; },
    json(b) { this.isi = b; return this; },
  };
}

test('error buatan sendiri keluar dalam format seragam', () => {
  const res = resPalsu();
  const fields = [{ field: 'owner_phone', pesan: 'Nomor HP tidak valid' }];
  penangananGalat(galat.dataTidakValid(fields), {}, res, () => {});
  assert.equal(res.kode, 422);
  assert.deepEqual(res.isi, {
    error: { kode: 'DATA_TIDAK_VALID', pesan: 'Data tidak valid', detail: { fields } },
  });
});

test('error tak terduga: 500 dan pesan aslinya tidak bocor', () => {
  const res = resPalsu();
  const asli = console.error;
  console.error = () => {};
  penangananGalat(new Error('password=rahasia'), {}, res, () => {});
  console.error = asli;
  assert.equal(res.kode, 500);
  assert.equal(JSON.stringify(res.isi).includes('rahasia'), false);
});

test('JSON rusak: 400', () => {
  const res = resPalsu();
  const err = Object.assign(new SyntaxError('rusak'), { type: 'entity.parse.failed' });
  penangananGalat(err, {}, res, () => {});
  assert.equal(res.kode, 400);
  assert.equal(res.isi.error.kode, 'PERMINTAAN_TIDAK_VALID');
});