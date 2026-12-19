import { apiFetch } from './apiClient'


export const PERAN = {
    dokter: 'Dokter Hewan',
    paramedis: 'Paramedis',
    groomer: 'Groomer',
    admin: 'Admin / Frontliner',
    finance: 'Finance / Digital Marketing',
    khusus: 'Karyawan Khusus',
    manajemen: 'Manajemen',
    investor: 'Investor',
}

// Peran akun login yang dikenali dashboard (lihat PERAN_BACKEND di authService.js)
export const HAK_AKSES = {
    super_admin: 'Super Admin',
    dokter: 'Dokter',
    admin: 'Admin',
}

export const MENU_PER_AKSES = {
    super_admin: ['*'],
    dokter: ['/dashboard', '/pasien', '/booking', '/rekam-medis', '/tagihan', '/chatbot', '/layanan', '/karyawan', '/slip-gaji'],
    admin: ['/dashboard', '/pasien', '/booking', '/tagihan', '/chatbot', '/layanan', '/slip-gaji'],
    paramedis_groomer: ['/dashboard', '/slip-gaji'],
}

export const FIELD_FEE = {
    dokter: [
        { key: 'tindakan_persen', label: 'Fee Tindakan', satuan: '%', info: 'Dari omzet tindakan pasien yang ditangani' },
        { key: 'operasi_persen', label: 'Fee Operasi', satuan: '%', info: 'Dari omzet operasi pasien yang ditangani' },
    ],
    paramedis: [
        { key: 'ranap_persen', label: 'Fee Rawat Inap', satuan: '%', info: 'Dari total omzet rawat inap, dibagi rata ke semua paramedis' },
    ],
    groomer: [
        { key: 'grooming', label: 'Fee Grooming', satuan: 'Rp/ekor' },
        { key: 'cukur', label: 'Fee Cukur', satuan: 'Rp/ekor', info: 'Contoh: lion cut' },
    ],
    admin: [
        { key: 'reservasi', label: 'Fee Reservasi', satuan: 'Rp/reservasi' },
        { key: 'rating', label: 'Fee Rating Google Maps', satuan: 'Rp/rating', info: 'Wajib ada bukti foto rating' },
    ],
    khusus: [
        { key: 'khusus_nominal', label: 'Fee', satuan: 'Rp/bulan', info: 'Nominal sesuai kesepakatan' },
    ],
    manajemen: [
        { key: 'manajemen_persen', label: 'Fee Manajemen', satuan: '%', info: 'Dari total laba bersih' },
    ],
    investor: [
        { key: 'investasi_persen', label: 'Porsi Investasi', satuan: '%', info: 'Dividen = laba bersih - fee manajemen - dana pengembangan, dikali porsi ini' },
    ],
}

export const FEE_BAWAAN = {
    tindakan_persen: 5,
    operasi_persen: 10,
    ranap_persen: 5,
    grooming: 5000,
    cukur: 7500,
    reservasi: 5000,
    rating: 5000,
    khusus_nominal: 0,
    manajemen_persen: 5,
    investasi_persen: 0,
}

export const TARIF_LEMBUR_PARAMEDIS = 13000
export const PEMBAGI_JAM_LEMBUR = 30 * 12

export function semuaPeran(karyawan) {
    return [...new Set([
        karyawan.peran,
        ...(karyawan.peran_tambahan || []),
    ].filter(Boolean))]
}

export function punyaPeran(karyawan, peran) {
    return semuaPeran(karyawan).includes(peran)
}

export function karyawanKhusus(karyawan) {
    return punyaPeran(karyawan, 'khusus')
}

export function hanyaGapok(karyawan) {
    return semuaPeran(karyawan).every((p) => p === 'finance')
}

