import { pool } from '../db/pool.js';
import { galat } from '../utils/galat.js';
import { hitungGajiBulanan, periodeAtauGalat } from './gaji.js';
import { daftarLembur } from './inputGaji.js';

export async function ambilFinalisasi(bulan) {
  periodeAtauGalat(bulan);
  const { rows } = await pool.query(
    `SELECT f.difinalkan_pada, f.pendapatan::float8 AS pendapatan, f.data,
            p.nama_pengguna AS difinalkan_oleh
       FROM finalisasi_gaji f
       LEFT JOIN pengguna p ON p.id = f.difinalkan_oleh
      WHERE f.periode = $1`,
    [`${bulan}-01`],
  );
  return rows[0] ?? null;
}

// Laporan: dari snapshot kalau sudah final, kalau belum dihitung langsung
export async function laporanGaji(bulan) {
  const f = await ambilFinalisasi(bulan);
  const data = f ? f.data : await hitungGajiBulanan(bulan);
  return {
    bulan,
    ...data,
    pengaturan: {
      ...data.pengaturan,
      final: Boolean(f),
      difinalkan_pada: f?.difinalkan_pada ?? null,
      difinalkan_oleh: f?.difinalkan_oleh ?? null,
    },
  };
}

export async function finalisasiGaji(bulan, penggunaId) {
  periodeAtauGalat(bulan);
  const laporan = await hitungGajiBulanan(bulan);
  const { rowCount } = await pool.query(
    `INSERT INTO finalisasi_gaji (periode, difinalkan_oleh, pendapatan, data)
     VALUES ($1, $2, $3, $4::jsonb)
     ON CONFLICT (periode) DO NOTHING`,
    [`${bulan}-01`, penggunaId, laporan.ringkasan.uang_masuk, JSON.stringify(laporan)],
  );
  if (rowCount === 0) throw galat.duplikatData(`Bulan ${bulan} sudah difinalisasi`);
  return statusFinalisasi(bulan);
}

export async function statusFinalisasi(bulan) {
  const f = await ambilFinalisasi(bulan);
  return {
    bulan,
    final: Boolean(f),
    difinalkan_pada: f?.difinalkan_pada ?? null,
    difinalkan_oleh: f?.difinalkan_oleh ?? null,
    pendapatan: f?.pendapatan ?? null,
  };
}

// Slip satu karyawan (dipakai /gaji/saya dan /gaji/:karyawan_id)
export async function slipGaji(karyawanId, bulan) {
  const laporan = await laporanGaji(bulan);
  const slip = laporan.karyawan.find((k) => k.karyawan_id === karyawanId);
  if (!slip) throw galat.tidakDitemukan('Slip gaji tidak ditemukan untuk bulan ini');
  const lembur = await daftarLembur({ bulan, karyawan_id: karyawanId, ...laporan.periode });
  return {
    bulan, final: laporan.pengaturan.final, periode: laporan.periode, pengaturan: laporan.pengaturan,
    ...slip, daftar_lembur: lembur.data,
  };
}

export async function slipSaya(karyawanId, bulan) {
  if (!karyawanId) throw galat.tidakDitemukan('Akun ini belum dikaitkan dengan data karyawan');
  const slip = await slipGaji(karyawanId, bulan);
  // pengaturan memuat laba bersih, jadi tidak dikirim ke karyawan biasa
  const { pengaturan, ...aman } = slip;
  const { final, difinalkan_pada, difinalkan_oleh } = pengaturan;
  return { ...aman, pengaturan: { final, difinalkan_pada, difinalkan_oleh } };
}
