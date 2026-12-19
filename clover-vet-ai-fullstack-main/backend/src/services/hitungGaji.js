// Perhitungan gaji, mengikuti admin/src/services/gajiService.js. Fungsi murni (tanpa database).
import {
  KATEGORI_TANPA_FEE, KATEGORI_FEE, KATEGORI_SETARA_TINDAKAN, FEE_BAWAAN, PERAN_JABATAN,
  TARIF_LEMBUR_PARAMEDIS, PEMBAGI_LEMBUR_GAPOK, PERAN_LEMBUR_DARI_GAPOK,
} from '../config/skemaGaji.js';

const NAMA_BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

const pad = (n) => String(n).padStart(2, '0');
const rp = (n) => `Rp ${Number(n || 0).toLocaleString('id-ID')}`;
const persen = (nilai, p) => Math.round((Number(nilai || 0) * Number(p || 0)) / 100);
const jumlahkan = (daftar, kunci) => daftar.reduce((s, x) => s + x[kunci], 0);

// bulan = 'YYYY-MM'. Periode November = 26 Oktober s.d. 25 November; dibayar 1 dan 15 Desember.
export function infoPeriode(bulan) {
  const [t, b] = bulan.split('-').map(Number);
  const lalu = b === 1 ? `${t - 1}-12` : `${t}-${pad(b - 1)}`;
  const depan = b === 12 ? `${t + 1}-01` : `${t}-${pad(b + 1)}`;
  return {
    bulan,
    nama: `${NAMA_BULAN[b - 1]} ${t}`,
    awal: `${lalu}-26`,
    akhir: `${bulan}-25`,
    tanggal_bayar_1: `${depan}-01`,
    tanggal_bayar_15: `${depan}-15`,
  };
}

export function semuaPeran(k) {
  return [...new Set([...(PERAN_JABATAN[k.jabatan] ?? []), ...(k.peran_tambahan ?? [])])];
}

// Tarif lembur per jam: tarif karyawan kalau sudah diisi, kalau kosong (0) pakai aturan bawaan peran.
// k.peran = daftar peran (hasil semuaPeran). Peran lain tanpa tarif tetap Rp0.
export function tarifLembur(k) {
  const sendiri = Number(k.lembur_per_jam || 0);
  if (sendiri > 0) return sendiri;
  if (k.peran.includes('paramedis')) return TARIF_LEMBUR_PARAMEDIS;
  if (PERAN_LEMBUR_DARI_GAPOK.some((peran) => k.peran.includes(peran))) {
    return Math.round(Number(k.gaji_pokok || 0) / PEMBAGI_LEMBUR_GAPOK);
  }
  return 0;
}

// Uang lembur satu periode. Tarif dari gapok (dokter, groomer, frontliner) tidak dibulatkan per jam:
// dibulatkan sekali pada totalnya (jam x gapok / 360), sama dengan perhitungan di FE.
export function uangLembur(k, jam) {
  const sendiri = Number(k.lembur_per_jam || 0);
  const dariGapok = sendiri <= 0 && !k.peran.includes('paramedis')
    && PERAN_LEMBUR_DARI_GAPOK.some((peran) => k.peran.includes(peran));
  if (dariGapok) return Math.round((jam * Number(k.gaji_pokok || 0)) / PEMBAGI_LEMBUR_GAPOK);
  return Math.round(jam * tarifLembur(k));
}

function urutanKategori(asli) {
  const kategori = KATEGORI_SETARA_TINDAKAN.includes(asli) ? 'Tindakan' : asli;
  const i = KATEGORI_TANPA_FEE.indexOf(kategori);
  if (i >= 0) return i;
  const j = KATEGORI_FEE.indexOf(kategori);
  return j >= 0 ? 100 + j : 50;
}

// Membagi tiap pembayaran ke item tagihan: gelombang, lalu barang/jasa tanpa fee, baru yang ada fee
export function alokasiPembayaran(tagihan) {
  const wadah = tagihan.items
    .map((item, index) => ({
      item,
      sisa: item.subtotal,
      urutan: [item.gelombang || 1, urutanKategori(item.kategori), index],
    }))
    .sort((a, b) => a.urutan[0] - b.urutan[0] || a.urutan[1] - b.urutan[1] || a.urutan[2] - b.urutan[2]);

  const hasil = [];
  for (const bayar of tagihan.riwayat_bayar) {
    let uang = bayar.jumlah;
    for (const w of wadah) {
      if (uang <= 0) break;
      if (w.sisa <= 0) continue;
      const masuk = Math.min(uang, w.sisa);
      w.sisa -= masuk;
      uang -= masuk;
      hasil.push({ tanggal: bayar.tanggal, item: w.item, jumlah: masuk, lunasItem: w.sisa <= 0 });
    }
  }
  return hasil;
}

