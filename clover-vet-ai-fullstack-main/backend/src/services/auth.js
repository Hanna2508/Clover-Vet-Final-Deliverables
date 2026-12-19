import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { pool } from '../db/pool.js';
import { galat, GalatAplikasi } from '../utils/galat.js';

// Dipakai kalau nama pengguna tidak ada, supaya waktu respons tidak membocorkan
// nama pengguna mana yang terdaftar
const hashPalsu = bcrypt.hashSync('kata-sandi-palsu', 10);

export function buatToken(pengguna) {
  if (!process.env.JWT_RAHASIA) {
    throw new GalatAplikasi(500, 'KESALAHAN_SERVER', 'JWT_RAHASIA belum dikonfigurasi di server');
  }
  return jwt.sign(
    {
      sub: String(pengguna.id),
      nama_pengguna: pengguna.nama_pengguna,
      peran: pengguna.peran,
      karyawan_id: pengguna.karyawan_id ?? null,
      versi: pengguna.versi_token ?? 0,
    },
    process.env.JWT_RAHASIA,
    { expiresIn: process.env.JWT_BERLAKU || '8h' },
  );
}

// Nama tampilan dan jabatan diambil dari karyawan yang tertaut ke akun.
// Akun tanpa karyawan (mis. superadmin awal) memakai nama_pengguna sebagai nama.
export async function ambilProfil(penggunaId) {
  const { rows } = await pool.query(
    `SELECT p.id, p.nama_pengguna, p.peran, p.aktif, p.karyawan_id,
            COALESCE(k.nama, p.nama_pengguna) AS nama, k.jabatan
       FROM pengguna p LEFT JOIN karyawan k ON k.id = p.karyawan_id
      WHERE p.id = $1`,
    [penggunaId],
  );
  const p = rows[0];
  if (!p || !p.aktif) throw galat.tokenTidakValid();
  return {
    id: p.id,
    nama_pengguna: p.nama_pengguna,
    peran: p.peran,
    karyawan_id: p.karyawan_id,
    nama: p.nama,
    jabatan: p.jabatan ?? null,
  };
}

export async function masuk(namaPengguna, kataSandi) {
  const { rows } = await pool.query(
    `SELECT p.id, p.nama_pengguna, p.kata_sandi_hash, p.peran, p.aktif, p.karyawan_id,
            p.versi_token, COALESCE(k.nama, p.nama_pengguna) AS nama, k.jabatan
       FROM pengguna p LEFT JOIN karyawan k ON k.id = p.karyawan_id
      WHERE p.nama_pengguna = $1`,
    [namaPengguna],
  );
  const pengguna = rows[0];
  const cocok = await bcrypt.compare(kataSandi, pengguna ? pengguna.kata_sandi_hash : hashPalsu);
  // Pesan sama untuk "nama tidak ada", "kata sandi salah", dan "akun nonaktif"
  if (!pengguna || !pengguna.aktif || !cocok) throw galat.kredensialSalah();

  const token = buatToken(pengguna);
  const { exp } = jwt.decode(token);
  return {
    token,
    peran: pengguna.peran,
    nama: pengguna.nama,
    jabatan: pengguna.jabatan ?? null,
    kedaluwarsa_pada: new Date(exp * 1000).toISOString(),
  };
}