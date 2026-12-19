// Aturan gaji mengikuti FE: fee disimpan per orang (karyawan.fee), ini nilai bawaannya.
export const kategoriGaji = {
  grooming: 'grooming',
  cukur: 'cukur',
  rawatInap: 'rawat_inap',
  operasi: 'operasi',
  antarJemput: 'antar_jemput', // tanpa fee: tidak masuk omzet tindakan dokter
};

// Urutan uang masuk saat pasien bayar: yang tanpa fee dulu, baru yang ada fee
export const KATEGORI_TANPA_FEE = ['Antar Jemput', 'Pakan', 'Alat Hewan', 'Lainnya'];
export const KATEGORI_FEE = ['Rawat Inap', 'Operasi', 'Tindakan', 'Grooming', 'Cukur'];
// Obat yang diresepkan atau diberikan dokter dihitung sama seperti Tindakan: ikut omzet fee tindakan dokter
// dan sama prioritasnya saat membagi uang masuk.
export const KATEGORI_SETARA_TINDAKAN = ['Obat'];

export const FEE_BAWAAN = {
  tindakan_persen: 5, operasi_persen: 10, ranap_persen: 5, grooming: 5000, cukur: 7500,
  reservasi: 5000, rating: 5000, khusus_nominal: 0, manajemen_persen: 5, investasi_persen: 0,
};

// finance = hanya gaji pokok, masuk total gaji. khusus = tidak masuk total gaji.
export const PERAN = ['dokter', 'paramedis', 'groomer', 'admin', 'finance', 'khusus', 'manajemen', 'investor'];

// Tarif lembur per jam kalau karyawan belum punya tarif sendiri (lembur_per_jam = 0):
// paramedis tarif tetap; dokter, groomer, dan frontliner (admin) = gaji pokok / 360.
export const TARIF_LEMBUR_PARAMEDIS = 13000;
export const PEMBAGI_LEMBUR_GAPOK = 360;
export const PERAN_LEMBUR_DARI_GAPOK = ['dokter', 'groomer', 'admin'];

// Peran utama ditentukan jabatan
export const PERAN_JABATAN = {
  dokter: ['dokter'],
  paramedis: ['paramedis'],
  groomer: ['groomer'],
  paramedis_groomer: ['paramedis', 'groomer'],
  frontliner: ['admin'],
  finance_marketing: ['finance'],
  lainnya: [],
};
