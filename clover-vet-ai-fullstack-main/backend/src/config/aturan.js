export const aturanBooking = {
  zonaWaktu: 'Asia/Jakarta',
  jamBuka: '09:00',
  slotTerakhir: '20:00',
  durasiSlotMenit: 30,
  kapasitasPerSlot: 1, // per jalur (medis dan grooming terpisah)
  batasMinimalJam: 2,
  batasMaksimalHari: 14,
};

export const daftarNilai = {
  jenisHewan: ['Kucing', 'Anjing', 'Kelinci', 'Hamster', 'Lainnya'],
  jenisKelamin: ['Jantan', 'Betina'],
  statusBooking: ['menunggu', 'dikonfirmasi', 'selesai', 'dibatalkan'],
  saluran: [
    'chatbot_whatsapp',
    'admin_whatsapp'
  ],
};

// Perpindahan status yang diizinkan
export const perpindahanStatus = {
  menunggu: ['dikonfirmasi', 'dibatalkan'],
  dikonfirmasi: ['selesai', 'dibatalkan'],
  selesai: [],
  dibatalkan: [],
};