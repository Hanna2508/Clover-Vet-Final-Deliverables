# 🤖 Clover Vet — Generative AI Engineer

> Pengembangan Intent Classification dan Generative AI untuk Chatbot Pemesanan Appointment Clover Vet.

## 📌 1. Tentang Repository

Repository ini berisi komponen AI Engineering yang dikembangkan untuk **Clover Vet Capstone Project — A26-CS123**.

Sistem AI ini dikembangkan untuk mendukung chatbot Clover Vet Pamulang dalam melayani interaksi pelanggan, khususnya terkait informasi layanan klinik, pertanyaan umum, dan proses booking appointment.

Pengembangan sistem berfokus pada dua komponen utama:

- **Intent Classification:** Mengidentifikasi maksud pesan pelanggan untuk membantu menentukan alur percakapan yang sesuai.
- **Generative AI:** Membantu chatbot memahami informasi yang disampaikan pelanggan dan menghasilkan respons dalam bahasa alami.

Kedua komponen tersebut bekerja bersama untuk mendukung interaksi pelanggan yang lebih terstruktur dan membantu proses pengumpulan data booking.

## 🧠 2. Komponen AI

### 2.1 Intent Classification

Intent Classification merupakan komponen Machine Learning yang bertugas mengidentifikasi maksud dari pesan pelanggan.

Model mengelompokkan pesan ke dalam delapan kategori intent:

| Intent | Deskripsi |
|---|---|
| `sapaan` | Pesan sapaan, salam, atau ucapan terima kasih. |
| `booking` | Permintaan untuk melakukan atau mengelola booking layanan klinik. |
| `tanya_layanan` | Pertanyaan mengenai layanan dan tindakan klinik. |
| `tanya_jam_lokasi` | Pertanyaan mengenai jam operasional dan lokasi klinik. |
| `tanya_harga` | Pertanyaan mengenai harga layanan. |
| `darurat` | Pesan terkait kondisi hewan yang membutuhkan penanganan segera. |
| `minta_admin` | Permintaan untuk terhubung dengan admin atau staf klinik. |
| `di_luar_konteks` | Pesan yang tidak berkaitan dengan ruang lingkup chatbot Clover Vet. |

Model dikembangkan menggunakan pendekatan text classification dengan TF-IDF dan algoritma Scikit-learn.

Dua algoritma yang dibandingkan dalam proses pengembangan adalah:

- Logistic Regression
- Linear Support Vector Machine (Linear SVM)

Model terbaik yang dipilih adalah **TF-IDF + Linear SVM**. Model disimpan menggunakan Joblib agar dapat dimuat secara lokal oleh aplikasi chatbot.

Selain menghasilkan prediksi intent, model juga menggunakan decision score dan threshold untuk membantu menentukan apakah hasil klasifikasi dapat diterima atau perlu ditangani melalui mekanisme fallback.

### 2.2 ✨ Generative AI Chatbot

Generative AI digunakan untuk mendukung kemampuan chatbot dalam memproses pesan dan menghasilkan respons secara alami.

Sistem mengintegrasikan **Google Gemini API** untuk mendukung pemrosesan bahasa dan interaksi percakapan sesuai kebutuhan.

Kemampuan chatbot meliputi:

- **Booking Appointment:** Membantu mengumpulkan informasi pemilik dan hewan melalui percakapan.
- **Informasi Layanan:** Membantu menjawab pertanyaan pelanggan mengenai layanan klinik.
- **Pemrosesan Informasi:** Membantu memahami dan mengolah informasi yang diberikan pelanggan.
- **Respons Percakapan:** Menghasilkan respons berdasarkan konteks percakapan.
- **Fallback dan Handover:** Mendukung penanganan pesan yang tidak dapat diproses melalui alur chatbot dan pengalihan kepada admin.

Generative AI digunakan secara selektif sesuai kebutuhan percakapan. Tidak semua pesan pelanggan harus diproses menggunakan Gemini API.

## 🔄 3. Alur Kerja Sistem

Secara umum, alur interaksi chatbot berlangsung sebagai berikut:

1. **Pesan Pelanggan:** Pelanggan mengirimkan pesan melalui chatbot.
2. **Preprocessing:** Pesan diproses dan dinormalisasi sebelum diklasifikasikan.
3. **Intent Classification:** Model memprediksi kategori intent dari pesan pelanggan.
4. **Penentuan Alur Percakapan:** Aplikasi menentukan tindakan yang sesuai berdasarkan hasil klasifikasi dan kondisi percakapan.
5. **Pemrosesan Chatbot:** Chatbot menjalankan alur yang sesuai, seperti sapaan, menjawab pertanyaan, memulai booking, atau mengalihkan percakapan kepada admin.
6. **Generative AI:** Gemini API digunakan apabila diperlukan untuk pemrosesan bahasa atau penyusunan respons.
7. **Respons Pelanggan:** Chatbot memberikan respons sesuai konteks percakapan.
8. **Pemrosesan Booking:** Informasi booking yang telah dikumpulkan diteruskan ke backend untuk validasi dan penyimpanan.

### Penanganan Intent

Setiap kategori intent memiliki penanganan yang berbeda:

