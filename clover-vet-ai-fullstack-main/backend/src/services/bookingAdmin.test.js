import test from 'node:test';
import assert from 'node:assert/strict';
import { bangunFilter, escapeLike } from './bookingAdmin.js';

test('tanpa filter: tidak ada WHERE', () => {
  assert.deepEqual(bangunFilter({}), { where: '', nilai: [] });
});

test('dua filter digabung dengan AND dan nomor parameter berurutan', () => {
  const { where, nilai } = bangunFilter({ status_booking: 'menunggu', saluran: 'admin_whatsapp' });
  assert.equal(where, 'WHERE b.status_booking = $1 AND b.saluran = $2');
  assert.deepEqual(nilai, ['menunggu', 'admin_whatsapp']);
});

test('karakter khusus pencarian di-escape', () => {
  assert.equal(escapeLike('50%_a\\b'), '50\\%\\_a\\\\b');
  const { where, nilai } = bangunFilter({ q: 'rina' });
  assert.equal(nilai.length, 1);
  assert.equal(nilai[0], '%rina%');
  assert.match(where, /b\.booking_id ILIKE \$1/);
});

test('pencarian berupa nomor HP juga mencocokkan bentuk bakunya', () => {
  const { where, nilai } = bangunFilter({ q: '+62 812-3456-7890' });
  assert.equal(nilai[1], '081234567890');
  assert.match(where, /p\.no_hp = \$2/);
});