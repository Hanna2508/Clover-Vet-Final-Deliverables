import { pool } from '../db/pool.js';
import { galat } from '../utils/galat.js';
import { tanggalHariIni } from '../utils/waktu.js';
import { rentangBulan } from '../utils/bulan.js';
import { cekDokter } from './booking.js';
import { cekJabatanDokter } from '../validasi/inputKaryawan.js';
import { FEE_BAWAAN } from '../config/skemaGaji.js';

// Memuat gaji pokok, jadi hanya dipakai route superadmin
const KOLOM = `id::int AS id, nama, jabatan, dokter_id, gaji_pokok::float8 AS gaji_pokok, aktif,
  tanggal_masuk::text AS tanggal_masuk, tanggal_keluar::text AS tanggal_keluar,
  email, no_hp, peran_tambahan, uang_mesh::float8 AS uang_mesh, lembur_per_jam::float8 AS lembur_per_jam, fee`;

// hak_akses hanya dibaca dari akun login (pengguna.peran), tidak disimpan di karyawan
const KOLOM_BACA = `${KOLOM},
  (SELECT u.peran FROM pengguna u WHERE u.karyawan_id = karyawan.id AND u.aktif ORDER BY u.id LIMIT 1) AS hak_akses`;

export async function detailKaryawan(id) {
  const { rows } = await pool.query(`SELECT ${KOLOM_BACA} FROM karyawan WHERE id = $1`, [id]);
  if (rows.length === 0) throw galat.tidakDitemukan('Karyawan tidak ditemukan');
  return rows[0];
}

// Untuk halaman Karyawan (superadmin): semua data termasuk gaji dan fee
export async function daftarKaryawanLengkap() {
  const { rows } = await pool.query(`SELECT ${KOLOM_BACA} FROM karyawan ORDER BY nama`);
  return { data: rows.map((k) => ({ ...k, fee: { ...FEE_BAWAAN, ...k.fee } })) };
}

const ubahGalatDuplikat = (err) => {
  if (err.code !== '23505') return err;
  return galat.duplikatData(err.constraint === 'karyawan_email_unik'
    ? 'Email sudah dipakai karyawan lain'
    : 'Dokter ini sudah terhubung ke karyawan lain');
};

// Jabatan dokter tanpa dokter_id: baris di tabel dokter dibuat otomatis (nama sama dengan
// karyawan) dalam satu transaksi dengan karyawannya, jadi tidak ada dokter yatim kalau gagal.
// Dengan dokter_id: dokter yang sudah ada ditautkan (dokter itu harus aktif dan belum terhubung).
export async function buatKaryawan(d) {
  await cekDokter(d.dokter_id);
  const klien = await pool.connect();
  try {
    await klien.query('BEGIN');
    let dokterId = d.dokter_id;
    if (d.jabatan === 'dokter' && dokterId == null) {
      const baru = await klien.query('INSERT INTO dokter (nama) VALUES ($1) RETURNING id', [d.nama]);
      dokterId = baru.rows[0].id;
    }
    const { rows } = await klien.query(
      `INSERT INTO karyawan (nama, jabatan, dokter_id, gaji_pokok, tanggal_masuk,
                             email, no_hp, peran_tambahan, uang_mesh, lembur_per_jam, fee)
       VALUES ($1, $2, $3, $4, COALESCE($5::date, (now() AT TIME ZONE 'Asia/Jakarta')::date),
               $6, $7, $8, $9, $10, $11)
       RETURNING ${KOLOM}`,
      [d.nama, d.jabatan, dokterId, d.gaji_pokok, d.tanggal_masuk,
        d.email ?? null, d.no_hp ?? null, d.peran_tambahan ?? [], d.uang_mesh ?? 0, d.lembur_per_jam ?? 0, d.fee ?? {}],
    );
    await klien.query('COMMIT');
    return { ...rows[0], hak_akses: null }; // karyawan baru belum punya akun
  } catch (err) {
    await klien.query('ROLLBACK').catch(() => {});
    throw ubahGalatDuplikat(err);
  } finally {
    klien.release();
  }
}

const KOLOM_UBAH = ['nama', 'jabatan', 'dokter_id', 'gaji_pokok', 'aktif', 'tanggal_masuk', 'tanggal_keluar',
  'email', 'no_hp', 'peran_tambahan', 'uang_mesh', 'lembur_per_jam', 'fee'];

