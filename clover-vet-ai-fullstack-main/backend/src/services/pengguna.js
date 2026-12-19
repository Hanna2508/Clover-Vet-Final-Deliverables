import bcrypt from 'bcryptjs';
import { pool } from '../db/pool.js';
import { galat } from '../utils/galat.js';
import { buatToken } from './auth.js';

// Kata sandi (hash) tidak pernah dikembalikan oleh fungsi di file ini
const KOLOM = `u.id::int AS id, u.nama_pengguna, u.peran, u.aktif, u.dibuat_pada,
  u.karyawan_id::int AS karyawan_id, k.nama AS karyawan_nama,
  k.jabatan AS karyawan_jabatan, k.aktif AS karyawan_aktif`;
const SUMBER = 'FROM pengguna u LEFT JOIN karyawan k ON k.id = u.karyawan_id';

const keBentuk = (r) => ({
  id: r.id,
  nama_pengguna: r.nama_pengguna,
  peran: r.peran,
  aktif: r.aktif,
  karyawan: r.karyawan_id
    ? { id: r.karyawan_id, nama: r.karyawan_nama, jabatan: r.karyawan_jabatan, aktif: r.karyawan_aktif }
    : null,
  dibuat_pada: r.dibuat_pada,
});

// f = keluaran validasiQueryPengguna
export async function daftarPengguna(f = {}) {
  const kondisi = [];
  const nilai = [];
  if (f.aktif !== undefined) { nilai.push(f.aktif); kondisi.push(`u.aktif = $${nilai.length}`); }
  if (f.peran) { nilai.push(f.peran); kondisi.push(`u.peran = $${nilai.length}`); }
  const where = kondisi.length > 0 ? `WHERE ${kondisi.join(' AND ')}` : '';
  const { rows } = await pool.query(
    `SELECT ${KOLOM} ${SUMBER} ${where} ORDER BY u.nama_pengguna`,
    nilai,
  );
  return { total: rows.length, data: rows.map(keBentuk) };
}

export async function detailPengguna(id) {
  const { rows } = await pool.query(`SELECT ${KOLOM} ${SUMBER} WHERE u.id = $1`, [id]);
  if (rows.length === 0) throw galat.tidakDitemukan('Pengguna tidak ditemukan');
  return keBentuk(rows[0]);
}

// Karyawan harus ada dan masih aktif, dan satu karyawan hanya boleh punya satu akun
async function cekKaryawan(karyawanId, penggunaId = null) {
  if (karyawanId == null) return;
  const { rows } = await pool.query('SELECT aktif FROM karyawan WHERE id = $1', [karyawanId]);
  if (rows.length === 0 || !rows[0].aktif) {
    throw galat.dataTidakValid([{ field: 'karyawan_id', pesan: 'Karyawan tidak ditemukan atau sudah tidak aktif' }]);
  }
  const { rows: dipakai } = await pool.query(
    'SELECT 1 FROM pengguna WHERE karyawan_id = $1 AND ($2::bigint IS NULL OR id <> $2)',
    [karyawanId, penggunaId],
  );
  if (dipakai.length > 0) throw galat.duplikatData('Karyawan ini sudah punya akun');
}

export async function tambahPengguna(d) {
  await cekKaryawan(d.karyawan_id);
  const hash = await bcrypt.hash(d.kata_sandi, 10);
  try {
    const { rows } = await pool.query(
      `INSERT INTO pengguna (nama_pengguna, kata_sandi_hash, peran, karyawan_id)
       VALUES ($1, $2, $3, $4) RETURNING id::int AS id`,
      [d.nama_pengguna, hash, d.peran, d.karyawan_id],
    );
    return await detailPengguna(rows[0].id);
  } catch (err) {
    if (err.code === '23505') throw galat.duplikatData('Nama pengguna sudah dipakai');
    throw err;
  }
}

