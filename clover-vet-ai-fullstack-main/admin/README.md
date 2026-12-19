# Clover Vet — Dashboard Staf (Admin)

Dashboard web untuk staf Clover Vet Pamulang: mengelola booking, pasien, rekam medis, tagihan, chat WhatsApp (chatbot), layanan, karyawan, dan penggajian. Aplikasi ini memakai REST API dari folder [`backend`](../backend).

## Tech Stack

- React 19 + Vite
- React Router (navigasi dan proteksi halaman per peran)
- jsPDF + jspdf-autotable (cetak invoice dan slip gaji PDF)
- react-icons

## Cara Menjalankan

Prasyarat: Node.js 20+ dan [backend](../backend/README) sudah berjalan (default `http://localhost:3000`).

1. Pasang dependensi. Aplikasi ini bergantung pada monorepo (`clover-vet-ai: file:..`), jadi jalankan dari dalam repo lengkap:
   ```bash
   npm install
   ```
2. Buat file `.env` (jangan di-commit). Semua variabel opsional kalau memakai port bawaan:
   ```env
   # Alamat backend (bawaan: http://<hostname>:3000)
   VITE_API_URL=http://localhost:3000
   # Alamat aplikasi pelanggan, dipakai untuk kembali ke halaman login (bawaan: http://<hostname>:5173)
   VITE_CUSTOMER_URL=http://localhost:5173
   ```
3. Jalankan:
   ```bash
   npm run dev
   ```
4. Buka http://localhost:5174 (port dikunci, `strictPort`).

Untuk menjalankan backend, admin, dan pelanggan sekaligus, pakai `npm run dev` dari root repo.

Perintah lain:

| Perintah | Fungsi |
| --- | --- |
| `npm run build` | Build produksi ke folder `dist` |
| `npm run preview` | Pratinjau hasil build |
| `npm run lint` | Cek kode dengan ESLint |

## Alur Login

Dashboard ini **tidak punya form login sendiri**. Staf login di aplikasi pelanggan (`/login`) dengan nama pengguna dan kata sandi, yang divalidasi backend lewat `POST /api/auth/masuk`. Setelah berhasil:

1. Aplikasi pelanggan mengarahkan ke dashboard dengan token di URL fragment (`#token=...`).
2. Dashboard membaca token, langsung menghapusnya dari address bar, lalu menyimpannya di `localStorage` (`clover_vet_token`).
3. Profil diambil lewat `GET /api/auth/saya`. Kalau token kedaluwarsa atau tidak valid (401/403), sesi dibersihkan dan staf kembali ke halaman login.

Masa berlaku token diatur backend (`JWT_BERLAKU`, bawaan 8 jam). Akun dibuat lewat skrip `npm run buat-pengguna` di backend, lihat [README backend](../backend/README).

## Halaman dan Hak Akses

| Halaman | Route | super_admin | dokter | admin |
| --- | --- | :---: | :---: | :---: |
| Dashboard | `/dashboard` | ✓ | ✓ | ✓ |
| Pasien | `/pasien` | ✓ | ✓ | ✓ |
| Booking | `/booking` | ✓ | ✓ | ✓ |
| Rekam Medis | `/rekam-medis` | ✓ | ✓ | — |
| Tagihan (daftar, buat, edit) | `/tagihan`, `/tagihan/baru`, `/tagihan/:id/edit` | ✓ | ✓ | ✓ |
| Chatbot (chat WhatsApp) | `/chatbot` | ✓ | ✓ | ✓ |
| Laporan Gaji | `/laporan-gaji` | ✓ | — | — |
| Slip Gaji | `/slip-gaji` | ✓ | ✓ | ✓ |
| Layanan | `/layanan` | ✓ | ✓ | ✓ |
| Karyawan | `/karyawan` | ✓ | ✓ | — |

Peran `superadmin` dari backend dipetakan ke `super_admin` di frontend. Aturan akses ada di `src/services/akses.js`, dan menu sidebar di `src/constants/menu.js`. Pemeriksaan di frontend hanya untuk tampilan; otorisasi sebenarnya tetap divalidasi backend.

> Peran `paramedis_groomer` ada di backend tetapi **belum didukung** dashboard ini, jadi akun dengan peran tersebut ditolak saat login.

## Struktur Folder

```
src/
├── components/   # AdminLayout, Sidebar, AuthContext, ProtectedRoute, komponen bersama
├── constants/    # Daftar menu sidebar
├── pages/        # Satu berkas per halaman (Dashboard, Pasien, Booking, dst.)
├── services/     # Pemanggil API per fitur, apiClient (fetch + token), tokenStore, akses
├── style/        # CSS global
└── utils/        # Format angka/tanggal, pembuat PDF invoice dan slip gaji
```

Semua panggilan API lewat `src/services/apiClient.js`, yang otomatis menyertakan header `Authorization: Bearer <token>` dan mengubah error backend (`{ error: { kode, pesan, detail } }`) menjadi `GalatApi`.