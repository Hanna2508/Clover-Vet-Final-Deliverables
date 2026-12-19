import { Router } from 'express';
import { bungkusAsync } from '../utils/bungkusAsync.js';
import { galat } from '../utils/galat.js';
import { batasBookingPublik, batasBacaPublik } from '../middleware/batasPublik.js';
import { validasiBookingPublik, validasiQueryKetersediaanPublik } from '../validasi/inputPublik.js';
import { referensiPublik, ketersediaanPublik, buatBookingPublik } from '../services/bookingPublik.js';

const router = Router();

// Endpoint untuk form booking di website official. Tanpa login dan tanpa kunci layanan
// (browser pelanggan tidak boleh memegang kunci), jadi dijaga pembatas per IP.

// Pilihan dropdown form (jenis hewan, ras, layanan, jam)
router.get('/publik/referensi', batasBacaPublik, bungkusAsync(async (req, res) => {
  res.json(await referensiPublik());
}));

// Slot yang masih kosong untuk satu layanan pada satu tanggal
router.get('/publik/ketersediaan', batasBacaPublik, bungkusAsync(async (req, res) => {
  const validasi = validasiQueryKetersediaanPublik(req.query);
  if (!validasi.ok) throw galat.dataTidakValid(validasi.galat);
  res.json(await ketersediaanPublik(validasi.data.keperluan, validasi.data.tanggal));
}));

// 201 = booking baru, 200 = kiriman ulang dengan idempotency_key yang sama
router.post('/publik/booking', batasBookingPublik, bungkusAsync(async (req, res) => {
  const validasi = validasiBookingPublik(req.body);
  if (!validasi.ok) throw galat.dataTidakValid(validasi.galat);
  const hasil = await buatBookingPublik(validasi.data);
  res.status(hasil.dibuatBaru ? 201 : 200).json(hasil.booking);
}));

export default router;
