import { pool } from '../db/pool.js';
import { aturanBooking } from '../config/aturan.js';
import { galat } from '../utils/galat.js';
import { normalisasiKodeLayananBooking } from '../utils/layananBooking.js';
import {
  jamKeMenit, menitKeJam, tanggalHariIni, tambahHari, waktuSlot,
} from '../utils/waktu.js';

// ["09:00", "09:30", ..., "20:00"]
export function buatDaftarSlot() {
  const daftar = [];
  const akhir = jamKeMenit(aturanBooking.slotTerakhir);
  for (let m = jamKeMenit(aturanBooking.jamBuka); m <= akhir; m += aturanBooking.durasiSlotMenit) {
    daftar.push(menitKeJam(m));
  }
  return daftar;
}

// Jam kedatangan boleh menit berapa pun, selama di dalam jam operasional
// (dari jam buka sampai akhir slot terakhir)
export function jamDalamOperasional(jam) {
  const menit = jamKeMenit(jam);
  return menit >= jamKeMenit(aturanBooking.jamBuka)
    && menit < jamKeMenit(aturanBooking.slotTerakhir) + aturanBooking.durasiSlotMenit;
}

// Jam awal slot tempat sebuah jam kedatangan jatuh: "14:12" -> "14:00"
export function mulaiSlot(jam) {
  const buka = jamKeMenit(aturanBooking.jamBuka);
  const durasi = aturanBooking.durasiSlotMenit;
  return menitKeJam(buka + Math.floor((jamKeMenit(jam) - buka) / durasi) * durasi);
}

// Mengembalikan teks alasan kalau tanggal di luar rentang, atau null kalau boleh
export function cekRentangTanggal(tanggal, sekarang = new Date()) {
  const hariIni = tanggalHariIni(sekarang);
  if (tanggal < hariIni) return 'Tanggal sudah lewat';
  if (tanggal > tambahHari(hariIni, aturanBooking.batasMaksimalHari)) {
    return `Maksimal ${aturanBooking.batasMaksimalHari} hari ke depan`;
  }
  return null;
}

// terisi: { "10:30": 1 } = jumlah booking aktif per slot (kunci = jam awal slot) pada jalur layanan itu
// tanpaKapasitas: true untuk layanan berjalur kosong (kapasitas tidak dicek)
export function hitungSlot({ tanggal, terisi = {}, tanpaKapasitas = false, sekarang = new Date() }) {
  const batasPalingAwal = sekarang.getTime() + aturanBooking.batasMinimalJam * 3600 * 1000;
  return buatDaftarSlot().map((jam) => {
    const cukupWaktu = waktuSlot(tanggal, jam).getTime() >= batasPalingAwal;
    const adaKapasitas = tanpaKapasitas || (terisi[jam] ?? 0) < aturanBooking.kapasitasPerSlot;
    return { time: jam, available: cukupWaktu && adaKapasitas };
  });
}

export async function ambilKetersediaan(kodeLayanan, tanggal, sekarang = new Date()) {
  const kodeKanonik = normalisasiKodeLayananBooking(kodeLayanan);
  const { rows: layanan } = await pool.query(
    'SELECT id, kode, jalur, aktif, bisa_dibooking FROM layanan WHERE kode = $1',
    [kodeKanonik],
  );
  if (layanan.length === 0 || !layanan[0].aktif || !layanan[0].bisa_dibooking) {
    throw galat.dataTidakValid([{ field: 'service', pesan: 'Layanan tidak dikenal, tidak aktif, atau tidak bisa dibooking' }]);
  }

  const alasan = cekRentangTanggal(tanggal, sekarang);
  if (alasan) throw galat.dataTidakValid([{ field: 'date', pesan: alasan }]);

  const jalur = layanan[0].jalur;
  let terisi = {};
  if (jalur) {
    // Setiap booking dikelompokkan ke jam awal slotnya (misalnya 14:12 masuk slot 14:00)
    const { rows } = await pool.query(
      `SELECT ((EXTRACT(HOUR FROM b.jam_kedatangan)::int * 60
                + EXTRACT(MINUTE FROM b.jam_kedatangan)::int - $3::int) / $4::int) * $4::int + $3::int
                AS menit_slot,
              COUNT(*)::int AS jumlah
         FROM booking b
         JOIN layanan l ON l.id = b.layanan_id
        WHERE b.tanggal_kedatangan = $1
          AND b.status_booking <> 'dibatalkan'
          AND l.jalur = $2
        GROUP BY 1`,
      [tanggal, jalur, jamKeMenit(aturanBooking.jamBuka), aturanBooking.durasiSlotMenit],
    );
    terisi = Object.fromEntries(rows.map((r) => [menitKeJam(r.menit_slot), r.jumlah]));
  }

  return {
    date: tanggal,
    service: kodeKanonik,
    slots: hitungSlot({ tanggal, terisi, tanpaKapasitas: !jalur, sekarang }),
  };
}

// Pemeriksaan jadwal untuk membuat booking. Mengembalikan daftar masalah ([] kalau aman).
// lewatiBatasWaktu: true untuk admin (batas minimal 2 jam dan maksimal 14 hari tidak berlaku)
export function cekJadwal({ tanggal, jam, sekarang = new Date(), lewatiBatasWaktu = false }) {
  const masalah = [];
  const jamValid = jamDalamOperasional(jam);
  if (!jamValid) {
    masalah.push({ field: 'jam_kedatangan', pesan: 'Jam di luar jam operasional' });
  }
  if (!lewatiBatasWaktu) {
    const alasan = cekRentangTanggal(tanggal, sekarang);
    if (alasan) {
      masalah.push({ field: 'tanggal_kedatangan', pesan: alasan });
    } else if (
      jamValid
      && waktuSlot(tanggal, jam).getTime()
        < sekarang.getTime() + aturanBooking.batasMinimalJam * 3600 * 1000
    ) {
      masalah.push({
        field: 'jam_kedatangan',
        pesan: `Minimal ${aturanBooking.batasMinimalJam} jam sebelum kedatangan`,
      });
    }
  }
  return masalah;
}