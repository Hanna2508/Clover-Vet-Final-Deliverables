import { pool } from '../db/pool.js';
import { normalisasiNoHp } from '../utils/normalisasi.js';
import { petaBalik } from '../validasi/skemaBooking.js';

// Urutan ini sekaligus urutan pertanyaan dan urutan rekap: field yang masih kosong dan paling
// atas menjadi "field_berikutnya". Nama field mengikuti skema booking (nama DS).
// Saluran, kode booking, dan status booking tidak ditanyakan: diisi sistem.
export const FIELD_WAJIB = [
  'nama_owner', 'no_hp', 'alamat',
  'nama_hewan', 'jenis_hewan', 'ras_hewan', 'jenis_kelamin', 'umur', 'warna_bulu',
  'keperluan', 'tanggal_kedatangan', 'jam_kedatangan',
];
export const FIELD_OPSIONAL = ['notes'];
export const SEMUA_FIELD = [...FIELD_WAJIB, ...FIELD_OPSIONAL];

// Sesi yang tidak disentuh selama ini dianggap kedaluwarsa
const MASA_AKTIF_JAM = 24;

const KOLOM = `id::int AS id, room_id, status, tahap, tahap_sebelumnya, field_ditanya,
               data, diperbarui_pada, kedaluwarsa_pada`;

const terisi = (nilai) => nilai !== undefined && nilai !== null && String(nilai).trim() !== '';

// Nomor HP dari room_id. Hanya untuk nomor biasa (tanpa suffix, atau @s.whatsapp.net).
// ID jenis @lid bukan nomor telepon, jadi hasilnya null dan chatbot harus menanyakannya.
export function nomorDariRoom(roomId) {
  const [depan, domain] = String(roomId).split('@');
  if (domain !== undefined && domain !== 's.whatsapp.net') return null;
  return normalisasiNoHp(depan.split(':')[0]);
}

export function hitungKurang(data) {
  return FIELD_WAJIB.filter((nama) => !terisi(data[nama]));
}

// Mengubah baris database menjadi bentuk yang dikirim ke chatbot
export function bentukSesi(baris) {
  const data = { ...baris.data };
  const nomor = nomorDariRoom(baris.room_id);
  if (!terisi(data.no_hp) && nomor) data.no_hp = nomor;

  const kurang = hitungKurang(data);
  return {
    id: baris.id,
    room_id: baris.room_id,
    status: baris.status,
    tahap: baris.tahap,
    tahap_sebelumnya: baris.tahap_sebelumnya,
    field_ditanya: baris.field_ditanya,
    data,
    field_kurang: kurang,
    field_berikutnya: kurang[0] ?? null,
    siap_diselesaikan: kurang.length === 0,
    diperbarui_pada: baris.diperbarui_pada,
    kedaluwarsa_pada: baris.kedaluwarsa_pada,
  };
}

// Bentuk untuk chatbot (AE): semua nama field booking memakai nama AE (owner_address, pet_gender, ...).
// Di dalam backend dan database tetap nama DS; penerjemahan hanya di batas API.
const keAE = (nama) => (nama == null ? nama : (petaBalik[nama] ?? nama));

export function sesiKeNamaChatbot(sesi) {
  if (!sesi) return sesi;
  return {
    ...sesi,
    field_ditanya: keAE(sesi.field_ditanya),
    data: Object.fromEntries(Object.entries(sesi.data ?? {}).map(([k, v]) => [keAE(k), v])),
    field_kurang: sesi.field_kurang.map(keAE),
    field_berikutnya: keAE(sesi.field_berikutnya),
  };
}

async function tutupYangKedaluwarsa(roomId) {
  await pool.query(
    `UPDATE sesi_percakapan SET status = 'kedaluwarsa'
      WHERE room_id = $1 AND status = 'aktif' AND kedaluwarsa_pada < now()`,
    [roomId],
  );
}

// Sesi aktif sebuah room, atau null kalau tidak ada
export async function bacaSesi(roomId) {
  await tutupYangKedaluwarsa(roomId);
  const { rows } = await pool.query(
    `SELECT ${KOLOM} FROM sesi_percakapan WHERE room_id = $1 AND status = 'aktif'`,
    [roomId],
  );
  return rows.length > 0 ? bentukSesi(rows[0]) : null;
}

