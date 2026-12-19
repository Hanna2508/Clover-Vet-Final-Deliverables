import { pool } from '../db/pool.js';
import { galat } from '../utils/galat.js';
import { normalisasiNoHp } from '../utils/normalisasi.js';
import { escapeLike } from './bookingAdmin.js';

// "Pasien" = satu hewan beserta pemiliknya
const SUMBER = `
  FROM hewan h
  JOIN pemilik p ON p.id = h.pemilik_id`;

const KOLOM = `
  h.id::int AS id, h.patient_no, h.nama_hewan, h.jenis_hewan, h.ras_hewan, h.jenis_kelamin, h.warna_bulu,
  h.steril, h.tanggal_lahir::text AS tanggal_lahir, h.berat_kg::float8 AS berat_kg, h.vaksin, h.alergi,
  h.dibuat_pada AS tanggal_daftar,
  p.id::int AS pemilik_id, p.nama_owner, p.no_hp, p.email, p.alamat,
  (SELECT COUNT(*)::int FROM booking b WHERE b.hewan_id = h.id) AS jumlah_booking,
  (SELECT MAX(b.tanggal_kedatangan)::text FROM booking b
    WHERE b.hewan_id = h.id AND b.status_booking = 'selesai') AS kunjungan_terakhir`;

const keBentuk = (r) => ({
  id: r.id,
  patient_no: r.patient_no,
  nama_hewan: r.nama_hewan,
  jenis_hewan: r.jenis_hewan,
  ras_hewan: r.ras_hewan,
  jenis_kelamin: r.jenis_kelamin,
  warna_bulu: r.warna_bulu,
  steril: r.steril,
  tanggal_lahir: r.tanggal_lahir,
  berat_kg: r.berat_kg,
  vaksin: r.vaksin,
  alergi: r.alergi,
  tanggal_daftar: r.tanggal_daftar,
  jumlah_booking: r.jumlah_booking,
  kunjungan_terakhir: r.kunjungan_terakhir,
  pemilik: {
    id: r.pemilik_id,
    nama_owner: r.nama_owner,
    no_hp: r.no_hp,
    email: r.email,
    alamat: r.alamat,
  },
});

// Semua nilai lewat parameter ($1, $2, ...), bukan digabung ke SQL
function bangunFilter(f) {
  const kondisi = [];
  const nilai = [];
  const param = (v) => { nilai.push(v); return `$${nilai.length}`; };

  if (f.jenis_hewan) kondisi.push(`lower(h.jenis_hewan) = lower(${param(f.jenis_hewan)})`);
  if (f.steril !== undefined) kondisi.push(`h.steril = ${param(f.steril)}`);
  if (f.q) {
    const pola = param(`%${escapeLike(f.q)}%`);
    const atau = [
      `h.patient_no ILIKE ${pola}`,
      `h.nama_hewan ILIKE ${pola}`,
      `p.nama_owner ILIKE ${pola}`,
      `p.no_hp ILIKE ${pola}`,
    ];
    const noHp = normalisasiNoHp(f.q);
    if (noHp) atau.push(`p.no_hp = ${param(noHp)}`);
    kondisi.push(`(${atau.join(' OR ')})`);
  }
  return { where: kondisi.length > 0 ? `WHERE ${kondisi.join(' AND ')}` : '', nilai };
}

