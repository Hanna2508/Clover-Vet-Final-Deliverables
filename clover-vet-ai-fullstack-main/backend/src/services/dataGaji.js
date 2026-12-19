import { pool } from '../db/pool.js';
import { galat } from '../utils/galat.js';
import { rentangBulan } from '../utils/bulan.js';
import { kategoriGaji } from '../config/skemaGaji.js';

// Bulan harus 'YYYY-MM'. Salah format langsung ditolak, sebelum menyentuh database.
function ambilRentang(bulan) {
  const rentang = rentangBulan(bulan);
  if (!rentang) {
    throw galat.dataTidakValid([{ field: 'bulan', pesan: 'Format bulan harus YYYY-MM' }]);
  }
  return rentang;
}

// Semua karyawan aktif, termasuk yang tidak lembur (jam_lembur = 0)
export async function ambilJamLembur(bulan) {
  const { awal, akhir } = ambilRentang(bulan);
  const { rows } = await pool.query(
    `SELECT k.id, k.nama, k.jabatan, k.gaji_pokok::float8 AS gaji_pokok,
            COALESCE(SUM(l.jam), 0)::float8 AS jam_lembur
       FROM karyawan k
       LEFT JOIN lembur l
              ON l.karyawan_id = k.id
             AND l.tanggal >= $1
             AND l.tanggal <  $2
      WHERE k.aktif
      GROUP BY k.id
      ORDER BY k.nama`,
    [awal, akhir],
  );
  return rows;
}

// Jumlah grooming dan cukur per karyawan (pelaksana di item tagihan yang sudah dibayar).
// Layanan dikenali dari kategorinya (layanan.kategori_id atau harga_layanan.kategori_id -> kategori_layanan.kode),
// bukan dari kode layanan.
// Bulan dihitung menurut waktu Jakarta, berdasarkan kapan tagihan dibayar.
export async function ambilJumlahGroomingCukur(bulan) {
  const { awal, akhir } = ambilRentang(bulan);
  const { rows } = await pool.query(
    `WITH item_bulan AS (
       SELECT ti.karyawan_id, kl.kode AS kategori, ti.jumlah
         FROM tagihan_item ti
         JOIN tagihan t ON t.no_tagihan = ti.no_tagihan
         LEFT JOIN layanan l ON l.id = ti.layanan_id
         LEFT JOIN harga_layanan hl ON hl.id = ti.harga_layanan_id
         LEFT JOIN kategori_layanan kl ON kl.id = COALESCE(l.kategori_id, hl.kategori_id)
        WHERE ti.tipe = 'layanan'
          AND t.status_tagihan = 'dibayar'
          AND t.dibayar_pada >= ($1::date::timestamp AT TIME ZONE 'Asia/Jakarta')
          AND t.dibayar_pada <  ($2::date::timestamp AT TIME ZONE 'Asia/Jakarta')
     )
     SELECT k.id,
            COALESCE(SUM(i.jumlah) FILTER (WHERE i.kategori = $3), 0)::int AS jumlah_grooming,
            COALESCE(SUM(i.jumlah) FILTER (WHERE i.kategori = $4), 0)::int AS jumlah_cukur
       FROM karyawan k
       LEFT JOIN item_bulan i ON i.karyawan_id = k.id
      WHERE k.aktif
      GROUP BY k.id
      ORDER BY k.id`,
    [awal, akhir, kategoriGaji.grooming, kategoriGaji.cukur],
  );
  return rows;
}

// Omzet (rupiah) kategori rawat inap per karyawan, dari item tagihan yang sudah dibayar.
// Yang dihitung hanya item yang ditangani karyawan itu (karyawan_id di item tagihan).
export async function ambilOmzetRawatInap(bulan) {
  const { awal, akhir } = ambilRentang(bulan);
  const { rows } = await pool.query(
    `WITH item_bulan AS (
       SELECT ti.karyawan_id, kl.kode AS kategori, ti.subtotal
         FROM tagihan_item ti
         JOIN tagihan t ON t.no_tagihan = ti.no_tagihan
         LEFT JOIN layanan l ON l.id = ti.layanan_id
         LEFT JOIN harga_layanan hl ON hl.id = ti.harga_layanan_id
         LEFT JOIN kategori_layanan kl ON kl.id = COALESCE(l.kategori_id, hl.kategori_id)
        WHERE ti.tipe = 'layanan'
          AND t.status_tagihan = 'dibayar'
          AND t.dibayar_pada >= ($1::date::timestamp AT TIME ZONE 'Asia/Jakarta')
          AND t.dibayar_pada <  ($2::date::timestamp AT TIME ZONE 'Asia/Jakarta')
     )
     SELECT k.id,
            COALESCE(SUM(i.subtotal) FILTER (WHERE i.kategori = $3), 0)::float8 AS omzet_rawat_inap
       FROM karyawan k
       LEFT JOIN item_bulan i ON i.karyawan_id = k.id
      WHERE k.aktif
      GROUP BY k.id
      ORDER BY k.id`,
    [awal, akhir, kategoriGaji.rawatInap],
  );
  return rows;
}

