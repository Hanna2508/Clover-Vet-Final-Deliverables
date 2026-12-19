// Penyimpanan foto dari pelanggan WhatsApp.
// Utama: bucket Cloudflare R2 (kalau kelima R2_* di .env terisi). Kalau R2 tidak dikonfigurasi atau
// unggahan gagal, foto disimpan di folder lokal (MEDIA_DIR) supaya foto pelanggan tidak hilang.
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import path from 'node:path';
import { GalatAplikasi } from '../utils/galat.js';

const MIME = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

// Nama file buatan sendiri (32 hex acak + ekstensi): tidak bisa ditebak dan tidak bisa dipakai untuk keluar folder
const POLA_NAMA = /^[0-9a-f]{32}\.(jpg|png|webp)$/;

const folder = () => path.resolve(process.env.MEDIA_DIR || 'media-lokal');
const batasByte = () => (Number(process.env.MEDIA_MAKS_MB) || 8) * 1024 * 1024;

// Jenis file ditentukan dari isi file, bukan dari tipe yang diklaim pengirim
export function deteksiJenis(buf) {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  return null;
}

// R2 dianggap aktif hanya kalau semua isiannya ada
export function r2Dikonfigurasi() {
  return Boolean(
    process.env.R2_ENDPOINT && process.env.R2_ACCESS_KEY_ID && process.env.R2_SECRET_ACCESS_KEY
    && process.env.R2_BUCKET && process.env.R2_PUBLIC_URL,
  );
}

let klienR2 = null;

// Unggah satu file ke R2. Mengembalikan alamat https publik, mis. "https://pub-xxx.r2.dev/media/9f3a....jpg"
// SDK dimuat saat pertama dipakai, jadi tanpa R2 tidak ada yang dimuat.
export async function unggahKeR2(nama, buf, jenis) {
  const { S3Client, PutObjectCommand } = await import('@aws-sdk/client-s3');
  klienR2 ??= new S3Client({
    region: 'auto',
    endpoint: process.env.R2_ENDPOINT,
    credentials: {
      accessKeyId: process.env.R2_ACCESS_KEY_ID,
      secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
    },
  });
  await klienR2.send(
    new PutObjectCommand({
      Bucket: process.env.R2_BUCKET,
      Key: `media/${nama}`,
      Body: buf,
      ContentType: MIME[jenis],
    }),
    { abortSignal: AbortSignal.timeout(Number(process.env.R2_TIMEOUT_MS) || 8000) },
  );
  return `${process.env.R2_PUBLIC_URL.replace(/\/+$/, '')}/media/${nama}`;
}

// Mengembalikan yang disimpan di pesan.path_media:
//   - R2 berhasil : alamat https lengkap dari R2
//   - R2 mati/tidak dikonfigurasi : path relatif lokal, mis. "media/9f3a....jpg" (disajikan GET /media/:nama)
// `unggah` hanya untuk uji, supaya tidak perlu R2 sungguhan.
export async function simpanMedia(buf, { unggah = unggahKeR2 } = {}) {
  if (!Buffer.isBuffer(buf) || buf.length === 0) {
    throw new GalatAplikasi(422, 'MEDIA_KOSONG', 'Isi media kosong');
  }
  if (buf.length > batasByte()) {
    throw new GalatAplikasi(413, 'MEDIA_TERLALU_BESAR', 'Ukuran media melebihi batas');
  }
  const jenis = deteksiJenis(buf);
  if (!jenis) {
    throw new GalatAplikasi(415, 'MEDIA_BUKAN_GAMBAR', 'Hanya gambar JPEG, PNG, atau WebP yang diterima');
  }

  const nama = `${randomUUID().replace(/-/g, '')}.${jenis}`;

  if (r2Dikonfigurasi()) {
    try {
      return await unggah(nama, buf, jenis);
    } catch (err) {
      // Jangan catat isi file, cukup jenis errornya; lanjut ke penyimpanan lokal
      console.error(`Unggah foto ke R2 gagal, disimpan lokal: ${err.name}`);
    }
  }

  await mkdir(folder(), { recursive: true });
  await writeFile(path.join(folder(), nama), buf);
  return `media/${nama}`;
}

// Mengembalikan { buf, mime }, atau null kalau nama tidak valid atau file tidak ada
export async function bacaMedia(nama) {
  if (typeof nama !== 'string' || !POLA_NAMA.test(nama)) return null;
  try {
    const buf = await readFile(path.join(folder(), nama));
    return { buf, mime: MIME[nama.split('.')[1]] };
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    throw err;
  }
}