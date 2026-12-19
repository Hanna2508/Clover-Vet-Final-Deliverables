// Aturan pembayaran tagihan. Mengikuti FE (tagihanService.js): ubah di dua tempat kalau berubah.
export const METODE_BAYAR = ['cash', 'qris', 'transfer', 'debit_mandiri', 'debit_lain', 'kartu_kredit'];

// Persen dari jumlah yang dibayar. Pajak ditanggung klinik, tidak menambah tagihan.
export const PAJAK_PERSEN = { debit_mandiri: 0.15, debit_lain: 1 };

export const KETERANGAN_BAYAR = ['dp', 'pelunasan', 'lunas', 'lunas_bersyarat', 'penyelesaian_lunas_bersyarat'];

export function hitungPajak(jumlah, metode) {
  return Math.round(Number(jumlah || 0) * (PAJAK_PERSEN[metode] || 0) / 100);
}

// Status tagihan dari total, jumlah yang sudah dibayar, dan ada tidaknya pembayaran lunas bersyarat
export function statusDariPembayaran(total, dibayar, adaBersyarat = false) {
  if (total <= 0 || dibayar >= total) return 'dibayar';
  if (adaBersyarat) return 'lunas_bersyarat';
  if (dibayar <= 0) return 'menunggu_pembayaran';
  return 'deposit';
}

// Keterangan satu pembayaran: status = status tagihan SEBELUM pembayaran ini,
// sisa = sisa tagihan sebelum pembayaran ini, banyakBayar = jumlah pembayaran yang sudah ada
export function tentukanKeterangan({ status, sisa, banyakBayar, jumlah, bersyarat }) {
  if (status === 'lunas_bersyarat') return 'penyelesaian_lunas_bersyarat';
  if (jumlah >= sisa) return banyakBayar === 0 ? 'lunas' : 'pelunasan';
  return bersyarat ? 'lunas_bersyarat' : 'dp';
}
