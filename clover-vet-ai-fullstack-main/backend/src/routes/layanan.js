import { Router } from 'express';
import { verifikasiToken, wajibPeran, aksesOperasional } from '../middleware/autentikasi.js';
import { bungkusAsync } from '../utils/bungkusAsync.js';
import { galat } from '../utils/galat.js';
import {
  validasiBuatLayanan, validasiUbahLayanan, validasiBuatKategori, validasiUbahKategori,
} from '../validasi/inputLayanan.js';
import {
  detailLayanan, buatLayanan, ubahLayanan, hapusLayanan,
  daftarKategori, buatKategori, ubahKategori, hapusKategori,
} from '../services/layanan.js';

const router = Router();

// Harga layanan menentukan tagihan dan kategori menentukan gaji, jadi hanya superadmin yang boleh mengubah.
// Membaca (dropdown di form tagihan/booking) terbuka untuk peran operasional.
// Daftar layanan (GET /api/layanan) ada di routes/referensi.js.
const hanyaSuperadmin = [verifikasiToken, wajibPeran('superadmin')];

// id layanan dan kategori bertipe SMALLINT
function ambilId(req, pesan) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1 || id > 32767) throw galat.tidakDitemukan(pesan);
  return id;
}

function periksa(validasi) {
  if (!validasi.ok) throw galat.dataTidakValid(validasi.galat);
  return validasi.data;
}

// ---------- Layanan ----------
router.get('/layanan/:id', aksesOperasional, bungkusAsync(async (req, res) => {
  res.json(await detailLayanan(ambilId(req, 'Layanan tidak ditemukan')));
}));

router.post('/layanan', hanyaSuperadmin, bungkusAsync(async (req, res) => {
  res.status(201).json(await buatLayanan(periksa(validasiBuatLayanan(req.body))));
}));

router.patch('/layanan/:id', hanyaSuperadmin, bungkusAsync(async (req, res) => {
  const id = ambilId(req, 'Layanan tidak ditemukan');
  res.json(await ubahLayanan(id, periksa(validasiUbahLayanan(req.body))));
}));

router.delete('/layanan/:id', hanyaSuperadmin, bungkusAsync(async (req, res) => {
  await hapusLayanan(ambilId(req, 'Layanan tidak ditemukan'));
  res.status(204).end();
}));

// ---------- Kategori layanan ----------
router.get('/kategori-layanan', aksesOperasional, bungkusAsync(async (req, res) => {
  res.json(await daftarKategori());
}));

router.post('/kategori-layanan', hanyaSuperadmin, bungkusAsync(async (req, res) => {
  res.status(201).json(await buatKategori(periksa(validasiBuatKategori(req.body))));
}));

router.patch('/kategori-layanan/:id', hanyaSuperadmin, bungkusAsync(async (req, res) => {
  const id = ambilId(req, 'Kategori tidak ditemukan');
  res.json(await ubahKategori(id, periksa(validasiUbahKategori(req.body))));
}));

router.delete('/kategori-layanan/:id', hanyaSuperadmin, bungkusAsync(async (req, res) => {
  await hapusKategori(ambilId(req, 'Kategori tidak ditemukan'));
  res.status(204).end();
}));

export default router;