export function hitungLembur(karyawan, jam) {
    const j = Number(jam || 0)
    const khusus = Number(karyawan.lembur_per_jam || 0)
    const gapok = Number(karyawan.gaji_pokok || 0)

    if (khusus > 0) {
        return {
            jumlah: Math.round(j * khusus),
            rumus: `${j} jam × Rp ${khusus.toLocaleString('id-ID')}`,
        }
    }

    if (punyaPeran(karyawan, 'paramedis')) {
        return {
            jumlah: Math.round(j * TARIF_LEMBUR_PARAMEDIS),
            rumus: `${j} jam × Rp ${TARIF_LEMBUR_PARAMEDIS.toLocaleString('id-ID')}`,
        }
    }

    if (['dokter', 'groomer', 'admin'].some((p) => punyaPeran(karyawan, p))) {
        return {
            jumlah: Math.round(gapok * j / PEMBAGI_JAM_LEMBUR),
            rumus: `${j} jam × gaji pokok ÷ ${PEMBAGI_JAM_LEMBUR}`,
        }
    }

    return {
        jumlah: 0,
        rumus: `${j} jam, tarif lembur belum diisi`,
    }
}

export function aksesBawaan(peran) {
    if (peran === 'dokter') return 'dokter'
    if (peran === 'admin' || peran === 'finance' || peran === 'khusus') return 'admin'
    return '' // paramedis & groomer: tanpa akun login
}

const JABATAN_FE_KE_BE = {
    dokter: 'dokter',
    paramedis: 'paramedis',
    groomer: 'groomer',
    admin: 'frontliner',
    finance: 'finance_marketing',
    khusus: 'lainnya',
    manajemen: 'lainnya',
    investor: 'lainnya',
}

const PERAN_BE_VALID = [
    'dokter',
    'paramedis',
    'groomer',
    'admin',
    'khusus',
    'manajemen',
    'investor',
]

function rapikanFee(fee = {}) {
    const hasil = {}

    Object.keys(FEE_BAWAAN).forEach((key) => {
        hasil[key] = Number(fee[key] ?? FEE_BAWAAN[key]) || 0
    })

    return hasil
}

function dariBackend(k) {
    let peran = 'khusus'
    let tambahan = [...(k.peran_tambahan || [])]

    switch (k.jabatan) {
        case 'dokter':
            peran = 'dokter'
            break
        case 'paramedis':
            peran = 'paramedis'
            break
        case 'groomer':
            peran = 'groomer'
            break
        case 'paramedis_groomer':
            peran = 'paramedis'
            if (!tambahan.includes('groomer')) tambahan.push('groomer')
            break
        case 'frontliner':
            peran = 'admin'
            break
        case 'finance_marketing':
            peran = 'finance'
            break
        case 'lainnya': {
            const utama = ['khusus', 'manajemen', 'investor']
                .find((p) => tambahan.includes(p))

            peran = utama || 'khusus'
            tambahan = tambahan.filter((p) => p !== peran)
            break
        }
        default:
            peran = 'khusus'
    }

    return {
        ...k,
        id: k.id,
        peran,
        peran_tambahan: tambahan,
        hak_akses: k.hak_akses === 'superadmin' ? 'super_admin' : k.hak_akses || '',
        email: k.email || '',
        no_hp: k.no_hp || '',
        tanggal_masuk: k.tanggal_masuk || '',
        tanggal_keluar: k.tanggal_keluar || null,
        aktif: Boolean(k.aktif),
        gaji_pokok: Number(k.gaji_pokok || 0),
        uang_mesh: Number(k.uang_mesh || 0),
        lembur_per_jam: Number(k.lembur_per_jam || 0),
        fee: rapikanFee(k.fee),
    }
}

