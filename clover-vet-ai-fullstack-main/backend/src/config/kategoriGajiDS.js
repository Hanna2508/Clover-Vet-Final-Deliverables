// Pemetaan kategori katalog DS -> kategori gaji (kategori_layanan.kode).
// Dipakai seedHargaLayanan.js untuk mengisi harga_layanan.kategori_id, dan laporan gaji membacanya dari sana.
// Mengikuti aturan yang sudah berlaku untuk tabel layanan: grooming, rawat inap, dan operasi punya kategori
// gaji; sterilisasi, pet hotel, dan kategori lain tidak (null) sehingga masuk "tindakan" biasa.
// Kalau tim memutuskan lain (misalnya sterilisasi dihitung operasi), cukup ubah di sini lalu jalankan seed lagi.
import { kategoriGaji } from './skemaGaji.js';

const PER_KATEGORI = {
  grooming: kategoriGaji.grooming,
  rawat_inap: kategoriGaji.rawatInap,
  tindakan_bedah: kategoriGaji.operasi,
  antar_jemput: kategoriGaji.antarJemput,
};

// Kategori grooming_tambahan: hanya item bernama "Cukur ..." yang dihitung cukur (fee cukur groomer).
export function kodeKategoriGajiDS(kategori, nama) {
  if (kategori === 'grooming_tambahan') {
    return /^cukur\b/i.test(nama ?? '') ? kategoriGaji.cukur : null;
  }
  return PER_KATEGORI[kategori] ?? null;
}
