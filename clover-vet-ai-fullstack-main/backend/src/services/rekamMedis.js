import { pool } from '../db/pool.js';
import { galat } from '../utils/galat.js';
import { cekDokter } from './booking.js';
import { escapeLike } from './bookingAdmin.js';

const SUMBER = `
  FROM rekam_medis r
  JOIN hewan h   ON h.id = r.hewan_id
  JOIN pemilik p ON p.id = h.pemilik_id
  LEFT JOIN dokter d ON d.id = r.dokter_id
  LEFT JOIN booking b ON b.booking_id = r.booking_id`;

// tanggal dikirim sebagai teks ISO dengan offset WIB; kontrol_berikutnya tetap tanggal saja
const KOLOM = `
  r.no_rm, to_char(r.tanggal AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD"T"HH24:MI:SS"+07:00"') AS tanggal, r.diagnosa, r.perawatan, r.no_tagihan, r.booking_id, r.final,
  r.keluhan, r.pemeriksaan, r.berat_kg::float8 AS berat_kg, r.suhu_c::float8 AS suhu_c,
  r.status, r.kategori, r.kontrol_berikutnya::text AS kontrol_berikutnya, r.items,
  to_char(b.tanggal_kedatangan + b.jam_kedatangan, 'YYYY-MM-DD"T"HH24:MI:SS"+07:00"') AS booking_waktu,
  h.id::int AS hewan_id, h.nama_hewan, h.jenis_hewan, p.nama_owner,
  d.id AS dokter_id, d.nama AS dokter_nama`;

const keBentuk = (r) => ({
  no_rm: r.no_rm,
  tanggal: r.tanggal,
  pasien: { id: r.hewan_id, nama_hewan: r.nama_hewan, jenis_hewan: r.jenis_hewan, nama_owner: r.nama_owner },
  diagnosa: r.diagnosa,
  perawatan: r.perawatan,
  keluhan: r.keluhan,
  pemeriksaan: r.pemeriksaan,
  berat_kg: r.berat_kg,
  suhu_c: r.suhu_c,
  status: r.status,
  kategori: r.kategori,
  kontrol_berikutnya: r.kontrol_berikutnya,
  invoice: r.no_tagihan, // nomor tagihan, kolom "Invoice" di dashboard
  booking_id: r.booking_id,
  booking: r.booking_id ? { id: r.booking_id, waktu: r.booking_waktu } : null,
  items: r.items,
  final: r.final,
  dokter: r.dokter_id ? { id: r.dokter_id, nama: r.dokter_nama } : null,
});

// Semua nilai lewat parameter ($1, $2, ...), bukan digabung ke SQL
function bangunFilter(f) {
  const kondisi = [];
  const nilai = [];
  const param = (v) => { nilai.push(v); return `$${nilai.length}`; };

  if (f.hewan_id) kondisi.push(`r.hewan_id = ${param(f.hewan_id)}`);
  if (f.tanggal_dari) kondisi.push(`(r.tanggal AT TIME ZONE 'Asia/Jakarta')::date >= ${param(f.tanggal_dari)}`);
  if (f.tanggal_sampai) kondisi.push(`(r.tanggal AT TIME ZONE 'Asia/Jakarta')::date <= ${param(f.tanggal_sampai)}`);
  if (f.q) {
    const pola = param(`%${escapeLike(f.q)}%`);
    kondisi.push(`(r.no_rm ILIKE ${pola} OR h.nama_hewan ILIKE ${pola} OR p.nama_owner ILIKE ${pola}
                   OR r.diagnosa ILIKE ${pola} OR r.no_tagihan ILIKE ${pola})`);
  }
  return { where: kondisi.length > 0 ? `WHERE ${kondisi.join(' AND ')}` : '', nilai };
}

// f = keluaran validasiQueryRekamMedis
export async function daftarRekamMedis(f) {
  const { where, nilai } = bangunFilter(f);
  const offset = (f.halaman - 1) * f.per_halaman;

  const [hitung, daftar] = await Promise.all([
    pool.query(`SELECT COUNT(*)::int AS total ${SUMBER} ${where}`, nilai),
    pool.query(
      `SELECT ${KOLOM} ${SUMBER} ${where}
        ORDER BY r.tanggal DESC, r.no_rm DESC
        LIMIT $${nilai.length + 1} OFFSET $${nilai.length + 2}`,
      [...nilai, f.per_halaman, offset],
    ),
  ]);

  return {
    data: daftar.rows.map(keBentuk),
    halaman: f.halaman,
    per_halaman: f.per_halaman,
    total: hitung.rows[0].total,
  };
}

export async function detailRekamMedis(noRm) {
  const { rows } = await pool.query(
    `SELECT ${KOLOM}, r.dibuat_pada, r.diperbarui_pada, r.difinalkan_pada, u.nama_pengguna AS dibuat_oleh_nama,
            t.total::float8 AS tagihan_total, t.status_tagihan AS tagihan_status
       ${SUMBER}
       LEFT JOIN pengguna u ON u.id = r.dibuat_oleh
       LEFT JOIN tagihan t  ON t.no_tagihan = r.no_tagihan
      WHERE r.no_rm = $1`,
    [noRm],
  );
  if (rows.length === 0) throw galat.tidakDitemukan('Rekam medis tidak ditemukan');
  const r = rows[0];
  return {
    ...keBentuk(r),
    tagihan: r.no_tagihan ? { no_tagihan: r.no_tagihan, total: r.tagihan_total, status_tagihan: r.tagihan_status } : null,
    dibuat_oleh: r.dibuat_oleh_nama,
    dibuat_pada: r.dibuat_pada,
    diperbarui_pada: r.diperbarui_pada,
    difinalkan_pada: r.difinalkan_pada,
  };
}

