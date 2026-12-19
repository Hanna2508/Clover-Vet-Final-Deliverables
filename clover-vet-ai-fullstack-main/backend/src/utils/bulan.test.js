import test from 'node:test';
import assert from 'node:assert/strict';
import { rentangBulan } from './bulan.js';

test('rentangBulan: bulan biasa', () => {
  assert.deepEqual(rentangBulan('2026-11'), { awal: '2026-11-01', akhir: '2026-12-01' });
});

test('rentangBulan: Desember berpindah ke Januari tahun berikutnya', () => {
  assert.deepEqual(rentangBulan('2026-12'), { awal: '2026-12-01', akhir: '2027-01-01' });
});

test('rentangBulan: format salah menghasilkan null', () => {
  assert.equal(rentangBulan('2026-13'), null);
  assert.equal(rentangBulan('november'), null);
  assert.equal(rentangBulan(undefined), null);
});