// Jumlah booking yang dibuat tiap karyawan lewat akunnya (dibuat_oleh), tanpa yang dibatalkan.
// Bulan dihitung dari kapan booking dibuat, menurut waktu Jakarta.
export async function ambilJumlahReservasi(bulan) {
  const { awal, akhir } = ambilRentang(bulan);
  const { rows } = await pool.query(
    `SELECT k.id, COUNT(b.booking_id)::int AS jumlah_reservasi
       FROM karyawan k
       LEFT JOIN pengguna p ON p.karyawan_id = k.id
       LEFT JOIN booking b
              ON b.dibuat_oleh = p.id
             AND b.status_booking <> 'dibatalkan'
             AND b.dibuat_pada >= ($1::date::timestamp AT TIME ZONE 'Asia/Jakarta')
             AND b.dibuat_pada <  ($2::date::timestamp AT TIME ZONE 'Asia/Jakarta')
      WHERE k.aktif
      GROUP BY k.id
      ORDER BY k.id`,
    [awal, akhir],
  );
  return rows;
}

// Jumlah rating Google Maps yang dicatat manual per karyawan untuk bulan itu.
export async function ambilJumlahRatingGmaps(bulan) {
  const { awal } = ambilRentang(bulan);
  const { rows } = await pool.query(
    `SELECT k.id, COALESCE(r.jumlah, 0)::int AS jumlah_rating_gmaps
       FROM karyawan k
       LEFT JOIN rating_gmaps r
              ON r.karyawan_id = k.id
             AND r.periode = $1
      WHERE k.aktif
      ORDER BY k.id`,
    [awal],
  );
  return rows;
}

// Omzet dokter bulan itu: total tagihan sudah dibayar dengan dokter_id-nya (waktu Jakarta),
// ditambah jumlah yang dikurangi (alat, makanan, kategori operasi/grooming/cukur) dan omzet operasi.
// Tagihan dan item dijumlahkan di CTE terpisah supaya total tagihan tidak terhitung berkali-kali.
export async function ambilOmzetDokter(bulan) {
  const { awal, akhir } = ambilRentang(bulan);
  const { rows } = await pool.query(
    `WITH tagihan_bulan AS (
       SELECT t.no_tagihan, t.dokter_id, t.total
         FROM tagihan t
        WHERE t.status_tagihan = 'dibayar'
          AND t.dokter_id IS NOT NULL
          AND t.dibayar_pada >= ($1::date::timestamp AT TIME ZONE 'Asia/Jakarta')
          AND t.dibayar_pada <  ($2::date::timestamp AT TIME ZONE 'Asia/Jakarta')
     ),
     omzet AS (
       SELECT dokter_id, SUM(total) AS omzet_dokter
         FROM tagihan_bulan
        GROUP BY dokter_id
     ),
     pengurang AS (
       SELECT tb.dokter_id,
              SUM(ti.subtotal) FILTER (
                WHERE ti.tipe IN ('alat', 'makanan')
                   OR kl.kode = ANY($3::text[])
              ) AS omzet_dikurangi,
              SUM(ti.subtotal) FILTER (WHERE kl.kode = $4) AS omzet_operasi
         FROM tagihan_bulan tb
         JOIN tagihan_item ti ON ti.no_tagihan = tb.no_tagihan
         LEFT JOIN layanan l ON l.id = ti.layanan_id
         LEFT JOIN harga_layanan hl ON hl.id = ti.harga_layanan_id
         LEFT JOIN kategori_layanan kl ON kl.id = COALESCE(l.kategori_id, hl.kategori_id)
        GROUP BY tb.dokter_id
     )
     SELECT k.id,
            COALESCE(o.omzet_dokter, 0)::float8    AS omzet_dokter,
            COALESCE(p.omzet_dikurangi, 0)::float8 AS omzet_dikurangi,
            COALESCE(p.omzet_operasi, 0)::float8   AS omzet_operasi
       FROM karyawan k
       LEFT JOIN omzet o     ON o.dokter_id = k.dokter_id
       LEFT JOIN pengurang p ON p.dokter_id = k.dokter_id
      WHERE k.aktif
      ORDER BY k.id`,
    [
      awal,
      akhir,
      [kategoriGaji.operasi, kategoriGaji.grooming, kategoriGaji.cukur],
      kategoriGaji.operasi,
    ],
  );
  return rows;
}

