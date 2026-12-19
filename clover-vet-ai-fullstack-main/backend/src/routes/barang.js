import { Router } from 'express';
import { verifikasiToken, wajibPeran } from '../middleware/autentikasi.js';
import { bungkusAsync } from '../utils/bungkusAsync.js';
import { galat } from '../utils/galat.js';
import { validasiBuatBarang, validasiUbahBarang } from '../validasi/inputBarang.js';
import { buatBarang, ubahBarang, hapusBarang } from '../services/barang.js';

const router = Router();

// Harga barang menentukan tagihan, jadi hanya superadmin yang boleh mengubah (sama seperti layanan).
// Membaca daftar barang (GET /api/barang) ada di routes/tagihan.js dan terbuka untuk peran operasional.
const hanyaSuperadmin = [verifikasiToken, wajibPeran('superadmin')];

// id barang bertipe INTEGER
function ambilId(req) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1 || id > 2_147_483_647) throw galat.tidakDitemukan('Barang tidak ditemukan');
  return id;
}

function periksa(validasi) {
  if (!validasi.ok) throw galat.dataTidakValid(validasi.galat);
  return validasi.data;
}

router.post('/barang', hanyaSuperadmin, bungkusAsync(async (req, res) => {
  res.status(201).json(await buatBarang(periksa(validasiBuatBarang(req.body))));
}));

router.patch('/barang/:id', hanyaSuperadmin, bungkusAsync(async (req, res) => {
  const id = ambilId(req);
  res.json(await ubahBarang(id, periksa(validasiUbahBarang(req.body))));
}));

router.delete('/barang/:id', hanyaSuperadmin, bungkusAsync(async (req, res) => {
  await hapusBarang(ambilId(req));
  res.status(204).end();
}));

export default router;