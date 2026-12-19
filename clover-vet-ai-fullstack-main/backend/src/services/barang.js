import { pool } from '../db/pool.js';
import { galat } from '../utils/galat.js';

const KODE_FK_DIPAKAI = '23503';
const KODE_DUPLIKAT = '23505';

// Bentuk sama dengan daftar barang di GET /api/barang (services/tagihan.js)
const SELECT_BARANG = 'SELECT id::int AS id, nama, jenis, harga::float8 AS harga, aktif FROM barang';

export async function detailBarang(id) {
  const { rows } = await pool.query(`${SELECT_BARANG} WHERE id = $1`, [id]);
  if (rows.length === 0) throw galat.tidakDitemukan('Barang tidak ditemukan');
  return rows[0];
}

// Unique violation: pasangan (nama, jenis) sudah ada
const ubahGalatDuplikat = (err) => (
  err.code === KODE_DUPLIKAT ? galat.duplikatData('Barang dengan nama dan jenis itu sudah ada') : err
);

export async function buatBarang(d) {
  try {
    const { rows } = await pool.query(
      'INSERT INTO barang (nama, jenis, harga, aktif) VALUES ($1, $2, $3, $4) RETURNING id',
      [d.nama, d.jenis, d.harga, d.aktif],
    );
    return detailBarang(rows[0].id);
  } catch (err) {
    throw ubahGalatDuplikat(err);
  }
}

const KOLOM_UBAH = ['nama', 'harga', 'aktif'];

// d = keluaran validasiUbahBarang. Hanya field yang ada di d yang diubah.
// Harga item di tagihan lama tidak ikut berubah (harga disalin ke tagihan_item saat dipakai).
export async function ubahBarang(id, d) {
  await detailBarang(id); // 404 kalau tidak ada
  const kolom = KOLOM_UBAH.filter((k) => Object.hasOwn(d, k));
  const set = kolom.map((k, i) => `${k} = $${i + 2}`).join(', ');
  try {
    await pool.query(`UPDATE barang SET ${set} WHERE id = $1`, [id, ...kolom.map((k) => d[k])]);
  } catch (err) {
    throw ubahGalatDuplikat(err);
  }
  return detailBarang(id);
}

// Barang yang sudah dipakai di tagihan tidak boleh dihapus (riwayat harus utuh);
// foreign key yang menolaknya. Untuk menyembunyikan barang, ubah aktif jadi false.
export async function hapusBarang(id) {
  try {
    const { rowCount } = await pool.query('DELETE FROM barang WHERE id = $1', [id]);
    if (rowCount === 0) throw galat.tidakDitemukan('Barang tidak ditemukan');
  } catch (err) {
    if (err.code === KODE_FK_DIPAKAI) {
      throw galat.masihDipakai('Barang sudah dipakai di tagihan. Nonaktifkan saja (aktif: false)');
    }
    throw err;
  }
}