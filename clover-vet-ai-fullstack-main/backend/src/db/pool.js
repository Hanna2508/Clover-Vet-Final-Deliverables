import 'dotenv/config';
import pg from 'pg';

export const pool = new pg.Pool({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
});

// Koneksi yang sedang menganggur bisa putus (database restart, jaringan). Tanpa penangan ini,
// error itu mematikan seluruh server; dengan ini koneksi rusak dibuang dan diganti otomatis.
pool.on('error', (err) => {
  console.error('Koneksi database menganggur bermasalah:', err.message);
});
