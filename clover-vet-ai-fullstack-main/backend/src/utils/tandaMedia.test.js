import test from 'node:test';
import assert from 'node:assert/strict';
import { tandaMedia, tandaMediaSah } from './tandaMedia.js';

process.env.JWT_RAHASIA = 'rahasia-untuk-tes';
const kini = Date.UTC(2026, 11, 14, 10, 30);
const urai = (q) => Object.fromEntries(new URLSearchParams(q));

test('tanda media: sah, lalu ditolak kalau kedaluwarsa, diubah, atau dipakai untuk file lain', () => {
  const { exp, sig } = urai(tandaMedia('a.jpg', kini));
  assert.equal(tandaMediaSah('a.jpg', exp, sig, kini), true);
  assert.equal(tandaMediaSah('a.jpg', exp, sig, kini + 3 * 3600_000), false);
  assert.equal(tandaMediaSah('b.jpg', exp, sig, kini), false);
  assert.equal(tandaMediaSah('a.jpg', String(Number(exp) + 3600), sig, kini), false);
  assert.equal(tandaMediaSah('a.jpg', undefined, undefined, kini), false);
});