| Intent | Penanganan |
|---|---|
| `sapaan` | Memberikan sapaan dan pilihan layanan yang tersedia. |
| `booking` | Mengarahkan pelanggan ke alur pengumpulan informasi booking. |
| `tanya_layanan` | Memberikan informasi terkait layanan klinik. |
| `tanya_jam_lokasi` | Memberikan informasi jam operasional dan lokasi klinik. |
| `tanya_harga` | Mengarahkan pelanggan untuk mendapatkan informasi harga dari admin. |
| `darurat` | Memberikan arahan untuk segera menghubungi atau mengunjungi klinik. |
| `minta_admin` | Mengalihkan percakapan kepada admin. |
| `di_luar_konteks` | Memberikan respons yang sesuai dan mengarahkan kembali percakapan ke topik yang didukung chatbot. |

**Catatan:** Intent Classification bertugas memprediksi kategori pesan. Pengelolaan kondisi percakapan, penentuan alur booking, dan komunikasi dengan backend ditangani oleh komponen aplikasi chatbot.

## 🏗️ 4. Arsitektur dan Integrasi Sistem

Komponen AI bekerja bersama aplikasi utama Clover Vet melalui integrasi dengan backend.

Komponen utama sistem meliputi:

- **Chatbot Application:** Mengelola percakapan, kondisi percakapan, dan alur interaksi pelanggan.
- **Intent Classification Model:** Memproses pesan dan menghasilkan prediksi intent.
- **Generative AI Integration:** Menghubungkan chatbot dengan Gemini API untuk kebutuhan pemrosesan bahasa.
- **Application Backend:** Mengelola logika aplikasi, validasi booking, dan komunikasi dengan database.
- **Database:** Menyimpan data aplikasi, termasuk informasi booking dan riwayat percakapan.

Dalam implementasi chatbot, model Intent Classification dimuat secara lokal menggunakan Joblib melalui modul `SklearnIntentClassifier`. Dengan demikian, proses klasifikasi pesan tidak memerlukan pemanggilan FastAPI secara terpisah pada setiap prediksi.

FastAPI juga disediakan sebagai REST API untuk pengujian dan penggunaan model secara terpisah, dengan dokumentasi endpoint melalui Swagger UI.

## 🛠️ 5. Teknologi yang Digunakan

| Teknologi | Kegunaan |
|---|---|
| Python | Pengembangan model dan komponen AI. |
| Scikit-learn | Pengembangan model klasifikasi intent. |
| TF-IDF | Ekstraksi fitur teks. |
| Logistic Regression | Algoritma pembanding dalam pengembangan model. |
| Linear SVM | Algoritma klasifikasi intent terpilih. |
| Joblib | Penyimpanan dan pemuatan model. |
| FastAPI | Penyediaan REST API untuk pengujian model. |
| Google Gemini API | Integrasi Generative AI. |
| Swagger / OpenAPI | Dokumentasi dan pengujian REST API. |
| pytest | Pengujian otomatis. |

## 📊 6. Dataset dan Evaluasi Model

Dataset Intent Classification terdiri dari **804 data**, dengan komposisi:

- 91 data percakapan pelanggan yang telah diberi label.
- 713 data sintetis yang dikembangkan berdasarkan data percakapan pelanggan.

Dataset digunakan untuk proses preprocessing, pelatihan, validasi, dan evaluasi model.

Model Logistic Regression dan Linear SVM dibandingkan menggunakan proses tuning hyperparameter dengan GridSearchCV. Pemilihan model mempertimbangkan performa klasifikasi, khususnya Macro F1-Score.

Hasil evaluasi model terpilih pada test dataset:

| Metrik | Hasil |
|---|---:|
| Accuracy | 0.82 |
| Macro Precision | 0.83 |
| Macro Recall | 0.83 |
| Macro F1-Score | 0.82 |

Model dan detail pengembangannya didokumentasikan lebih lanjut di folder `intent-classification/`.

## 📁 7. Struktur Repository

Repository ini memisahkan komponen chatbot dan pengembangan model Intent Classification agar pengelolaan serta dokumentasinya lebih terstruktur.

```text
clover-vet-genai-engineer/
│
├── clovervet-chatbot/
│   └── ...
│
├── intent-classification/
│   └── ...
│   
└── README.md
```

Keterangan:

- `chatbot/`: Implementasi chatbot dan integrasi komponen AI.
- `intent-classification/`: Dataset, notebook pengembangan, model terlatih, source code, pengujian, dan dokumentasi Intent Classification.
- `README.md`: Dokumentasi utama repository.

## 👥 8. Pengembangan Tim

Repository ini merupakan bagian dari Clover Vet Capstone Project — A26-CS123.

Pengembangan AI Engineering dilakukan melalui kolaborasi dengan:

- **Data Science Specialist (DS):** Mendukung penyediaan dan analisis data.
- **AI-Fullstack Developer (FS):** Mengintegrasikan komponen AI dengan backend dan frontend aplikasi.

Tim AI Engineering bertanggung jawab mengembangkan, mengevaluasi, dan mengintegrasikan komponen AI untuk mendukung sistem chatbot Clover Vet.

---

<p align="center">
  🤖 <b>Clover Vet — AI Engineering</b><br>
  <i>Memahami maksud pelanggan untuk mendukung interaksi chatbot yang lebih cerdas.</i>
</p>