// Menggabungkan data baru ke sesi aktif; sesi dibuat kalau belum ada.
// Data lama tidak hilang: hanya field yang dikirim yang ditimpa.
export async function gabungData(roomId, dataBaru, { fieldDitanya, tahap } = {}) {
  await tutupYangKedaluwarsa(roomId);
  // Room dibuat dulu kalau belum ada (sesi menunjuk ke percakapan)
  await pool.query(
    'INSERT INTO percakapan (room_id) VALUES ($1) ON CONFLICT (room_id) DO NOTHING',
    [roomId],
  );

  const { rows } = await pool.query(
    `INSERT INTO sesi_percakapan (room_id, data, field_ditanya, tahap, kedaluwarsa_pada)
     VALUES ($1, $2::jsonb, $3::varchar, COALESCE($4::varchar, 'mengumpulkan_data'),
             now() + make_interval(hours => $5::int))
     ON CONFLICT (room_id) WHERE status = 'aktif' DO UPDATE SET
       data = sesi_percakapan.data || EXCLUDED.data,
       field_ditanya = CASE
         WHEN $3::varchar IS NOT NULL THEN $3::varchar
         WHEN EXCLUDED.data ? sesi_percakapan.field_ditanya THEN NULL
         ELSE sesi_percakapan.field_ditanya END,
       tahap_sebelumnya = CASE
         WHEN $4::varchar IS NOT NULL AND $4::varchar <> sesi_percakapan.tahap THEN sesi_percakapan.tahap
         ELSE sesi_percakapan.tahap_sebelumnya END,
       tahap = COALESCE($4::varchar, sesi_percakapan.tahap),
       diperbarui_pada = now(),
       kedaluwarsa_pada = EXCLUDED.kedaluwarsa_pada
     RETURNING ${KOLOM}`,
    [roomId, JSON.stringify(dataBaru ?? {}), fieldDitanya ?? null, tahap ?? null, MASA_AKTIF_JAM],
  );
  return bentukSesi(rows[0]);
}

// Menutup sesi aktif dengan status akhir (mis. 'selesai'), dan mencatat booking yang dihasilkan
export async function tutupSesi(id, status, bookingId = null) {
  await pool.query(
    `UPDATE sesi_percakapan SET status = $2, booking_id = $3, diperbarui_pada = now()
      WHERE id = $1 AND status = 'aktif'`,
    [id, status, bookingId],
  );
}

// Membatalkan sesi aktif sebuah room. Mengembalikan true kalau memang ada yang dibatalkan.
export async function batalkanSesi(roomId) {
  const { rowCount } = await pool.query(
    `UPDATE sesi_percakapan SET status = 'dibatalkan', diperbarui_pada = now()
      WHERE room_id = $1 AND status = 'aktif'`,
    [roomId],
  );
  return rowCount > 0;
}

// Sesi terakhir room ini, kalau statusnya 'selesai' dan baru saja ditutup (bawaan 10 menit).
// Dipakai supaya "selesai" yang diulang (mis. AE-2 timeout lalu mencoba lagi) mendapat
// booking yang sama, bukan 404. Hanya sesi PALING BARU yang dihitung: kalau sesudahnya ada
// sesi lain (dibatalkan atau kedaluwarsa), hasilnya null.
export async function sesiSelesaiTerakhir(roomId, menit = 10) {
  const { rows } = await pool.query(
    `SELECT s.booking_id, b.status_booking
       FROM sesi_percakapan s
       JOIN booking b ON b.booking_id = s.booking_id
      WHERE s.id = (SELECT max(id) FROM sesi_percakapan WHERE room_id = $1)
        AND s.status = 'selesai'
        AND s.diperbarui_pada > now() - make_interval(mins => $2::int)`,
    [roomId, menit],
  );
  return rows[0] ?? null;
}

// Menutup semua sesi aktif di semua room yang sudah lewat masa aktifnya.
// Dipanggil berkala oleh server; mengembalikan jumlah sesi yang ditutup.
export async function tutupSemuaKedaluwarsa() {
  const { rowCount } = await pool.query(
    `UPDATE sesi_percakapan SET status = 'kedaluwarsa'
      WHERE status = 'aktif' AND kedaluwarsa_pada < now()`,
  );
  return rowCount;
}