function rekapPeriode(semuaTagihan, periode) {
  const dalam = (tgl) => tgl >= periode.awal && tgl <= periode.akhir;
  // grooming dan cukur dihitung per pelaksana (karyawan_id di item tagihan): { [karyawan_id]: jumlah ekor }
  const r = {
    omzetKategori: {}, omzetDokter: {}, rincianDokter: {},
    grooming: {}, cukur: {}, groomingTanpaPelaksana: 0, cukurTanpaPelaksana: 0,
    pajak: 0, uangMasuk: 0,
  };

  for (const t of semuaTagihan) {
    for (const b of t.riwayat_bayar) {
      if (!dalam(b.tanggal)) continue;
      r.pajak += b.pajak;
      r.uangMasuk += b.jumlah;
    }
    for (const a of alokasiPembayaran(t)) {
      if (!dalam(a.tanggal)) continue;
      const { kategori } = a.item;
      r.omzetKategori[kategori] = (r.omzetKategori[kategori] ?? 0) + a.jumlah;

      const kategoriFee = KATEGORI_SETARA_TINDAKAN.includes(kategori) ? 'Tindakan' : kategori;
      if (t.dokter_id != null && (kategoriFee === 'Tindakan' || kategoriFee === 'Operasi')) {
        const d = (r.omzetDokter[t.dokter_id] ||= { Tindakan: 0, Operasi: 0 });
        d[kategoriFee] += a.jumlah;
        (r.rincianDokter[t.dokter_id] ||= []).push({
          invoice_no: t.no_tagihan, pasien: t.pasien, kategori, item: a.item.nama, jumlah: a.jumlah, tanggal: a.tanggal,
        });
      }
      // fee groomer per ekor dihitung saat item grooming/cukur sudah lunas, untuk pelaksananya saja
      if (a.lunasItem && (kategori === 'Grooming' || kategori === 'Cukur')) {
        const [hitungan, tanpa] = kategori === 'Grooming'
          ? [r.grooming, 'groomingTanpaPelaksana']
          : [r.cukur, 'cukurTanpaPelaksana'];
        const pelaksana = a.item.karyawan_id;
        if (pelaksana == null) r[tanpa] += a.item.qty;
        else hitungan[pelaksana] = (hitungan[pelaksana] ?? 0) + a.item.qty;
      }
    }
  }
  return r;
}