function keBackend(data, modeEdit = false) {
    const peran = data.peran || 'dokter'
    const jabatan = JABATAN_FE_KE_BE[peran]

    let peranTambahan = (data.peran_tambahan || [])
        .filter((p) => PERAN_BE_VALID.includes(p) && p !== peran)

        if (['khusus', 'manajemen', 'investor'].includes(peran)) {
        peranTambahan = [
            peran,
            ...peranTambahan.filter((p) => p !== peran),
        ]
    }

    const body = {
        nama: data.nama.trim(),
        jabatan,
        peran_tambahan: [...new Set(peranTambahan)],
        email: data.email?.trim().toLowerCase() || null,
        no_hp: data.no_hp?.trim() || null,
        gaji_pokok: Number(data.gaji_pokok || 0),
        uang_mesh: Number(data.uang_mesh || 0),
        lembur_per_jam: Number(data.lembur_per_jam || 0),
        fee: rapikanFee(data.fee),
    }

    if (!modeEdit) {
        body.tanggal_masuk = data.tanggal_masuk || null
    } else {
        body.aktif = data.aktif
        body.tanggal_masuk = data.tanggal_masuk
        body.tanggal_keluar = data.tanggal_keluar || null
    }

    return body
}

export async function getSemuaKaryawan() {
    const hasil = await apiFetch('/api/karyawan/lengkap')
    return (hasil.data || []).map(dariBackend)
}

export async function getGroomerAktif() {
    const daftar = await getSemuaKaryawan()

    return daftar
        .filter((k) => k.aktif && punyaPeran(k, 'groomer'))
        .map((k) => ({ id: k.id, nama: k.nama }))
}

export async function getDokterAktif() {
    const hasil = await apiFetch('/api/dokter?aktif=true')
    return hasil.data || []
}

export async function cariKaryawan(id) {
    return dariBackend(await apiFetch(`/api/karyawan/${id}`))
}

export async function getKaryawanPeriode(bulan, tahun) {
    const periode = `${tahun}-${String(bulan).padStart(2, '0')}`
    return apiFetch(`/api/karyawan/ringkasan?bulan=${periode}`)
}

export async function tambahKaryawan(data) {
    const hasil = await apiFetch('/api/karyawan', {
        method: 'POST',
        body: keBackend(data),
    })

    return dariBackend(hasil)
}

export async function ubahKaryawan(id, data) {
    const hasil = await apiFetch(`/api/karyawan/${id}`, {
        method: 'PATCH',
        body: keBackend(data, true),
    })

    return dariBackend(hasil)
}

export async function nonaktifkanKaryawan(id, tanggalKeluar) {
    const hasil = await apiFetch(`/api/karyawan/${id}`, {
        method: 'PATCH',
        body: {
            aktif: false,
            tanggal_keluar: tanggalKeluar,
        },
    })

    return dariBackend(hasil)
}

export async function aktifkanKaryawan(id) {
    const hasil = await apiFetch(`/api/karyawan/${id}`, {
        method: 'PATCH',
        body: {
            aktif: true,
            tanggal_keluar: null,
        },
    })

    return dariBackend(hasil)
}

// ---------- Akun login (hanya Super Admin) ----------
const PERAN_AKUN = { super_admin: 'superadmin', dokter: 'dokter', admin: 'admin' }

export async function getAkunList() {
    const hasil = await apiFetch('/api/pengguna')
    return hasil.data || []
}

// Membuat akun baru, atau memperbarui akun yang sudah ada (peran, aktif, kata sandi)
export async function simpanAkun(karyawanId, akun, { hakAkses, namaPengguna, kataSandi }) {
    const peran = PERAN_AKUN[hakAkses]

    if (!akun) {
        if (!peran) return null
        return apiFetch('/api/pengguna', {
            method: 'POST',
            body: {
                nama_pengguna: namaPengguna.trim(),
                kata_sandi: kataSandi,
                peran,
                karyawan_id: karyawanId,
            },
        })
    }

    // "Tanpa akun login" pada akun yang sudah ada = akun dinonaktifkan
    const body = peran ? { peran, aktif: true } : { aktif: false }
    if (peran !== akun.peran || !akun.aktif !== !peran) {
        await apiFetch(`/api/pengguna/${akun.id}`, { method: 'PATCH', body })
    }
    if (peran && kataSandi) {
        await apiFetch(`/api/pengguna/${akun.id}/kata-sandi`, {
            method: 'PUT',
            body: { kata_sandi: kataSandi },
        })
    }
    return akun
}