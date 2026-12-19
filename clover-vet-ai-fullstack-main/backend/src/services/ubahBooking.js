import { pool } from '../db/pool.js';
import { perpindahanStatus, aturanBooking } from '../config/aturan.js';
import { galat } from '../utils/galat.js';
import { tanggalHariIni } from '../utils/waktu.js';
import { cekDokter } from './booking.js';
import { cekJadwal, mulaiSlot } from './ketersediaan.js';
import { detailBooking } from './bookingAdmin.js';

// Mengembalikan error kalau perpindahan tidak boleh, atau null kalau boleh
export function periksaPerpindahan(dari, ke, tanggalKedatangan, sekarang = new Date()) {
  if (!perpindahanStatus[dari]?.includes(ke)) {
    return galat.perpindahanStatusTidakValid(dari, ke);
  }
  if (ke === 'selesai' && tanggalKedatangan > tanggalHariIni(sekarang)) {
    return galat.dataTidakValid([{
      field: 'status_booking',
      pesan: 'Status selesai tidak boleh untuk tanggal yang belum tiba',
    }]);
  }
  return null;
}

export async function ubahStatusBooking(bookingId, statusBaru, sekarang = new Date()) {
  const klien = await pool.connect();
  try {
    await klien.query('BEGIN');
    // FOR UPDATE: baris dikunci supaya dua admin tidak mengubah status yang sama bersamaan
    const { rows } = await klien.query(
      `SELECT status_booking, tanggal_kedatangan::text AS tanggal
         FROM booking WHERE booking_id = $1 FOR UPDATE`,
      [bookingId],
    );
    if (rows.length === 0) throw galat.tidakDitemukan('Booking tidak ditemukan');

    const masalah = periksaPerpindahan(rows[0].status_booking, statusBaru, rows[0].tanggal, sekarang);
    if (masalah) throw masalah;

    await klien.query(
      'UPDATE booking SET status_booking = $2, diperbarui_pada = now() WHERE booking_id = $1',
      [bookingId, statusBaru],
    );
    await klien.query('COMMIT');
  } catch (err) {
    await klien.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    klien.release();
  }
  return detailBooking(bookingId);
}

// perubahan: { dokter_id?, notes? }. Field yang tidak dikirim tidak diubah.
export async function ubahBooking(bookingId, perubahan) {
  await cekDokter(perubahan.dokter_id);

  const nilai = [bookingId];
  const set = [];
  if (perubahan.dokter_id !== undefined) {
    nilai.push(perubahan.dokter_id);
    set.push(`dokter_id = $${nilai.length}`);
  }
  if (perubahan.notes !== undefined) {
    nilai.push(perubahan.notes);
    set.push(`notes = $${nilai.length}`);
  }

  const { rowCount } = await pool.query(
    `UPDATE booking SET ${set.join(', ')}, diperbarui_pada = now() WHERE booking_id = $1`,
    nilai,
  );
  if (rowCount === 0) throw galat.tidakDitemukan('Booking tidak ditemukan');
  return detailBooking(bookingId);
}

// Jadwal ulang oleh admin: tanggal, jam, layanan, dan dokter diganti sekaligus.
// Hanya untuk booking yang masih menunggu atau dikonfirmasi; hasilnya selalu dikonfirmasi,
// karena admin sudah memutuskan jadwal barunya. Aturan slot sama dengan saat membuat booking.
// data: { keperluan, tanggal_kedatangan, jam_kedatangan, dokter_id? }
export async function ubahJadwalBooking(bookingId, data, { sekarang = new Date() } = {}) {
  const { rows: daftarLayanan } = await pool.query(
    'SELECT id, jalur, aktif, bisa_dibooking FROM layanan WHERE kode = $1',
    [data.keperluan],
  );
  if (daftarLayanan.length === 0 || !daftarLayanan[0].aktif || !daftarLayanan[0].bisa_dibooking) {
    throw galat.dataTidakValid([{ field: 'keperluan', pesan: 'Layanan tidak dikenal, tidak aktif, atau tidak bisa dibooking' }]);
  }
  const layanan = daftarLayanan[0];

  await cekDokter(data.dokter_id);

  const masalah = cekJadwal({
    tanggal: data.tanggal_kedatangan, jam: data.jam_kedatangan, sekarang, lewatiBatasWaktu: true,
  });
  if (masalah.length > 0) throw galat.dataTidakValid(masalah);

  const klien = await pool.connect();
  try {
    await klien.query('BEGIN');
    const { rows } = await klien.query(
      'SELECT hewan_id, status_booking FROM booking WHERE booking_id = $1 FOR UPDATE',
      [bookingId],
    );
    if (rows.length === 0) throw galat.tidakDitemukan('Booking tidak ditemukan');
    if (!['menunggu', 'dikonfirmasi'].includes(rows[0].status_booking)) {
      throw galat.dataTidakValid([{
        field: 'status_booking',
        pesan: 'Booking yang sudah selesai atau dibatalkan tidak bisa dijadwal ulang',
      }]);
    }

    const awalSlot = mulaiSlot(data.jam_kedatangan);
    if (layanan.jalur) {
      await klien.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
        `slot:${data.tanggal_kedatangan}:${layanan.jalur}:${awalSlot}`,
      ]);
    }

    // Hewan yang sama sudah punya booking aktif lain di slot itu?
    const { rows: kembar } = await klien.query(
      `SELECT 1 FROM booking
        WHERE hewan_id = $1 AND booking_id <> $2 AND tanggal_kedatangan = $3
          AND jam_kedatangan >= $4::time
          AND jam_kedatangan < $4::time + make_interval(mins => $5::int)
          AND status_booking <> 'dibatalkan'`,
      [rows[0].hewan_id, bookingId, data.tanggal_kedatangan, awalSlot, aturanBooking.durasiSlotMenit],
    );
    if (kembar.length > 0) throw galat.duplikatBooking();

    // Kapasitas slot per jalur, tanpa menghitung booking ini sendiri
    if (layanan.jalur) {
      const { rows: [hitung] } = await klien.query(
        `SELECT COUNT(*)::int AS jumlah
           FROM booking b JOIN layanan l ON l.id = b.layanan_id
          WHERE b.booking_id <> $5 AND b.tanggal_kedatangan = $1
            AND b.jam_kedatangan >= $2::time
            AND b.jam_kedatangan < $2::time + make_interval(mins => $3::int)
            AND b.status_booking <> 'dibatalkan' AND l.jalur = $4`,
        [data.tanggal_kedatangan, awalSlot, aturanBooking.durasiSlotMenit, layanan.jalur, bookingId],
      );
      if (hitung.jumlah >= aturanBooking.kapasitasPerSlot) throw galat.slotPenuh();
    }

    const nilai = [bookingId, data.tanggal_kedatangan, data.jam_kedatangan, layanan.id];
    let setDokter = '';
    if (data.dokter_id !== undefined) {
      nilai.push(data.dokter_id);
      setDokter = `, dokter_id = $${nilai.length}`;
    }
    await klien.query(
      `UPDATE booking
          SET tanggal_kedatangan = $2, jam_kedatangan = $3, layanan_id = $4,
              status_booking = 'dikonfirmasi', diperbarui_pada = now()${setDokter}
        WHERE booking_id = $1`,
      nilai,
    );
    await klien.query('COMMIT');
  } catch (err) {
    await klien.query('ROLLBACK').catch(() => {});
    if (err.code === '23505' && err.constraint === 'uq_booking_hewan_waktu') throw galat.duplikatBooking();
    throw err;
  } finally {
    klien.release();
  }
  return detailBooking(bookingId);
}
