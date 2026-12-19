import { pool } from '../db/pool.js';
import { daftarNilai } from '../config/aturan.js';
import { tanggalHariIni } from '../utils/waktu.js';
import { rentangBulan } from '../utils/bulan.js';

// Mengisi nol untuk nilai yang tidak muncul di hasil query, dengan urutan tetap dari daftar
function isiNol(daftar, baris, kunci) {
  const peta = new Map(baris.map((b) => [b[kunci], b.jumlah]));
  return daftar.map((nilai) => ({ [kunci]: nilai, jumlah: peta.get(nilai) ?? 0 }));
}

// Booking yang dihitung sebagai "kunjungan" di grafik dashboard. Kunjungan = pasien benar-benar datang,
// jadi hanya booking berstatus selesai. Ganti daftar ini kalau definisinya berubah.
const STATUS_KUNJUNGAN = ['selesai'];

// Halaman depan dashboard (isinya sama dengan yang ditampilkan FE):
//   - kartu Booking Hari Ini (jadwal tidak termasuk yang dibatalkan)
//   - kartu Pasien Terdaftar (jumlah hewan dan yang baru bulan ini)
//   - kartu Pendapatan Bulan Ini + jumlah tagihan menunggu pembayaran
//   - tabel Jadwal & Antrean Hari Ini
// Grafik kunjungan ada di statistikKunjungan (GET /api/statistik/kunjungan).
export async function ringkasanDashboard(sekarang = new Date()) {
  const hariIni = tanggalHariIni(sekarang);
  const { awal, akhir } = rentangBulan(hariIni.slice(0, 7));

  const [booking, antrean, tagihan, pendapatan, pasien] = await Promise.all([
    pool.query(
      `SELECT status_booking AS status, COUNT(*)::int AS jumlah
         FROM booking WHERE tanggal_kedatangan = $1 GROUP BY status_booking`,
      [hariIni],
    ),
    // Urut menurut jam; yang dibatalkan tidak ditampilkan
    pool.query(
      `SELECT b.booking_id, left(b.jam_kedatangan::text, 5) AS jam, b.status_booking,
              h.nama_hewan, h.jenis_hewan, p.nama_owner,
              l.kode AS layanan_kode, l.nama AS layanan_nama,
              d.id AS dokter_id, d.nama AS dokter_nama
         FROM booking b
         JOIN pemilik p ON p.id = b.pemilik_id
         JOIN hewan h   ON h.id = b.hewan_id
         JOIN layanan l ON l.id = b.layanan_id
         LEFT JOIN dokter d ON d.id = b.dokter_id
        WHERE b.tanggal_kedatangan = $1 AND b.status_booking <> 'dibatalkan'
        ORDER BY b.jam_kedatangan, b.booking_id`,
      [hariIni],
    ),
    // Sama dengan dashboard FE: tagihan bulan ini (menurut tanggal tagihan) yang masih berstatus
    // 'menunggu_pembayaran'. Belum ada pembayaran masuk, jadi total = sisa yang belum dibayar.
    pool.query(
      `SELECT COUNT(*)::int AS jumlah, COALESCE(SUM(total), 0)::float8 AS total
         FROM tagihan
        WHERE status_tagihan = 'menunggu_pembayaran'
          AND tanggal_tagihan >= $1::date AND tanggal_tagihan < $2::date`,
      [awal, akhir],
    ),
    // Sama dengan dashboard FE: jumlah total tagihan LUNAS yang tanggal tagihannya di bulan ini
    pool.query(
      `SELECT COALESCE(SUM(total), 0)::float8 AS total FROM tagihan
        WHERE status_tagihan = 'dibayar'
          AND tanggal_tagihan >= $1::date AND tanggal_tagihan < $2::date`,
      [awal, akhir],
    ),
    // Pasien = hewan. "Baru bulan ini" menurut tanggal terdaftar (WIB), bulan kalender.
    pool.query(
      `SELECT COUNT(*)::int AS total,
              (COUNT(*) FILTER (
                 WHERE (dibuat_pada AT TIME ZONE 'Asia/Jakarta')::date >= $1::date
                   AND (dibuat_pada AT TIME ZONE 'Asia/Jakarta')::date <  $2::date
              ))::int AS baru_bulan_ini
         FROM hewan`,
      [awal, akhir],
    ),
  ]);

  const perStatus = isiNol(daftarNilai.statusBooking, booking.rows, 'status');
  const jumlah = Object.fromEntries(perStatus.map((s) => [s.status, s.jumlah]));
  return {
    tanggal: hariIni,
    booking_hari_ini: {
      total: jumlah.menunggu + jumlah.dikonfirmasi + jumlah.selesai, // tanpa yang dibatalkan
      ...jumlah,
    },
    antrean_hari_ini: antrean.rows.map((r) => ({
      booking_id: r.booking_id,
      jam: r.jam,
      status_booking: r.status_booking,
      nama_hewan: r.nama_hewan,
      jenis_hewan: r.jenis_hewan,
      nama_owner: r.nama_owner,
      keperluan: { kode: r.layanan_kode, nama: r.layanan_nama },
      dokter: r.dokter_id ? { id: r.dokter_id, nama: r.dokter_nama } : null,
    })),
    pasien: pasien.rows[0],
    tagihan_menunggu_pembayaran: tagihan.rows[0],
    pendapatan_bulan_ini: pendapatan.rows[0].total,
  };
}

