import { pool } from '../db/pool.js';
import { galat } from '../utils/galat.js';
import { hitungLaporan, infoPeriode } from './hitungGaji.js';
import { daftarLembur } from './inputGaji.js';

const WIB = (kolom) => `(${kolom} AT TIME ZONE 'Asia/Jakarta')::date`;

// Tagihan yang punya pembayaran di periode ini, beserta SELURUH riwayat bayarnya (perlu untuk alokasi)
async function ambilTagihan({ awal, akhir }) {
  const { rows } = await pool.query(
    `SELECT t.no_tagihan, t.dokter_id, h.nama_hewan AS pasien,
            (SELECT json_agg(json_build_object(
                      'nama', i.nama_item, 'kategori', i.kategori, 'qty', i.jumlah, 'karyawan_id', i.karyawan_id,
                      'gelombang', i.gelombang, 'subtotal', i.jumlah * i.harga_satuan - i.diskon) ORDER BY i.id)
               FROM tagihan_item i WHERE i.no_tagihan = t.no_tagihan) AS items,
            (SELECT json_agg(json_build_object(
                      'jumlah', b.jumlah, 'pajak', b.pajak, 'tanggal', ${WIB('b.dibayar_pada')}::text)
                    ORDER BY b.dibayar_pada, b.id)
               FROM pembayaran b WHERE b.no_tagihan = t.no_tagihan) AS riwayat_bayar
       FROM tagihan t JOIN hewan h ON h.id = t.hewan_id
      WHERE EXISTS (SELECT 1 FROM pembayaran b WHERE b.no_tagihan = t.no_tagihan
                      AND ${WIB('b.dibayar_pada')} BETWEEN $1 AND $2)
      ORDER BY t.no_tagihan`,
    [awal, akhir],
  );
  return rows.map((t) => ({ ...t, items: t.items ?? [] }));
}

// Isian manual periode. jam_lembur dan jumlah_rating yang belum diisi (NULL) diambil dari
// data /api/lembur dan /api/rating-gmaps.
async function ambilPenyesuaian(periode) {
  const { rows } = await pool.query(
    `SELECT k.id,
            COALESCE(p.jam_lembur, (SELECT SUM(l.jam) FROM lembur l
                       WHERE l.karyawan_id = k.id AND l.tanggal BETWEEN $2 AND $3), 0)::float8 AS jam_lembur,
            COALESCE(p.jumlah_reservasi, 0)::int AS jumlah_reservasi,
            COALESCE(p.jumlah_rating, r.jumlah, 0)::int AS jumlah_rating,
            COALESCE(p.bonus, 0)::float8 AS bonus,
            COALESCE(p.potongan, 0)::float8 AS potongan,
            COALESCE(p.catatan, '') AS catatan
       FROM karyawan k
       LEFT JOIN gaji_penyesuaian p ON p.karyawan_id = k.id AND p.periode = $1
       LEFT JOIN rating_gmaps r ON r.karyawan_id = k.id AND r.periode = $1`,
    [`${periode.bulan}-01`, periode.awal, periode.akhir],
  );
  return new Map(rows.map(({ id, ...isi }) => [id, isi]));
}

async function ambilPengaturan(periode) {
  const { rows } = await pool.query(
    'SELECT laba_bersih::float8 AS laba_bersih, dana_pengembangan::float8 AS dana_pengembangan FROM gaji_periode WHERE periode = $1',
    [`${periode.bulan}-01`],
  );
  return rows[0] ?? { laba_bersih: 0, dana_pengembangan: 0 };
}

export function periodeAtauGalat(bulan) {
  if (typeof bulan !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(bulan)) {
    throw galat.dataTidakValid([{ field: 'bulan', pesan: 'Format bulan harus YYYY-MM' }]);
  }
  return infoPeriode(bulan);
}

// Laporan gaji satu periode: semua karyawan yang bekerja di periode itu
export async function hitungGajiBulanan(bulan) {
  const periode = periodeAtauGalat(bulan);
  const [karyawan, tagihan, penyesuaian, pengaturan] = await Promise.all([
    pool.query(
      `SELECT id::int AS id, nama, jabatan, dokter_id, peran_tambahan, fee, email, tanggal_masuk::text AS tanggal_masuk,
              gaji_pokok::float8 AS gaji_pokok, uang_mesh::float8 AS uang_mesh,
              lembur_per_jam::float8 AS lembur_per_jam
         FROM karyawan
        WHERE tanggal_masuk <= $2 AND (tanggal_keluar IS NULL OR tanggal_keluar >= $1)
        ORDER BY nama`,
      [periode.awal, periode.akhir],
    ),
    ambilTagihan(periode),
    ambilPenyesuaian(periode),
    ambilPengaturan(periode),
  ]);
  return hitungLaporan({ periode, pengaturan, karyawan: karyawan.rows, tagihan, penyesuaian });
}
