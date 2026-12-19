# Clover Vet — Website Pelanggan

Website publik Clover Vet Pamulang: profil klinik, layanan, fasilitas, dokter, dan ulasan, plus pintu masuk login staf ke dashboard [admin](../admin). Tombol "janji temu" mengarah ke WhatsApp bot klinik.

## Tech Stack

- React 19 + Vite
- React Router (navigasi antar halaman)
- CSS (variabel warna dan font di `src/styles/variables.css`)

## Cara Menjalankan

Prasyarat: Node.js 20+.

1. Pasang dependensi. Aplikasi ini bergantung pada monorepo (`clover-vet-ai: file:..`), jadi jalankan dari dalam repo lengkap:
   ```bash
   npm install
   ```
2. Buat file `.env` (jangan di-commit):
   ```env
   # Wajib: nomor WhatsApp klinik, format 62xxx (tanpa + dan tanpa 0 di depan)
   VITE_WA_NUMBER=62xxxxxxxxxx

   # Opsional, bawaannya memakai hostname yang sama dengan port di bawah
   VITE_API_URL=http://localhost:3000     # backend
   VITE_ADMIN_URL=http://localhost:5174   # dashboard admin
   ```
3. Jalankan:
   ```bash
   npm run dev
   ```
4. Buka http://localhost:5173 (port dikunci, `strictPort`).

Untuk menjalankan backend, admin, dan pelanggan sekaligus, pakai `npm run dev` dari root repo.

| Perintah | Fungsi |
| --- | --- |
| `npm run build` | Build produksi ke folder `dist` |
| `npm run preview` | Pratinjau hasil build |

## Halaman

| Halaman | Route | Berkas |
| --- | --- | --- |
| Beranda | `/` | `src/pages/Beranda.jsx` |
| Layanan | `/layanan` | `src/pages/Layanan.jsx` |
| Fasilitas | `/fasilitas` | `src/pages/Fasilitas.jsx` |
| Dokter & Ulasan | `/dokter` | `src/pages/Dokter.jsx` |
| Login Staf | `/login` | `src/pages/Login.jsx` |
| Halaman tidak ditemukan | `*` | `src/pages/NotFound.jsx` |

Semua halaman kecuali `/login` memakai `Layout` (Navbar + Footer).

## Login Staf

Halaman `/login` adalah satu-satunya tempat staf masuk ke sistem. Alurnya:

1. Staf mengisi nama pengguna dan kata sandi. Aplikasi memanggil `POST /api/auth/masuk` di backend (`src/services/authService.js`).
2. Kalau berhasil, browser diarahkan ke dashboard admin dengan token di URL fragment (`#token=...`). Fragmen tidak ikut terkirim ke server mana pun, dan dashboard langsung menghapusnya dari address bar.
3. Akun staf dibuat di backend lewat `npm run buat-pengguna`, lihat [README backend](../backend/README).

Aplikasi pelanggan sendiri tidak menyimpan token.

## Komponen

- **Navbar & Footer** (muncul di semua halaman): `src/components/Navbar.jsx`, `Footer.jsx`
- **Hero section** (Beranda): `src/components/beranda/Hero.jsx`
- **Section Beranda** (layanan, fasilitas, ulasan): `src/components/beranda/`
- **Slider**: `src/hooks/useSlider.js`, `src/utils/slider.js`, `src/components/SliderDots.jsx`, `src/components/layanan/FotoSlider.jsx`
- **Tombol janji temu / chatbot**: link ke WhatsApp bot, diatur di `src/constants/kontak.js` (`WA_LINK`, dari `VITE_WA_NUMBER`)
- **Data statis** (konten beranda, dokter, kontak, sosmed): `src/constants/`

## Design Token

Didefinisikan di `src/styles/variables.css`.

**Font**
- Judul: Lora Bold (700)
- Paragraf: Inter Regular (400), tombol: Inter Semi Bold (600)

**Ukuran Teks**
- Judul hero 36px, judul section 30px, logo 24px, paragraf 16px, tombol 15px

**Warna**
- Primary (judul, logo): `#385C49`
- Tombol: `#426F57`, teks tombol: `#E4E4E4`
- Background: `#F9F8F4`, footer: `#E9F1E7`, teks: `#6B6B6B`, bintang ulasan: `#F2A93B`

**Lainnya**
- Radius tombol 9px, lebar kontainer maksimal 1120px