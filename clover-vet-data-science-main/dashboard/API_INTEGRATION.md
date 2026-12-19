# Integrasi dengan Admin Dashboard React

## Alur
1. Admin login di Admin Dashboard React.
2. Admin memilih menu **Business Analytics**.
3. Browser membuka aplikasi Streamlit.
4. Admin kembali lewat tautan **Kembali ke Admin Dashboard**.

| Aplikasi | Alamat pengembangan |
|---|---|
| Admin Dashboard (React, Vite) | `http://localhost:5174` |
| Aplikasi pelanggan (React, Vite) | `http://localhost:5173` |
| Streamlit | `http://localhost:8501` |

Sesuaikan `ADMIN_DASHBOARD_URL` di Streamlit dengan alamat React yang dipakai.

## Tugas tim FS
Tombol **Business Analytics** ditaruh di kanan atas halaman Dashboard (`Dashboard.jsx`), tanpa mengubah sidebar.

1. Tambahkan variabel di `.env` admin.
   ```env
   VITE_ANALYTICS_URL=http://localhost:8501
   ```
2. Di `Dashboard.jsx`, impor `FiBarChart2` dan `useAuth`, lalu tambahkan.
   ```jsx
   const PERAN_ANALITIK = ['super_admin', 'admin']
   const ANALYTICS_URL = import.meta.env.VITE_ANALYTICS_URL
       || `${window.location.protocol}//${window.location.hostname}:8501`
   // di dalam Dashboard():
   const { user } = useAuth()
   const bisaLihatAnalitik = PERAN_ANALITIK.includes(user?.role)
   // di dalam <header className="dashboard-header">, setelah blok judul:
   {bisaLihatAnalitik && (
       <a href={ANALYTICS_URL} className="dashboard-analytics-link">
           <FiBarChart2 aria-hidden="true" />
           <span>Business Analytics</span>
           <FiArrowRight aria-hidden="true" />
       </a>
   )}
   ```
3. Tambahkan gaya `.dashboard-analytics-link` di `Dashboard.css` (warna memakai `--color-button` dan `--color-button-text`).
4. Peran di FE ditulis `super_admin`, `dokter`, `admin`. Di backend `superadmin` dipetakan menjadi `super_admin`.

## Autentikasi (perlu disepakati)
Login React **tidak** berlaku otomatis di Streamlit. Menyembunyikan menu hanya membatasi tampilan, bukan akses ke alamat Streamlit. Dashboard ini belum memiliki login karena mekanismenya harus disepakati dahulu. Pilihannya sebagai berikut.

| Pilihan | Ketentuan |
|---|---|
| Token singkat dari backend FS, diverifikasi Streamlit | Perlu endpoint penerbit token dan kunci rahasia bersama |
| Reverse proxy di depan Streamlit | Perlu server yang mengatur sesi admin |
| Aplikasi privat di Streamlit Community Cloud | Admin diundang lewat email |

Selama data masih simulasi, akses terbuka dapat diterima untuk demo. Data aktual tidak boleh dipasang sebelum autentikasi tersedia.

## Perbedaan data yang harus disepakati
Screenshot Admin Dashboard berbeda dari dataset. Ini perlu dibahas sebelum sinkronisasi data aktual.

| Hal | Admin React | Dataset DS |
|---|---|---|
| Status | menunggu konfirmasi, terjadwal, selesai | menunggu, dikonfirmasi, selesai, dibatalkan |
| Layanan | Pemeriksaan, Konsultasi, Vaksinasi, Grooming, dan lainnya | 10 layanan, misalnya Vaksinasi & Pengobatan |
| Jenis hewan | termasuk Burung | Kucing, Anjing, Kelinci, Hamster |

Usulan pemetaan adalah `terjadwal` menjadi `dikonfirmasi`, setelah dikonfirmasi tim FS. Pengunggahan CSV saat ini menolak status di luar empat nilai dataset.

## Pertukaran data
- **FS ke DS** berupa CSV ekspor booking dengan kolom pada bagian "Memperbarui data" di README, tanpa data pribadi.
- **DS ke FS** berupa `outputs/analytics_data.json`. File ini statis dan bukan REST API. Perbarui dengan `python -m analysis.export`.

| Kunci JSON | Isi |
|---|---|
| `meta` | jenis data, periode, tanggal acuan |
| `definisi_kpi` | rumus tiap KPI |
| `kpi` | jumlah per status, persentase dalam skala 0 sampai 100 |
| `jadwal_lewat_menunggu` | jumlah jadwal yang sudah lewat tetapi masih menunggu |
| `tren_harian`, `tren_mingguan`, `tren_bulanan` | `periode`, jumlah per status, `total` |
| `layanan`, `jenis_hewan` | nama, `jumlah`, `dibatalkan`, `persentase`, `persentase_pembatalan` |
| `hari` | `hari`, `jumlah`, `jumlah_tanggal`, `rata_rata` |
| `jam` | `jam`, `jumlah` |
| `insights` | `judul`, `topik`, `angka`, `keterangan`, `batang` (pasangan label dan nilai), `temuan`, `data`, `implikasi`, `rekomendasi` |

## Frekuensi pembaruan
Usulan awal adalah ekspor harian setelah jam operasional. Mekanisme final (unggah manual, API, atau koneksi database) ditentukan bersama tim FS.
