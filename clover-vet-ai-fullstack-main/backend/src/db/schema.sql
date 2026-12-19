-- ============================================================
-- schema.sql: membuat database Clover Vet dari nol.
-- Urutan tabel mengikuti ketergantungan foreign key.
-- ============================================================

-- ---------- Pasien ----------
CREATE TABLE pemilik (
  id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nama_owner  VARCHAR(100) NOT NULL,
  no_hp       VARCHAR(15)  NOT NULL CHECK (no_hp ~ '^08[0-9]{9,11}$'),
  email       VARCHAR(100) CHECK (email IS NULL OR email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  alamat      TEXT,
  dibuat_pada TIMESTAMPTZ  NOT NULL DEFAULT now(),
  UNIQUE (no_hp, nama_owner)
);

-- Nomor pasien: PSN-001, PSN-002, ... (lewat 999 tidak dipotong)
CREATE SEQUENCE urutan_patient_no START 1;
CREATE FUNCTION buat_patient_no() RETURNS text LANGUAGE sql AS $$
  SELECT 'PSN-' || CASE WHEN n < 1000 THEN lpad(n::text, 3, '0') ELSE n::text END
    FROM (SELECT nextval('urutan_patient_no') AS n) AS s
$$;

CREATE TABLE hewan (
  id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  pemilik_id    BIGINT NOT NULL REFERENCES pemilik(id),
  patient_no    VARCHAR(20) NOT NULL UNIQUE DEFAULT buat_patient_no(),
  nama_hewan    VARCHAR(50) NOT NULL,
  jenis_hewan   VARCHAR(50) NOT NULL,
  ras_hewan     VARCHAR(50),
  jenis_kelamin VARCHAR(10) CHECK (jenis_kelamin IN ('Jantan','Betina')),
  warna_bulu    VARCHAR(50),
  steril        BOOLEAN NOT NULL DEFAULT FALSE,
  tanggal_lahir DATE,
  berat_kg      NUMERIC(5,2) CHECK (berat_kg > 0),
  vaksin        BOOLEAN NOT NULL DEFAULT FALSE,
  alergi        VARCHAR(300),
  dibuat_pada   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (pemilik_id, nama_hewan, jenis_hewan)
);

-- ---------- Layanan dan kategori ----------
-- sistem = TRUE: kategori yang dipakai skema gaji (config/skemaGaji.js), tidak bisa dihapus
CREATE TABLE kategori_layanan (
  id          SMALLINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kode        VARCHAR(30) NOT NULL UNIQUE CHECK (kode ~ '^[a-z0-9_]+$'),
  nama        VARCHAR(50) NOT NULL UNIQUE,
  sistem      BOOLEAN     NOT NULL DEFAULT FALSE,
  dibuat_pada TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE layanan (
  id          SMALLINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kode        VARCHAR(30) NOT NULL UNIQUE,
  nama        VARCHAR(50) NOT NULL UNIQUE,
  jalur       VARCHAR(10) CHECK (jalur IN ('medis','grooming')),  -- kosong = kapasitas slot tidak dicek
  aktif       BOOLEAN NOT NULL DEFAULT TRUE,
  bisa_dibooking BOOLEAN NOT NULL DEFAULT TRUE,                  -- FALSE = tidak muncul di booking; tetap bisa dipakai tagihan dan gaji
  harga       BIGINT CHECK (harga >= 0),                          -- kosong = belum bisa masuk tagihan
  kategori_id SMALLINT REFERENCES kategori_layanan(id)            -- dasar perhitungan gaji
);
CREATE INDEX idx_layanan_kategori ON layanan (kategori_id);

-- ---------- Daftar harga layanan (info untuk chatbot dan dashboard) ----------
CREATE TABLE harga_layanan (
  id               INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  service_id       VARCHAR(10) UNIQUE CHECK (service_id ~ '^SVC-[0-9]{3}$'),
  kategori         VARCHAR(50)  NOT NULL CHECK (kategori ~ '^[a-z0-9_]+$'),
  nama             VARCHAR(200) NOT NULL,
  spesies          TEXT[]       NOT NULL
                   CHECK (cardinality(spesies) > 0
                          AND spesies <@ ARRAY['kucing','anjing','lainnya']),
  harga            BIGINT CHECK (harga >= 0),
  harga_normal     BIGINT CHECK (harga_normal >= 0),
  satuan           VARCHAR(50),
  keterangan_promo TEXT,
  catatan          TEXT,
  status           VARCHAR(20)  NOT NULL DEFAULT 'aktif'
                   CHECK (status IN ('aktif','perlu_konfirmasi')),
  show_price       BOOLEAN      NOT NULL DEFAULT TRUE,
  aktif            BOOLEAN      NOT NULL DEFAULT TRUE,
  -- Kategori gaji (grooming, cukur, rawat_inap, operasi); diisi seed dari config/kategoriGajiDS.js
  kategori_id      SMALLINT REFERENCES kategori_layanan(id),
  harga_manual     BOOLEAN      NOT NULL DEFAULT FALSE,  -- TRUE = harga diubah dari dashboard; seed tidak menimpanya
  dibuat_pada      TIMESTAMPTZ  NOT NULL DEFAULT now(),
  diperbarui_pada  TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CONSTRAINT harga_layanan_unik UNIQUE (kategori, nama, spesies)
);
CREATE INDEX idx_harga_layanan_kategori ON harga_layanan (kategori);

-- ---------- Dokter, karyawan, pengguna ----------
CREATE TABLE dokter (
  id    SMALLINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nama  VARCHAR(100) NOT NULL,
  aktif BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE karyawan (
  id             SMALLINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nama           VARCHAR(100) NOT NULL,
  jabatan        VARCHAR(20)  NOT NULL
                 CHECK (jabatan IN ('dokter','paramedis','groomer','frontliner',
                                    'paramedis_groomer','finance_marketing','lainnya')),
  dokter_id      SMALLINT UNIQUE REFERENCES dokter(id),
  gaji_pokok     BIGINT       NOT NULL DEFAULT 0 CHECK (gaji_pokok >= 0),
  aktif          BOOLEAN      NOT NULL DEFAULT TRUE,
  tanggal_masuk  DATE         NOT NULL DEFAULT ((now() AT TIME ZONE 'Asia/Jakarta')::date),
  tanggal_keluar DATE,
  dibuat_pada    TIMESTAMPTZ  NOT NULL DEFAULT now(),
  email          VARCHAR(100) CHECK (email IS NULL OR email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  no_hp          VARCHAR(15),
  peran_tambahan TEXT[]       NOT NULL DEFAULT '{}',
  uang_mesh      BIGINT       NOT NULL DEFAULT 0 CHECK (uang_mesh >= 0),
  lembur_per_jam BIGINT       NOT NULL DEFAULT 0 CHECK (lembur_per_jam >= 0),
  fee            JSONB        NOT NULL DEFAULT '{}',
  CONSTRAINT karyawan_tanggal_check
    CHECK (tanggal_keluar IS NULL OR tanggal_keluar >= tanggal_masuk)
);

CREATE TABLE pengguna (
  id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nama_pengguna   VARCHAR(50) NOT NULL UNIQUE,
  kata_sandi_hash TEXT NOT NULL,
  peran           VARCHAR(20) NOT NULL
                  CHECK (peran IN ('superadmin','dokter','admin', 'paramedis_groomer')),
  karyawan_id     SMALLINT REFERENCES karyawan(id),  -- dipakai untuk menghitung fee reservasi
  aktif           BOOLEAN NOT NULL DEFAULT TRUE,
  versi_token     INTEGER NOT NULL DEFAULT 0,      -- naik saat kata sandi diubah; token lama ditolak
  dibuat_pada     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX karyawan_email_unik ON karyawan (lower(email));

-- ---------- Booking ----------
CREATE SEQUENCE urutan_booking_id START 1;

CREATE TABLE booking (
  booking_id         VARCHAR(20) PRIMARY KEY
                     DEFAULT ('CVB-' || lpad(nextval('urutan_booking_id')::text, 4, '0')),
  idempotency_key    VARCHAR(64) UNIQUE,
  pemilik_id         BIGINT   NOT NULL REFERENCES pemilik(id),
  hewan_id           BIGINT   NOT NULL REFERENCES hewan(id),
  layanan_id         SMALLINT NOT NULL REFERENCES layanan(id),
  dokter_id          SMALLINT REFERENCES dokter(id),
  tanggal_kedatangan DATE NOT NULL,
  jam_kedatangan     TIME NOT NULL,
  umur               VARCHAR(20) CHECK (umur ~ '^[0-9]+ (bulan|tahun)$'),
  umur_bulan         INTEGER CHECK (umur_bulan > 0),
  notes              VARCHAR(500),
  status_booking     VARCHAR(12) NOT NULL DEFAULT 'menunggu'
                     CHECK (status_booking IN ('menunggu','dikonfirmasi','selesai','dibatalkan')),
  saluran            VARCHAR(20) NOT NULL
                     CHECK (saluran IN ('chatbot_whatsapp','admin_whatsapp')),
  dibuat_oleh        BIGINT REFERENCES pengguna(id),
  dibuat_pada        TIMESTAMPTZ NOT NULL DEFAULT now(),
  diperbarui_pada    TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((umur IS NULL) = (umur_bulan IS NULL))
);

CREATE INDEX idx_booking_waktu   ON booking (tanggal_kedatangan, jam_kedatangan);
CREATE INDEX idx_booking_pemilik ON booking (pemilik_id);
CREATE UNIQUE INDEX uq_booking_hewan_waktu
  ON booking (hewan_id, tanggal_kedatangan, jam_kedatangan)
  WHERE status_booking <> 'dibatalkan';

-- ---------- Barang, tagihan, pembayaran ----------
CREATE TABLE barang (
  id          INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nama        VARCHAR(100) NOT NULL,
  jenis       VARCHAR(10)  NOT NULL CHECK (jenis IN ('obat','alat','makanan')),
  harga       BIGINT       NOT NULL CHECK (harga >= 0),
  aktif       BOOLEAN      NOT NULL DEFAULT TRUE,
  dibuat_pada TIMESTAMPTZ  NOT NULL DEFAULT now(),
  UNIQUE (nama, jenis)
);

-- Penghitung nomor tagihan per hari (INV-YYYYMMDD-001), diisi oleh service saat tagihan dibuat
CREATE TABLE nomor_tagihan_harian (
  tanggal  DATE    PRIMARY KEY,
  terakhir INTEGER NOT NULL CHECK (terakhir > 0)
);

CREATE TABLE tagihan (
  no_tagihan      VARCHAR(20) PRIMARY KEY,
  booking_id      VARCHAR(20) REFERENCES booking(booking_id),
  pemilik_id      BIGINT      NOT NULL REFERENCES pemilik(id),
  hewan_id        BIGINT      NOT NULL REFERENCES hewan(id),
  dokter_id       SMALLINT    REFERENCES dokter(id),
  total           BIGINT      NOT NULL DEFAULT 0 CHECK (total >= 0),
  status_tagihan  VARCHAR(20) NOT NULL DEFAULT 'menunggu_pembayaran'
                  CHECK (status_tagihan IN ('menunggu_pembayaran','deposit','lunas_bersyarat','dibayar')),
  tanggal_tagihan DATE        NOT NULL DEFAULT ((now() AT TIME ZONE 'Asia/Jakarta')::date),
  dibayar_pada    TIMESTAMPTZ,
  dibuat_oleh     BIGINT      REFERENCES pengguna(id),
  dibuat_pada     TIMESTAMPTZ NOT NULL DEFAULT now(),
  diperbarui_pada TIMESTAMPTZ NOT NULL DEFAULT now(),
  revisi_ke       SMALLINT    NOT NULL DEFAULT 0 CHECK (revisi_ke >= 0)  -- 0 = invoice asli
);

CREATE INDEX idx_tagihan_booking ON tagihan (booking_id);
CREATE INDEX idx_tagihan_dokter  ON tagihan (dokter_id);

-- Riwayat revisi: invoice tidak diedit di tempat. Tiap perubahan isi (revisi atau atur diskon) mencatat
-- kondisi SEBELUM revisi. Nomor invoice tetap, revisi_ke di tabel tagihan naik satu.
CREATE TABLE tagihan_revisi (
  id             BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  no_tagihan     VARCHAR(20)  NOT NULL REFERENCES tagihan(no_tagihan) ON DELETE CASCADE,
  revisi_ke      SMALLINT     NOT NULL CHECK (revisi_ke >= 1),
  alasan         VARCHAR(200),
  dokter_sebelum SMALLINT     REFERENCES dokter(id),
  total_sebelum  BIGINT       NOT NULL,
  total_sesudah  BIGINT       NOT NULL,
  item_sebelum   JSONB        NOT NULL,
  direvisi_oleh  BIGINT       REFERENCES pengguna(id),
  direvisi_pada  TIMESTAMPTZ  NOT NULL DEFAULT now(),
  UNIQUE (no_tagihan, revisi_ke)
);
CREATE INDEX idx_tagihan_status  ON tagihan (status_tagihan);
CREATE INDEX idx_tagihan_tanggal ON tagihan (tanggal_tagihan);

CREATE TABLE tagihan_item (
  id           BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  no_tagihan   VARCHAR(20) NOT NULL REFERENCES tagihan(no_tagihan) ON DELETE CASCADE,
  tipe         VARCHAR(10) NOT NULL CHECK (tipe IN ('layanan','obat','alat','makanan')),
  layanan_id   SMALLINT REFERENCES layanan(id),
  harga_layanan_id INTEGER REFERENCES harga_layanan(id),   -- layanan dari katalog DS (cara baru)
  barang_id    INTEGER  REFERENCES barang(id),
  karyawan_id  SMALLINT REFERENCES karyawan(id),
  nama_item    VARCHAR(100) NOT NULL,
  jumlah       INTEGER NOT NULL DEFAULT 1 CHECK (jumlah > 0),
  harga_satuan BIGINT  NOT NULL CHECK (harga_satuan >= 0),   -- harga saat tagihan dibuat (boleh beda dari katalog)
  diskon_tipe  VARCHAR(2) NOT NULL DEFAULT 'Rp' CHECK (diskon_tipe IN ('%','Rp')),
  diskon_nilai NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (diskon_nilai >= 0),  -- angka yang diinput: persen atau rupiah
  diskon       BIGINT  NOT NULL DEFAULT 0 CHECK (diskon >= 0),            -- potongan dalam rupiah (hasil hitung)
  kategori     VARCHAR(50) NOT NULL,                                       -- salinan kategori saat tagihan dibuat
  gelombang    SMALLINT NOT NULL DEFAULT 1 CHECK (gelombang >= 1),         -- item yang ditambah setelah ada pembayaran masuk gelombang berikutnya
  subtotal     BIGINT GENERATED ALWAYS AS (jumlah * harga_satuan) STORED,
  CONSTRAINT tagihan_item_persen_check CHECK (diskon_tipe <> '%' OR diskon_nilai <= 100),
  CHECK (
    (tipe = 'layanan' AND barang_id IS NULL
       AND ((layanan_id IS NOT NULL)::int + (harga_layanan_id IS NOT NULL)::int) = 1)
    OR
    (tipe IN ('obat','alat','makanan') AND barang_id IS NOT NULL
       AND layanan_id IS NULL AND harga_layanan_id IS NULL)
  )
);

CREATE INDEX idx_tagihan_item_karyawan ON tagihan_item (karyawan_id);
CREATE INDEX idx_tagihan_item_tagihan  ON tagihan_item (no_tagihan);

CREATE TABLE pembayaran (
  id           BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  no_tagihan   VARCHAR(20) NOT NULL REFERENCES tagihan(no_tagihan) ON DELETE CASCADE,
  jumlah       BIGINT      NOT NULL CHECK (jumlah > 0),
  keterangan   VARCHAR(30) NOT NULL
               CHECK (keterangan IN ('dp','pelunasan','lunas','lunas_bersyarat','penyelesaian_lunas_bersyarat')),
  metode       VARCHAR(30)
               CHECK (metode IS NULL OR metode IN ('cash','qris','transfer','debit_mandiri','debit_lain','kartu_kredit')),
  pajak        BIGINT      NOT NULL DEFAULT 0 CHECK (pajak >= 0),
  catatan      VARCHAR(120),
  dicatat_oleh BIGINT      REFERENCES pengguna(id),
  dibayar_pada TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT pembayaran_catatan_syarat_check
    CHECK (keterangan <> 'lunas_bersyarat' OR length(btrim(COALESCE(catatan, ''))) > 0)
);
CREATE INDEX idx_pembayaran_tagihan ON pembayaran (no_tagihan);

-- ---------- Rekam medis ----------
CREATE SEQUENCE urutan_rekam_medis START 1;

CREATE TABLE rekam_medis (
  no_rm           VARCHAR(20) PRIMARY KEY
                  DEFAULT ('RM-' || lpad(nextval('urutan_rekam_medis')::text, 4, '0')),
  hewan_id        BIGINT      NOT NULL REFERENCES hewan(id),
  booking_id      VARCHAR(20) REFERENCES booking(booking_id),
  dokter_id       SMALLINT    REFERENCES dokter(id),
  no_tagihan      VARCHAR(20) REFERENCES tagihan(no_tagihan),   -- kolom "Invoice" di dashboard
  tanggal         TIMESTAMPTZ NOT NULL DEFAULT now(),
  diagnosa        TEXT        NOT NULL CHECK (char_length(diagnosa) BETWEEN 1 AND 2000),
  perawatan       TEXT        NOT NULL CHECK (char_length(perawatan) BETWEEN 1 AND 2000),
  keluhan         TEXT        CHECK (char_length(keluhan) <= 2000),
  pemeriksaan     TEXT        CHECK (char_length(pemeriksaan) <= 2000),
  berat_kg        NUMERIC(5,2) CHECK (berat_kg > 0),
  suhu_c          NUMERIC(4,1) CHECK (suhu_c BETWEEN 30 AND 45),
  status          VARCHAR(20) NOT NULL DEFAULT 'Selesai'
                  CHECK (status IN ('Selesai','Kontrol Ulang','Rawat Inap')),
  kategori        VARCHAR(30) CHECK (kategori IN ('Pemeriksaan Umum','Vaksinasi','Tindakan / Bedah')),
  kontrol_berikutnya DATE,
  -- Tindakan & resep dari form: [{ nama, dosis, biaya }]. biaya = estimasi, bukan tagihan
  items           JSONB       NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(items) = 'array'),
  CONSTRAINT rekam_medis_kontrol_check CHECK (kontrol_berikutnya >= (tanggal AT TIME ZONE 'Asia/Jakarta')::date),
  final           BOOLEAN     NOT NULL DEFAULT FALSE,           -- kunci: final tidak bisa diubah
  difinalkan_pada TIMESTAMPTZ,
  difinalkan_oleh BIGINT      REFERENCES pengguna(id),
  dibuat_oleh     BIGINT      REFERENCES pengguna(id),
  dibuat_pada     TIMESTAMPTZ NOT NULL DEFAULT now(),
  diperbarui_pada TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_rekam_medis_hewan   ON rekam_medis (hewan_id);
CREATE INDEX idx_rekam_medis_tanggal ON rekam_medis (tanggal DESC);

-- ---------- Gaji ----------
-- Jam lembur per karyawan per hari
CREATE TABLE lembur (
  id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  karyawan_id SMALLINT     NOT NULL REFERENCES karyawan(id),
  tanggal     DATE         NOT NULL,
  jam         NUMERIC(4,1) NOT NULL CHECK (jam > 0 AND jam <= 24),
  dibuat_oleh BIGINT       REFERENCES pengguna(id),
  dibuat_pada TIMESTAMPTZ  NOT NULL DEFAULT now(),
  UNIQUE (karyawan_id, tanggal)
);
CREATE INDEX idx_lembur_tanggal ON lembur (tanggal);

-- Jumlah rating Google Maps per karyawan per bulan (periode = tanggal 1 bulan itu)
CREATE TABLE rating_gmaps (
  karyawan_id SMALLINT NOT NULL REFERENCES karyawan(id),
  periode     DATE     NOT NULL CHECK (EXTRACT(DAY FROM periode) = 1),
  jumlah      INTEGER  NOT NULL DEFAULT 0 CHECK (jumlah >= 0),
  PRIMARY KEY (karyawan_id, periode)
);

CREATE TABLE gaji_penyesuaian (
  karyawan_id      SMALLINT NOT NULL REFERENCES karyawan(id),
  periode          DATE     NOT NULL CHECK (EXTRACT(DAY FROM periode) = 1),
  jam_lembur       NUMERIC(6,1) CHECK (jam_lembur >= 0),   -- NULL = dari tabel lembur
  jumlah_reservasi INTEGER  CHECK (jumlah_reservasi >= 0),
  jumlah_rating    INTEGER  CHECK (jumlah_rating >= 0),     -- NULL = dari tabel rating_gmaps
  bonus            BIGINT   NOT NULL DEFAULT 0 CHECK (bonus >= 0),
  potongan         BIGINT   NOT NULL DEFAULT 0 CHECK (potongan >= 0),
  catatan          VARCHAR(200) NOT NULL DEFAULT '',
  PRIMARY KEY (karyawan_id, periode)
);

CREATE TABLE gaji_periode (
  periode           DATE   PRIMARY KEY CHECK (EXTRACT(DAY FROM periode) = 1),
  laba_bersih       BIGINT NOT NULL DEFAULT 0 CHECK (laba_bersih >= 0),
  dana_pengembangan BIGINT NOT NULL DEFAULT 0 CHECK (dana_pengembangan >= 0)
);

-- Snapshot gaji dan pendapatan per bulan setelah difinalisasi
CREATE TABLE finalisasi_gaji (
  periode         DATE PRIMARY KEY CHECK (EXTRACT(DAY FROM periode) = 1),
  difinalkan_oleh BIGINT REFERENCES pengguna(id),
  difinalkan_pada TIMESTAMPTZ NOT NULL DEFAULT now(),
  pendapatan      NUMERIC(14,0) NOT NULL DEFAULT 0,
  data            JSONB NOT NULL
);

-- ---------- Chat dan chatbot ----------
-- room_id ditentukan AE (nomor WhatsApp / remoteJid)
CREATE TABLE percakapan (
  room_id             VARCHAR(100) PRIMARY KEY,
  nama_kontak         VARCHAR(100),
  saluran             VARCHAR(20) NOT NULL DEFAULT 'whatsapp'
                      CHECK (saluran IN ('whatsapp','web')),
  chatbot_aktif       BOOLEAN NOT NULL DEFAULT TRUE,
  state_chatbot       JSONB,
  alasan_handover     VARCHAR(40),
  darurat             BOOLEAN NOT NULL DEFAULT FALSE,
  draft_booking       JSONB,
  pesan_terakhir_pada TIMESTAMPTZ NOT NULL DEFAULT now(),
  dibuat_pada         TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- intent*: hasil klasifikasi AE-1 untuk pesan pelanggan. NULL kalau pesan bukan dari
-- pelanggan atau AE-1 sedang tidak tersedia.
-- pengguna_id: staf yang mengirim pesan (untuk pengirim 'admin').
CREATE TABLE pesan (
  id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  room_id         VARCHAR(100) NOT NULL REFERENCES percakapan(room_id) ON DELETE CASCADE,
  pengirim        VARCHAR(10) NOT NULL CHECK (pengirim IN ('pelanggan','chatbot','admin')),
  pengguna_id     BIGINT REFERENCES pengguna(id),
  jenis           VARCHAR(10) NOT NULL DEFAULT 'teks' CHECK (jenis IN ('teks','gambar')),
  isi             TEXT CHECK (char_length(isi) <= 4000),
  path_media      VARCHAR(300),
  analisis_gambar TEXT CHECK (char_length(analisis_gambar) <= 4000),
  intent          VARCHAR(30),
  intent_skor     NUMERIC(6,3),
  intent_diterima BOOLEAN,
  dibuat_pada     TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (isi IS NOT NULL OR path_media IS NOT NULL)
);

CREATE INDEX idx_pesan_room ON pesan (room_id, id DESC);
CREATE INDEX idx_percakapan_terakhir ON percakapan (pesan_terakhir_pada DESC);

-- Progres booking yang disimpan per room.
-- data berisi isian yang sudah terkumpul (nama_owner, nama_hewan, ...);
-- daftar field yang belum lengkap tidak disimpan, tapi dihitung dari data.
CREATE TABLE sesi_percakapan (
  id                BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  room_id           VARCHAR(100) NOT NULL REFERENCES percakapan(room_id) ON DELETE CASCADE,
  status            VARCHAR(12)  NOT NULL DEFAULT 'aktif'
                    CHECK (status IN ('aktif','selesai','dibatalkan','kedaluwarsa')),
  tahap             VARCHAR(30)  NOT NULL DEFAULT 'mengumpulkan_data',
  tahap_sebelumnya  VARCHAR(30),
  field_ditanya     VARCHAR(30),
  data              JSONB        NOT NULL DEFAULT '{}'
                    CHECK (jsonb_typeof(data) = 'object'),
  booking_id        VARCHAR(20)  REFERENCES booking(booking_id),
  dibuat_pada       TIMESTAMPTZ  NOT NULL DEFAULT now(),
  diperbarui_pada   TIMESTAMPTZ  NOT NULL DEFAULT now(),
  kedaluwarsa_pada  TIMESTAMPTZ  NOT NULL DEFAULT (now() + interval '24 hours')
);

-- Satu room hanya boleh punya satu sesi aktif; sesi lama yang sudah selesai,
-- dibatalkan, atau kedaluwarsa tetap disimpan sebagai riwayat
CREATE UNIQUE INDEX uq_sesi_aktif_per_room
  ON sesi_percakapan (room_id) WHERE status = 'aktif';
CREATE INDEX idx_sesi_kedaluwarsa
  ON sesi_percakapan (kedaluwarsa_pada) WHERE status = 'aktif';


-- ---------- Log aktivitas ----------
-- Siapa melakukan apa dan kapan (login dan aksi ubah data). Isi data tidak disimpan.
CREATE TABLE aktivitas (
  id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  pengguna_id BIGINT NOT NULL REFERENCES pengguna(id),
  aksi        VARCHAR(100) NOT NULL,  -- mis. 'masuk', 'tagihan.buat', 'booking.ubah_status'
  objek       VARCHAR(100),           -- mis. nomor booking atau tagihan yang diubah
  waktu       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX aktivitas_waktu_idx ON aktivitas (waktu DESC);
CREATE INDEX aktivitas_pengguna_idx ON aktivitas (pengguna_id, waktu DESC);

-- ============================================================
-- DATA AWAL
-- ============================================================

-- Kategori sistem: dipakai perhitungan gaji (config/skemaGaji.js), tidak bisa dihapus
INSERT INTO kategori_layanan (kode, nama, sistem) VALUES
  ('grooming',   'Grooming',   TRUE),
  ('cukur',      'Cukur',      TRUE),
  ('rawat_inap', 'Rawat Inap', TRUE),
  ('operasi',    'Operasi',    TRUE),
  ('antar_jemput', 'Antar Jemput', TRUE);

-- Layanan (placeholder). Harga diisi belakangan lewat PATCH /api/layanan/:id;
-- selama harga kosong, layanan belum bisa dimasukkan ke tagihan.
INSERT INTO layanan (kode, nama, jalur, aktif, kategori_id)
SELECT v.kode, v.nama, v.jalur, v.aktif, k.id
  FROM (VALUES
    ('pemeriksaan_pengobatan', 'Pemeriksaan & Pengobatan', 'medis',    TRUE,  NULL),
    ('vaksinasi',              'Vaksinasi',                'medis',    TRUE,  NULL),
    ('sterilisasi',            'Sterilisasi',              'medis',    TRUE,  NULL),
    ('operasi',                'Operasi Mayor & Minor',    'medis',    TRUE,  'operasi'),
    ('grooming',               'Grooming/Cukur',           'grooming', TRUE,  'grooming'),
    ('rawat_inap',             'Rawat Inap',               NULL,       TRUE,  'rawat_inap'),
    ('pet_hotel',              'Pet Hotel',                NULL,       TRUE,  NULL),
    ('house_call',             'House Call',               NULL,       TRUE,  NULL),
    ('antar_jemput',           'Antar Jemput',             NULL,       TRUE,  NULL),
    ('cek_laboratorium',       'Cek Laboratorium',         NULL,       FALSE, NULL),
    ('dental_scaling',         'Dental Scaling',           NULL,       FALSE, NULL),
    ('cukur',                  'Cukur',                    'grooming', FALSE, 'cukur')
  ) AS v(kode, nama, jalur, aktif, kategori_kode)
  LEFT JOIN kategori_layanan k ON k.kode = v.kategori_kode;

UPDATE layanan SET bisa_dibooking = FALSE WHERE kode = 'cukur';
