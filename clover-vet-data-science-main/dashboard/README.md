# Clover Vet Business Analytics

Dashboard analitik booking untuk pengelola Clover Vet Pamulang, dibuat dengan Streamlit. Aplikasi ini terpisah dari Admin Dashboard React dan diakses melalui menu **Business Analytics**.

> Data yang dipakai adalah **data simulasi (dummy)**, bukan catatan booking aktual Clover Vet. Data tidak memuat pembayaran, sehingga dashboard tidak menampilkan pendapatan atau omzet.

## Pemenuhan side quest "Dasbor untuk Memantau Bisnis"

| Butir rubrik | Penerapan |
|---|---|
| Dasbor interaktif Streamlit | `app.py` dengan grafik Plotly |
| Indikator bisnis dan filter | Lima kartu KPI, filter periode, layanan, status, jenis hewan |
| Pembaruan data | Unggah CSV di sidebar, atau ganti file di `data/` |
| Integrasi dengan web tim Full-stack | Lihat `API_INTEGRATION.md`. Perlu pemasangan menu oleh tim FS |

## Teknologi
Python 3.12 atau lebih baru, Streamlit, Pandas, NumPy, Plotly.

## Menjalankan

```bash
pip install -r requirements.txt
streamlit run app.py
```

Buka `http://localhost:8501`. Variabel opsional ada di `.env.example` dan diatur lewat terminal atau layanan deploy (file `.env` tidak dibaca otomatis).

## Struktur

```text
app.py               tampilan dan filter
config.py            pengaturan
analysis/            pemuatan data, KPI, insight, ekspor JSON
components/          kartu KPI, kartu insight, grafik, tabel
assets/style.css     gaya visual
data/                CSV booking tanpa data pribadi
outputs/             analytics_data.json untuk tim FS
.streamlit/          tema
```

## Sumber data
`data/clover_vet_booking_clean.csv` berasal dari dataset simulasi tim Data Science (578 booking, jadwal 1 Oktober sampai 30 November 2026). Kolom nama pemilik, nomor HP, alamat, catatan, dan kolom lain yang tidak dipakai telah dihapus dari salinan ini. Jumlah baris tidak berubah.

Status pada data disusun dengan tanggal acuan **31 Oktober 2026**. Booking November berstatus menunggu atau dikonfirmasi karena belum berlangsung pada tanggal tersebut, sehingga tidak boleh dibaca sebagai penurunan penyelesaian.

## Komponen dashboard
- **Ringkasan** berisi tren harian, mingguan, atau bulanan, distribusi status, jam kedatangan, dan rata-rata booking per hari.
- **Layanan & Hewan** berisi popularitas layanan, komposisi jenis hewan, dan tingkat pembatalan.
- **Peringatan status** muncul di atas tab jika ada jadwal yang sudah lewat tetapi masih menunggu.
- **Business Insights** berisi temuan, data pendukung, implikasi, dan rekomendasi yang dihitung ulang sesuai filter (minimal 30 booking).
- **Data Booking** berisi pencarian, pagination, dan unduhan CSV.

## Definisi KPI

| KPI | Rumus |
|---|---|
| Total booking | jumlah baris pada filter aktif |
| Selesai, dikonfirmasi, menunggu, dibatalkan | jumlah baris per status |
| Persentase penyelesaian | selesai / booking berjadwal sampai tanggal acuan × 100 |
| Persentase pembatalan | dibatalkan / total booking × 100 |
| Layanan teratas | layanan dengan jumlah booking terbanyak |

## Memperbarui data
Unggah CSV UTF-8 dengan kolom `booking_id`, `tanggal_final` (YYYY-MM-DD), `jam_final` (HH:MM), `keperluan`, `status_booking`, `jenis_hewan`. Kolom `ras_hewan` opsional. File yang tidak valid ditolak beserta alasannya. Unggahan hanya berlaku selama sesi dan tidak disimpan ke disk.

Setelah mengganti file di `data/`, perbarui JSON dengan `python -m analysis.export`.

### Memasang data aktual
Tanpa mengubah kode, atur dua variabel sebelum menjalankan aplikasi.

```bash
# macOS atau Linux
export DATA_PATH=data/booking_aktual.csv DATA_IS_DUMMY=false
# Windows PowerShell
$env:DATA_PATH="data/booking_aktual.csv"; $env:DATA_IS_DUMMY="false"

streamlit run app.py
```

Label data simulasi hilang dan status dibaca per hari ini (WIB). Jalankan `python -m analysis.export` di terminal yang sama untuk memperbarui JSON. Jangan unggah data aktual ke repositori publik dan jangan pasang secara online sebelum autentikasi tersedia.

## Deploy
Unggah folder ke GitHub, lalu buat aplikasi baru di Streamlit Community Cloud dengan `app.py` sebagai berkas utama. Atur `ADMIN_DASHBOARD_URL` pada bagian Secrets dengan format `ADMIN_DASHBOARD_URL = "https://alamat-admin"`.

## Keterbatasan
- Belum terhubung ke database aktual.
- Belum ada autentikasi. Siapa pun yang mengetahui alamat aplikasi dapat membukanya.
- Periode data hanya dua bulan sehingga pola musiman belum dapat disimpulkan.
