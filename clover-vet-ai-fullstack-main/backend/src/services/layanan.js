import { pool } from '../db/pool.js';
import { galat } from '../utils/galat.js';

// Dipakai juga oleh daftar layanan di services/referensi.js
export const SELECT_LAYANAN = `
  SELECT l.id::int AS id, l.kode, l.nama, l.jalur, l.harga::float8 AS harga, l.aktif, l.bisa_dibooking,
         l.kategori_id::int AS kategori_id, k.kode AS kategori_kode, k.nama AS kategori_nama
    FROM layanan l
    LEFT JOIN kategori_layanan k ON k.id = l.kategori_id`;

const KODE_FK_DIPAKAI = '23503';
const KODE_DUPLIKAT = '23505';

// ---------- Layanan ----------

export async function detailLayanan(id) {
  const { rows } = await pool.query(`${SELECT_LAYANAN} WHERE l.id = $1`, [id]);
  if (rows.length === 0) throw galat.tidakDitemukan('Layanan tidak ditemukan');
  return rows[0];
}

async function cekKategori(kategoriId) {
  if (kategoriId == null) return;
  const { rows } = await pool.query('SELECT 1 FROM kategori_layanan WHERE id = $1', [kategoriId]);
  if (rows.length === 0) {
    throw galat.dataTidakValid([{ field: 'kategori_id', pesan: 'Kategori tidak ditemukan' }]);
  }
}

// Unique violation: kode atau nama layanan sudah ada
const ubahGalatDuplikatLayanan = (err) => {
  if (err.code !== KODE_DUPLIKAT) return err;
  return galat.duplikatData(
    err.constraint?.includes('nama') ? 'Nama layanan sudah dipakai' : 'Kode layanan sudah dipakai',
  );
};

export async function buatLayanan(d) {
  await cekKategori(d.kategori_id);
  try {
    const { rows } = await pool.query(
      `INSERT INTO layanan (kode, nama, jalur, harga, aktif, kategori_id, bisa_dibooking)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
      [d.kode, d.nama, d.jalur, d.harga, d.aktif, d.kategori_id, d.bisa_dibooking],
    );
    return detailLayanan(rows[0].id);
  } catch (err) {
    throw ubahGalatDuplikatLayanan(err);
  }
}

const KOLOM_UBAH_LAYANAN = ['nama', 'jalur', 'harga', 'aktif', 'bisa_dibooking', 'kategori_id'];

// d = keluaran validasiUbahLayanan. Hanya field yang ada di d yang diubah.
export async function ubahLayanan(id, d) {
  await detailLayanan(id); // 404 kalau tidak ada
  if (Object.hasOwn(d, 'kategori_id')) await cekKategori(d.kategori_id);

  const kolom = KOLOM_UBAH_LAYANAN.filter((k) => Object.hasOwn(d, k));
  const set = kolom.map((k, i) => `${k} = $${i + 2}`).join(', ');
  try {
    await pool.query(`UPDATE layanan SET ${set} WHERE id = $1`, [id, ...kolom.map((k) => d[k])]);
  } catch (err) {
    throw ubahGalatDuplikatLayanan(err);
  }
  return detailLayanan(id);
}

// Layanan yang sudah dipakai booking atau tagihan tidak boleh dihapus (riwayat harus utuh);
// foreign key yang menolaknya. Untuk menyembunyikan layanan, ubah aktif jadi false.
export async function hapusLayanan(id) {
  try {
    const { rowCount } = await pool.query('DELETE FROM layanan WHERE id = $1', [id]);
    if (rowCount === 0) throw galat.tidakDitemukan('Layanan tidak ditemukan');
  } catch (err) {
    if (err.code === KODE_FK_DIPAKAI) {
      throw galat.masihDipakai('Layanan sudah dipakai di booking atau tagihan. Nonaktifkan saja (aktif: false)');
    }
    throw err;
  }
}

// ---------- Kategori layanan ----------

const SELECT_KATEGORI = `
  SELECT k.id::int AS id, k.kode, k.nama, k.sistem, COUNT(l.id)::int AS jumlah_layanan
    FROM kategori_layanan k
    LEFT JOIN layanan l ON l.kategori_id = k.id`;

export async function daftarKategori() {
  const { rows } = await pool.query(`${SELECT_KATEGORI} GROUP BY k.id ORDER BY k.id`);
  return { data: rows };
}

export async function detailKategori(id) {
  const { rows } = await pool.query(`${SELECT_KATEGORI} WHERE k.id = $1 GROUP BY k.id`, [id]);
  if (rows.length === 0) throw galat.tidakDitemukan('Kategori tidak ditemukan');
  return rows[0];
}

const ubahGalatDuplikatKategori = (err) => {
  if (err.code !== KODE_DUPLIKAT) return err;
  return galat.duplikatData(
    err.constraint?.includes('nama') ? 'Nama kategori sudah dipakai' : 'Kode kategori sudah dipakai',
  );
};

export async function buatKategori(d) {
  try {
    const { rows } = await pool.query(
      'INSERT INTO kategori_layanan (kode, nama) VALUES ($1, $2) RETURNING id',
      [d.kode, d.nama],
    );
    return detailKategori(rows[0].id);
  } catch (err) {
    throw ubahGalatDuplikatKategori(err);
  }
}

export async function ubahKategori(id, d) {
  try {
    const { rowCount } = await pool.query(
      'UPDATE kategori_layanan SET nama = $2 WHERE id = $1',
      [id, d.nama],
    );
    if (rowCount === 0) throw galat.tidakDitemukan('Kategori tidak ditemukan');
  } catch (err) {
    throw ubahGalatDuplikatKategori(err);
  }
  return detailKategori(id);
}

// Kategori sistem dipakai perhitungan gaji, dan kategori yang masih punya layanan tidak boleh hilang
export async function hapusKategori(id) {
  const kategori = await detailKategori(id);
  if (kategori.sistem) {
    throw galat.masihDipakai('Kategori ini dipakai perhitungan gaji dan tidak bisa dihapus');
  }
  if (kategori.jumlah_layanan > 0) {
    throw galat.masihDipakai(`Kategori masih dipakai ${kategori.jumlah_layanan} layanan. Pindahkan layanannya dulu`);
  }
  try {
    await pool.query('DELETE FROM kategori_layanan WHERE id = $1', [id]);
  } catch (err) {
    if (err.code === KODE_FK_DIPAKAI) throw galat.masihDipakai('Kategori masih dipakai layanan');
    throw err;
  }
}