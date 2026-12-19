import { Router } from 'express';
import { aksesOperasional } from '../middleware/autentikasi.js';
import { bungkusAsync } from '../utils/bungkusAsync.js';
import { galat } from '../utils/galat.js';
import { validasiQueryAktif } from '../validasi/queryReferensi.js';
import { daftarLayanan, daftarDokter, dataReferensi } from '../services/referensi.js';

const router = Router();

function ambilFilterAktif(req) {
  const validasi = validasiQueryAktif(req.query);
  if (!validasi.ok) throw galat.dataTidakValid(validasi.galat);
  return validasi.data;
}

router.get('/layanan', aksesOperasional, bungkusAsync(async (req, res) => {
  res.json(await daftarLayanan(ambilFilterAktif(req)));
}));

router.get('/dokter', aksesOperasional, bungkusAsync(async (req, res) => {
  res.json(await daftarDokter(ambilFilterAktif(req)));
}));

router.get('/referensi', aksesOperasional, (req, res) => {
  res.json(dataReferensi());
});

export default router;