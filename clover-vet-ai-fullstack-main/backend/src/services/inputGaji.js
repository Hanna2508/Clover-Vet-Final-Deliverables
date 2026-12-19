import { pool } from '../db/pool.js';
import { galat } from '../utils/galat.js';
import { rentangBulan } from '../utils/bulan.js';

// Karyawan harus ada dan aktif
async function cekKaryawan(karyawanId) {
  const { rows } = await pool.query('SELECT 1 FROM karyawan WHERE id = $1 AND aktif', [karyawanId]);
  if (rows.length === 0) {
    throw galat.dataTidakValid([{ field: 'karyawan_id', pesan: 'Karyawan tidak ditemukan atau tidak aktif' }]);
  }
}

// ---------- Lembur ----------
// jam::float8 supaya kembali sebagai angka, tanggal::text supaya kembali sebagai teks
const KOLOM_LEMBUR = `
  l.id::int AS id, l.karyawan_id, k.nama AS karyawan_nama,
  l.tanggal::text AS tanggal, l.jam::float8 AS jam`;

// Kalau akhir periode gaji dikirim (26 s.d. 25), itu yang dipakai; kalau tidak, bulan kalender
export async function daftarLembur({ bulan, karyawan_id: karyawanId, awal: dari, akhir: sampai }) {
  const kalender = rentangBulan(bulan);
  const awal = dari ?? kalender.awal;
  const akhir = sampai ?? kalender.akhir;
  const nilai = [awal, akhir];
  let tambahan = '';
  if (karyawanId !== undefined) {
    nilai.push(karyawanId);
    tambahan = `AND l.karyawan_id = $${nilai.length}`;
  }
  const { rows } = await pool.query(
    `SELECT ${KOLOM_LEMBUR}
       FROM lembur l JOIN karyawan k ON k.id = l.karyawan_id
      WHERE l.tanggal >= $1 AND l.tanggal ${sampai ? '<=' : '<'} $2 ${tambahan}
      ORDER BY l.tanggal, k.nama`,
    nilai,
  );
  return { data: rows };
}

// Satu karyawan satu baris per tanggal: mengirim lagi untuk tanggal yang sama = mengubah jam
export async function catatLembur(d, penggunaId) {
  await cekKaryawan(d.karyawan_id);
  const { rows } = await pool.query(
    `INSERT INTO lembur (karyawan_id, tanggal, jam, dibuat_oleh)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (karyawan_id, tanggal) DO UPDATE SET jam = EXCLUDED.jam, dibuat_oleh = EXCLUDED.dibuat_oleh
     RETURNING id::int AS id, (xmax = 0) AS dibuat_baru`,
    [d.karyawan_id, d.tanggal, d.jam, penggunaId ?? null],
  );
  const lembur = await pool.query(
    `SELECT ${KOLOM_LEMBUR} FROM lembur l JOIN karyawan k ON k.id = l.karyawan_id WHERE l.id = $1`,
    [rows[0].id],
  );
  return { dibuatBaru: rows[0].dibuat_baru, lembur: lembur.rows[0] };
}

export async function hapusLembur(id) {
  const { rowCount } = await pool.query('DELETE FROM lembur WHERE id = $1', [id]);
  if (rowCount === 0) throw galat.tidakDitemukan('Data lembur tidak ditemukan');
}

// ---------- Rating Google Maps ----------
// Semua karyawan aktif ditampilkan, yang belum diisi bernilai 0 (cocok untuk form isian per bulan)
export async function daftarRating({ bulan }) {
  const { awal } = rentangBulan(bulan);
  const { rows } = await pool.query(
    `SELECT k.id AS karyawan_id, k.nama AS karyawan_nama, k.jabatan,
            COALESCE(r.jumlah, 0)::int AS jumlah
       FROM karyawan k
       LEFT JOIN rating_gmaps r ON r.karyawan_id = k.id AND r.periode = $1
      WHERE k.aktif
      ORDER BY k.nama`,
    [awal],
  );
  return { bulan, data: rows };
}

export async function simpanRating({ karyawan_id: karyawanId, bulan, jumlah }) {
  await cekKaryawan(karyawanId);
  const { awal } = rentangBulan(bulan);
  await pool.query(
    `INSERT INTO rating_gmaps (karyawan_id, periode, jumlah) VALUES ($1, $2, $3)
     ON CONFLICT (karyawan_id, periode) DO UPDATE SET jumlah = EXCLUDED.jumlah`,
    [karyawanId, awal, jumlah],
  );
  return { karyawan_id: karyawanId, bulan, jumlah };
}

// ---------- Isian manual periode (mengikuti form di FE) ----------
async function cekBelumFinal(periode) {
  const { rows } = await pool.query('SELECT 1 FROM finalisasi_gaji WHERE periode = $1', [periode]);
  if (rows.length > 0) throw galat.sudahFinal('Gaji periode ini sudah difinalisasi, tidak bisa diubah');
}

export async function simpanPenyesuaian(d) {
  const periode = `${d.bulan}-01`;
  await cekBelumFinal(periode);
  await cekKaryawan(d.karyawan_id);
  const kolom = ['jam_lembur', 'jumlah_reservasi', 'jumlah_rating', 'bonus', 'potongan', 'catatan']
    .filter((k) => d[k] !== undefined);
  // Hanya field yang dikirim yang ditimpa
  await pool.query(
    `INSERT INTO gaji_penyesuaian (karyawan_id, periode${kolom.map((k) => `, ${k}`).join('')})
     VALUES ($1, $2${kolom.map((_, i) => `, $${i + 3}`).join('')})
     ON CONFLICT (karyawan_id, periode) DO ${kolom.length
    ? `UPDATE SET ${kolom.map((k) => `${k} = EXCLUDED.${k}`).join(', ')}` : 'NOTHING'}`,
    [d.karyawan_id, periode, ...kolom.map((k) => d[k])],
  );
  return d;
}

export async function simpanPengaturan(d) {
  const periode = `${d.bulan}-01`;
  await cekBelumFinal(periode);
  await pool.query(
    `INSERT INTO gaji_periode (periode, laba_bersih, dana_pengembangan) VALUES ($1, $2, $3)
     ON CONFLICT (periode) DO UPDATE SET laba_bersih = EXCLUDED.laba_bersih,
       dana_pengembangan = EXCLUDED.dana_pengembangan`,
    [periode, d.laba_bersih, d.dana_pengembangan],
  );
  return d;
}
