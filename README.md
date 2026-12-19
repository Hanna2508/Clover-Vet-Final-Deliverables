# 🐾 Capstone Clover Vet — Clovie — Team A26-CS123

Repository ini berisi kumpulan source code, model Machine Learning, dataset, dan dokumentasi pengembangan proyek **Clover Vet** yang dikembangkan sebagai bagian dari program Asah 2026.

## 📌 1. Deskripsi Singkat Proyek

**Clover Vet** merupakan solusi digital untuk meningkatkan efisiensi proses booking appointment dan pengelolaan data pasien pada klinik hewan Clover Vet Pamulang.

Proyek ini mengembangkan **WhatsApp AI Chatbot dan Dashboard Admin** yang membantu calon pelanggan memperoleh informasi layanan serta melakukan booking appointment melalui WhatsApp. Data booking yang masuk selanjutnya dapat dikelola dan ditinjau oleh admin melalui dashboard.

Sistem ini dikembangkan melalui kolaborasi tiga Learning Path (LP), yaitu:

- **Full Stack (FS):** Pengembangan frontend, backend, API, dan database.
- **AI Engineer (AE):** Pengembangan chatbot dan model Intent Classification untuk mengenali maksud pesan pengguna.
- **Data Scientist (DS):** Pengolahan data, eksplorasi dataset, preprocessing, dan analisis data pendukung.

## 👥 2. Capstone Team

| Name | Participant ID | Learning Path | Main Responsibility |
|---|---|---|---|
| Bening Julya Permata .A | [DS009B6X0331] | Data Science Specialist | Data preparation, analysis, validation, and insights |
| Fatiyah Hanna Lathifah | [AE009B6X0593] | Gen-AI Engineer | Intent classification and team coordination |
| Saphira Aldyna Masik | [AE009b6X1630] | Gen-AI Engineer | Gemini API integration and Generative AI |
| Alda Medika Agustina .S | [FS009B6X0125] | AI-Fullstack Developer | Backend and database development |
| Ironia Fehibrata Yusri | [FS009B6X0814] | AI-Fullstack Developer | UI/UX design and user experience |
| Putri Alica Bahdar | [FS009B6X1440] | AI-Fullstack Developer | Frontend development and application integration |

## 📂 3. Struktur Repository

Repository ini menggabungkan hasil pengembangan dari ketiga Learning Path dalam satu struktur direktori.

```text
Clover-Vet-Final-Deliverables/
│
├── FS-Repo/
│   ├── admin/
│   ├── pelanggan/
│   ├── backend/
│   └── README.md
│
├── AE-Repo/
│   ├── clovervet-chatbot/
│   ├── intent-classification/
│   └── README.md
│
├── DS-Repo/
│   ├── data/
│   ├── notebooks/
│   ├── dashboard/
│   └── README.md
│
└── README.md
```

