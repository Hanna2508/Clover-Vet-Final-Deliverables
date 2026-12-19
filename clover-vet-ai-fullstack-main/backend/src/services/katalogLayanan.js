import { pool } from '../db/pool.js';
import { galat } from '../utils/galat.js';

// Katalog layanan DS untuk form tagihan (dropdown). Sumbernya tabel harga_layanan, yang sama dengan
// yang dibaca chatbot lewat GET /api/chatbot/layanan, jadi harga di tagihan dan chatbot selalu sinkron.
// bisa_ditagih = false untuk layanan yang harganya belum dikonfirmasi DS (admin harus isi harga manual).
export async function daftarKatalogLayanan({ kategori, spesies, q, aktif = true }) {
  const kondisi = ['hl.aktif = $1'];
  const nilai = [aktif];
  const param = (v) => { nilai.push(v); return `$${nilai.length}`; };

  if (kategori) kondisi.push(`hl.kategori = ${param(kategori)}`);
  if (spesies) {
    // selain kucing/anjing dianggap "lainnya" (sama seperti endpoint chatbot)
    const s = ['kucing', 'anjing'].includes(spesies) ? spesies : 'lainnya';
    kondisi.push(`${param(s)}::text = ANY(hl.spesies)`);
  }
  if (q) kondisi.push(`hl.nama ILIKE ${param(`%${q.replace(/[\\%_]/g, '\\$&')}%`)}`);

  const { rows } = await pool.query(
    `SELECT hl.id::int AS id, hl.service_id, hl.kategori, hl.nama, hl.spesies,
            hl.harga::float8 AS harga, hl.satuan, hl.status, hl.aktif,
            (hl.status = 'aktif' AND hl.harga IS NOT NULL) AS bisa_ditagih,
            kl.kode AS kategori_gaji
       FROM harga_layanan hl
       LEFT JOIN kategori_layanan kl ON kl.id = hl.kategori_id
      WHERE ${kondisi.join(' AND ')}
      ORDER BY hl.kategori, hl.nama`,
    nilai,
  );
  return { total: rows.length, data: rows };
}

// Ubah harga/status/kategori gaji satu layanan katalog. Inilah sumber harga untuk tagihan DAN chatbot
// (GET /api/chatbot/layanan membaca tabel yang sama), jadi satu perubahan langsung terlihat di keduanya.
// d = keluaran validasiUbahKatalog. Harga yang diubah dari dashboard ditandai harga_manual supaya
// `npm run seed-harga` tidak menimpanya. Harga dikosongkan (null) = status perlu_konfirmasi.
const KOLOM_UBAH_KATALOG = ['harga', 'aktif', 'kategori_id'];

export async function ubahKatalogLayanan(id, d) {
  const lama = await pool.query('SELECT 1 FROM harga_layanan WHERE id = $1', [id]);
  if (lama.rows.length === 0) throw galat.tidakDitemukan('Layanan katalog tidak ditemukan');
  if (d.kategori_id != null) {
    const k = await pool.query('SELECT 1 FROM kategori_layanan WHERE id = $1', [d.kategori_id]);
    if (k.rows.length === 0) throw galat.dataTidakValid([{ field: 'kategori_id', pesan: 'Kategori tidak ditemukan' }]);
  }
  const kolom = KOLOM_UBAH_KATALOG.filter((k) => Object.hasOwn(d, k));
  const set = kolom.map((k, i) => `${k} = $${i + 2}`);
  if (Object.hasOwn(d, 'harga')) {
    set.push(d.harga === null ? "status = 'perlu_konfirmasi'" : "status = 'aktif'", 'harga_manual = TRUE');
  }
  set.push('diperbarui_pada = now()');
  await pool.query(`UPDATE harga_layanan SET ${set.join(', ')} WHERE id = $1`, [id, ...kolom.map((k) => d[k])]);
  const { rows } = await pool.query(
    `SELECT hl.id::int AS id, hl.service_id, hl.kategori, hl.nama, hl.spesies, hl.harga::float8 AS harga,
            hl.satuan, hl.status, hl.aktif, (hl.status = 'aktif' AND hl.harga IS NOT NULL) AS bisa_ditagih,
            kl.kode AS kategori_gaji
       FROM harga_layanan hl LEFT JOIN kategori_layanan kl ON kl.id = hl.kategori_id WHERE hl.id = $1`,
    [id],
  );
  return rows[0];
}
