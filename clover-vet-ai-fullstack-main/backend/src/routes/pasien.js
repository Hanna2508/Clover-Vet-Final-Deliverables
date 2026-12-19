import { Router } from 'express';
import { aksesOperasional, wajibPeran } from '../middleware/autentikasi.js';
import { bungkusAsync } from '../utils/bungkusAsync.js';
import { galat } from '../utils/galat.js';
import {
  validasiBuatPasien, validasiUbahPasien, validasiQueryPasien,
} from '../validasi/inputPasien.js';
import {
  daftarPasien, detailPasien, buatPasien, ubahPasien, hapusPasien,
} from '../services/pasien.js';

const router = Router();

// Diagnosa hanya untuk superadmin dan dokter; admin menerima detail pasien tanpa rekam medis
function saringRekamMedis(req, hasil) {
  if (['superadmin', 'dokter'].includes(req.pengguna.peran)) return hasil;
  const { rekam_medis: _dibuang, ...tanpa } = hasil;
  return tanpa;
}

// id yang bukan bilangan bulat positif langsung dijawab 404, tanpa menyentuh database
function ambilId(req) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1 || id > 2147483647) throw galat.tidakDitemukan('Pasien tidak ditemukan');
  return id;
}

router.get('/pasien', aksesOperasional, bungkusAsync(async (req, res) => {
  const validasi = validasiQueryPasien(req.query);
  if (!validasi.ok) throw galat.dataTidakValid(validasi.galat);
  res.json(await daftarPasien(validasi.data));
}));

router.post('/pasien', aksesOperasional, bungkusAsync(async (req, res) => {
  const validasi = validasiBuatPasien(req.body);
  if (!validasi.ok) throw galat.dataTidakValid(validasi.galat);
  res.status(201).json(saringRekamMedis(req, await buatPasien(validasi.data)));
}));

router.get('/pasien/:id', aksesOperasional, bungkusAsync(async (req, res) => {
  res.json(saringRekamMedis(req, await detailPasien(ambilId(req))));
}));

router.patch('/pasien/:id', aksesOperasional, bungkusAsync(async (req, res) => {
  const id = ambilId(req);
  const validasi = validasiUbahPasien(req.body);
  if (!validasi.ok) throw galat.dataTidakValid(validasi.galat);
  res.json(saringRekamMedis(req, await ubahPasien(id, validasi.data)));
}));

// Menghapus data bersifat permanen, jadi hanya superadmin
router.delete('/pasien/:id', aksesOperasional, wajibPeran('superadmin'), bungkusAsync(async (req, res) => {
  await hapusPasien(ambilId(req));
  res.status(204).end();
}));

export default router;
