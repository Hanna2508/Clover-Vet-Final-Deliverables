import test from 'node:test';
import assert from 'node:assert/strict';
import { kunciLayanan } from './kunciLayanan.js';

// Menjalankan middleware dengan kunci server dan kunci request tertentu
function jalankan(kunciServer, kunciRequest) {
  const asli = process.env.SERVICE_KEY;
  if (kunciServer === undefined) delete process.env.SERVICE_KEY;
  else process.env.SERVICE_KEY = kunciServer;

  let hasil;
  kunciLayanan({ get: () => kunciRequest }, {}, (err) => { hasil = err ?? 'lanjut'; });

  if (asli === undefined) delete process.env.SERVICE_KEY;
  else process.env.SERVICE_KEY = asli;
  return hasil;
}

test('kunci benar: request diteruskan', () => {
  assert.equal(jalankan('rahasia123', 'rahasia123'), 'lanjut');
});

test('kunci salah: 401', () => {
  const err = jalankan('rahasia123', 'salah');
  assert.equal(err.status, 401);
  assert.equal(err.kode, 'KUNCI_LAYANAN_SALAH');
});

test('kunci tidak dikirim: 401', () => {
  assert.equal(jalankan('rahasia123', undefined).status, 401);
});

test('kunci beda panjang: 401 tanpa error', () => {
  assert.equal(jalankan('rahasia123', 'a').status, 401);
});

test('server belum punya kunci: semua ditolak (500)', () => {
  assert.equal(jalankan(undefined, 'apa-saja').status, 500);
  assert.equal(jalankan('', '').status, 500);
});