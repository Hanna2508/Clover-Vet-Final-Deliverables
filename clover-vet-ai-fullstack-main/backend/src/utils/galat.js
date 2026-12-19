// Error yang sengaja kita buat; penangan galat mengubahnya jadi respons seragam
export class GalatAplikasi extends Error {
  constructor(status, kode, pesan, detail = {}) {
    super(pesan);
    this.status = status;
    this.kode = kode;
    this.detail = detail;
  }
}

// Daftar error sesuai Kontrak API v2
export const galat = {
  kunciLayananSalah: () =>
    new GalatAplikasi(401, 'KUNCI_LAYANAN_SALAH', 'Kunci layanan salah atau tidak ada'),
  tokenTidakValid: () =>
    new GalatAplikasi(401, 'TOKEN_TIDAK_VALID', 'Token tidak valid atau sudah kedaluwarsa'),
  kredensialSalah: () =>
    new GalatAplikasi(401, 'KREDENSIAL_SALAH', 'Nama pengguna atau kata sandi salah'),
  aksesDitolak: () =>
    new GalatAplikasi(403, 'AKSES_DITOLAK', 'Peran Anda tidak berhak mengakses ini'),
  tidakDitemukan: (pesan = 'Data tidak ditemukan') =>
    new GalatAplikasi(404, 'TIDAK_DITEMUKAN', pesan),
  slotPenuh: () =>
    new GalatAplikasi(409, 'SLOT_PENUH', 'Slot sudah terisi'),
  duplikatBooking: () =>
    new GalatAplikasi(409, 'DUPLIKAT_BOOKING', 'Hewan ini sudah punya booking aktif di jam yang sama'),
  duplikatData: (pesan = 'Data sudah ada') =>
    new GalatAplikasi(409, 'DUPLIKAT_DATA', pesan),
  masihDipakai: (pesan = 'Data masih dipakai') =>
    new GalatAplikasi(409, 'MASIH_DIPAKAI', pesan),
  dataTidakValid: (fields) =>
    new GalatAplikasi(422, 'DATA_TIDAK_VALID', 'Data tidak valid', { fields }),
  kunciIdempotensiBentrok: () =>
    new GalatAplikasi(422, 'KUNCI_IDEMPOTENSI_BENTROK', 'Kunci yang sama dipakai dengan isi berbeda'),
  perpindahanStatusTidakValid: (dari, ke) =>
    new GalatAplikasi(422, 'PERPINDAHAN_STATUS_TIDAK_VALID', `Status ${dari} tidak bisa diubah ke ${ke}`),
  sudahFinal: (pesan = 'Data sudah final dan tidak bisa diubah') =>
    new GalatAplikasi(409, 'SUDAH_FINAL', pesan),
};
