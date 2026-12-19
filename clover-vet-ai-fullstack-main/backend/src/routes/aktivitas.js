import { Router } from 'express';
import { verifikasiToken, wajibPeran } from '../middleware/autentikasi.js';
import { bungkusAsync } from '../utils/bungkusAsync.js';
import { galat } from '../utils/galat.js';
import { validasiQueryAktivitas } from '../validasi/queryAktivitas.js';
import { daftarAktivitas } from '../services/aktivitas.js';

const router = Router();

// Log aktivitas karyawan hanya boleh dilihat superadmin.
// Filter opsional: ?pengguna_id=3 &aksi=tagihan. &tanggal_dari=2026-12-01 &tanggal_sampai=2026-12-13 &halaman=1 &per_halaman=20
router.get('/aktivitas', verifikasiToken, wajibPeran('superadmin'), bungkusAsync(async (req, res) => {
  const validasi = validasiQueryAktivitas(req.query);
  if (!validasi.ok) throw galat.dataTidakValid(validasi.galat);
  res.json(await daftarAktivitas(validasi.data));
}));

export default router;
