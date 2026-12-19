import test, { beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { klasifikasiIntent } from './intent.js';

// fetch diganti tiruan supaya tes tidak butuh AE-1 yang sungguhan
const fetchAsli = globalThis.fetch;
const urlAsli = process.env.INTENT_API_URL;

beforeEach(() => { process.env.INTENT_API_URL = 'http://intent.tes'; });
afterEach(() => {
  globalThis.fetch = fetchAsli;
  if (urlAsli === undefined) delete process.env.INTENT_API_URL;
  else process.env.INTENT_API_URL = urlAsli;
});

test('AE-1 menjawab: hanya field yang dibutuhkan yang diambil', async () => {
  globalThis.fetch = async () => ({
    ok: true,
    json: async () => ({
      intent: 'booking', top_score: 1.3, score_margin: 2.2, accepted: true, needs_fallback: false,
    }),
  });
  assert.deepEqual(await klasifikasiIntent('mau booking'), {
    tersedia: true, intent: 'booking', skor: 1.3, margin: 2.2, diterima: true,
  });
});

test('prediksi di bawah threshold tetap berhasil, diterima = false', async () => {
  globalThis.fetch = async () => ({
    ok: true,
    json: async () => ({ intent: 'sapaan', top_score: -0.56, score_margin: 0.13, accepted: false }),
  });
  const hasil = await klasifikasiIntent('ok');
  assert.equal(hasil.tersedia, true);
  assert.equal(hasil.diterima, false);
});

test('teks dan alamat yang dikirim ke AE-1 benar', async () => {
  let dipanggil;
  globalThis.fetch = async (url, opsi) => {
    dipanggil = { url, opsi };
    return { ok: true, json: async () => ({ intent: 'sapaan', top_score: 1, score_margin: 1, accepted: true }) };
  };
  await klasifikasiIntent('halo kak');
  assert.equal(dipanggil.url, 'http://intent.tes/predict');
  assert.equal(dipanggil.opsi.method, 'POST');
  assert.deepEqual(JSON.parse(dipanggil.opsi.body), { text: 'halo kak' });
});

test('AE-1 menjawab error HTTP: tidak tersedia, tidak melempar error', async () => {
  globalThis.fetch = async () => ({ ok: false, status: 422 });
  assert.deepEqual(await klasifikasiIntent('x'), { tersedia: false, alasan: 'http_422' });
});

test('AE-1 mati: tidak tersedia, tidak melempar error', async () => {
  globalThis.fetch = async () => { throw new TypeError('fetch failed'); };
  assert.deepEqual(await klasifikasiIntent('x'), { tersedia: false, alasan: 'tidak_terhubung' });
});

test('AE-1 terlalu lama menjawab: alasan timeout', async () => {
  globalThis.fetch = async () => {
    const err = new Error('habis waktu');
    err.name = 'TimeoutError';
    throw err;
  };
  assert.deepEqual(await klasifikasiIntent('x'), { tersedia: false, alasan: 'timeout' });
});

test('INTENT_API_URL kosong: fetch tidak dipanggil sama sekali', async () => {
  delete process.env.INTENT_API_URL;
  globalThis.fetch = async () => { throw new Error('seharusnya tidak dipanggil'); };
  assert.deepEqual(await klasifikasiIntent('x'), { tersedia: false, alasan: 'tidak_dikonfigurasi' });
});