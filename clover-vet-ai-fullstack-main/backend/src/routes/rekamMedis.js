import { Router } from 'express';
import { aksesKlinis } from '../middleware/autentikasi.js';
import { bungkusAsync } from '../utils/bungkusAsync.js';
import { galat } from '../utils/galat.js';
import {
  validasiBuatRekamMedis, validasiUbahRekamMedis, validasiQueryRekamMedis,
} from '../validasi/inputRekamMedis.js';
import {
  daftarRekamMedis, detailRekamMedis, buatRekamMedis, ubahRekamMedis, finalisasiRekamMedis,
} from '../services/rekamMedis.js';

const router = Router();

// Format nomor yang tidak mungkin ada langsung dijawab 404, tanpa menyentuh database
function ambilNoRm(req) {
  const no = req.params.no_rm.toUpperCase();
  if (!/^RM-[0-9]{4,}$/.test(no)) throw galat.tidakDitemukan('Rekam medis tidak ditemukan');
  return no;
}

router.get('/rekam-medis', aksesKlinis, bungkusAsync(async (req, res) => {
  const validasi = validasiQueryRekamMedis(req.query);
  if (!validasi.ok) throw galat.dataTidakValid(validasi.galat);
  res.json(await daftarRekamMedis(validasi.data));
}));

router.post('/rekam-medis', aksesKlinis, bungkusAsync(async (req, res) => {
  const validasi = validasiBuatRekamMedis(req.body);
  if (!validasi.ok) throw galat.dataTidakValid(validasi.galat);
  res.status(201).json(await buatRekamMedis(validasi.data, req.pengguna.id));
}));

router.get('/rekam-medis/:no_rm', aksesKlinis, bungkusAsync(async (req, res) => {
  res.json(await detailRekamMedis(ambilNoRm(req)));
}));

// Rekam medis sengaja tidak bisa dihapus (hanya tambah, lihat, ubah)
router.patch('/rekam-medis/:no_rm', aksesKlinis, bungkusAsync(async (req, res) => {
  const noRm = ambilNoRm(req);
  const validasi = validasiUbahRekamMedis(req.body);
  if (!validasi.ok) throw galat.dataTidakValid(validasi.galat);
  res.json(await ubahRekamMedis(noRm, validasi.data));
}));

// Kunci rekam medis (dokter dan superadmin)
router.post('/rekam-medis/:no_rm/finalisasi', aksesKlinis, bungkusAsync(async (req, res) => {
  res.json(await finalisasiRekamMedis(ambilNoRm(req), req.pengguna.id));
}));

export default router;
