# Intent Classification Model – Clover Vet

## 1. Project Overview

### Latar Belakang

Pengguna dapat menyampaikan berbagai kebutuhan kepada klinik melalui chatbot, mulai dari pertanyaan sederhana, permintaan booking, pertanyaan mengenai layanan, hingga permintaan untuk berbicara dengan admin. Setiap pesan memiliki maksud dan kebutuhan penanganan yang berbeda.

Oleh karena itu, diperlukan sistem yang mampu mengenali intent atau maksud pengguna secara otomatis agar chatbot dapat menentukan alur penanganan pesan yang sesuai.

**Intent Classification** dikembangkan untuk mengidentifikasi kategori pesan pengguna dan menjadi salah satu komponen pengarah (*router*) respons pada chatbot Clover Vet.

### Tujuan

Model Intent Classification dikembangkan untuk mengenali maksud atau tujuan dari pesan yang dikirimkan pengguna melalui chatbot Clover Vet.

Hasil klasifikasi digunakan sebagai dasar untuk mengarahkan pesan ke alur chatbot yang sesuai, seperti:
- Proses booking layanan klinik.
- Pemberian informasi mengenai layanan klinik.
- Pemberian informasi harga atau tarif layanan.
- Pemberian informasi jam operasional dan lokasi klinik.
- Penanganan kondisi darurat.
- Penanganan permintaan bantuan atau pengalihan ke admin.

### Daftar Kelas Intent

Model menggunakan delapan kategori intent untuk mengklasifikasikan pesan pengguna, yaitu:

| No. | Intent | Deskripsi |
|---|---|---|
| 1 | `sapaan` | Pesan sapaan, salam, atau ungkapan terima kasih. |
| 2 | `booking` | Pesan yang secara eksplisit menunjukkan keinginan untuk melakukan atau mengelola booking layanan klinik. |
| 3 | `tanya_layanan` | Pertanyaan mengenai layanan, fasilitas, prosedur, atau informasi pelayanan klinik. |
| 4 | `tanya_jam_lokasi` | Pertanyaan mengenai jam operasional, alamat, dan lokasi klinik. |
| 5 | `tanya_harga` | Pertanyaan mengenai harga, tarif, atau biaya layanan klinik. |
| 6 | `darurat` | Pesan yang menunjukkan kondisi hewan yang membutuhkan penanganan segera. |
| 7 | `minta_admin` | Permintaan untuk berbicara atau dihubungkan dengan admin atau petugas klinik. |
| 8 | `di_luar_konteks` | Pesan yang tidak berkaitan dengan layanan atau informasi Clover Vet. |

---

## 2. Data Sources

### Sumber Dataset

Dataset yang digunakan dalam pengembangan model Intent Classification berasal dari dua sumber, yaitu data percakapan asli customer Clover Vet dan data sintetis yang dikembangkan berdasarkan pola percakapan tersebut.

| No. | Sumber Data | Jenis Data | Jumlah Data | Keterangan |
|---|---|---|---:|---|
| 1 | Percakapan asli customer Clover Vet | Data asli | 76 | Data percakapan customer yang telah melalui proses pelabelan intent secara manual. |
| 2 | Dataset sintetis | Data sintetis | 724 | Data yang dibuat berdasarkan dataset percakapan asli customer Clover Vet untuk memperkaya variasi pesan pada setiap kategori intent. |
| | **Total** | | **804** | |

### Referensi dan Sumber Daya

Berikut merupakan library dan framework yang digunakan dalam proses pengembangan, implementasi, dan pengujian model.

