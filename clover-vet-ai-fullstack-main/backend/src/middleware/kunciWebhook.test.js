import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { kunciWebhook } from './kunciWebhook.js';

const env = { ...process.env };
beforeEach(() => { process.env.EVOLUTION_WEBHOOK_RAHASIA = 'rahasia-benar'; });
afterEach(() => { process.env = { ...env }; });

const req = (header, query = {}) => ({ get: (n) => (n.toLowerCase() === 'x-webhook-rahasia' ? header : undefined), query });
const jalankan = (r) => { let hasil = 'lolos'; kunciWebhook(r, {}, (e) => { if (e) hasil = e; }); return hasil; };

test('rahasia benar lewat header lolos', () => {
  assert.equal(jalankan(req('rahasia-benar')), 'lolos');
});

test('rahasia lewat query ditolak secara bawaan', () => {
  assert.equal(jalankan(req(undefined, { rahasia: 'rahasia-benar' })).status, 401);
});

test('rahasia lewat query lolos hanya kalau EVOLUTION_WEBHOOK_IZINKAN_QUERY=1', () => {
  process.env.EVOLUTION_WEBHOOK_IZINKAN_QUERY = '1';
  assert.equal(jalankan(req(undefined, { rahasia: 'rahasia-benar' })), 'lolos');
  assert.equal(jalankan(req(undefined, { rahasia: 'salah' })).status, 401);
});

test('rahasia salah atau tidak ada ditolak 401', () => {
  assert.equal(jalankan(req('salah')).status, 401);
  assert.equal(jalankan(req(undefined)).status, 401);
});

test('rahasia server kosong menolak semuanya', () => {
  delete process.env.EVOLUTION_WEBHOOK_RAHASIA;
  assert.equal(jalankan(req('apa-saja')).status, 500);
  assert.equal(jalankan(req('')).status, 500);
});