// d = keluaran validasiUbahKaryawan. Karyawan tidak dihapus, cukup dinonaktifkan (aktif: false),
// supaya riwayat tagihan dan gaji tetap utuh.
// - Nonaktif: tanggal_keluar terisi (hari ini kalau tidak dikirim), akun login ikut nonaktif
// - Aktif lagi: tanggal_keluar dikosongkan; akun login diaktifkan ulang lewat buat-pengguna
// - Status dokter di tabel dokter selalu mengikuti karyawannya
export async function ubahKaryawan(id, d) {
  const lama = await detailKaryawan(id);

  const jabatanAkhir = d.jabatan ?? lama.jabatan;
  let dokterAkhir = Object.hasOwn(d, 'dokter_id') ? d.dokter_id : lama.dokter_id;
  // Pindah dari dokter ke jabatan lain tanpa mengirim dokter_id: tautan dokter dilepas otomatis
  if (jabatanAkhir !== 'dokter' && !Object.hasOwn(d, 'dokter_id')) dokterAkhir = null;

  const masalah = cekJabatanDokter(jabatanAkhir, dokterAkhir);
  if (masalah) throw galat.dataTidakValid([masalah]);
  if (dokterAkhir !== lama.dokter_id) await cekDokter(dokterAkhir);

  const aktifAkhir = Object.hasOwn(d, 'aktif') ? d.aktif : lama.aktif;
  const masukAkhir = Object.hasOwn(d, 'tanggal_masuk') ? d.tanggal_masuk : lama.tanggal_masuk;
  const keluarDikirim = Object.hasOwn(d, 'tanggal_keluar') ? d.tanggal_keluar : null;

  let keluarAkhir = null;
  if (aktifAkhir) {
    if (keluarDikirim) {
      throw galat.dataTidakValid([{ field: 'tanggal_keluar', pesan: 'Hanya untuk karyawan nonaktif (kirim aktif: false)' }]);
    }
  } else {
    keluarAkhir = keluarDikirim ?? lama.tanggal_keluar ?? tanggalHariIni();
  }
  if (keluarAkhir && keluarAkhir < masukAkhir) {
    throw galat.dataTidakValid([{ field: 'tanggal_keluar', pesan: 'Tidak boleh lebih awal dari tanggal_masuk' }]);
  }

  const data = {
    ...d,
    dokter_id: dokterAkhir,
    aktif: aktifAkhir,
    tanggal_masuk: masukAkhir,
    tanggal_keluar: keluarAkhir,
  };
  const kolom = KOLOM_UBAH.filter((k) => Object.hasOwn(data, k));
  const set = kolom.map((k, i) => `${k} = $${i + 2}`).join(', ');

  const klien = await pool.connect();
  try {
    await klien.query('BEGIN');
    await klien.query(`UPDATE karyawan SET ${set} WHERE id = $1`, [id, ...kolom.map((k) => data[k])]);
    if (dokterAkhir != null) {
      await klien.query('UPDATE dokter SET aktif = $2 WHERE id = $1', [dokterAkhir, aktifAkhir]);
    }
    if (lama.aktif && !aktifAkhir) {
      await klien.query('UPDATE pengguna SET aktif = FALSE WHERE karyawan_id = $1', [id]);
    }
    await klien.query('COMMIT');
  } catch (err) {
    await klien.query('ROLLBACK').catch(() => {});
    throw ubahGalatDuplikat(err);
  } finally {
    klien.release();
  }
  return detailKaryawan(id);
}

// Ringkasan karyawan: jumlah aktif, dokter aktif/nonaktif, serta yang masuk dan keluar pada satu bulan
export async function ringkasanKaryawan(bulan) {
  const bulanPakai = bulan ?? tanggalHariIni().slice(0, 7);
  const rentang = rentangBulan(bulanPakai);
  if (!rentang) throw galat.dataTidakValid([{ field: 'bulan', pesan: 'Format bulan harus YYYY-MM' }]);

  const [hitung, masuk, keluar] = await Promise.all([
    pool.query(
      `SELECT COUNT(*) FILTER (WHERE aktif)::int AS total_aktif,
              COUNT(*) FILTER (WHERE NOT aktif)::int AS total_nonaktif,
              COUNT(*) FILTER (WHERE aktif AND jabatan = 'dokter')::int AS dokter_aktif,
              COUNT(*) FILTER (WHERE NOT aktif AND jabatan = 'dokter')::int AS dokter_nonaktif
         FROM karyawan`,
    ),
    pool.query(
      `SELECT id::int AS id, nama, jabatan, tanggal_masuk::text AS tanggal_masuk
         FROM karyawan WHERE tanggal_masuk >= $1 AND tanggal_masuk < $2
        ORDER BY tanggal_masuk, nama`,
      [rentang.awal, rentang.akhir],
    ),
    pool.query(
      `SELECT id::int AS id, nama, jabatan, tanggal_keluar::text AS tanggal_keluar
         FROM karyawan WHERE tanggal_keluar >= $1 AND tanggal_keluar < $2
        ORDER BY tanggal_keluar, nama`,
      [rentang.awal, rentang.akhir],
    ),
  ]);
  return { bulan: bulanPakai, ...hitung.rows[0], masuk: masuk.rows, keluar: keluar.rows };
}