import jwt from 'jsonwebtoken';
import { galat, GalatAplikasi } from '../utils/galat.js';
import { pool } from '../db/pool.js';

// Data akun dibaca ulang dari database di setiap request, supaya perubahan peran,
// penonaktifan, dan ganti kata sandi langsung berlaku tanpa menunggu token habis
async function ambilAkun(id) {
  const { rows } = await pool.query(
    `SELECT nama_pengguna, peran, karyawan_id::int AS karyawan_id, versi_token
       FROM pengguna WHERE id = $1 AND aktif`,
    [id],
  );
  return rows[0] ?? null;
}

export const buatVerifikasiToken = (cariAkun) => async (req, res, next) => {
  const rahasia = process.env.JWT_RAHASIA;
  if (!rahasia) {
    return next(new GalatAplikasi(500, 'KESALAHAN_SERVER', 'JWT_RAHASIA belum dikonfigurasi di server'));
  }
  const [skema, token] = (req.get('Authorization') || '').split(' ');
  if (skema !== 'Bearer' || !token) return next(galat.tokenTidakValid());
  let isi;
  try {
    isi = jwt.verify(token, rahasia, { algorithms: ['HS256'] });
  } catch {
    return next(galat.tokenTidakValid());
  }
  try {
    const akun = await cariAkun(isi.sub);
    // Token lama tanpa "versi" dianggap versi 0, jadi tidak ikut terputus saat pemasangan
    if (!akun || (isi.versi ?? 0) !== akun.versi_token) return next(galat.tokenTidakValid());
    req.pengguna = {
      id: isi.sub,
      nama_pengguna: akun.nama_pengguna,
      peran: akun.peran,
      karyawan_id: akun.karyawan_id,
    };
  } catch (err) {
    return next(err);
  }
  return next();
};

export const verifikasiToken = buatVerifikasiToken(ambilAkun);

// Contoh pemakaian: wajibPeran('superadmin') hanya meloloskan superadmin
export const wajibPeran = (...peranDiizinkan) => (req, res, next) =>
  (peranDiizinkan.includes(req.pengguna?.peran) ? next() : next(galat.aksesDitolak()));

// Paket akses siap pakai (token valid + peran yang diizinkan)
// Operasional klinik: pasien, booking, tagihan, chat, layanan
export const aksesOperasional = [verifikasiToken, wajibPeran('superadmin', 'dokter', 'admin')];
// Klinis: rekam medis
export const aksesKlinis = [verifikasiToken, wajibPeran('superadmin', 'dokter')];