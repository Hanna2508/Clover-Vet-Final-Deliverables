# Clover Vet — Data Science

Repositori ini berisi hasil pekerjaan Data Science pada proyek capstone Asah 2026, **Peningkatan Efisiensi Booking dan Pengelolaan Data Pasien Clover Vet Pamulang** (Tim A26-CS123). Isinya mencakup persiapan dan validasi data, analisis untuk menjawab pertanyaan bisnis, dataset dan kamus data yang digunakan tim lain, serta Dashboard Business Analytics.

## Ringkasan Proyek

Clover Vet Pamulang adalah klinik hewan yang mulai beroperasi pada awal Oktober 2026. Berdasarkan wawancara dengan Drh. Indra Permana pada 9 Oktober 2026, pencatatan booking dan data pasien berjalan melalui dua alur terpisah, yaitu WhatsApp dan Google Form yang diinput ulang ke petclinic.id, serta pencatatan manual untuk pasien walk-in.

Tim Data Science bertugas memastikan kesiapan struktur dan kualitas data, merumuskan aturan validasi jadwal, menilai kesiapan dataset intent untuk chatbot, menyediakan dataset dan kamus data bagi tim Full-stack dan Gen AI, serta membangun dashboard analitik yang membantu pemilik klinik membaca pola booking.

> **Catatan keterbatasan data.** Seluruh data booking pada repositori ini adalah data simulasi (dummy) yang disusun berdasarkan struktur Google Form Clover Vet, karena tim tidak memiliki akses ke data booking pelanggan yang asli. Masalah kualitas data sengaja dimasukkan untuk menguji proses pembersihan dan validasi sistem, sehingga angka yang dihasilkan tidak menggambarkan kondisi operasional aktual Clover Vet Pamulang. Dataset intent sebagian besar bersifat sintetis (724 dari 800 baris) dengan tambahan 76 percakapan pelanggan nyata.

## Pertanyaan Bisnis

**Kualitas Data & Validasi Input.** Field mana saja pada 600 baris dataset simulasi *booking* Clover Vet periode Oktober–November 2026 yang memiliki persentase *missing values*, duplikasi, dan inkonsistensi format tertinggi sebagai dasar penyusunan *data dictionary* dan aturan validasi sistem?

**Validasi Aturan Jadwal.** Berapa persentase *booking* aktif pada dataset simulasi Clover Vet periode Oktober–November 2026 yang jatuh pada hari Rabu (jadwal libur drh. Indra), berada di luar interval 30 menit, atau berbagi slot tanggal-jam yang sama sebagai acuan aturan pengecekan ketersediaan jadwal?

**Kesiapan Dataset Intent.** Bagaimana persentase distribusi kelas dan variasi gaya bahasa pada 8 kategori *intent* dalam dataset percakapan tahap persiapan MVP periode Oktober–November 2026 untuk memastikan kesiapan data sebelum pelatihan model chatbot?

## Struktur Repositori

```
clover-vet-data-science/
├── Notebook/
│   └── Clover_Vet_Data_Analysis.ipynb
├── data/
│   ├── clover_vet_booking_raw.csv
│   ├── clover_vet_booking_clean.csv
│   ├── clover_vet_booking_clean.xlsx
│   ├── dataset_intent_clover_vet.csv
│   ├── clover_vet_data_dictionary.xlsx
│   ├── data_dictionary_services.xlsx
│   └── Laporan_Analisis_Data_Science_Clover_Vet.docx
├── dashboard/
│   ├── app.py
│   └── requirements.txt
└── README.md
```

| File | Deskripsi |
|---|---|
| `Notebook/Clover_Vet_Data_Analysis.ipynb` | Notebook analisis lengkap: Data Wrangling (Gathering, Assessing, Cleaning), EDA, visualisasi untuk tiga pertanyaan bisnis, serta Conclusion & Recommendation. |
| `data/clover_vet_booking_raw.csv` | Dataset simulasi booking mentah (600 baris, 15 kolom) yang memuat kasus uji masalah kualitas data. |
| `data/clover_vet_booking_clean.csv` / `.xlsx` | Dataset booking hasil pembersihan dan validasi (578 baris, 18 kolom). Berkas CSV ini juga menjadi sumber data Dashboard Business Analytics. |
| `data/dataset_intent_clover_vet.csv` | Dataset percakapan untuk klasifikasi intent (800 baris, 8 kategori intent): 724 baris sintetis dan 76 percakapan pelanggan nyata. |
| `data/clover_vet_data_dictionary.xlsx` | Kamus data dataset booking (Raw dan Clean), daftar kategori dan status valid, serta log 62 catatan masalah data. |
| `data/data_dictionary_services.xlsx` | Kamus data pemetaan katalog layanan (85 item layanan). |
| `data/Laporan_Analisis_Data_Science_Clover_Vet.docx` | Laporan analisis, peran data, asumsi sementara, dan rekomendasi untuk tim sistem. |
| `dashboard/` | Kode Dashboard Business Analytics (Streamlit) beserta daftar dependensinya. |