| No. | Sumber | Keterangan | Link |
|---|---|---|---|
| 1 | Dataset Internal | Data percakapan asli customer Clover Vet dan dataset sintetis yang dikembangkan berdasarkan data tersebut. | Tidak tersedia (data internal). |
| 2 | FastAPI | Framework untuk menyediakan layanan prediksi model melalui REST API sebagai alternatif implementasi. | [Dokumentasi FastAPI](https://fastapi.tiangolo.com/) |
| 3 | Uvicorn | ASGI server untuk menjalankan aplikasi FastAPI. | [Dokumentasi Uvicorn](https://www.uvicorn.org/) |
| 4 | Scikit-learn | Library untuk preprocessing, ekstraksi fitur, pelatihan, dan prediksi model machine learning. | [Dokumentasi Scikit-learn](https://scikit-learn.org/stable/) |
| 5 | Joblib | Library untuk menyimpan dan memuat model machine learning. | [Dokumentasi Joblib](https://joblib.readthedocs.io/) |
| 6 | Pandas | Library untuk membaca, mengolah, dan memanipulasi dataset. | [Dokumentasi Pandas](https://pandas.pydata.org/docs/) |
| 7 | Pytest | Framework untuk menjalankan pengujian otomatis pada kode. | [Dokumentasi Pytest](https://docs.pytest.org/) |
| 8 | HTTPX | Library untuk melakukan pengujian komunikasi HTTP dan request ke endpoint API. | [Dokumentasi HTTPX](https://www.python-httpx.org/) |

**Catatan Implementasi:**

Model utama dijalankan secara lokal oleh chatbot menggunakan Scikit-learn dan Joblib. Selain itu, repository ini menyediakan implementasi FastAPI sebagai alternatif agar model dapat diakses dan diuji melalui endpoint prediksi oleh pihak lain.

---

## 3. Dataset Exploration and Preprocessing

### Dataset Overview

Dataset yang digunakan dalam pengembangan model Intent Classification disimpan dalam format CSV dan terdiri dari dua versi, yaitu dataset sebelum proses *wrangling* dan preprocessing serta dataset setelah proses tersebut.

| Keterangan | Nama File | Format |
|---|---|---|
| Dataset sebelum preprocessing | `dataset_intent_clover_vet.csv` | CSV |
| Dataset setelah preprocessing | `dataset_intent_clover_vet_clean.csv` | CSV |

Dataset terdiri dari **804 record** yang berasal dari percakapan asli customer Clover Vet dan data sintetis, dengan rincian sebagai berikut:

| Keterangan | Jumlah Data |
|---|---:|
| Data asli (`real_customer_chat`) | 76 |
| Data sintetis (`synthetic_generated`) | 724 |
| **Total** | **800** |

Dataset memiliki lima kolom utama:

| Kolom | Deskripsi |
|---|---|
| `text` | Pesan atau teks percakapan yang akan diklasifikasikan oleh model. |
| `intent` | Label kategori intent yang menjadi target klasifikasi model. |
| `scenario` | Skenario atau konteks yang menggambarkan maksud pesan. |
| `variation_type` | Jenis variasi pesan, seperti formal, informal, atau short message. |
| `source_type` | Informasi mengenai sumber data, yaitu percakapan asli customer atau data sintetis. |

### Distribusi Data per Kelas

Pemeriksaan distribusi data dilakukan untuk mengetahui jumlah data pada setiap kelas intent serta membandingkan proporsi data asli dan data sintetis.

Berikut distribusi dataset berdasarkan kategori intent dan sumber datanya:

| Label Intent | Data Asli | Data Sintetis | Total |
|---|---:|---:|---:|
| `booking` | 13 | 89 | 102 |
| `darurat` | 0 | 89 | 89 |
| `di_luar_konteks` | 5 | 100 | 105 |
| `minta_admin` | 15 | 89 | 104 |
| `sapaan` | 12 | 89 | 101 |
| `tanya_harga` | 14 | 89 | 103 |
| `tanya_jam_lokasi` | 2 | 90 | 92 |
| `tanya_layanan` | 15 | 89 | 104 |
| **Total** | **76** | **724** | **800** |

### Pemeriksaan Keseimbangan Dataset

Pemeriksaan keseimbangan dataset dilakukan dengan membandingkan jumlah data pada setiap kelas intent, baik berdasarkan keseluruhan dataset maupun berdasarkan sumber datanya.

Berdasarkan hasil pemeriksaan, distribusi jumlah data pada keseluruhan kelas intent berada dalam rentang 89–109 record. Hal ini menunjukkan bahwa dataset akhir memiliki distribusi kelas yang relatif seimbang.

Namun, distribusi data asli customer Clover Vet belum merata. Beberapa kelas memiliki jumlah data asli yang terbatas, bahkan kelas `darurat` belum memiliki data asli.

Untuk memperkaya variasi data dan membantu pemerataan jumlah data pada setiap kelas, ditambahkan data sintetis sebanyak 724 record yang dikembangkan berdasarkan pola percakapan asli customer Clover Vet.

Penambahan data sintetis tersebut menghasilkan dataset akhir dengan jumlah data yang relatif seimbang pada seluruh kelas intent.

### Data Wrangling

Sebelum dilakukan preprocessing, dataset melalui tahap *wrangling* untuk memeriksa kualitas dan struktur data.

Tahapan yang dilakukan meliputi:

1. **Pemeriksaan Struktur Dataset:** Memeriksa struktur kolom dan format dataset untuk memastikan kesesuaiannya dengan kebutuhan pengembangan model.
2. **Pemeriksaan Distribusi Intent:** Memeriksa jumlah data pada setiap kategori intent.
3. **Pemeriksaan Sumber Data:** Memeriksa distribusi data berdasarkan sumber, yaitu data asli customer dan data sintetis.
4. **Pemeriksaan Duplikasi:** Mengidentifikasi data yang memiliki isi duplikat. Data duplikat ditemukan dan ditangani dengan menghapus data yang berulang.
5. **Pemeriksaan Missing Value:** Memeriksa keberadaan nilai kosong pada dataset. Tidak ditemukan missing value yang memerlukan penanganan.

### Data Preprocessing

Tahap preprocessing dilakukan untuk menyeragamkan format teks sebelum digunakan dalam proses pelatihan model.

Proses preprocessing meliputi:

1. **Lowercase:** Mengubah seluruh huruf menjadi huruf kecil.
2. **Whitespace Trimming:** Menghapus spasi yang terdapat di awal dan akhir teks.
3. **Whitespace Normalization:** Mengubah spasi berlebih menjadi satu spasi.

Pada proses cleaning ini, tanda baca, emoji, dan kata informal tetap dipertahankan untuk menjaga karakteristik pesan pengguna dalam percakapan sehari-hari.

Hasil dari tahapan *wrangling* dan preprocessing disimpan dalam file `dataset_intent_clover_vet_clean.csv` untuk digunakan pada tahap pengembangan model.

---

## 4. Model Development

### 4.1 Data Splitting

Sebelum proses pelatihan model, dataset dibagi menjadi tiga subset, yaitu training, validation, dan testing. Pembagian dilakukan menggunakan metode `train_test_split` dengan teknik stratifikasi (`stratify`) untuk mempertahankan proporsi distribusi kelas intent pada setiap subset.

Pembagian dataset menggunakan rasio 70:15:15 dengan `random_state=42` agar proses pembagian data dapat direproduksi.

| Dataset | Persentase |
|---|---:|
| Training | 70% |
| Validation | 15% |
| Testing | 15% |
| **Total** | **100%** |

Setiap subset memiliki fungsi:
- **Training Set:** digunakan untuk melatih model.
- **Validation Set:** digunakan untuk mengevaluasi model selama eksperimen dan membantu menentukan konfigurasi terbaik.
- **Testing Set:** digunakan untuk mengukur performa akhir model menggunakan data yang tidak terlibat dalam proses pelatihan maupun pemilihan konfigurasi.

**Konfigurasi Data Splitting:**

| Parameter | Value |
|---|---|
| Splitting Method | `train_test_split` |
| Stratification | `stratify=y` |
| Random State | `42` |
| Training Ratio | `70%` |
| Validation Ratio | `15%` |
| Testing Ratio | `15%` |

### 4.2 Model and Hyperparameter Tuning

Pada tahap pengembangan model, dilakukan beberapa eksperimen untuk memperoleh konfigurasi klasifikasi intent yang optimal. Eksperimen dilakukan secara bertahap, mulai dari perbandingan algoritma, pemilihan representasi fitur TF-IDF, pembobotan fitur, hingga hyperparameter tuning.

#### 4.2.1 Perbandingan Algoritma Awal

Pengujian awal dilakukan dengan membandingkan dua algoritma klasifikasi teks, yaitu **Logistic Regression** dan **Linear Support Vector Classification (Linear SVC)**. Kedua algoritma dievaluasi menggunakan metrik Accuracy, Macro Precision, Macro Recall, dan Macro F1.

**Hasil Perbandingan Awal:**

| Model | Accuracy | Macro Precision | Macro Recall | Macro F1 |
|---|---:|---:|---:|---:|
| Tuned Logistic Regression | 0.825000 | 0.831876 | 0.830580 | 0.829109 |
| Tuned Linear SVC | 0.808333 | 0.814556 | 0.816071 | 0.811698 |

Berdasarkan hasil tersebut, Logistic Regression memperoleh nilai evaluasi yang lebih tinggi dibandingkan Linear SVC pada perbandingan awal. Namun, proses eksperimen selanjutnya difokuskan pada Linear SVC untuk melanjutkan pengembangan model yang sebelumnya telah digunakan dan disimpan sebagai `best_model.joblib`.

#### 4.2.2 Eksperimen Representasi Fitur TF-IDF

Eksperimen selanjutnya dilakukan untuk membandingkan representasi fitur teks menggunakan Word TF-IDF, Character TF-IDF, serta kombinasi keduanya.

Konfigurasi fitur yang diuji meliputi:

| Konfigurasi Fitur | Representasi |
|---|---|
| Word Unigram-Bigram | `ngram_range=(1, 2)` |
| Word Unigram-Trigram | `ngram_range=(1, 3)` |
| Character | `analyzer="char_wb"`, `ngram_range=(3, 5)` |
| Word + Character | Kombinasi Word TF-IDF dan Character TF-IDF menggunakan `FeatureUnion` |

**Hasil Eksperimen Representasi Fitur:**

| Konfigurasi | CV Macro F1 | CV Std | Validation Macro F1 | Validation Accuracy |
|---|---:|---:|---:|---:|
| Word Unigram-Bigram | 0.8113 | 0.0274 | 0.7810 | 0.7833 |
| Word Unigram-Trigram | 0.7990 | 0.0225 | 0.7806 | 0.7833 |
| Character 3–5 | 0.8657 | 0.0229 | 0.8392 | 0.8333 |
| Word + Character | 0.8476 | 0.0250 | 0.8449 | 0.8417 |

Hasil eksperimen menunjukkan bahwa kombinasi Word dan Character TF-IDF memberikan hasil validation yang lebih baik dibandingkan penggunaan Word TF-IDF atau Character TF-IDF secara terpisah pada konfigurasi tersebut. Oleh karena itu, kombinasi kedua representasi fitur digunakan pada eksperimen berikutnya.

#### 4.2.3 Eksperimen Pembobotan Fitur

Setelah menggunakan kombinasi Word dan Character TF-IDF, dilakukan eksperimen untuk mengetahui pengaruh bobot masing-masing representasi fitur terhadap performa model.

Pembobotan fitur dilakukan menggunakan parameter `transformer_weights` pada `FeatureUnion`.

**Hasil Eksperimen Pembobotan Fitur:**

| Word Weight | Character Weight | Validation Macro F1 | Validation Accuracy |
|---:|---:|---:|---:|
| 1.0 | 1.5 | 0.862030 | 0.858333 |
| 0.5 | 1.0 | 0.853495 | 0.850000 |
| 1.0 | 1.0 | 0.844932 | 0.841667 |
| 1.5 | 1.0 | 0.826267 | 0.825000 |
| 1.0 | 0.5 | 0.806586 | 0.808333 |

Hasil tersebut menunjukkan bahwa pemberian bobot yang lebih besar pada fitur Character dapat membantu meningkatkan performa model pada eksperimen ini. Selanjutnya, pembobotan fitur kembali diuji bersama parameter classifier melalui GridSearchCV.

#### 4.2.4 Hyperparameter Tuning menggunakan GridSearchCV

Tahap berikutnya adalah melakukan pencarian kombinasi parameter menggunakan `GridSearchCV` dengan menggabungkan pengujian bobot fitur dan parameter Linear SVC.

Konfigurasi TF-IDF yang digunakan:

| Komponen | Parameter | Value |
|---|---|---|
| Word TF-IDF | `analyzer` | `word` |
| Word TF-IDF | `ngram_range` | `(1, 2)` |
| Character TF-IDF | `analyzer` | `char_wb` |
| Character TF-IDF | `ngram_range` | `(3, 5)` |
| Keduanya | `lowercase` | `False` |
| Keduanya | `sublinear_tf` | `True` |
| Keduanya | `min_df` | `1` |
| Keduanya | `max_df` | `0.95` |

Parameter yang diuji:

| Parameter | Kandidat Nilai |
|---|---|
| `features__transformer_weights["word"]` | `1.0` |
| `features__transformer_weights["char"]` | `1.0`, `1.25`, `1.5`, `1.75`, `2.0` |
| `classifier__C` | `0.05`, `0.1`, `0.2`, `0.5`, `1.0`, `2.0`, `5.0` |
| `classifier__class_weight` | `None`, `balanced` |

Proses pencarian parameter menggunakan konfigurasi berikut:

- **Search Method:** `GridSearchCV`
- **Cross-Validation:** 5-Fold Stratified Cross-Validation
- **Scoring:** `f1_macro`
- **Parameter Combinations:** 70 kombinasi
- **Total Fits:** 350 proses pelatihan

Pencarian parameter dilakukan menggunakan training set. Macro F1 digunakan sebagai metrik utama agar performa model terhadap setiap kelas intent dapat dipertimbangkan secara seimbang.

**Hasil GridSearchCV Terbaik:**

| Parameter | Best Value |
|---|---|
| `classifier__C` | `0.1` |
| `classifier__class_weight` | `balanced` |
| Word Weight | `1.0` |
| Character Weight | `2.0` |
| **Best CV Macro F1** | **0.865151** |

Konfigurasi tersebut memperoleh nilai Cross-Validation Macro F1 tertinggi sebesar 0.865151. Namun, konfigurasi dengan nilai CV tertinggi belum tentu menghasilkan performa terbaik pada validation set. Oleh karena itu, beberapa kandidat terbaik dari GridSearchCV dievaluasi kembali menggunakan validation set.

### 4.3 Model Selection

Setelah proses GridSearchCV, lima kandidat konfigurasi terbaik dibandingkan menggunakan validation set. Pemilihan model mempertimbangkan nilai Macro F1 dan Accuracy.

**Hasil Evaluasi Lima Kandidat Terbaik:**

| Rank GridSearch | C | `class_weight` | Word Weight | Character Weight | Validation Macro F1 | Validation Accuracy |
|---:|---:|---|---:|---:|---:|---:|
| 1 | 0.1 | `balanced` | 1.0 | 2.0 | 0.853495 | 0.850000 |
| 2 | 0.2 | `None` | 1.0 | 1.25 | 0.836715 | 0.833333 |
| 3 | 0.1 | `None` | 1.0 | 2.0 | 0.853495 | 0.850000 |
| 4 | 0.2 | `None` | 1.0 | 1.75 | **0.860971** | **0.858333** |
| 5 | 0.2 | `None` | 1.0 | 1.5 | 0.853226 | 0.850000 |

Berdasarkan hasil evaluasi validation set, konfigurasi Rank 4 dipilih sebagai konfigurasi akhir karena menghasilkan nilai Validation Macro F1 tertinggi sebesar 0.860971 dan Accuracy sebesar 0.858333 di antara lima kandidat yang dibandingkan.

Dengan demikian, konfigurasi model terpilih adalah Linear SVC dengan `C=0.2`, `class_weight=None`, Word Weight sebesar 1.0, dan Character Weight sebesar 1.75.

Model kemudian dilatih kembali menggunakan gabungan training set dan validation set. Model hasil pelatihan akhir disimpan menggunakan format Joblib dengan nama file `best_model.joblib` untuk digunakan pada tahap evaluasi akhir dan integrasi chatbot Clover Vet.

---

## 5. Model Evaluation

### 5.1 Final Model Configuration

Berdasarkan hasil pemilihan model pada tahap sebelumnya, konfigurasi Linear SVC berikut digunakan sebagai model akhir:

| Komponen | Parameter | Value |
|---|---|---|
| Word TF-IDF | `analyzer` | `word` |
| Word TF-IDF | `ngram_range` | `(1, 2)` |
| Character TF-IDF | `analyzer` | `char_wb` |
| Character TF-IDF | `ngram_range` | `(3, 5)` |
| TF-IDF | `lowercase` | `False` |
| TF-IDF | `min_df` | `1` |
| TF-IDF | `max_df` | `0.95` |
| TF-IDF | `sublinear_tf` | `True` |
| FeatureUnion | Word Weight | `1.0` |
| FeatureUnion | Character Weight | `1.75` |
| Linear SVC | `C` | `0.2` |
| Linear SVC | `class_weight` | `None` |
| Linear SVC | `random_state` | `42` |
| Linear SVC | `max_iter` | `10000` |

Model akhir disimpan menggunakan format Joblib dengan nama file:

`best_model.joblib`

### 5.2 Evaluation Metrics

Evaluasi akhir dilakukan menggunakan test set yang terdiri dari 120 data. Data test tidak digunakan dalam proses pelatihan maupun pemilihan konfigurasi model sehingga dapat digunakan untuk mengukur kemampuan generalisasi model terhadap data yang belum pernah dilihat sebelumnya.

**Hasil Evaluasi Keseluruhan:**

| Metric | Score |
|---|---:|
| Accuracy | **0.8833** |
| Macro Precision | **0.8914** |
| Macro Recall | **0.8831** |
| Macro F1 | **0.8820** |

**Classification Report per Intent:**

| Intent | Precision | Recall | F1-Score | Support |
|---|---:|---:|---:|---:|
| `booking` | 0.89 | 1.00 | 0.94 | 16 |
| `darurat` | 0.93 | 1.00 | 0.97 | 14 |
| `di_luar_konteks` | 0.92 | 0.80 | 0.86 | 15 |
| `minta_admin` | 0.92 | 0.80 | 0.86 | 15 |
| `sapaan` | 0.87 | 0.87 | 0.87 | 15 |
| `tanya_harga` | 1.00 | 0.81 | 0.90 | 16 |
| `tanya_jam_lokasi` | 0.85 | 0.79 | 0.81 | 14 |
| `tanya_layanan` | 0.75 | 1.00 | 0.86 | 15 |
| **Macro Average** | **0.89** | **0.88** | **0.88** | **120** |
| **Weighted Average** | **-** | **-** | **-** | **120** |

Berdasarkan hasil evaluasi, model memperoleh Accuracy sebesar 0.8833 dan Macro F1 sebesar 0.8820. Artinya, model berhasil mengklasifikasikan 106 dari 120 data test dengan benar.

Beberapa temuan dari evaluasi:
- Intent `booking` dan `darurat` memperoleh Recall sebesar 1.00, yang berarti seluruh data aktual pada kedua kelas berhasil dikenali.
- Intent `tanya_layanan` juga memperoleh Recall sebesar 1.00, meskipun Precision-nya sebesar 0.75 karena terdapat prediksi dari kelas lain yang masuk ke kelas tersebut.
- Intent `tanya_harga` memperoleh Precision sebesar 1.00, tetapi Recall sebesar 0.81.
- Intent `tanya_jam_lokasi` memperoleh F1-Score terendah, yaitu 0.81, sehingga masih menjadi salah satu kelas yang perlu diperhatikan.

### 5.3 Confusion Matrix

Confusion Matrix digunakan untuk melihat perbandingan antara label intent aktual dan label intent hasil prediksi model pada test set. Baris menunjukkan label aktual (*Actual Label*), sedangkan kolom menunjukkan label hasil prediksi (*Predicted Label*).

**Confusion Matrix – Final Test:**

| Actual \ Predicted | booking | darurat | di_luar_konteks | minta_admin | sapaan | tanya_harga | tanya_jam_lokasi | tanya_layanan |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| booking | 16 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| darurat | 0 | 14 | 0 | 0 | 0 | 0 | 0 | 0 |
| di_luar_konteks | 0 | 1 | 12 | 0 | 1 | 0 | 1 | 0 |
| minta_admin | 2 | 0 | 0 | 12 | 0 | 0 | 1 | 0 |
| sapaan | 0 | 0 | 1 | 0 | 13 | 0 | 0 | 1 |
| tanya_harga | 0 | 0 | 0 | 1 | 0 | 13 | 0 | 2 |
| tanya_jam_lokasi | 0 | 0 | 0 | 0 | 1 | 0 | 11 | 2 |
| tanya_layanan | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 15 |

Dari total 120 data test, sebanyak 106 data berhasil diklasifikasikan dengan benar, sedangkan 14 data lainnya mengalami kesalahan klasifikasi.

### 5.4 Error Analysis

Berdasarkan hasil Confusion Matrix, terdapat beberapa pola kesalahan klasifikasi yang dapat menjadi perhatian:

1. **Intent `di_luar_konteks`**
   - Dari 15 data, sebanyak 12 berhasil diklasifikasikan dengan benar.
   - Sebanyak 1 data diprediksi sebagai `darurat`, 1 sebagai `sapaan`, dan 1 sebagai `tanya_jam_lokasi`.
   - Kesalahan ini menunjukkan bahwa beberapa pesan di luar konteks masih memiliki kemiripan dengan karakteristik intent lainnya.

2. **Intent `minta_admin`**
   - Dari 15 data, sebanyak 12 berhasil diklasifikasikan dengan benar.
   - Sebanyak 2 data diprediksi sebagai `booking` dan 1 sebagai `tanya_jam_lokasi`.
   - Hal ini menunjukkan bahwa beberapa pesan yang membutuhkan bantuan admin masih dapat memiliki kemiripan dengan permintaan booking atau pertanyaan informasi klinik.

3. **Intent `tanya_harga`**
   - Dari 16 data, sebanyak 13 berhasil diklasifikasikan dengan benar.
   - Sebanyak 1 data diprediksi sebagai `minta_admin` dan 2 sebagai `tanya_layanan`.
   - Hal ini menunjukkan adanya kemiripan antara pertanyaan mengenai harga dan pertanyaan umum mengenai layanan klinik.

4. **Intent `tanya_jam_lokasi`**
   - Dari 14 data, sebanyak 11 berhasil diklasifikasikan dengan benar.
   - Sebanyak 1 data diprediksi sebagai `sapaan` dan 2 sebagai `tanya_layanan`.
   - Kesalahan tersebut menunjukkan bahwa pertanyaan mengenai jam operasional atau lokasi masih dapat memiliki kemiripan dengan pertanyaan informasi layanan.

Di sisi lain, intent `booking`, `darurat`, dan `tanya_layanan` berhasil diklasifikasikan dengan benar pada seluruh data aktual di test set.

**Kesimpulan Evaluasi**

Model akhir menggunakan kombinasi Word dan Character TF-IDF dengan algoritma Linear SVC. Berdasarkan evaluasi pada 120 data test, model memperoleh Accuracy sebesar 0.8833 dan Macro F1 sebesar 0.8820.

Hasil tersebut menunjukkan bahwa model mampu mengklasifikasikan delapan kategori intent dengan performa yang baik. Meskipun demikian, beberapa kesalahan klasifikasi masih ditemukan, terutama pada intent `tanya_jam_lokasi`, `di_luar_konteks`, dan `minta_admin`. Hasil evaluasi ini dapat menjadi dasar untuk pengembangan dataset dan peningkatan model pada tahap berikutnya.

---

## 6. Model Deployment and Integration

### 6.1 Model Saving and Loading

Model terbaik disimpan menggunakan `joblib.dump()` dalam format Joblib dengan nama file `best_model.joblib`.

Model disimpan dalam bentuk Pipeline yang mencakup dua komponen utama:
- **TF-IDF Vectorizer:** mengubah pesan teks menjadi representasi numerik.
- **Linear SVC:** melakukan klasifikasi berdasarkan representasi teks yang dihasilkan TF-IDF.

Dengan menyimpan kedua komponen dalam satu Pipeline, proses preprocessing teks dan klasifikasi dapat digunakan kembali ketika model dimuat.

### 6.2 Model Integration with Chatbot

Model diintegrasikan dengan chatbot Clover Vet melalui file `intents.py` menggunakan class `SklearnIntentClassifier`.

Pada integrasi ini, model dimuat secara lokal menggunakan Joblib, kemudian digunakan untuk memprediksi pesan yang dikirimkan oleh pengguna. Dengan demikian, proses klasifikasi tidak bergantung pada pemanggilan endpoint FastAPI.

Hasil prediksi yang digunakan dalam proses chatbot mencakup:
- **Intent:** kategori pesan yang diprediksi.
- **Decision Score:** nilai skor prediksi untuk setiap kelas intent.
- **Prediction Information:** informasi tambahan terkait hasil prediksi, termasuk status penerimaan prediksi dan kebutuhan fallback.

Hasil klasifikasi tersebut digunakan sebagai salah satu dasar untuk menentukan alur penanganan pesan pengguna di chatbot.

### 6.3 FastAPI Prediction Endpoint

Selain integrasi secara lokal, repository menyediakan FastAPI sebagai alternatif REST API agar model dapat diakses dan dicoba melalui endpoint `/predict`.

Endpoint ini menerima pesan pengguna dalam format JSON dan mengembalikan hasil klasifikasi intent beserta informasi decision score dan status penerimaan prediksi.

#### Request

**Endpoint:** `/predict`

**Method:** `POST`

**Content-Type:** `application/json`

Contoh request:

```http
POST /predict
Content-Type: application/json
```

```json
{
  "text": "Halo kak, saya ingin melakukan booking"
}
```

#### Response

Contoh response:

```json
{
  "intent": "booking",
  "decision_scores": {
    "booking": 0.6322372149394777,
    "darurat": -1.1273520796063845,
    "di_luar_konteks": -1.5636147774814955,
    "minta_admin": -0.6004382097253982,
    "sapaan": -0.2624631176689422,
    "tanya_harga": -1.3069293867253293,
    "tanya_jam_lokasi": -1.167841130839862,
    "tanya_layanan": -1.3872383392741048
  },
  "top_intent": "booking",
  "top_score": 0.6322372149394777,
  "second_intent": "sapaan",
  "second_score": -0.2624631176689422,
  "score_margin": 0.89470033260842,
  "accepted": true,
  "needs_fallback": false,
  "acceptance_reason": "threshold_passed",
  "processed_text": "halo kak, saya ingin melakukan booking"
}
```

#### Response Parameters

| Parameter | Keterangan |
|---|---|
| `intent` | Intent yang diprediksi oleh model. |
| `decision_scores` | Decision score untuk setiap kelas intent. |
| `top_intent` | Intent dengan decision score tertinggi. |
| `top_score` | Decision score tertinggi. |
| `second_intent` | Intent dengan decision score tertinggi kedua. |
| `second_score` | Decision score tertinggi kedua. |
| `score_margin` | Selisih antara `top_score` dan `second_score`. |
| `accepted` | Menunjukkan apakah hasil prediksi memenuhi threshold. |
| `needs_fallback` | Menunjukkan apakah hasil prediksi perlu diteruskan ke mekanisme fallback. |
| `acceptance_reason` | Alasan hasil prediksi diterima atau ditolak. |
| `processed_text` | Pesan pengguna setelah preprocessing.

### 6.4 Testing and Deployment Environment

Pengujian model dan integrasi dilakukan pada lingkungan lokal sebelum proses deployment ke server.

**Hasil Pengujian:**

| Komponen | Status |
|---|---|
| Penyimpanan model menggunakan Joblib | Berhasil |
| Pemuatan model melalui `SklearnIntentClassifier` | Berhasil |
| Integrasi model dengan chatbot | Berhasil |
| Menjalankan FastAPI menggunakan Uvicorn | Berhasil |
| Pengujian endpoint `/predict` melalui Swagger UI | Berhasil |

**Menjalankan FastAPI**

FastAPI dapat dijalankan dari direktori utama proyek menggunakan perintah:

```bash
uvicorn src.api:app --reload
```

Setelah layanan berjalan, Swagger UI dapat diakses melalui alamat:

```text
http://127.0.0.1:8000/docs
```

Melalui Swagger UI, pengguna dapat mencoba endpoint `POST /predict` untuk mengirim pesan dan melihat hasil klasifikasi intent.

**Deployment Environment**

Saat ini, model telah diintegrasikan dengan chatbot Clover Vet dan chatbot masih dijalankan pada lingkungan lokal.

Untuk tahap selanjutnya, chatbot direncanakan akan di-deploy ke server pribadi milik anggota tim agar dapat dijalankan pada lingkungan server.

---

## 7. Project Structure

Berikut merupakan struktur direktori repository Intent Classification:

```text
intent-classification/
├── data/
│   ├── validation_data.csv
│   └── validation_score_analysis.csv
├── models/
│   └── best_model.joblib
├── src/
│   ├── __init__.py
│   ├── preprocessing.py
│   ├── inference.py
│   ├── api.py
│   └── evaluate.py
├── tests/
│   └── test_api.py
├── requirements.txt
└── README.md
```

### Directory and File Description

| Direktori/File | Deskripsi |
|---|---|
| `data/` | Menyimpan file dataset untuk validasi dan analisis decision score. |
| `validation_data.csv` | Dataset yang digunakan untuk validasi model. |
| `validation_score_analysis.csv` | File analisis decision score hasil prediksi model. |
| `models/` | Menyimpan model hasil pelatihan. |
| `best_model.joblib` | Model terbaik yang telah disimpan menggunakan Joblib. |
| `src/` | Menyimpan source code utama proyek. |
| `__init__.py` | Menandai direktori `src` sebagai Python package. |
| `preprocessing.py` | Menangani preprocessing teks. |
| `inference.py` | Menangani proses prediksi intent menggunakan model. |
| `api.py` | Menyediakan REST API menggunakan FastAPI. |
| `evaluate.py` | Menangani proses evaluasi model. |
| `tests/` | Menyimpan file pengujian aplikasi. |
| `test_api.py` | Pengujian endpoint API. |
| `requirements.txt` | Daftar dependensi Python yang diperlukan. |
| `README.md` | Dokumentasi proyek dan panduan penggunaan.

---

## 8. Installation and Usage

### 8.1 Requirements

Project ini dikembangkan menggunakan:

- Python 3.11.9
- FastAPI
- Uvicorn
- Scikit-learn
- Joblib
- Pandas
- Pytest
- HTTPX

Daftar dependencies lengkap tersedia pada file `requirements.txt`.

### 8.2 Installation

Clone repository dan masuk ke direktori project:

```bash
git clone https://github.com/Clover-Vet-Capstone/clover-vet-genai-engineer.git
cd intent-classification
```

Install seluruh dependencies:

```bash
pip install -r requirements.txt
```

Pastikan file model `best_model.joblib` tersedia di dalam direktori `models/`.

### 8.3 Running the Model with Python

Model dapat digunakan secara langsung melalui Python tanpa menjalankan FastAPI. Model akan dimuat secara otomatis menggunakan Joblib melalui modul `src/inference.py`.

Contoh penggunaan:

```python
from src.inference import predict_intent

result = predict_intent(
    "Halo kak, saya ingin melakukan booking"
)

print(result)
```

Fungsi `predict_intent()` menghasilkan informasi berupa:

- `intent`: hasil klasifikasi intent.
- `decision_scores`: nilai decision score untuk setiap kelas.
- `top_intent`: intent dengan decision score tertinggi.
- `top_score`: decision score tertinggi.
- `second_intent`: intent dengan decision score tertinggi kedua.
- `second_score`: decision score tertinggi kedua.
- `score_margin`: selisih antara dua decision score tertinggi.
- `accepted`: status penerimaan hasil prediksi berdasarkan threshold.
- `needs_fallback`: penanda apakah prediksi memerlukan fallback.
- `acceptance_reason`: alasan penerimaan atau penolakan hasil prediksi.
- `processed_text`: teks setelah preprocessing.

### 8.4 Running the FastAPI

Selain digunakan secara langsung melalui Python, model juga dapat diakses melalui REST API menggunakan FastAPI.

Jalankan perintah berikut dari direktori utama project:

```bash
uvicorn src.api:app --reload
```

Setelah server berjalan, API dapat diakses melalui:

- **API Documentation (Swagger UI):** `http://127.0.0.1:8000/docs`
- **Prediction Endpoint:** `POST http://127.0.0.1:8000/predict`

Endpoint `/predict` menerima request dalam format JSON:

```json
{
  "text": "Halo kak, saya ingin melakukan booking"
}
```

### 8.5 Example Prediction

**Input:**

```json
{
  "text": "Halo kak, saya ingin melakukan booking"
}
```

**Output:**

```json
{
  "intent": "booking",
  "top_intent": "booking",
  "top_score": 0.6322372149394777,
  "second_intent": "sapaan",
  "second_score": -0.2624631176689422,
  "score_margin": 0.89470033260842,
  "accepted": true,
  "needs_fallback": false,
  "acceptance_reason": "threshold_passed",
  "processed_text": "halo kak, saya ingin melakukan booking"
}
```

Selain informasi tersebut, response API juga menyertakan `decision_scores` yang berisi nilai decision score dari seluruh kelas intent.

**Note:** Model menggunakan Linear SVC sehingga hasil prediksi disertai decision score, bukan probabilitas confidence. Keputusan penerimaan prediksi ditentukan menggunakan threshold `TOP_THRESHOLD` dan `MARGIN_THRESHOLD`.

---

## 9. Conclusion

Project Intent Classification dikembangkan untuk mengenali maksud pesan pengguna pada chatbot Clover Vet sehingga chatbot dapat menentukan alur penanganan yang sesuai berdasarkan intent yang terdeteksi.

Berdasarkan proses pengembangan dan evaluasi, model **TF-IDF + Linear SVC** dipilih sebagai model terbaik setelah melalui proses hyperparameter tuning menggunakan GridSearchCV. Model akhir memperoleh hasil evaluasi pada data testing sebagai berikut:

| Metric | Score |
|---|---:|
| Accuracy | 0.82 |
| Macro Precision | 0.83 |
| Macro Recall | 0.83 |
| Macro F1 | 0.82 |

Model telah berhasil diintegrasikan dengan chatbot menggunakan mekanisme pemuatan model secara lokal melalui Joblib. Selain itu, model juga menyediakan FastAPI sebagai alternatif akses prediksi melalui REST API.

Meskipun memperoleh performa yang cukup baik, model masih memiliki keterbatasan dalam mengklasifikasikan beberapa intent, terutama `di_luar_konteks` dan `tanya_layanan`. Hal ini menunjukkan bahwa masih terdapat pesan yang memiliki kemiripan konteks sehingga berpotensi menghasilkan prediksi yang kurang tepat.

Untuk pengembangan selanjutnya, beberapa hal yang dapat dilakukan antara lain:

- Menambah variasi data percakapan nyata dari pengguna Clover Vet.
- Meningkatkan kualitas dan keberagaman dataset untuk setiap kelas intent.
- Melakukan evaluasi dan optimasi model secara berkala untuk meningkatkan performa klasifikasi.
- Mengembangkan threshold dan mekanisme fallback agar penanganan prediksi yang kurang meyakinkan menjadi lebih baik.

Dengan pengembangan tersebut, model diharapkan dapat mengenali intent pengguna secara lebih akurat dan mendukung proses komunikasi antara pelanggan dan Clover Vet melalui chatbot.
