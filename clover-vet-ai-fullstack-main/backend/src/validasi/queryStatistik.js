import { z } from 'zod';
import { tanggalAda } from './skemaBooking.js';
import { tanggalHariIni, tambahHari } from '../utils/waktu.js';
import { periodeBulan } from '../utils/bulan.js';

// Parameter yang dikirim kosong ("") dianggap tidak dikirim
const opsionalQuery = (skema) =>
  z.preprocess((v) => (v === '' ? undefined : v), skema.optional());
const skemaTanggal = z.string().refine(tanggalAda, 'Tanggal tidak valid (format YYYY-MM-DD)');

export const BATAS_HARI = 366;
export const HARI_BAWAAN = 30;

const hariAntara = (dari, sampai) =>
  Math.round((Date.parse(sampai) - Date.parse(dari)) / 86400000) + 1;

const skema = z
  .object({
    tanggal_dari: opsionalQuery(skemaTanggal),
    tanggal_sampai: opsionalQuery(skemaTanggal),
  })
  .superRefine((d, ctx) => {
    if (d.tanggal_dari && d.tanggal_sampai) {
      if (d.tanggal_dari > d.tanggal_sampai) {
        ctx.addIssue({ code: 'custom', path: ['tanggal_sampai'], message: 'Tidak boleh lebih awal dari tanggal_dari' });
      } else if (hariAntara(d.tanggal_dari, d.tanggal_sampai) > BATAS_HARI) {
        ctx.addIssue({ code: 'custom', path: ['tanggal_sampai'], message: `Rentang maksimal ${BATAS_HARI} hari` });
      }
    }
  });

// Bawaan: 30 hari terakhir sampai hari ini (WIB). Kalau hanya satu ujung dikirim, ujung lain
// dilengkapi dengan rentang 30 hari.
export function validasiQueryStatistik(query, sekarang = new Date()) {
  const hasil = skema.safeParse(query ?? {});
  if (!hasil.success) {
    return {
      ok: false,
      galat: hasil.error.issues.map((i) => ({
        field: i.path.join('.'),
        pesan: i.code === 'invalid_type' ? 'Format salah' : i.message,
      })),
    };
  }
  let { tanggal_dari: dari, tanggal_sampai: sampai } = hasil.data;
  if (!dari && !sampai) sampai = tanggalHariIni(sekarang);
  if (!sampai) sampai = tambahHari(dari, HARI_BAWAAN - 1);
  if (!dari) dari = tambahHari(sampai, -(HARI_BAWAAN - 1));
  if (hariAntara(dari, sampai) > BATAS_HARI) {
    return { ok: false, galat: [{ field: 'tanggal_sampai', pesan: `Rentang maksimal ${BATAS_HARI} hari` }] };
  }
  return { ok: true, data: { tanggal_dari: dari, tanggal_sampai: sampai } };
}


// Grafik kunjungan per bulan. Bulan bawaan = periode yang sedang berjalan:
// mulai tanggal 26 sudah dihitung masuk periode bulan berikutnya.
export function validasiQueryKunjungan(query, sekarang = new Date()) {
  let bulan = query?.bulan;
  if (bulan === undefined || bulan === '') {
    const hariIni = tanggalHariIni(sekarang);
    bulan = hariIni.slice(0, 7);
    if (Number(hariIni.slice(8, 10)) >= 26) {
      const tahun = Number(bulan.slice(0, 4));
      const bln = Number(bulan.slice(5, 7));
      bulan = bln === 12 ? `${tahun + 1}-01` : `${tahun}-${String(bln + 1).padStart(2, '0')}`;
    }
  }
  const periode = periodeBulan(bulan);
  if (!periode) {
    return { ok: false, galat: [{ field: 'bulan', pesan: 'Format harus YYYY-MM' }] };
  }
  return { ok: true, data: { bulan, tanggal_dari: periode.dari, tanggal_sampai: periode.sampai } };
}