## Data yang Digunakan

| Dataset | Jenis | Sumber | Fungsi dalam proyek |
|---|---|---|---|
| Dataset booking | Dummy / sintetis | Dibuat tim berdasarkan struktur Google Form Clover Vet (tim memperoleh izin melihat struktur dan kolomnya) | Bahan analisis kualitas data dan aturan jadwal, pengujian validasi oleh tim Full-stack dan Gen AI, serta sumber data Dashboard Business Analytics |
| Dataset intent | Campuran: 724 sintetis dan 76 percakapan pelanggan nyata | Dibuat bersama tim AE-1; percakapan nyata berasal dari Clover Vet dan digunakan dengan izin | Pelatihan dan evaluasi model klasifikasi intent pada chatbot |
| Informasi layanan dan harga | Primer UMKM dan publik | Katalog Instagram Clover Vet dan materi katalog yang diberikan langsung kepada tim DS | Referensi chatbot untuk menjawab pertanyaan layanan, dirangkum dalam satu berkas JSON dan kamus data layanan |

Setiap baris dataset intent diberi label sumber pada kolom `source_type` (`synthetic_generated` atau `real_customer_chat`). Kolom lainnya adalah `text`, `intent`, `scenario`, dan `variation_type`.

## Proses Analisis

Pada tahap **Gathering**, tim memuat 600 baris data booking mentah dengan menjaga format string pada nomor HP. Tahap **Assessing** mengidentifikasi nilai kosong, duplikasi (baik dengan `booking_id` sama maupun berbeda), tanggal dan jam tidak valid, nomor HP pendek, variasi format, serta typo kategori. Tahap **Cleaning** menghapus 22 baris bermasalah (8 duplikat, 8 data wajib kosong, 2 tanggal tidak valid, 2 jam tidak valid, dan 2 nomor HP kurang dari 10 digit) sehingga tersisa 578 baris. Pada tahap ini format nomor HP diseragamkan (awalan 62, 10 sampai 15 digit), format tanggal diseragamkan menjadi YYYY-MM-DD, umur dikonversi ke satuan bulan, dan kolom penanda `jam_sesuai_interval` serta `umur_perlu_verifikasi` ditambahkan.

**Exploratory Data Analysis** mencakup statistik deskriptif, distribusi umur hewan, komposisi jenis hewan, sebaran booking per hari, dan distribusi 10 jenis layanan. **Visualization & Explanatory Analysis** menjawab tiga pertanyaan bisnis secara langsung melalui grafik batang, pie chart, serta distribusi kelas dan variasi bahasa.

## Ringkasan Insight

**Kualitas data booking (Pertanyaan 1).** Dari 600 baris mentah, kolom dengan data kosong tertinggi adalah `notes` (146 baris atau 24,33%, bersifat opsional), diikuti kolom krusial `no_hp` (4 baris atau 0,67%), serta `nama_owner`, `ras_hewan`, `umur`, dan `jam_kedatangan` (masing-masing 2 baris atau 0,33%). Ditemukan juga 8 pasangan data duplikat, 279 jam kedatangan di luar kelipatan 30 menit, variasi format nomor HP dan tanggal, serta typo kategori.

**Validasi aturan jadwal (Pertanyaan 2).** Dari 530 booking aktif (setelah mengeluarkan 48 booking dibatalkan), terdapat 4,72% (25 booking) layanan dokter pada hari Rabu dengan asumsi 4 dari 10 layanan membutuhkan dokter, 29,62% (157 baris pada 70 slot) yang berbagi tanggal dan jam yang sama, serta 271 baris di luar interval 30 menit. Karena klinik saat ini memiliki dua dokter (tetap ada dokter yang bertugas pada hari Rabu) dan berencana menambah menjadi tiga, jadwal tidak perlu diblokir secara kaku per hari, melainkan diatur secara dinamis.