| Learning Path | Repository | Main Focus |
|---|---|---|
| Data Science Specialist | [Data Science Repository](https://github.com/Clover-Vet-Capstone/clover-vet-data-science) | Data preparation, analysis, validation, insights, and recommendations |
| Gen-AI Engineer | [Gen-AI Repository](https://github.com/Clover-Vet-Capstone/clover-vet-genai-engineer) | Intent classification, Generative AI integration, chatbot development, and model evaluation |
| AI-Fullstack Developer | [AI-Fullstack Repository](https://github.com/Clover-Vet-Capstone/clover-vet-ai-fullstack) | UI/UX design, frontend, backend, database, and application integration |

## ⚙️ 4. Petunjuk Setup Environment

Sebelum menjalankan aplikasi, pastikan perangkat telah memiliki beberapa kebutuhan berikut.

### 4.1. Prasyarat

| Komponen | Keterangan |
|---|---|
| Node.js dan npm | Menjalankan frontend dan backend |
| Python | Menjalankan chatbot dan model Machine Learning |
| PostgreSQL | Database aplikasi |
| Git | Mengelola source code |
| Web Browser | Mengakses Dashboard Admin |

### 4.2. Persiapan Frontend dan Backend (FS)

1. Masuk ke direktori backend.

   ```bash
   cd FS-Repo/backend
   ```

2. Instal seluruh dependency.

   ```bash
   npm install
   ```

3. Siapkan file konfigurasi environment berdasarkan `.env.example` yang tersedia.

   ```bash
   cp .env.example .env
   ```

4. Sesuaikan konfigurasi database dan variabel environment lainnya dengan lingkungan lokal.

5. Ulangi instalasi dependency pada direktori frontend.

   ```bash
   cd ../frontend
   npm install
   ```

**Catatan:** Langkah-langkah di atas merupakan gambaran umum persiapan frontend dan backend. Untuk petunjuk setup environment secara lengkap, termasuk konfigurasi dan kebutuhan masing-masing komponen, silakan merujuk pada README di direktori FS.

📖 [Lihat README Full Stack (FS)](https://github.com/Clover-Vet-Capstone/clover-vet-ai-fullstack.git)

### 4.3. Persiapan Chatbot dan Model (AE)

1. Masuk ke direktori chatbot.

   ```bash
   cd AE-Repo/clovervet-chatbot
   ```

2. Buat virtual environment Python.

   ```bash
   python -m venv chatbot_venv
   ```

3. Aktifkan virtual environment.

   **Windows:**
   ```bash
   chatbot_venv\Scripts\activate
   ```

   **Linux/macOS:**
   ```bash
   source chatbot_venv/bin/activate
   ```

4. Instal dependency Python.

   ```bash
   pip install -r requirements.txt
   ```

5. Siapkan konfigurasi environment berdasarkan `.env.example` apabila tersedia.

6. Pastikan file model Intent Classification `best_model.joblib` tersedia pada direktori yang digunakan oleh chatbot.

### 4.4. Persiapan Data Science (DS)

Untuk menjalankan notebook dan proses analisis data:

1. Masuk ke direktori DS.

   ```bash
   cd DS-Repo
   ```

2. Buat virtual environment Python.

   ```bash
   python -m venv ds_venv
   ```

3. Aktifkan virtual environment.

4. Instal dependency sesuai kebutuhan proyek.

   ```bash
   pip install -r requirements.txt
   ```

5. Jalankan notebook menggunakan Jupyter Notebook atau JupyterLab.

## 🤖 5. Tautan Model Machine Learning

Proyek ini menggunakan model **Intent Classification** untuk mengidentifikasi maksud pesan pengguna pada WhatsApp AI Chatbot.

Model yang digunakan:

| Informasi | Keterangan |
|---|---|
| Nama Model | Linear Support Vector Classifier (Linear SVC) |
| Representasi Fitur | TF-IDF |
| Format Model | `.joblib` |
| Nama File | `best_model.joblib` |

### Unduh Model

Model dapat diperoleh melalui tautan berikut:

- **Model Intent Classification:** [Model Intent Classification](https://drive.google.com/drive/folders/1zHSpO72yvBVd0vh8ZQo4KwfzFmfJJNyn?usp=sharing)

Apabila model sudah disertakan di dalam repository, file dapat langsung digunakan tanpa perlu mengunduhnya secara terpisah.

### Memuat Model

Model dimuat secara lokal oleh chatbot menggunakan library Joblib.

Contoh pemuatan model:

```python
import joblib

model = joblib.load("path/to/best_model.joblib")
```

Model tidak memerlukan layanan API klasifikasi terpisah karena proses pemuatan dan prediksi dilakukan langsung di dalam proses chatbot.

## 🚀 6. Cara Menjalankan Aplikasi

Aplikasi dijalankan secara lokal dengan menjalankan frontend, backend, dan chatbot sesuai kebutuhan sistem.

Pastikan database PostgreSQL telah aktif dan konfigurasi koneksi sudah sesuai sebelum menjalankan aplikasi.

### 6.1. Menjalankan Backend

Buka terminal pada direktori backend.

```bash
cd FS-Repo/backend
npm run dev
```

Backend akan berjalan sesuai konfigurasi port yang telah ditentukan.

### 6.2. Menjalankan Chatbot

Buka terminal baru dan aktifkan virtual environment chatbot.

```bash
cd AE-Repo/clovervet-chatbot
```

Jalankan server chatbot menggunakan FastAPI.

```bash
uvicorn server:app --reload
```

Chatbot akan memuat model Intent Classification secara lokal ketika proses aplikasi diinisialisasi.

*Pastikan nama modul dan objek FastAPI sesuai dengan implementasi aktual pada repository.*

### 6.3. Menjalankan Frontend

Buka terminal baru pada direktori frontend.

```bash
cd FS-Repo/frontend
npm run dev
```

Setelah berhasil dijalankan, buka alamat lokal yang ditampilkan oleh terminal menggunakan web browser.

### 6.4. Menjalankan Data Science (Opsional)

Notebook Data Science dapat dijalankan secara terpisah untuk melihat proses eksplorasi data, preprocessing, dan analisis yang telah dilakukan.

```bash
cd DS-Repo
jupyter notebook
```

Komponen Data Science tidak perlu dijalankan bersamaan dengan aplikasi utama apabila hanya digunakan untuk dokumentasi dan analisis data.

## 📝 7. Catatan

- Pastikan seluruh dependency telah terinstal sebelum menjalankan masing-masing komponen.
- Sesuaikan konfigurasi environment dengan kebutuhan lokal.
- Jangan membagikan file `.env` yang berisi API key, password, atau kredensial lainnya.
- Pastikan database PostgreSQL dan layanan pendukung yang dibutuhkan telah aktif.
- Model Machine Learning harus tersedia pada lokasi yang sesuai dengan konfigurasi chatbot.

---

**Clover Vet Capstone Team — CC26-PSU025**

*Asah 2026*

<p align="center">
  🐾 <b>Clover Vet Capstone Project</b><br>
  <i>Making pet care appointments simpler and more organized.</i>
</p>