// f = keluaran validasiQueryPasien
export async function daftarPasien(f) {
  const { where, nilai } = bangunFilter(f);
  const offset = (f.halaman - 1) * f.per_halaman;

  const [hitung, daftar] = await Promise.all([
    pool.query(`SELECT COUNT(*)::int AS total ${SUMBER} ${where}`, nilai),
    pool.query(
      `SELECT ${KOLOM} ${SUMBER} ${where}
        ORDER BY h.dibuat_pada DESC, h.id DESC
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

// Detail: data pasien + hewan lain milik pemilik yang sama + riwayat booking dan rekam medis terbaru
export async function detailPasien(id) {
  const { rows } = await pool.query(`SELECT ${KOLOM} ${SUMBER} WHERE h.id = $1`, [id]);
  if (rows.length === 0) throw galat.tidakDitemukan('Pasien tidak ditemukan');
  const pasien = keBentuk(rows[0]);

  const [lain, booking, rekam] = await Promise.all([
    pool.query(
      `SELECT id::int AS id, nama_hewan, jenis_hewan FROM hewan
        WHERE pemilik_id = $1 AND id <> $2 ORDER BY nama_hewan`,
      [pasien.pemilik.id, id],
    ),
    pool.query(
      `SELECT b.booking_id, b.tanggal_kedatangan::text AS tanggal_kedatangan,
              left(b.jam_kedatangan::text, 5) AS jam_kedatangan, b.status_booking,
              l.nama AS layanan_nama
         FROM booking b JOIN layanan l ON l.id = b.layanan_id
        WHERE b.hewan_id = $1
        ORDER BY b.tanggal_kedatangan DESC, b.jam_kedatangan DESC LIMIT 20`,
      [id],
    ),
    pool.query(
      `SELECT r.no_rm, to_char(r.tanggal AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD"T"HH24:MI:SS"+07:00"') AS tanggal,
              r.diagnosa, r.keluhan,
              CASE WHEN d.id IS NOT NULL THEN json_build_object('id', d.id, 'nama', d.nama) END AS dokter
         FROM rekam_medis r LEFT JOIN dokter d ON d.id = r.dokter_id
        WHERE r.hewan_id = $1 ORDER BY r.tanggal DESC, r.no_rm DESC LIMIT 10`,
      [id],
    ),
  ]);

  return { ...pasien, hewan_lain: lain.rows, riwayat_booking: booking.rows, rekam_medis: rekam.rows };
}

// Unik: pemilik (no_hp + nama_owner) dan hewan (pemilik + nama + jenis)
function ubahGalatDuplikat(err) {
  if (err.code === '23505') {
    if (err.table === 'pemilik') {
      return galat.duplikatData('Pemilik dengan nama dan nomor HP yang sama sudah terdaftar');
    }
    if (err.table === 'hewan') {
      return galat.duplikatData('Pemilik ini sudah punya hewan dengan nama dan jenis yang sama');
    }
  }
  return err;
}

// data = keluaran validasiBuatPasien. Pemilik yang sudah ada (no_hp + nama sama) dipakai ulang,
// jadi satu pemilik bisa punya banyak hewan.
export async function buatPasien(data) {
  let hewanId;
  try {
    const { rows: [pemilik] } = await pool.query(
      `INSERT INTO pemilik (nama_owner, no_hp, email, alamat) VALUES ($1, $2, $3, $4)
       ON CONFLICT (no_hp, nama_owner)
       DO UPDATE SET alamat = COALESCE(EXCLUDED.alamat, pemilik.alamat),
                     email  = COALESCE(EXCLUDED.email, pemilik.email)
       RETURNING id`,
      [data.nama_owner, data.no_hp, data.email, data.alamat],
    );
    const { rows: [hewan] } = await pool.query(
      `INSERT INTO hewan (pemilik_id, nama_hewan, jenis_hewan, ras_hewan, jenis_kelamin, warna_bulu, steril,
                          tanggal_lahir, berat_kg, vaksin, alergi)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id::int AS id`,
      [pemilik.id, data.nama_hewan, data.jenis_hewan, data.ras_hewan, data.jenis_kelamin, data.warna_bulu, data.steril,
        data.tanggal_lahir, data.berat_kg, data.vaksin, data.alergi],
    );
    hewanId = hewan.id;
  } catch (err) {
    throw ubahGalatDuplikat(err);
  }
  return detailPasien(hewanId);
}

const KOLOM_PEMILIK = ['nama_owner', 'no_hp', 'email', 'alamat'];
const KOLOM_HEWAN = ['nama_hewan', 'jenis_hewan', 'ras_hewan', 'jenis_kelamin', 'warna_bulu', 'steril',
  'tanggal_lahir', 'berat_kg', 'vaksin', 'alergi'];

// Menyusun "SET kolom = $n, ..." dari daftar kolom yang diizinkan (nama kolom tidak pernah dari pengguna)
function bangunSet(data, kolomBoleh, mulai) {
  const kolom = kolomBoleh.filter((k) => Object.hasOwn(data, k));
  return {
    set: kolom.map((k, i) => `${k} = $${mulai + i}`).join(', '),
    nilai: kolom.map((k) => data[k]),
    ada: kolom.length > 0,
  };
}

// data = keluaran validasiUbahPasien (hanya field yang dikirim)
export async function ubahPasien(id, data) {
  const klien = await pool.connect();
  try {
    await klien.query('BEGIN');
    const { rows } = await klien.query(
      `SELECT h.pemilik_id, h.jenis_hewan, h.ras_hewan FROM hewan h WHERE h.id = $1 FOR UPDATE`,
      [id],
    );
    if (rows.length === 0) throw galat.tidakDitemukan('Pasien tidak ditemukan');
    const lama = rows[0];

    const pemilik = bangunSet(data, KOLOM_PEMILIK, 2);
    if (pemilik.ada) {
      await klien.query(`UPDATE pemilik SET ${pemilik.set} WHERE id = $1`, [lama.pemilik_id, ...pemilik.nilai]);
    }
    const hewan = bangunSet(data, KOLOM_HEWAN, 2);
    if (hewan.ada) {
      await klien.query(`UPDATE hewan SET ${hewan.set} WHERE id = $1`, [id, ...hewan.nilai]);
    }
    await klien.query('COMMIT');
  } catch (err) {
    await klien.query('ROLLBACK').catch(() => {});
    throw ubahGalatDuplikat(err);
  } finally {
    klien.release();
  }
  return detailPasien(id);
}

// Pasien yang sudah punya booking, tagihan, atau rekam medis tidak boleh dihapus
// (riwayatnya harus tetap ada). Pemilik ikut terhapus kalau tidak punya hewan lain.
export async function hapusPasien(id) {
  const klien = await pool.connect();
  try {
    await klien.query('BEGIN');
    const { rows } = await klien.query('SELECT pemilik_id FROM hewan WHERE id = $1 FOR UPDATE', [id]);
    if (rows.length === 0) throw galat.tidakDitemukan('Pasien tidak ditemukan');

    const { rows: [pakai] } = await klien.query(
      `SELECT (SELECT COUNT(*)::int FROM booking     WHERE hewan_id = $1) AS booking,
              (SELECT COUNT(*)::int FROM tagihan     WHERE hewan_id = $1) AS tagihan,
              (SELECT COUNT(*)::int FROM rekam_medis WHERE hewan_id = $1) AS rekam_medis`,
      [id],
    );
    const dipakai = Object.entries(pakai).filter(([, jumlah]) => jumlah > 0)
      .map(([nama, jumlah]) => `${jumlah} ${nama.replace('_', ' ')}`);
    if (dipakai.length > 0) {
      throw galat.masihDipakai(`Pasien tidak bisa dihapus karena masih punya ${dipakai.join(', ')}`);
    }

    await klien.query('DELETE FROM hewan WHERE id = $1', [id]);
    await klien.query(
      'DELETE FROM pemilik WHERE id = $1 AND NOT EXISTS (SELECT 1 FROM hewan WHERE pemilik_id = $1)',
      [rows[0].pemilik_id],
    );
    await klien.query('COMMIT');
  } catch (err) {
    await klien.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    klien.release();
  }
}
