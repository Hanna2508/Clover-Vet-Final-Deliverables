import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { buatVerifikasiToken, wajibPeran } from './autentikasi.js';

process.env.JWT_RAHASIA = 'rahasia-untuk-tes';

const buatToken = (opsi = {}, rahasia = process.env.JWT_RAHASIA) =>
  jwt.sign({ sub: '1', nama_pengguna: 'uji', peran: 'admin' }, rahasia, opsi);

// cariAkun palsu, supaya tes tidak butuh database
const akun = { nama_pengguna: 'uji', peran: 'admin', karyawan_id: null, versi_token: 0 };
async function jalankan(header, cariAkun = async () => akun) {
  const req = { get: () => header };
  let hasil;
  await buatVerifikasiToken(cariAkun)(req, {}, (err) => { hasil = err ?? 'lanjut'; });
  return { hasil, req };
}

test('token valid: diteruskan dan data pengguna terisi', async () => {
  const { hasil, req } = await jalankan(`Bearer ${buatToken()}`);
  assert.equal(hasil, 'lanjut');
  assert.equal(req.pengguna.peran, 'admin');
  assert.equal(req.pengguna.nama_pengguna, 'uji');
});

test('tanpa header: 401', async () => {
  const { hasil } = await jalankan(undefined);
  assert.equal(hasil.status, 401);
  assert.equal(hasil.kode, 'TOKEN_TIDAK_VALID');
});

test('bukan skema Bearer: 401', async () => {
  assert.equal((await jalankan(`Basic ${buatToken()}`)).hasil.status, 401);
});

test('token dari rahasia lain: 401', async () => {
  assert.equal((await jalankan(`Bearer ${buatToken({}, 'rahasia-lain')}`)).hasil.status, 401);
});

test('token kedaluwarsa: 401', async () => {
  assert.equal((await jalankan(`Bearer ${buatToken({ expiresIn: -10 })}`)).hasil.status, 401);
});

test('akun nonaktif: 401 walau token masih berlaku', async () => {
  const { hasil } = await jalankan(`Bearer ${buatToken()}`, async () => null);
  assert.equal(hasil.status, 401);
});

test('peran diambil dari database, bukan dari isi token', async () => {
  const { req } = await jalankan(`Bearer ${buatToken()}`, async () => ({ ...akun, peran: 'dokter' }));
  assert.equal(req.pengguna.peran, 'dokter');
});

test('versi token lama (kata sandi sudah diganti): 401', async () => {
  const { hasil } = await jalankan(`Bearer ${buatToken()}`, async () => ({ ...akun, versi_token: 1 }));
  assert.equal(hasil.status, 401);
});

test('peran tidak berhak: 403', () => {
  let hasil;
  wajibPeran('superadmin')({ pengguna: { peran: 'admin' } }, {}, (err) => { hasil = err ?? 'lanjut'; });
  assert.equal(hasil.status, 403);
  assert.equal(hasil.kode, 'AKSES_DITOLAK');
});

test('peran berhak: diteruskan', () => {
  let hasil;
  wajibPeran('superadmin', 'admin')({ pengguna: { peran: 'superadmin' } }, {}, (err) => { hasil = err ?? 'lanjut'; });
  assert.equal(hasil, 'lanjut');
});