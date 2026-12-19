import { pool } from '../db/pool.js';
import { galat } from '../utils/galat.js';
import { normalisasiNoHp } from '../utils/normalisasi.js';

// Urutan hanya boleh dari daftar ini (teks dari pengguna tidak pernah dimasukkan ke SQL)
const urutanSql = {
  jadwal_desc: 'b.tanggal_kedatangan DESC, b.jam_kedatangan DESC, b.booking_id DESC',
  jadwal_asc: 'b.tanggal_kedatangan ASC, b.jam_kedatangan ASC, b.booking_id ASC',
  dibuat_desc: 'b.dibuat_pada DESC, b.booking_id DESC',
};

const SUMBER = `
  FROM booking b
  JOIN pemilik p ON p.id = b.pemilik_id
  JOIN hewan h   ON h.id = b.hewan_id
  JOIN layanan l ON l.id = b.layanan_id
  LEFT JOIN dokter d ON d.id = b.dokter_id
  LEFT JOIN pengguna u ON u.id = b.dibuat_oleh
  LEFT JOIN karyawan kr ON kr.id = u.karyawan_id`;

// ::text supaya tanggal dan jam kembali sebagai teks (bukan objek Date)
const KOLOM_DAFTAR = `
  b.booking_id, b.tanggal_kedatangan::text AS tanggal_kedatangan,
  left(b.jam_kedatangan::text, 5) AS jam_kedatangan,
  b.status_booking, b.saluran, p.nama_owner, p.no_hp, h.nama_hewan, h.jenis_hewan,
  l.kode AS layanan_kode, l.nama AS layanan_nama,
  d.id AS dokter_id, d.nama AS dokter_nama, b.notes, b.dibuat_pada,
  u.peran AS pembuat_peran, COALESCE(kr.nama, u.nama_pengguna) AS pembuat_nama`;

// Karakter khusus pencarian (% _ \) diperlakukan sebagai huruf biasa
export const escapeLike = (teks) => teks.replace(/[\\%_]/g, '\\$&');

// Menyusun WHERE dan daftar nilainya. Semua nilai lewat parameter ($1, $2, ...), bukan digabung ke SQL.
export function bangunFilter(f) {
  const kondisi = [];
  const nilai = [];
  const param = (v) => { nilai.push(v); return `$${nilai.length}`; };

  if (f.tanggal_dari) kondisi.push(`b.tanggal_kedatangan >= ${param(f.tanggal_dari)}`);
  if (f.tanggal_sampai) kondisi.push(`b.tanggal_kedatangan <= ${param(f.tanggal_sampai)}`);
  if (f.status_booking) kondisi.push(`b.status_booking = ${param(f.status_booking)}`);
  if (f.saluran) kondisi.push(`b.saluran = ${param(f.saluran)}`);
  if (f.keperluan) kondisi.push(`l.kode = ${param(f.keperluan)}`);
  if (f.q) {
    const pola = param(`%${escapeLike(f.q)}%`);
    const atau = [
      `p.nama_owner ILIKE ${pola}`,
      `p.no_hp ILIKE ${pola}`,
      `h.nama_hewan ILIKE ${pola}`,
      `b.booking_id ILIKE ${pola}`,
    ];
    // Kalau yang diketik berupa nomor HP (misalnya 62812...), cocokkan juga bentuk bakunya (08...)
    const noHp = normalisasiNoHp(f.q);
    if (noHp) atau.push(`p.no_hp = ${param(noHp)}`);
    kondisi.push(`(${atau.join(' OR ')})`);
  }
  return { where: kondisi.length > 0 ? `WHERE ${kondisi.join(' AND ')}` : '', nilai };
}

// Sumber booking: chatbot = AI, selain itu peran dan nama staf yang membuatnya
function bentukSumber(r) {
  if (r.saluran.startsWith('chatbot')) return { peran: 'ai', nama: 'Chatbot AI' };
  return { peran: r.pembuat_peran ?? 'admin', nama: r.pembuat_nama ?? null };
}

const keBentukDaftar = (r) => ({
  booking_id: r.booking_id,
  tanggal_kedatangan: r.tanggal_kedatangan,
  jam_kedatangan: r.jam_kedatangan,
  status_booking: r.status_booking,
  saluran: r.saluran,
  sumber: bentukSumber(r),
  nama_owner: r.nama_owner,
  no_hp: r.no_hp,
  nama_hewan: r.nama_hewan,
  jenis_hewan: r.jenis_hewan,
  keperluan: { kode: r.layanan_kode, nama: r.layanan_nama },
  dokter: r.dokter_id ? { id: r.dokter_id, nama: r.dokter_nama } : null,
  notes: r.notes,
  dibuat_pada: r.dibuat_pada,
});

const keBentukDetail = (r) => ({
  ...keBentukDaftar(r),
  alamat: r.alamat,
  ras_hewan: r.ras_hewan,
  jenis_kelamin: r.jenis_kelamin,
  warna_bulu: r.warna_bulu,
  umur: r.umur,
  umur_bulan: r.umur_bulan,
  dibuat_oleh: r.dibuat_oleh_nama,
  diperbarui_pada: r.diperbarui_pada,
});

// f = keluaran validasiQueryDaftarBooking
export async function daftarBooking(f) {
  const { where, nilai } = bangunFilter(f);
  const offset = (f.halaman - 1) * f.per_halaman;

  const [hitung, daftar] = await Promise.all([
    pool.query(`SELECT COUNT(*)::int AS total ${SUMBER} ${where}`, nilai),
    pool.query(
      `SELECT ${KOLOM_DAFTAR} ${SUMBER} ${where}
        ORDER BY ${urutanSql[f.urut]}
        LIMIT $${nilai.length + 1} OFFSET $${nilai.length + 2}`,
      [...nilai, f.per_halaman, offset],
    ),
  ]);

  return {
    data: daftar.rows.map(keBentukDaftar),
    halaman: f.halaman,
    per_halaman: f.per_halaman,
    total: hitung.rows[0].total,
  };
}

export async function detailBooking(bookingId) {
  const { rows } = await pool.query(
    `SELECT ${KOLOM_DAFTAR},
            p.alamat, h.ras_hewan, h.jenis_kelamin, h.warna_bulu,
            b.umur, b.umur_bulan, u.nama_pengguna AS dibuat_oleh_nama, b.diperbarui_pada
       ${SUMBER}
      WHERE b.booking_id = $1`,
    [bookingId],
  );
  if (rows.length === 0) throw galat.tidakDitemukan('Booking tidak ditemukan');
  return keBentukDetail(rows[0]);
}