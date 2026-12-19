import { pool } from '../db/pool.js';

// Dipanggil oleh middleware/catatAktivitas.js (aksi ubah data) dan routes/auth.js (login).
// Hanya mencatat siapa, apa, dan kapan. Isi permintaan (kata sandi, data medis) tidak pernah disimpan.
export async function simpanAktivitas({ penggunaId, aksi, objek = null }) {
  await pool.query(
    'INSERT INTO aktivitas (pengguna_id, aksi, objek) VALUES ($1, $2, $3)',
    [penggunaId, aksi, objek],
  );
}

// f = keluaran validasiQueryAktivitas
export async function daftarAktivitas(f) {
  const kondisi = [];
  const nilai = [];
  const tambah = (v) => { nilai.push(v); return `$${nilai.length}`; };

  if (f.pengguna_id) kondisi.push(`a.pengguna_id = ${tambah(f.pengguna_id)}`);
  // Awalan, mis. aksi=tagihan. mengambil semua aksi tagihan
  if (f.aksi) kondisi.push(`starts_with(a.aksi, ${tambah(f.aksi)})`);
  // Tanggal dibaca sebagai tanggal WIB
  if (f.tanggal_dari) {
    kondisi.push(`a.waktu >= (${tambah(f.tanggal_dari)}::date)::timestamp AT TIME ZONE 'Asia/Jakarta'`);
  }
  if (f.tanggal_sampai) {
    kondisi.push(`a.waktu < ((${tambah(f.tanggal_sampai)}::date + 1))::timestamp AT TIME ZONE 'Asia/Jakarta'`);
  }
  const where = kondisi.length > 0 ? `WHERE ${kondisi.join(' AND ')}` : '';
  const sumber = `FROM aktivitas a
    JOIN pengguna u ON u.id = a.pengguna_id
    LEFT JOIN karyawan k ON k.id = u.karyawan_id`;
  const offset = (f.halaman - 1) * f.per_halaman;

  const [daftar, hitung] = await Promise.all([
    pool.query(
      `SELECT a.id::int AS id, a.waktu, a.aksi, a.objek,
              u.id::int AS pengguna_id, u.nama_pengguna, u.peran,
              COALESCE(k.nama, u.nama_pengguna) AS nama
         ${sumber} ${where}
        ORDER BY a.waktu DESC, a.id DESC
        LIMIT $${nilai.length + 1} OFFSET $${nilai.length + 2}`,
      [...nilai, f.per_halaman, offset],
    ),
    pool.query(`SELECT COUNT(*)::int AS total ${sumber} ${where}`, nilai),
  ]);

  return {
    data: daftar.rows.map((r) => ({
      id: r.id,
      waktu: r.waktu,
      aksi: r.aksi,
      objek: r.objek,
      pengguna: { id: r.pengguna_id, nama_pengguna: r.nama_pengguna, nama: r.nama, peran: r.peran },
    })),
    halaman: f.halaman,
    per_halaman: f.per_halaman,
    total: hitung.rows[0].total,
  };
}
