# Clover Vet — AI-Fullstack

Sistem booking dan manajemen data pasien untuk **Clover Vet Pamulang**: website pelanggan, dashboard admin untuk staf klinik, dan backend REST API yang terhubung dengan chatbot WhatsApp.

> Bagian dari proyek capstone **A26-CS123** (Data Science, AI Engineering, dan Full-Stack Development). Repo ini berisi hasil pengembangan **Full-Stack**.

## Daftar Isi

- [Latar Belakang Masalah](#latar-belakang-masalah)
- [Target Pengguna](#target-pengguna)
- [Solusi](#solusi)
- [Fitur Utama](#fitur-utama)
- [Tech Stack](#tech-stack)
- [Struktur Repository](#struktur-repository)
- [Cara Menjalankan](#cara-menjalankan)
- [Peran dan Hak Akses](#peran-dan-hak-akses)
- [Deployment](#deployment)
- [Dokumentasi Lanjutan](#dokumentasi-lanjutan)
- [Repository Terkait](#repository-terkait)

## Latar Belakang Masalah

Clover Vet Pamulang adalah klinik hewan skala kecil (UMKM). Saat ini klinik menerima booking lewat beberapa saluran yang terpisah:

- **WhatsApp + Google Form**: pelanggan chat dulu, lalu mengisi formulir.
- **Walk-in**: pemilik hewan datang langsung, datanya dicatat manual.

Akibatnya:

1. Informasi booking **tersebar** di banyak tempat dan sulit dipantau dalam satu layar.
2. Pencatatan manual rawan **salah, ganda, atau terlewat**.
3. Staf harus menjawab pertanyaan yang sama berulang kali (jam buka, layanan, harga) lewat WhatsApp.
4. Data pasien, rekam medis, tagihan, dan penggajian karyawan belum terkelola dalam satu sistem.

## Target Pengguna

| Pengguna | Siapa | Kebutuhan utama |
| --- | --- | --- |
| **Pemilik hewan (pelanggan)** | Pemilik kucing, anjing, dan hewan peliharaan lain yang berobat atau grooming di Clover Vet Pamulang | Booking janji temu dengan mudah lewat WhatsApp, melihat info klinik, layanan, fasilitas, dan dokter |
| **Admin klinik** | Staf front-office yang mengurus operasional harian | Memantau booking, mencatat pasien, membuat tagihan, dan membalas chat pelanggan di satu dashboard |
| **Dokter hewan** | Dokter yang bertugas di klinik | Mengelola rekam medis pasien dan melihat jadwal booking |
| **Superadmin (pemilik/pengelola klinik)** | Pengelola klinik | Akses penuh: layanan, karyawan, penggajian, pengguna, dan log aktivitas |

Fokus solusi ini adalah **satu klinik hewan di Pamulang**, bukan semua UMKM.

## Solusi

Solusi terpadu dengan tiga bagian:

- **Chatbot WhatsApp** sebagai saluran booking terpusat dan penjawab pertanyaan awal pelanggan.
- **Dashboard admin** supaya staf mengelola dan memantau semua booking, pasien, tagihan, dan chat di satu tempat. Staf juga bisa mengambil alih percakapan dari chatbot.
- **Backend API** yang menyatukan data dari dashboard, chatbot, dan WhatsApp.

## Fitur Utama

- **Autentikasi dan otorisasi**: login JWT, 4 peran, token tidak berlaku lagi saat kata sandi diganti atau akun dinonaktifkan.
- **Booking**: ketersediaan slot per jalur (medis dan grooming), pembuatan booking oleh admin maupun chatbot, ubah status dan jadwal.
- **Pasien**: data pemilik dan hewan dengan nomor pasien otomatis (`PSN-001`).
- **Rekam medis**: pembuatan, pembaruan, dan finalisasi (`RM-0001`).
- **Tagihan**: item layanan dan barang, revisi dengan riwayat, diskon, pembayaran, cetak invoice PDF.
- **Katalog layanan dan barang**: kategori, harga per spesies, dan inventaris.
- **Penggajian**: fee per peran, lembur, rating Google Maps, penyesuaian, slip gaji PDF, dan finalisasi bulanan.
- **Chat WhatsApp**: riwayat percakapan, balasan staf dari dashboard, saklar chatbot per percakapan, dan penyerahan otomatis ke admin kalau chatbot gagal.
- **Statistik dan log aktivitas**: ringkasan dashboard dan jejak aksi staf.
- **Website pelanggan**: profil klinik, layanan, fasilitas, dokter, dan tombol janji temu ke WhatsApp.

## Tech Stack

| Bagian | Teknologi |
| --- | --- |
| Frontend (admin dan pelanggan) | React 19, Vite, React Router |
| Backend | Node.js 20+, Express 5, Helmet, CORS, express-rate-limit |
| Database | PostgreSQL |
| Autentikasi dan validasi | JWT, bcryptjs, Zod |
| Integrasi | Evolution API (WhatsApp), chatbot AI, Cloudflare R2 (opsional) |
| Dokumen | jsPDF dan jspdf-autotable |
| Testing | Test runner bawaan Node (`node --test`) |

## Struktur Repository

```
clover-vet-ai-fullstack/
├── admin/        # Dashboard staf (React + Vite)
├── backend/      # REST API (Express + PostgreSQL)
└── pelanggan/    # Website publik dan halaman login staf (React + Vite)
```

## Cara Menjalankan

Prasyarat: Node.js 20+ dan PostgreSQL yang sudah berjalan.

1. Clone repo dan pasang semua dependensi dari root:

   ```bash
   git clone https://github.com/Clover-Vet-Capstone/clover-vet-ai-fullstack.git
   cd clover-vet-ai-fullstack
   npm run pasang
   ```

2. Siapkan **backend**: salin `.env.example` menjadi `.env`, isi nilainya, buat database, lalu buat akun superadmin pertama. Langkah lengkap ada di [README backend](backend/README).

3. Siapkan `.env` untuk **admin** dan **pelanggan** (opsional kalau memakai port bawaan). Lihat [README admin](admin/README.md) dan [README pelanggan](pelanggan/README.md).

4. Jalankan ketiganya sekaligus dari root:

   ```bash
   npm run dev
   ```

| Aplikasi | Alamat lokal |
| --- | --- |
| Backend | http://localhost:3000 |
| Website pelanggan | http://localhost:5173 |
| Dashboard admin | http://localhost:5174 |

> Jangan mengunggah API key, kata sandi, token, atau file `.env` ke repository.

## Peran dan Hak Akses

| Peran | Akses |
| --- | --- |
| `superadmin` | Semua fitur, termasuk gaji, pengguna, karyawan, dan log aktivitas |
| `dokter` | Operasional klinik dan rekam medis. Data karyawan tanpa informasi gaji |
| `admin` | Pasien, booking, tagihan, chat, dan layanan. Tanpa rekam medis |
| `paramedis_groomer` | Ada di backend, tetapi belum didukung dashboard admin |

## Deployment

<!-- Isi setelah aplikasi di-deploy -->

| Aplikasi | URL |
| --- | --- |
| Website pelanggan | https://clovervet.tech |
| Dashboard admin | https://admin.clovervet.tech |
| Backend API | https://api.clovervet.tech |

## Dokumentasi Lanjutan

- [Backend (API, endpoint, konfigurasi `.env`, aturan bisnis, testing)](backend/README)
- [Dashboard admin](admin/README.md)
- [Website pelanggan](pelanggan/README.md)

## Repository Terkait

| Bagian | Lokasi |
| --- | --- |
| Fullstack (repo ini) | https://github.com/Clover-Vet-Capstone/clover-vet-ai-fullstack |
| Chatbot (AI Engineering) | https://github.com/Clover-Vet-Capstone/clover-vet-genai-engineer |