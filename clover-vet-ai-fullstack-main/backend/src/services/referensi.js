import { pool } from '../db/pool.js';
import {
  daftarNilai, perpindahanStatus, aturanBooking,
} from '../config/aturan.js';
import { buatDaftarSlot } from './ketersediaan.js';
import { SALURAN_ADMIN } from '../validasi/inputAdmin.js';
import { SELECT_LAYANAN } from './layanan.js';

// aktif: true | false | undefined (undefined = tampilkan semua)
export async function daftarLayanan({ aktif } = {}) {
  const nilai = [];
  let where = '';
  if (aktif !== undefined) {
    nilai.push(aktif);
    where = 'WHERE l.aktif = $1';
  }
  const { rows } = await pool.query(`${SELECT_LAYANAN} ${where} ORDER BY l.id`, nilai);
  return { data: rows };
}

export async function daftarDokter({ aktif } = {}) {
  const nilai = [];
  let where = '';
  if (aktif !== undefined) {
    nilai.push(aktif);
    where = 'WHERE aktif = $1';
  }
  const { rows } = await pool.query(
    `SELECT id, nama, aktif FROM dokter ${where} ORDER BY id`,
    nilai,
  );
  return { data: rows };
}

// Semua pilihan dropdown yang berasal dari aturan (tanpa database).
// jenis_hewan hanya saran penulisan baku; jenis dan ras hewan boleh diisi bebas.
export function dataReferensi() {
  return {
    jenis_hewan: daftarNilai.jenisHewan,
    jenis_kelamin: daftarNilai.jenisKelamin,
    status_booking: daftarNilai.statusBooking,
    perpindahan_status: perpindahanStatus, // status berikutnya yang boleh dipilih dari tiap status
    saluran: daftarNilai.saluran,
    saluran_admin: SALURAN_ADMIN, // saluran yang boleh dipilih admin saat membuat booking
    satuan_umur: ['bulan', 'tahun'],
    slot: buatDaftarSlot(),
    durasi_slot_menit: aturanBooking.durasiSlotMenit,
  };
}