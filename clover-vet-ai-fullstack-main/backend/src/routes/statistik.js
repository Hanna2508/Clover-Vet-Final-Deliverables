import { Router } from 'express';
import { verifikasiToken } from '../middleware/autentikasi.js';
import { bungkusAsync } from '../utils/bungkusAsync.js';
import { galat } from '../utils/galat.js';
import { validasiQueryStatistik, validasiQueryKunjungan } from '../validasi/queryStatistik.js';
import { ringkasanDashboard, statistikBooking, statistikKunjungan, saringKeuangan } from '../services/statistik.js';

const router = Router();

// Halaman depan dashboard: kartu, dan jadwal & antrean hari ini
router.get('/ringkasan', verifikasiToken, bungkusAsync(async (req, res) => {
  res.json(saringKeuangan(await ringkasanDashboard(), req.pengguna.peran));
}));

// Tab Statistik Booking
router.get('/statistik/booking', verifikasiToken, bungkusAsync(async (req, res) => {
  const validasi = validasiQueryStatistik(req.query);
  if (!validasi.ok) throw galat.dataTidakValid(validasi.galat);
  res.json(await statistikBooking(validasi.data));
}));

// Grafik kunjungan dashboard per hari, dari data booking (periode tgl 26 bulan sebelumnya sampai tgl 25)
router.get('/statistik/kunjungan', verifikasiToken, bungkusAsync(async (req, res) => {
  const validasi = validasiQueryKunjungan(req.query);
  if (!validasi.ok) throw galat.dataTidakValid(validasi.galat);
  res.json(await statistikKunjungan(validasi.data));
}));

export default router;