**Kesiapan dataset intent (Pertanyaan 3).** Dataset intent berisi 800 baris dengan 8 kategori, terdiri dari 724 data sintetis dan 76 percakapan pelanggan nyata. Jumlah data per kategori berkisar dari 89 (`darurat`) sampai 105 (`di_luar_konteks`), sehingga distribusi kelas relatif seimbang. Tidak ditemukan nilai kosong, duplikasi, maupun konflik label. Gaya bahasa didominasi `informal` (298 data atau 37,25%) dan `formal` (152 data atau 19,00%). Karena 90,50% datanya sintetis, model tetap perlu diuji pada variasi bahasa baru.

## Dashboard Business Analytics

Dashboard Streamlit ini membantu pemilik dan manajer klinik memantau data booking. Dashboard membaca data dari berkas CSV yang diunggah pengguna (`clover_vet_booking_clean.csv`) melalui menu *Perbarui data (unggah CSV)* dan tidak terhubung langsung ke database backend. Tampilan menampilkan label *Data simulasi* agar angkanya tidak dibaca sebagai catatan booking aktual Clover Vet.

Halaman utama memuat lima indikator (total booking, selesai, dikonfirmasi, menunggu, dan dibatalkan) serta empat tab: **Ringkasan** (termasuk tren booking harian, mingguan, atau bulanan), **Layanan & Hewan**, **Business Insights**, dan **Data Booking**. Filter yang tersedia adalah periode jadwal, layanan, status, jenis hewan, dan tanggal acuan status. Total booking (578), booking dibatalkan (48), dan booking aktif (530) pada dashboard sudah dicocokkan dengan hasil notebook.

Dashboard dapat dibuka melalui tombol *Business Analytics* pada Dashboard Admin atau langsung di <https://analytics.clovervet.tech>. Alamat awal saat deploy di Streamlit Community Cloud adalah <https://clover-vet-analytics.streamlit.app/>.

## Rekomendasi dari Analisis

Rekomendasi berikut disusun pada tahap analisis sebagai masukan bagi tim lain.

**Backend (Alda, FS-1).** Terapkan validasi ketat untuk *field* wajib (nama pemilik, nomor HP berawalan 62, tanggal ISO, dan jam kelipatan 30 menit), pencegahan duplikasi, serta pengecekan ketersediaan slot secara dinamis agar kapasitas mudah disesuaikan dengan jumlah dokter yang bertugas, baik dua dokter saat ini maupun tiga dokter di masa depan.

**Data dan model intent (Bening, DS, dan Hanna, AE-1).** Gunakan *stratified split* agar proporsi 8 kelas terjaga, pastikan tidak ada irisan teks antara data latih dan data uji, pantau metrik per kelas karena `darurat` dan `tanya_jam_lokasi` memiliki data paling sedikit, serta siapkan skenario uji terpisah, misalnya dengan percakapan pelanggan nyata, untuk mengukur ketahanan model terhadap variasi bahasa baru.

**Chatbot dan Dashboard Admin (Saphira, AE-2, serta Ironia dan Putri, FS-2 dan FS-3).** Arahkan alur booking chatbot agar meminta data wajib, menanyakan `notes` secara opsional, dan mengarahkan pilihan jam sesuai interval 30 menit tanpa memblokir hari tertentu secara kaku. Pada Dashboard Admin, tampilkan keterangan yang rapi saat `notes` kosong serta penanda visual untuk memantau kepadatan slot dan pembagian jadwal dokter.

## Cara Menjalankan

**Notebook.** Pastikan Python 3.8 atau lebih baru sudah terpasang, lalu pasang dependensinya:

```bash
pip install pandas numpy matplotlib seaborn openpyxl
```

Letakkan `clover_vet_booking_raw.csv` dan `dataset_intent_clover_vet.csv` pada direktori yang sama dengan `Clover_Vet_Data_Analysis.ipynb`, atau sesuaikan jalur berkas pada sel pemuatan data. Buka notebook di Jupyter Notebook, VS Code, atau Google Colab, lalu jalankan seluruh sel secara berurutan (*Run All*).

**Dashboard.** Pasang dependensi dan jalankan aplikasi dari direktori utama repositori:

```bash
pip install -r dashboard/requirements.txt
streamlit run dashboard/app.py
```

Setelah aplikasi terbuka, unggah `clover_vet_booking_clean.csv` melalui menu *Perbarui data (unggah CSV)*.

## Teknologi

Python, Pandas, NumPy, Matplotlib, Seaborn, dan OpenPyXL untuk persiapan dan analisis data. Streamlit dan Plotly untuk Dashboard Business Analytics.

## Sumber dan Referensi

Wawancara dengan Drh. Indra Permana (9 Oktober 2026), struktur Google Form Clover Vet, katalog Instagram Clover Vet, serta materi katalog yang diberikan langsung kepada tim Data Science.
