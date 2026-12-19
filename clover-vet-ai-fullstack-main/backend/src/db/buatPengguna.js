import 'dotenv/config';
import readline from 'node:readline/promises';
import bcrypt from 'bcryptjs';
import { pool } from './pool.js';
import { PERAN_PENGGUNA } from '../validasi/inputPengguna.js';

const [namaPengguna, peran, karyawanIdTeks] = process.argv.slice(2);
const karyawanId = karyawanIdTeks === undefined ? null : Number(karyawanIdTeks);
if (
  !namaPengguna
  || !PERAN_PENGGUNA.includes(peran) || (karyawanId !== null && (!Number.isInteger(karyawanId) || karyawanId < 1))
) {
  console.error(`Pemakaian: npm run buat-pengguna -- <nama_pengguna> <${PERAN_PENGGUNA.join('|')}> [karyawan_id]`);
  process.exit(1);
}

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const kataSandi = await rl.question('Kata sandi (minimal 8 karakter): ');
rl.close();
if (kataSandi.length < 8) {
  console.error('Kata sandi terlalu pendek');
  process.exit(1);
}

const hash = await bcrypt.hash(kataSandi, 10);
try {
  // karyawan_id dikosongkan (null) kalau tidak diberikan; kalau pengguna sudah ada dan
  // karyawan_id tidak diberikan, tautan lamanya dipertahankan
  await pool.query(
    `INSERT INTO pengguna (nama_pengguna, kata_sandi_hash, peran, karyawan_id) VALUES ($1, $2, $3, $4)
     ON CONFLICT (nama_pengguna)
     DO UPDATE SET kata_sandi_hash = EXCLUDED.kata_sandi_hash, peran = EXCLUDED.peran, aktif = TRUE,
                   karyawan_id = COALESCE(EXCLUDED.karyawan_id, pengguna.karyawan_id)`,
    [namaPengguna, hash, peran, karyawanId],
  );
  console.log(`Pengguna "${namaPengguna}" (${peran}${karyawanId ? `, karyawan ${karyawanId}` : ''}) tersimpan`);
} catch (err) {
  console.error(err.code === '23503' ? `Karyawan dengan id ${karyawanId} tidak ada` : `Gagal: ${err.message}`);
  process.exitCode = 1;
}
await pool.end();
