// GET /api/chatbot/layanan
// Daftar harga layanan untuk chatbot (AE). Dilindungi X-Service-Key.
// Query opsional: ?kategori=grooming &spesies=kucing &q=vaksin

import { Router } from 'express';
import { pool } from '../db/pool.js';
import { kunciLayanan } from '../middleware/kunciLayanan.js';
import { bungkusAsync } from '../utils/bungkusAsync.js';
import { aturanBooking } from '../config/aturan.js';

const router = Router();

// Layanan yang bisa dibooking (tabel layanan, bukan harga_layanan)
async function ambilLayananBooking() {
  const { rows } = await pool.query(
    'SELECT kode, nama, jalur FROM layanan WHERE aktif = TRUE AND bisa_dibooking = TRUE ORDER BY id',
  );
  return rows;
}

router.get('/chatbot/layanan', kunciLayanan, bungkusAsync(async (req, res) => {
  const { kategori, spesies, q } = req.query;
  const kondisi = ['aktif = TRUE'];
  const nilai = [];

  if (kategori) {
    nilai.push(String(kategori).toLowerCase());
    kondisi.push(`kategori = $${nilai.length}`);
  }

  if (spesies) {
    // selain kucing/anjing dianggap "lainnya" (hamster, kelinci, dst.)
    const s = String(spesies).toLowerCase();
    nilai.push(['kucing', 'anjing'].includes(s) ? s : 'lainnya');
    kondisi.push(`$${nilai.length}::text = ANY(spesies)`);
  }

  if (q) {
    nilai.push(`%${String(q)}%`);
    kondisi.push(`(nama ILIKE $${nilai.length} OR catatan ILIKE $${nilai.length})`);
  }

  const hasil = await pool.query(
    `SELECT id, service_id, kategori, nama, spesies, harga::integer AS harga, harga_normal::integer AS harga_normal, satuan,
            keterangan_promo, catatan, status, show_price
       FROM harga_layanan
      WHERE ${kondisi.join(' AND ')}
      ORDER BY kategori, nama`,
    nilai,
  );

  res.json({ total: hasil.rowCount, data: hasil.rows });
}));

// GET /api/chatbot/layanan-booking
// Pemetaan layanan untuk booking: kode ini yang dipakai di /api/availability dan /api/bookings.
router.get('/chatbot/layanan-booking', kunciLayanan, bungkusAsync(async (req, res) => {
  const data = await ambilLayananBooking();
  res.json({ total: data.length, data });
}));

// GET /api/config
// Aturan booking + layanan aktif, dibaca chatbot lewat fetch_config().
router.get('/config', kunciLayanan, bungkusAsync(async (req, res) => {
  res.json({
    zona_waktu: aturanBooking.zonaWaktu,
    jam_buka: aturanBooking.jamBuka,
    slot_terakhir: aturanBooking.slotTerakhir,
    durasi_slot_menit: aturanBooking.durasiSlotMenit,
    kapasitas_per_slot: aturanBooking.kapasitasPerSlot,
    batas_minimal_jam: aturanBooking.batasMinimalJam,
    batas_maksimal_hari: aturanBooking.batasMaksimalHari,
    layanan: await ambilLayananBooking(),
  });
}));

export default router;