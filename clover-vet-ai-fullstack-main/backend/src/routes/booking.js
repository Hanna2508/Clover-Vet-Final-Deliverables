import { Router } from 'express';
import { aksesOperasional } from '../middleware/autentikasi.js';
import { bungkusAsync } from '../utils/bungkusAsync.js';
import { galat } from '../utils/galat.js';
import { validasiQueryDaftarBooking } from '../validasi/queryBooking.js';
import {
  validasiBookingAdmin, validasiUbahBooking, validasiUbahStatus, validasiJadwalBooking,
} from '../validasi/inputAdmin.js';
import { daftarBooking, detailBooking } from '../services/bookingAdmin.js';
import { buatBooking } from '../services/booking.js';
import { ubahBooking, ubahStatusBooking, ubahJadwalBooking } from '../services/ubahBooking.js';

const router = Router();

// Format kode yang tidak mungkin ada langsung dijawab 404, tanpa menyentuh database
function ambilBookingId(req) {
  const id = req.params.booking_id.toUpperCase();
  if (!/^CVB-[0-9]{4,}$/.test(id)) throw galat.tidakDitemukan('Booking tidak ditemukan');
  return id;
}

router.get('/booking', aksesOperasional, bungkusAsync(async (req, res) => {
  const validasi = validasiQueryDaftarBooking(req.query);
  if (!validasi.ok) throw galat.dataTidakValid(validasi.galat);
  res.json(await daftarBooking(validasi.data));
}));

router.post('/booking', aksesOperasional, bungkusAsync(async (req, res) => {
  const validasi = validasiBookingAdmin(req.body);
  if (!validasi.ok) throw galat.dataTidakValid(validasi.galat);
  const hasil = await buatBooking(
    { ...validasi.data, dibuat_oleh: req.pengguna.id },
    { lewatiBatasWaktu: true },
  );
  res.status(hasil.dibuatBaru ? 201 : 200).json(await detailBooking(hasil.booking_id));
}));

router.get('/booking/:booking_id', aksesOperasional, bungkusAsync(async (req, res) => {
  res.json(await detailBooking(ambilBookingId(req)));
}));

router.patch('/booking/:booking_id', aksesOperasional, bungkusAsync(async (req, res) => {
  const id = ambilBookingId(req);
  const validasi = validasiUbahBooking(req.body);
  if (!validasi.ok) throw galat.dataTidakValid(validasi.galat);
  res.json(await ubahBooking(id, validasi.data));
}));

router.patch('/booking/:booking_id/status', aksesOperasional, bungkusAsync(async (req, res) => {
  const id = ambilBookingId(req);
  const validasi = validasiUbahStatus(req.body);
  if (!validasi.ok) throw galat.dataTidakValid(validasi.galat);
  res.json(await ubahStatusBooking(id, validasi.data.status_booking));
}));

router.patch('/booking/:booking_id/jadwal', aksesOperasional, bungkusAsync(async (req, res) => {
  const id = ambilBookingId(req);
  const validasi = validasiJadwalBooking(req.body);
  if (!validasi.ok) throw galat.dataTidakValid(validasi.galat);
  res.json(await ubahJadwalBooking(id, validasi.data));
}));

export default router;