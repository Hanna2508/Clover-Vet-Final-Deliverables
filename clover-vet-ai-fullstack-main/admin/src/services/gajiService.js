// Laporan & slip gaji dari BE. Semua hitungan dilakukan di BE.
import { apiFetch } from './apiClient'
import { PERAN } from './karyawanService'

export { PERAN }

export const NAMA_BULAN = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
]

// Periode berjalan berdasarkan tanggal hari ini (lewat tanggal 25 = periode bulan depan)
export function periodeSekarang() {
    const d = new Date()
    let bulan = d.getMonth() + 1
    let tahun = d.getFullYear()
    if (d.getDate() >= 26) {
        bulan += 1
        if (bulan === 13) { bulan = 1; tahun += 1 }
    }
    return { bulan, tahun }
}

// BE memakai format 'YYYY-MM'
function teksBulan(bulan, tahun) {
    return `${tahun}-${String(bulan).padStart(2, '0')}`
}

// Samakan bentuk data BE dengan yang dipakai halaman:
// karyawan_id -> id, dan peran (array) -> peran utama + peran_tambahan
function bentukKaryawan(k) {
    // BE masih menyebut Finance / Digital Marketing sebagai 'khusus'
    const daftar = (k.peran || []).map((p) =>
        p === 'khusus' && k.jabatan === 'finance_marketing' ? 'finance' : p
    )
    const [peran = 'khusus', ...peranTambahan] = daftar
    return { ...k, id: k.karyawan_id, peran, peran_tambahan: peranTambahan }
}

// Pesan validasi dari BE lebih jelas daripada pesan umumnya
async function kirim(path, method, body) {
    try {
        return await apiFetch(path, { method, body })
    } catch (err) {
        const rinci = err.detail?.fields?.map((f) => `${f.field}: ${f.pesan}`).join(', ')
        if (rinci) throw new Error(rinci, { cause: err })
        throw err
    }
}

export async function getLaporanGaji(bulan, tahun) {
    const data = await apiFetch(`/api/gaji?bulan=${teksBulan(bulan, tahun)}`)
    return { ...data, karyawan: data.karyawan.map(bentukKaryawan) }
}

export function simpanPenyesuaian(karyawanId, bulan, tahun, data) {
    return kirim('/api/gaji/penyesuaian', 'PUT', {
        karyawan_id: Number(karyawanId),
        bulan: teksBulan(bulan, tahun),
        jam_lembur: Number(data.jam_lembur || 0),
        jumlah_reservasi: Number(data.jumlah_reservasi || 0),
        jumlah_rating: Number(data.jumlah_rating || 0),
        bonus: Number(data.bonus || 0),
        potongan: Number(data.potongan || 0),
        catatan: (data.catatan || '').trim(),
    })
}

export function simpanPengaturanPeriode(bulan, tahun, data) {
    return kirim('/api/gaji/pengaturan', 'PUT', {
        bulan: teksBulan(bulan, tahun),
        laba_bersih: Number(data.laba_bersih || 0),
        dana_pengembangan: Number(data.dana_pengembangan || 0),
    })
}

export function finalisasiPeriode(bulan, tahun) {
    return kirim('/api/gaji/finalisasi', 'POST', { bulan: teksBulan(bulan, tahun) })
}

// Slip milik akun yang sedang login. null = belum ada slip.
export async function getSlipGaji(bulan, tahun) {
    try {
        const data = await apiFetch(`/api/gaji/saya?bulan=${teksBulan(bulan, tahun)}`)
        // BE tidak mengirim "pengaturan" untuk slip sendiri, hanya status final
        return { ...bentukKaryawan(data), pengaturan: { final: data.final } }
    } catch (err) {
        if (err.status === 404) return null
        throw err
    }
}