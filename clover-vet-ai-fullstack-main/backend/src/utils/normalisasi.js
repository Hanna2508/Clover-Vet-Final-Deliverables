

// 62812... / +62 812-... / 0812... -> 0812..., atau null kalau tidak valid
export function normalisasiNoHp(masukan) {
  if (typeof masukan !== 'string') return null;
  let nomor = masukan.replace(/[\s\-().]/g, '');
  if (nomor.startsWith('+62')) nomor = '0' + nomor.slice(3);
  else if (nomor.startsWith('62')) nomor = '0' + nomor.slice(2);
  return /^08[0-9]{9,11}$/.test(nomor) ? nomor : null;
}

// "18 bulan" -> { umur: '1 tahun', umurBulan: 18 }, atau null kalau tidak valid
export function normalisasiUmur(masukan) {
  if (typeof masukan !== 'string') return null;
  const cocok = masukan.trim().toLowerCase().match(/^(\d+)\s*(bulan|bln|tahun|thn|th)$/);
  if (!cocok) return null;
  const angka = Number(cocok[1]);
  const totalBulan = ['bulan', 'bln'].includes(cocok[2]) ? angka : angka * 12;
  if (totalBulan < 1) return null;
  const umur = totalBulan < 12 ? `${totalBulan} bulan` : `${Math.floor(totalBulan / 12)} tahun`;
  return { umur, umurBulan: totalBulan };
}

// Umur masuk akal untuk jenis hewannya? (jenis 'Lainnya' tidak dibatasi)
export function umurWajar(jenisHewan, umurBulan) {
  const batas = batasUmurTahun[jenisHewan];
  if (!batas) return true;
  return umurBulan >= 1 && umurBulan <= batas * 12;
}

// 'kucing' -> 'Kucing' (tidak peka huruf besar-kecil), atau null kalau tidak ada di daftar
export function cocokkanKategori(masukan, daftar) {
  if (typeof masukan !== 'string') return null;
  const cari = masukan.trim().toLowerCase();
  return daftar.find((nilai) => nilai.toLowerCase() === cari) ?? null;
}

export function bakukanTeks(masukan, daftar = []) {
  const teks = String(masukan ?? '').trim().replace(/\s+/g, ' ');
  return cocokkanKategori(teks, daftar) ?? teks;
}