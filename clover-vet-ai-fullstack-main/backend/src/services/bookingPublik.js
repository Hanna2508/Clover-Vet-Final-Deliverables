import { pool } from '../db/pool.js';
import { aturanBooking } from '../config/aturan.js';
import { GalatAplikasi } from '../utils/galat.js';
import { tanggalHariIni } from '../utils/waktu.js';
import { buatBooking } from './booking.js';
import { ambilKetersediaan } from './ketersediaan.js';
import { dataReferensi } from './referensi.js';

// Satu nomor HP hanya boleh punya sekian booking website yang masih menunggu konfirmasi.
// Tanpa ini, satu orang bisa menahan semua slot 14 hari ke depan dengan form publik.
const maksMenunggu = () => Number(process.env.PUBLIK_MAKS_MENUNGGU) || 3;

// Pilihan untuk form: hanya yang perlu bagi pelanggan (tanpa harga, dokter, atau data internal)
export async function referensiPublik() {
  const ref = dataReferensi();
  const { rows } = await pool.query(
    'SELECT kode, nama FROM layanan WHERE aktif = TRUE AND bisa_dibooking = TRUE ORDER BY id',
  );
  return {
    jenis_hewan: ref.jenis_hewan,
    ras_per_jenis: ref.ras_per_jenis,
    jenis_kelamin: ref.jenis_kelamin,
    satuan_umur: ref.satuan_umur,
    layanan: rows,
    jam_buka: aturanBooking.jamBuka,
    slot_terakhir: aturanBooking.slotTerakhir,
    durasi_slot_menit: aturanBooking.durasiSlotMenit,
    batas_minimal_jam: aturanBooking.batasMinimalJam,
    batas_maksimal_hari: aturanBooking.batasMaksimalHari,
  };
}

// Sama dengan GET /api/availability milik chatbot, tapi memakai nama field bahasa Indonesia
export async function ketersediaanPublik(keperluan, tanggal) {
  try {
    const hasil = await ambilKetersediaan(keperluan, tanggal);
    return {
      tanggal: hasil.date,
      keperluan: hasil.service,
      slot: hasil.slots.map((s) => ({ jam: s.time, tersedia: s.available })),
    };
  } catch (err) {
    if (err?.kode === 'DATA_TIDAK_VALID' && Array.isArray(err.detail?.fields)) {
      const peta = { service: 'keperluan', date: 'tanggal' };
      err.detail.fields = err.detail.fields.map((f) => ({ ...f, field: peta[f.field] ?? f.field }));
    }
    throw err;
  }
}

// 0812... atau +62812... -> 62812... (format wa.me). null kalau belum diatur.
function nomorWhatsApp() {
  const digit = (process.env.NOMOR_WA_KLINIK || '').replace(/\D/g, '');
  if (!digit) return null;
  return digit.startsWith('0') ? `62${digit.slice(1)}` : digit;
}

const tanggalIndonesia = (tanggal) =>
  new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(`${tanggal}T00:00:00Z`));

// Tombol "Konfirmasi lewat WhatsApp" di website: membuka chat ke nomor klinik dengan pesan siap kirim.
// Pesan memuat kode booking supaya chatbot bisa mengenali booking mana yang dikonfirmasi.
export function buatKonfirmasiWhatsApp(b) {
  const nomor = nomorWhatsApp();
  if (!nomor) return null;
  const pesan = `Halo Clover Vet, saya ingin konfirmasi booking ${b.booking_id} atas nama ${b.nama_owner} `
    + `untuk ${b.nama_hewan} (${b.layanan_nama}) pada ${tanggalIndonesia(b.tanggal_kedatangan)} pukul ${b.jam_kedatangan}.`;
  return { nomor, pesan, tautan: `https://wa.me/${nomor}?text=${encodeURIComponent(pesan)}` };
}

// data = keluaran validasiBookingPublik
export async function buatBookingPublik(data, sekarang = new Date()) {
  // Kirim ulang dengan kunci yang sama bukan booking baru, jadi tidak ikut dibatasi
  const { rows: lama } = await pool.query('SELECT 1 FROM booking WHERE idempotency_key = $1', [data.idempotency_key]);
  if (lama.length === 0) {
    const { rows: [menunggu] } = await pool.query(
      `SELECT COUNT(*)::int AS jumlah
         FROM booking b JOIN pemilik p ON p.id = b.pemilik_id
        WHERE p.no_hp = $1 AND b.saluran = 'form_website'
          AND b.status_booking = 'menunggu' AND b.tanggal_kedatangan >= $2`,
      [data.no_hp, tanggalHariIni(sekarang)],
    );
    if (menunggu.jumlah >= maksMenunggu()) {
      throw new GalatAplikasi(
        429,
        'BATAS_BOOKING_MENUNGGU',
        `Masih ada ${menunggu.jumlah} booking yang menunggu konfirmasi untuk nomor ini. `
        + 'Konfirmasi lewat WhatsApp atau hubungi klinik.',
      );
    }
  }

  const hasil = await buatBooking(data, { sekarang });

  // Hanya data yang baru saja dikirim pelanggan sendiri yang dikembalikan
  const { rows: [b] } = await pool.query(
    `SELECT b.booking_id, b.status_booking, b.tanggal_kedatangan::text AS tanggal_kedatangan,
            left(b.jam_kedatangan::text, 5) AS jam_kedatangan,
            h.nama_hewan, p.nama_owner, l.kode AS layanan_kode, l.nama AS layanan_nama
       FROM booking b
       JOIN pemilik p ON p.id = b.pemilik_id
       JOIN hewan h   ON h.id = b.hewan_id
       JOIN layanan l ON l.id = b.layanan_id
      WHERE b.booking_id = $1`,
    [hasil.booking_id],
  );
  return {
    dibuatBaru: hasil.dibuatBaru,
    booking: {
      booking_id: b.booking_id,
      status_booking: b.status_booking,
      tanggal_kedatangan: b.tanggal_kedatangan,
      jam_kedatangan: b.jam_kedatangan,
      nama_hewan: b.nama_hewan,
      keperluan: { kode: b.layanan_kode, nama: b.layanan_nama },
      konfirmasi_whatsapp: buatKonfirmasiWhatsApp(b),
    },
  };
}