// d = keluaran validasiUbahPengguna; penggunaLoginId = id akun superadmin yang sedang memakai API
export async function ubahPengguna(id, d, penggunaLoginId) {
  const lama = await detailPengguna(id);

  // Superadmin tidak boleh mengunci dirinya sendiri dari sistem
  if (id === penggunaLoginId) {
    if (d.aktif === false) {
      throw galat.dataTidakValid([{ field: 'aktif', pesan: 'Tidak bisa menonaktifkan akun sendiri' }]);
    }
    if (d.peran && d.peran !== 'superadmin') {
      throw galat.dataTidakValid([{ field: 'peran', pesan: 'Tidak bisa menurunkan peran akun sendiri' }]);
    }
  }

  // Selalu harus ada minimal satu superadmin aktif
  const hilangSuperadmin = lama.peran === 'superadmin' && lama.aktif
    && (d.aktif === false || (d.peran && d.peran !== 'superadmin'));
  if (hilangSuperadmin) {
    const { rows } = await pool.query(
      "SELECT COUNT(*)::int AS jumlah FROM pengguna WHERE peran = 'superadmin' AND aktif AND id <> $1",
      [id],
    );
    if (rows[0].jumlah === 0) {
      throw galat.dataTidakValid([{ field: 'peran', pesan: 'Harus ada minimal satu superadmin aktif' }]);
    }
  }

  const karyawanAkhir = Object.hasOwn(d, 'karyawan_id') ? d.karyawan_id : lama.karyawan?.id ?? null;
  if (Object.hasOwn(d, 'karyawan_id') && karyawanAkhir !== (lama.karyawan?.id ?? null)) {
    await cekKaryawan(karyawanAkhir, id);
  }
  // Akun karyawan yang sudah keluar tidak boleh diaktifkan lagi
  if (d.aktif === true && !lama.aktif && karyawanAkhir != null) {
    const { rows } = await pool.query('SELECT aktif FROM karyawan WHERE id = $1', [karyawanAkhir]);
    if (!rows[0]?.aktif) {
      throw galat.dataTidakValid([{ field: 'aktif', pesan: 'Karyawan pemilik akun ini sudah nonaktif; aktifkan karyawannya dulu' }]);
    }
  }

  const set = [];
  const nilai = [id];
  for (const kolom of ['peran', 'aktif', 'karyawan_id']) {
    if (Object.hasOwn(d, kolom)) {
      nilai.push(d[kolom]);
      set.push(`${kolom} = $${nilai.length}`);
    }
  }
  await pool.query(`UPDATE pengguna SET ${set.join(', ')} WHERE id = $1`, nilai);
  return detailPengguna(id);
}

export async function aturUlangKataSandi(id, kataSandi) {
  await detailPengguna(id);
  const hash = await bcrypt.hash(kataSandi, 10);
  // versi_token naik: semua token lama akun ini langsung ditolak
  await pool.query(
    'UPDATE pengguna SET kata_sandi_hash = $2, versi_token = versi_token + 1 WHERE id = $1',
    [id, hash],
  );
  return { diubah: true };
}

export async function gantiKataSandiSendiri(penggunaId, kataSandiLama, kataSandiBaru) {
  const { rows } = await pool.query('SELECT kata_sandi_hash FROM pengguna WHERE id = $1', [penggunaId]);
  if (rows.length === 0) throw galat.tokenTidakValid();
  if (!(await bcrypt.compare(kataSandiLama, rows[0].kata_sandi_hash))) {
    throw galat.dataTidakValid([{ field: 'kata_sandi_lama', pesan: 'Kata sandi lama salah' }]);
  }
  const hash = await bcrypt.hash(kataSandiBaru, 10);
  const { rows: [akun] } = await pool.query(
    `UPDATE pengguna SET kata_sandi_hash = $2, versi_token = versi_token + 1 WHERE id = $1
     RETURNING id, nama_pengguna, peran, karyawan_id, versi_token`,
    [penggunaId, hash],
  );
  // Token lama (termasuk di perangkat lain) tidak berlaku; perangkat ini diberi token baru
  return { diubah: true, token: buatToken(akun) };
}