import { Router } from 'express';
import { verifikasiToken, wajibPeran } from '../middleware/autentikasi.js';
import { batasLogin } from '../middleware/batasLogin.js';
import { bungkusAsync } from '../utils/bungkusAsync.js';
import { galat } from '../utils/galat.js';
import {
  validasiBuatPengguna, validasiUbahPengguna, validasiResetKataSandi,
  validasiGantiKataSandi, validasiQueryPengguna,
} from '../validasi/inputPengguna.js';
import {
  daftarPengguna, detailPengguna, tambahPengguna, ubahPengguna,
  aturUlangKataSandi, gantiKataSandiSendiri,
} from '../services/pengguna.js';

const router = Router();

// Kelola akun login hanya untuk superadmin. Dipasang per route (bukan router.use)
// supaya route lain di /api tidak ikut terkunci.
const hanyaSuperadmin = [verifikasiToken, wajibPeran('superadmin')];

function ambilId(req) {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) throw galat.tidakDitemukan('Pengguna tidak ditemukan');
  return id;
}

router.get('/pengguna', hanyaSuperadmin, bungkusAsync(async (req, res) => {
  const validasi = validasiQueryPengguna(req.query);
  if (!validasi.ok) throw galat.dataTidakValid(validasi.galat);
  res.json(await daftarPengguna(validasi.data));
}));

router.post('/pengguna', hanyaSuperadmin, bungkusAsync(async (req, res) => {
  const validasi = validasiBuatPengguna(req.body);
  if (!validasi.ok) throw galat.dataTidakValid(validasi.galat);
  res.status(201).json(await tambahPengguna(validasi.data));
}));

router.get('/pengguna/:id', hanyaSuperadmin, bungkusAsync(async (req, res) => {
  res.json(await detailPengguna(ambilId(req)));
}));

router.patch('/pengguna/:id', hanyaSuperadmin, bungkusAsync(async (req, res) => {
  const id = ambilId(req);
  const validasi = validasiUbahPengguna(req.body);
  if (!validasi.ok) throw galat.dataTidakValid(validasi.galat);
  res.json(await ubahPengguna(id, validasi.data, Number(req.pengguna.id)));
}));

// Superadmin mengatur ulang kata sandi akun lain (mis. karyawan lupa kata sandi)
router.put('/pengguna/:id/kata-sandi', hanyaSuperadmin, bungkusAsync(async (req, res) => {
  const id = ambilId(req);
  const validasi = validasiResetKataSandi(req.body);
  if (!validasi.ok) throw galat.dataTidakValid(validasi.galat);
  res.json(await aturUlangKataSandi(id, validasi.data.kata_sandi));
}));

// Semua pengguna yang sudah login boleh mengganti kata sandinya sendiri.
// Percobaan salah ikut dibatasi seperti login.
router.post('/auth/ganti-kata-sandi', batasLogin, verifikasiToken, bungkusAsync(async (req, res) => {
  const validasi = validasiGantiKataSandi(req.body);
  if (!validasi.ok) throw galat.dataTidakValid(validasi.galat);
  const { kata_sandi_lama: lama, kata_sandi_baru: baru } = validasi.data;
  res.json(await gantiKataSandiSendiri(Number(req.pengguna.id), lama, baru));
}));

export default router;