// karyawan: baris tabel karyawan; penyesuaian: Map karyawan_id -> isian periode
export function hitungLaporan({ periode, pengaturan, karyawan, tagihan, penyesuaian }) {
  const rekap = rekapPeriode(tagihan, periode);
  const daftar = karyawan.map((k) => ({ ...k, peran: semuaPeran(k), fee: { ...FEE_BAWAAN, ...k.fee } }));

  const jumlahParamedis = daftar.filter((k) => k.peran.includes('paramedis')).length;
  const omzetRanap = rekap.omzetKategori['Rawat Inap'] ?? 0;

  // dividen investor = laba bersih - fee manajemen - dana pengembangan
  const feeManajemen = daftar
    .filter((k) => k.peran.includes('manajemen'))
    .reduce((s, k) => s + persen(pengaturan.laba_bersih, k.fee.manajemen_persen), 0);
  const sisaDividen = Math.max(0, pengaturan.laba_bersih - feeManajemen - pengaturan.dana_pengembangan);

  const hasil = daftar.map((k) => {
    const p = {
      jam_lembur: 0, jumlah_reservasi: 0, jumlah_rating: 0, bonus: 0, potongan: 0, catatan: '',
      ...penyesuaian.get(k.id),
    };
    const { fee } = k;
    const punya = (peran) => k.peran.includes(peran);
    const t1 = [{ label: 'Gaji Pokok', jumlah: k.gaji_pokok }];
    const t15 = [];
    const baris = (daftarBaris, label, jumlah, rumus) => daftarBaris.push({ label, jumlah, ...(rumus ? { rumus } : {}) });

    if (k.uang_mesh) baris(t1, 'Uang Mesh', k.uang_mesh);
    if (p.jam_lembur > 0) {
      const tarif = tarifLembur(k);
      baris(t1, 'Uang Lembur', uangLembur(k, p.jam_lembur), `${p.jam_lembur} jam × ${rp(tarif)}`);
    }
    if (punya('investor')) {
      baris(t1, 'Dividen Investor', persen(sisaDividen, fee.investasi_persen), `${fee.investasi_persen}% × ${rp(sisaDividen)}`);
    }
    if (p.bonus > 0) baris(t1, 'Bonus', p.bonus);

    if (punya('dokter')) {
      const o = rekap.omzetDokter[k.dokter_id] ?? { Tindakan: 0, Operasi: 0 };
      baris(t15, 'Fee Tindakan', persen(o.Tindakan, fee.tindakan_persen), `${fee.tindakan_persen}% × omzet tindakan ${rp(o.Tindakan)}`);
      baris(t15, 'Fee Operasi', persen(o.Operasi, fee.operasi_persen), `${fee.operasi_persen}% × omzet operasi ${rp(o.Operasi)}`);
    }
    if (punya('paramedis')) {
      const bagian = jumlahParamedis > 0 ? persen(omzetRanap, fee.ranap_persen) / jumlahParamedis : 0;
      baris(t15, 'Fee Rawat Inap', Math.round(bagian),
        `${fee.ranap_persen}% × omzet rawat inap ${rp(omzetRanap)} ÷ ${jumlahParamedis} paramedis`);
    }
    if (punya('groomer')) {
      const ekorGrooming = rekap.grooming[k.id] ?? 0;
      const ekorCukur = rekap.cukur[k.id] ?? 0;
      baris(t15, 'Fee Grooming', Math.round(ekorGrooming * fee.grooming), `${ekorGrooming} ekor × ${rp(fee.grooming)}`);
      baris(t15, 'Fee Cukur', Math.round(ekorCukur * fee.cukur), `${ekorCukur} ekor × ${rp(fee.cukur)}`);
    }
    if (punya('admin')) {
      baris(t15, 'Fee Reservasi', p.jumlah_reservasi * fee.reservasi, `${p.jumlah_reservasi} reservasi × ${rp(fee.reservasi)}`);
      baris(t15, 'Fee Rating Google Maps', p.jumlah_rating * fee.rating, `${p.jumlah_rating} rating × ${rp(fee.rating)}`);
    }
    if (punya('khusus') && fee.khusus_nominal > 0) baris(t15, 'Fee Finance / Digital Marketing', fee.khusus_nominal);
    if (punya('manajemen')) {
      baris(t15, 'Fee Manajemen', persen(pengaturan.laba_bersih, fee.manajemen_persen),
        `${fee.manajemen_persen}% × laba bersih ${rp(pengaturan.laba_bersih)}`);
    }

    const total1 = jumlahkan(t1, 'jumlah');
    const total15 = jumlahkan(t15, 'jumlah');
    return {
      karyawan_id: k.id,
      nama: k.nama,
      jabatan: k.jabatan,
      email: k.email ?? null,
      tanggal_masuk: k.tanggal_masuk ?? null,
      peran: k.peran,
      penyesuaian: p,
      tanggal1: t1,
      tanggal15: t15,
      potongan: p.potongan,
      catatan: p.catatan,
      total_tanggal_1: Math.max(0, total1 - p.potongan), // potongan diambil dari pembayaran tanggal 1
      total_tanggal_15: total15,
      total: Math.max(0, total1 + total15 - p.potongan),
      tidak_masuk_laporan: punya('khusus'),
      rincian_omzet: rekap.rincianDokter[k.dokter_id] ?? [],
    };
  });

  const masuk = hasil.filter((k) => !k.tidak_masuk_laporan);
  return {
    periode,
    pengaturan,
    ringkasan: {
      total_gaji: jumlahkan(masuk, 'total'),
      total_tanggal_1: jumlahkan(masuk, 'total_tanggal_1'),
      total_tanggal_15: jumlahkan(masuk, 'total_tanggal_15'),
      total_khusus: jumlahkan(hasil.filter((k) => k.tidak_masuk_laporan), 'total'),
      uang_masuk: rekap.uangMasuk,
      pajak: rekap.pajak,
      omzet_kategori: rekap.omzetKategori,
      // ekor grooming/cukur yang itemnya tidak punya pelaksana (tidak dihitung ke siapa pun)
      tanpa_pelaksana: { grooming: rekap.groomingTanpaPelaksana, cukur: rekap.cukurTanpaPelaksana },
      jumlah_karyawan: hasil.length,
    },
    karyawan: hasil,
  };
}
