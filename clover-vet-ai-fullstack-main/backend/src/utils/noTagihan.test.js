import test from 'node:test';
import assert from 'node:assert/strict';
import { POLA_NO_TAGIHAN } from './noTagihan.js';

test('pola nomor tagihan: format baru dan lama diterima, selain itu ditolak', () => {
  assert.equal(POLA_NO_TAGIHAN.test('INV-20261130-001'), true);
  assert.equal(POLA_NO_TAGIHAN.test('INV-20261130-1000'), true);
  assert.equal(POLA_NO_TAGIHAN.test('TGH-0001'), true);
  assert.equal(POLA_NO_TAGIHAN.test('INV-2026-001'), false);
  assert.equal(POLA_NO_TAGIHAN.test('INV-20261130-01'), false);
  assert.equal(POLA_NO_TAGIHAN.test('XYZ-0001'), false);
});
