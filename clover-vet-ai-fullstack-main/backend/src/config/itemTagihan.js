// Aturan item tagihan. Mengikuti FE (tagihanService.js): ubah di dua tempat kalau berubah.
export const TIPE_DISKON = ['%', 'Rp'];

// Kategori yang tampil di tagihan: layanan tanpa kategori = 'Tindakan'; barang menurut jenisnya
export const KATEGORI_LAYANAN_BAWAAN = 'Tindakan';
export const KATEGORI_BARANG = { obat: 'Obat', alat: 'Alat Hewan', makanan: 'Pakan' };

// Potongan dalam rupiah untuk satu baris item (dibulatkan, tidak pernah melebihi harga kotor)
export function hitungPotongan({ harga, jumlah, diskonTipe, diskonNilai }) {
  const kotor = Number(harga || 0) * Number(jumlah || 0);
  const potongan = diskonTipe === '%'
    ? kotor * Number(diskonNilai || 0) / 100
    : Number(diskonNilai || 0);
  return Math.min(kotor, Math.max(0, Math.round(potongan)));
}

// Kunci identitas item di katalog. Layanan bisa dari tabel layanan (layanan_id, cara lama) atau dari
// katalog DS (harga_layanan_id); awalan l/h mencegah id yang sama di dua tabel dianggap item yang sama.
export function kunciItem(item) {
  if (item.tipe !== 'layanan') return `${item.tipe}:${item.barang_id}`;
  return item.layanan_id != null ? `layanan:l${item.layanan_id}` : `layanan:h${item.harga_layanan_id}`;
}

// Item yang sama (tipe + id katalog + pelaksana) digabung jadi satu baris dan jumlahnya dijumlah,
// seperti di form FE. Pelaksana berbeda tetap baris terpisah karena komisi gaji dihitung per pelaksana.
// Harga dan diskon harus sama, kalau tidak gabungannya ambigu dan dilaporkan sebagai konflik.
export const MAKS_JUMLAH_ITEM = 999;

export function gabungItemSama(items) {
  const hasil = [];
  const peta = new Map();
  const konflik = [];
  items.forEach((item, indeks) => {
    let kolom = 'barang_id';
    if (item.tipe === 'layanan') kolom = item.layanan_id != null ? 'layanan_id' : 'harga_layanan_id';
    const kunci = `${kunciItem(item)}:${item.karyawan_id ?? ''}`;
    const ada = peta.get(kunci);
    if (!ada) {
      const salinan = { ...item };
      peta.set(kunci, salinan);
      hasil.push(salinan);
      return;
    }
    const beda = ['harga_satuan', 'diskon', 'diskon_tipe'].some((k) => (ada[k] ?? null) !== (item[k] ?? null));
    if (beda) {
      konflik.push({ indeks, kolom, pesan: 'Item yang sama tapi harga atau diskonnya berbeda tidak bisa digabung. Samakan harga dan diskonnya' });
    } else if (ada.jumlah + item.jumlah > MAKS_JUMLAH_ITEM) {
      konflik.push({ indeks, kolom, pesan: `Jumlah gabungan item yang sama melebihi ${MAKS_JUMLAH_ITEM}` });
    } else {
      ada.jumlah += item.jumlah;
    }
  });
  return { items: hasil, konflik };
}