// Invoice harus tagihan milik pasien yang sama
async function cekTagihan(klien, noTagihan, hewanId) {
  if (noTagihan == null) return;
  const { rows } = await klien.query(
    'SELECT 1 FROM tagihan WHERE no_tagihan = $1 AND hewan_id = $2',
    [noTagihan, hewanId],
  );
  if (rows.length === 0) {
    throw galat.dataTidakValid([{ field: 'no_tagihan', pesan: 'Tagihan tidak ditemukan atau bukan milik pasien ini' }]);
  }
}

// Tanggal kontrol dijaga database (tidak boleh sebelum tanggal periksa)
function ubahGalatKontrol(err) {
  if (err.constraint !== 'rekam_medis_kontrol_check') return err;
  return galat.dataTidakValid([{ field: 'kontrol_berikutnya', pesan: 'Tidak boleh sebelum tanggal pemeriksaan' }]);
}

// data = keluaran validasiBuatRekamMedis; penggunaId = req.pengguna.id
export async function buatRekamMedis(data, penggunaId) {
  await cekDokter(data.dokter_id);

  let hewanId = data.hewan_id;
  let dokterId = data.dokter_id ?? null;
  if (data.booking_id) {
    const { rows } = await pool.query('SELECT hewan_id, dokter_id FROM booking WHERE booking_id = $1', [data.booking_id]);
    if (rows.length === 0) {
      throw galat.dataTidakValid([{ field: 'booking_id', pesan: 'Booking tidak ditemukan' }]);
    }
    hewanId = Number(rows[0].hewan_id);
    dokterId = dokterId ?? rows[0].dokter_id;
  } else {
    const { rows } = await pool.query('SELECT 1 FROM hewan WHERE id = $1', [hewanId]);
    if (rows.length === 0) {
      throw galat.dataTidakValid([{ field: 'hewan_id', pesan: 'Pasien tidak ditemukan' }]);
    }
  }
  await cekTagihan(pool, data.no_tagihan, hewanId);

  // tanggal kosong = sekarang
  const { rows: [baru] } = await pool.query(
    `INSERT INTO rekam_medis (hewan_id, booking_id, dokter_id, no_tagihan, tanggal, diagnosa, perawatan, dibuat_oleh,
                              keluhan, pemeriksaan, berat_kg, suhu_c, status, kategori, kontrol_berikutnya, items)
     VALUES ($1, $2, $3, $4, COALESCE($5::timestamptz, now()), $6, $7, $8,
             $9, $10, $11, $12, $13, $14, $15, $16)
     RETURNING no_rm`,
    [hewanId, data.booking_id ?? null, dokterId, data.no_tagihan ?? null, data.tanggal ?? null,
      data.diagnosa, data.perawatan, penggunaId ?? null,
      data.keluhan ?? null, data.pemeriksaan ?? null, data.berat_kg ?? null, data.suhu_c ?? null,
      data.status ?? 'Selesai', data.kategori ?? null, data.kontrol_berikutnya ?? null,
      JSON.stringify(data.items ?? [])], // pg tidak otomatis mengubah array JS jadi JSON
  ).catch((err) => { throw ubahGalatKontrol(err); });
  return detailRekamMedis(baru.no_rm);
}

const KOLOM_UBAH = ['dokter_id', 'no_tagihan', 'tanggal', 'diagnosa', 'perawatan',
  'keluhan', 'pemeriksaan', 'berat_kg', 'suhu_c', 'status', 'kategori', 'kontrol_berikutnya', 'items'];

// data = keluaran validasiUbahRekamMedis (hanya field yang dikirim)
export async function ubahRekamMedis(noRm, data) {
  const { rows } = await pool.query('SELECT hewan_id, final FROM rekam_medis WHERE no_rm = $1', [noRm]);
  if (rows.length === 0) throw galat.tidakDitemukan('Rekam medis tidak ditemukan');
  if (rows[0].final) throw galat.sudahFinal('Rekam medis sudah final dan tidak bisa diubah');
  if (Object.hasOwn(data, 'dokter_id')) await cekDokter(data.dokter_id);
  if (Object.hasOwn(data, 'no_tagihan')) await cekTagihan(pool, data.no_tagihan, rows[0].hewan_id);

  // Nama kolom hanya dari daftar tetap di atas, nilainya lewat parameter
  const kolom = KOLOM_UBAH.filter((k) => Object.hasOwn(data, k));
  const set = kolom.map((k, i) => `${k} = $${i + 2}`).join(', ');
  await pool.query(
    `UPDATE rekam_medis SET ${set}, diperbarui_pada = now() WHERE no_rm = $1`,
    [noRm, ...kolom.map((k) => (k === 'items' ? JSON.stringify(data[k]) : data[k]))],
  ).catch((err) => { throw ubahGalatKontrol(err); });
  return detailRekamMedis(noRm);
}


// Mengunci rekam medis: setelah final tidak bisa diubah lagi
export async function finalisasiRekamMedis(noRm, penggunaId) {
  const { rows } = await pool.query(
    `UPDATE rekam_medis
        SET final = TRUE, difinalkan_pada = now(), difinalkan_oleh = $2, diperbarui_pada = now()
      WHERE no_rm = $1 AND NOT final
      RETURNING no_rm`,
    [noRm, penggunaId ?? null],
  );
  if (rows.length === 0) {
    const ada = await pool.query('SELECT 1 FROM rekam_medis WHERE no_rm = $1', [noRm]);
    if (ada.rows.length === 0) throw galat.tidakDitemukan('Rekam medis tidak ditemukan');
    throw galat.sudahFinal('Rekam medis sudah final');
  }
  return detailRekamMedis(noRm);
}
