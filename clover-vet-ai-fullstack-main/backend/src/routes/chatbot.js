import { Router } from 'express';
import { z } from 'zod';
import { kunciLayanan } from '../middleware/kunciLayanan.js';
import { bungkusAsync } from '../utils/bungkusAsync.js';
import { galat } from '../utils/galat.js';
import {
  tanggalAda, validasiBookingChatbot, petaBalik,
} from '../validasi/skemaBooking.js';
import { ambilKetersediaan } from '../services/ketersediaan.js';
import { buatBooking } from '../services/booking.js';
import { POLA_ROOM_ID } from '../validasi/inputChat.js';
import {
  bacaSesi, gabungData, tutupSesi, batalkanSesi, sesiSelesaiTerakhir, sesiKeNamaChatbot,
} from '../services/sesi.js';
import { validasiKirimanSesi, validasiBookingDariSesi } from '../validasi/inputSesi.js';

const router = Router();

// Untuk AE mengecek bahwa kunci layanan mereka benar
router.get('/chatbot/ping', kunciLayanan, (req, res) => {
  res.json({ status: 'ok', pesan: 'Kunci layanan benar' });
});

const skemaQueryKetersediaan = z.object({
  service: z.string().trim().toLowerCase().regex(/^[a-z_]+$/, 'Kode layanan tidak valid'),
  date: z.string().refine(tanggalAda, 'Tanggal tidak valid (format YYYY-MM-DD)'),
});

router.get('/availability', kunciLayanan, bungkusAsync(async (req, res) => {
  const hasil = skemaQueryKetersediaan.safeParse(req.query);
  if (!hasil.success) {
    throw galat.dataTidakValid(
      hasil.error.issues.map((i) => ({
        field: i.path.join('.'),
        pesan: i.code === 'invalid_type' ? 'Wajib diisi' : i.message,
      })),
    );
  }
  res.json(await ambilKetersediaan(hasil.data.service, hasil.data.date));
}));

// Error dari logika booking memakai nama field DS; chatbot memakai nama AE
function keNamaChatbot(err) {
  if (err?.kode === 'DATA_TIDAK_VALID' && Array.isArray(err.detail?.fields)) {
    err.detail.fields = err.detail.fields.map((f) => ({ ...f, field: petaBalik[f.field] ?? f.field }));
  }
  return err;
}

router.post('/bookings', kunciLayanan, bungkusAsync(async (req, res) => {
  const validasi = validasiBookingChatbot(req.body);
  if (!validasi.ok) {
    // Hanya nama field dan alasannya (tanpa isi data), supaya kelihatan kenapa booking ditolak
    console.warn('Booking chatbot ditolak (validasi):', JSON.stringify(validasi.galat));
    throw galat.dataTidakValid(validasi.galat);
  }

  try {
    const booking = await buatBooking(validasi.data);
    res.status(booking.dibuatBaru ? 201 : 200).json({
      booking_id: booking.booking_id,
      booking_code: booking.booking_id,
      status: booking.status_booking,
    });
  } catch (err) {
    console.warn('Booking chatbot ditolak:', err?.kode, JSON.stringify(err?.detail?.fields ?? []));
    throw keNamaChatbot(err);    
  }
}));

// ---------- Sesi percakapan: progres booking yang disimpan ----------
function ambilRoomId(req) {
  if (!POLA_ROOM_ID.test(req.params.room_id)) throw galat.tidakDitemukan('Percakapan tidak ditemukan');
  return req.params.room_id;
}

router.get('/chatbot/sesi/:room_id', kunciLayanan, bungkusAsync(async (req, res) => {
  res.json({ sesi: sesiKeNamaChatbot(await bacaSesi(ambilRoomId(req))) });
}));

router.patch('/chatbot/sesi/:room_id', kunciLayanan, bungkusAsync(async (req, res) => {
  const roomId = ambilRoomId(req);
  const sesiLama = await bacaSesi(roomId);
  const validasi = validasiKirimanSesi(req.body, sesiLama?.data);
  if (!validasi.ok) throw galat.dataTidakValid(validasi.galat);

  const sesi = await gabungData(roomId, validasi.data, {
    fieldDitanya: validasi.fieldDitanya,
    tahap: validasi.tahap,
  });
  res.json({ sesi: sesiKeNamaChatbot(sesi) });
}));

router.post('/chatbot/sesi/:room_id/selesai', kunciLayanan, bungkusAsync(async (req, res) => {
  const roomId = ambilRoomId(req);
  const sesi = await bacaSesi(roomId);
  if (!sesi) {
    // Diulang setelah sukses (mis. timeout di sisi AE-2): jawab dengan booking yang sama
    const baru = await sesiSelesaiTerakhir(roomId);
    if (baru) {
      return res.json({
        booking_id: baru.booking_id,
        booking_code: baru.booking_id,
        status: baru.status_booking,
        sudah_selesai: true,
      });
    }
    throw galat.tidakDitemukan('Sesi aktif tidak ditemukan');
  }

  const validasi = validasiBookingDariSesi(sesi, req.body?.channel);
  if (!validasi.ok) throw galat.dataTidakValid(validasi.galat);

  // Kalau gagal di sini (mis. slot penuh), sesi tetap aktif supaya chatbot bisa menanyakan jam lain
  const booking = await buatBooking(validasi.data);
  await tutupSesi(sesi.id, 'selesai', booking.booking_id);

  res.status(booking.dibuatBaru ? 201 : 200).json({
    booking_id: booking.booking_id,
    booking_code: booking.booking_id,
    status: booking.status_booking,
  });
}));

router.post('/chatbot/sesi/:room_id/batal', kunciLayanan, bungkusAsync(async (req, res) => {
  res.json({ dibatalkan: await batalkanSesi(ambilRoomId(req)) });
}));

export default router;