// Total kasus dan total omzet per karyawan untuk laporan gaji (tagihan sudah dibayar bulan itu).
// Dokter: tagihan yang dokter_id-nya dokter itu (omzet = total tagihan).
// Karyawan lain: tagihan yang punya item dengan pelaksana karyawan itu (omzet = subtotal item-nya).
export async function ambilRingkasanKasus(bulan) {
  const { awal, akhir } = ambilRentang(bulan);
  const { rows } = await pool.query(
    `WITH bayar AS (
       SELECT t.no_tagihan, t.dokter_id, t.total
         FROM tagihan t
        WHERE t.status_tagihan = 'dibayar'
          AND t.dibayar_pada >= ($1::date::timestamp AT TIME ZONE 'Asia/Jakarta')
          AND t.dibayar_pada <  ($2::date::timestamp AT TIME ZONE 'Asia/Jakarta')
     ),
     per_dokter AS (
       SELECT dokter_id, COUNT(*)::int AS kasus, SUM(total) AS omzet
         FROM bayar WHERE dokter_id IS NOT NULL GROUP BY dokter_id
     ),
     per_item AS (
       SELECT ti.karyawan_id, COUNT(DISTINCT b.no_tagihan)::int AS kasus, SUM(ti.subtotal) AS omzet
         FROM bayar b JOIN tagihan_item ti ON ti.no_tagihan = b.no_tagihan
        WHERE ti.karyawan_id IS NOT NULL GROUP BY ti.karyawan_id
     )
     SELECT k.id,
            COALESCE(CASE WHEN k.jabatan = 'dokter' THEN d.kasus ELSE i.kasus END, 0)::int    AS total_kasus,
            COALESCE(CASE WHEN k.jabatan = 'dokter' THEN d.omzet ELSE i.omzet END, 0)::float8 AS total_omzet
       FROM karyawan k
       LEFT JOIN per_dokter d ON d.dokter_id = k.dokter_id
       LEFT JOIN per_item i   ON i.karyawan_id = k.id
      WHERE k.aktif
      ORDER BY k.id`,
    [awal, akhir],
  );
  return rows;
}

// Rincian kasus satu karyawan (satu baris per tagihan), untuk halaman detail laporan gaji
export async function ambilDetailKasus(karyawanId, jabatan, dokterId, bulan) {
  const { awal, akhir } = ambilRentang(bulan);
  const untukDokter = jabatan === 'dokter';
  if (untukDokter && dokterId == null) return [];

  const { rows } = await pool.query(
    `SELECT t.no_tagihan, t.dibayar_pada, h.nama_hewan, p.nama_owner,
            string_agg(
              ti.nama_item || CASE WHEN ti.jumlah > 1 THEN ' x' || ti.jumlah ELSE '' END,
              ', ' ORDER BY ti.id
            ) AS keterangan,
            SUM(ti.subtotal)::float8 AS omzet
       FROM tagihan t
       JOIN tagihan_item ti ON ti.no_tagihan = t.no_tagihan
       JOIN hewan h   ON h.id = t.hewan_id
       JOIN pemilik p ON p.id = t.pemilik_id
      WHERE t.status_tagihan = 'dibayar'
        AND t.dibayar_pada >= ($1::date::timestamp AT TIME ZONE 'Asia/Jakarta')
        AND t.dibayar_pada <  ($2::date::timestamp AT TIME ZONE 'Asia/Jakarta')
        AND ${untukDokter ? 't.dokter_id = $3' : 'ti.karyawan_id = $3'}
      GROUP BY t.no_tagihan, t.dibayar_pada, h.nama_hewan, p.nama_owner
      ORDER BY t.dibayar_pada, t.no_tagihan`,
    [awal, akhir, untukDokter ? dokterId : karyawanId],
  );
  return rows;
}