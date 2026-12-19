// Mengubah 'YYYY-MM' menjadi batas awal (termasuk) dan akhir (tidak termasuk).
export function rentangBulan(bulan) {
  const cocok = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(String(bulan ?? ''));
  if (!cocok) return null;

  const tahun = Number(cocok[1]);
  const bln = Number(cocok[2]);
  const tahunAkhir = bln === 12 ? tahun + 1 : tahun;
  const blnAkhir = bln === 12 ? 1 : bln + 1;

  return {
    awal: `${cocok[1]}-${cocok[2]}-01`,
    akhir: `${tahunAkhir}-${String(blnAkhir).padStart(2, '0')}-01`,
  };
}


// Periode laporan: tanggal 26 bulan sebelumnya sampai tanggal 25 bulan yang dipilih.
// Mengubah 'YYYY-MM' menjadi { dari, sampai } (format YYYY-MM-DD), atau null kalau format salah.
export function periodeBulan(bulan) {
  const cocok = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(String(bulan ?? ''));
  if (!cocok) return null;

  const tahun = Number(cocok[1]);
  const bln = Number(cocok[2]);
  const tahunAwal = bln === 1 ? tahun - 1 : tahun;
  const blnAwal = bln === 1 ? 12 : bln - 1;

  return {
    dari: `${tahunAwal}-${String(blnAwal).padStart(2, '0')}-26`,
    sampai: `${cocok[1]}-${cocok[2]}-25`,
  };
}