// Angka keuangan di dashboard hanya untuk peran di daftar ini. Peran lain (mis. paramedis_groomer)
// hanya menerima data operasional, dan peran baru yang ditambahkan nanti otomatis tidak ikut melihatnya.
const PERAN_LIHAT_KEUANGAN = ['superadmin', 'dokter', 'admin'];

export function saringKeuangan(ringkasan, peran) {
  if (PERAN_LIHAT_KEUANGAN.includes(peran)) return ringkasan;
  const { pendapatan_bulan_ini: _pendapatan, tagihan_menunggu_pembayaran: _tagihan, ...tanpaKeuangan } = ringkasan;
  return tanpaKeuangan;
}

// Statistik booking menurut tanggal kedatangan. f = keluaran validasiQueryStatistik.
export async function statistikBooking({ tanggal_dari: dari, tanggal_sampai: sampai }) {
  const nilai = [dari, sampai];
  const dalamRentang = 'b.tanggal_kedatangan BETWEEN $1 AND $2';

  const [status, layanan, saluran, dokter, hari] = await Promise.all([
    pool.query(
      `SELECT b.status_booking AS status, COUNT(*)::int AS jumlah
         FROM booking b WHERE ${dalamRentang} GROUP BY b.status_booking`,
      nilai,
    ),
    pool.query(
      `SELECT l.kode, l.nama, COUNT(b.booking_id)::int AS jumlah
         FROM layanan l
         LEFT JOIN booking b ON b.layanan_id = l.id AND ${dalamRentang}
        WHERE l.aktif OR b.booking_id IS NOT NULL
        GROUP BY l.id ORDER BY jumlah DESC, l.id`,
      nilai,
    ),
    pool.query(
      `SELECT b.saluran, COUNT(*)::int AS jumlah
         FROM booking b WHERE ${dalamRentang} GROUP BY b.saluran`,
      nilai,
    ),
    pool.query(
      `SELECT d.id, COALESCE(d.nama, 'Belum ditentukan') AS nama, COUNT(*)::int AS jumlah
         FROM booking b LEFT JOIN dokter d ON d.id = b.dokter_id
        WHERE ${dalamRentang} GROUP BY d.id, d.nama ORDER BY jumlah DESC, d.id`,
      nilai,
    ),
    // generate_series memastikan hari tanpa booking tetap muncul dengan nilai 0
    pool.query(
      `SELECT g.tanggal::date::text AS tanggal, COUNT(b.booking_id)::int AS jumlah
         FROM generate_series($1::date, $2::date, interval '1 day') AS g(tanggal)
         LEFT JOIN booking b ON b.tanggal_kedatangan = g.tanggal::date
        GROUP BY g.tanggal ORDER BY g.tanggal`,
      nilai,
    ),
  ]);

  const perStatus = isiNol(daftarNilai.statusBooking, status.rows, 'status');
  return {
    tanggal_dari: dari,
    tanggal_sampai: sampai,
    total: perStatus.reduce((j, s) => j + s.jumlah, 0),
    per_status: perStatus,
    per_layanan: layanan.rows,
    per_saluran: isiNol(daftarNilai.saluran, saluran.rows, 'saluran'),
    per_dokter: dokter.rows,
    per_hari: hari.rows,
  };
}


// Grafik kunjungan dashboard: jumlah kunjungan per hari dalam satu periode (tgl 26 bulan sebelumnya sampai
// tgl 25), bersumber dari data booking. Tiap hari memuat rincian "nama hewan: layanan" untuk tooltip.
// Hari tanpa kunjungan tetap muncul dengan nilai 0. f = keluaran validasiQueryKunjungan.
export async function statistikKunjungan({ bulan, tanggal_dari: dari, tanggal_sampai: sampai }) {
  const { rows } = await pool.query(
    `SELECT g.tanggal::date::text AS tanggal,
            COUNT(b.booking_id)::int AS jumlah,
            COALESCE(
              jsonb_agg(jsonb_build_object('nama_hewan', h.nama_hewan, 'layanan', l.nama)
                        ORDER BY b.jam_kedatangan, b.booking_id)
                FILTER (WHERE b.booking_id IS NOT NULL),
              '[]'::jsonb
            ) AS rincian
       FROM generate_series($1::date, $2::date, interval '1 day') AS g(tanggal)
       LEFT JOIN booking b ON b.tanggal_kedatangan = g.tanggal::date AND b.status_booking = ANY($3::text[])
       LEFT JOIN hewan h   ON h.id = b.hewan_id
       LEFT JOIN layanan l ON l.id = b.layanan_id
      GROUP BY g.tanggal
      ORDER BY g.tanggal`,
    [dari, sampai, STATUS_KUNJUNGAN],
  );
  return {
    bulan,
    tanggal_dari: dari,
    tanggal_sampai: sampai,
    total: rows.reduce((j, r) => j + r.jumlah, 0),
    per_hari: rows,
  };
}