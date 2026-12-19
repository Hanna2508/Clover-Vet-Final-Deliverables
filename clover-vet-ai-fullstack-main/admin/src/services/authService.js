/* import { getAdminSession } from './mockAuth'

export function getPenggunaAktif() {
    const session = getAdminSession()
    if (!session) throw new Error('Tidak ada sesi staf yang aktif.')
    return {
        id: session.id,
        nama: session.nama,
        peran: session.peran,
        hak_akses: session.role,
    }
} */

import { apiFetch } from './apiClient'
import { ambilToken, simpanToken, hapusToken } from './tokenStore'

// Peran backend -> peran di FE. Peran yang tidak dikenal ditolak (tidak diberi akses apa pun).
const PERAN_BACKEND = {
    superadmin: 'super_admin',
    dokter: 'dokter',
    admin: 'admin',
}

let penggunaAktif = null

// Login dilakukan di aplikasi pelanggan, lalu token dikirim lewat fragmen URL (#token=...).
// Fragmen tidak dikirim ke server mana pun, dan langsung dihapus dari address bar di sini.
function ambilTokenDariUrl() {
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''))
    const token = hash.get('token')
    if (hash.has('token')) {
        window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`)
    }
    return token
}

function bentukPengguna(profil) {
    const hakAkses = PERAN_BACKEND[profil.peran]
    if (!hakAkses) return null
    return {
        id: profil.karyawan_id ? `K${profil.karyawan_id}` : `U${profil.id}`,
        nama: profil.nama,
        peran: profil.peran === 'dokter' || profil.jabatan === 'dokter' ? 'dokter' : 'admin',
        hak_akses: hakAkses,
        role: hakAkses,
    }
}

// Mengembalikan pengguna kalau ada token yang valid, atau null kalau belum login.
// Melempar GalatApi kalau backend tidak bisa dihubungi (token dibiarkan, bisa dicoba lagi).
export async function pulihkanSesi() {
    const tokenBaru = ambilTokenDariUrl()
    if (tokenBaru) simpanToken(tokenBaru)
    if (!ambilToken()) return null

    try {
        const profil = await apiFetch('/api/auth/saya')
        const pengguna = bentukPengguna(profil)
        if (!pengguna) {
            hapusToken()
            return null
        }
        penggunaAktif = pengguna
        return pengguna
    } catch (error) {
        if (error.status === 401 || error.status === 403) {
            hapusToken()
            return null
        }
        throw error
    }
}

export function keluar() {
    hapusToken()
    penggunaAktif = null
}

// Dipakai halaman yang masih memakai data contoh; hanya valid setelah login berhasil.
export function getPenggunaAktif() {
    if (!penggunaAktif) throw new Error('Tidak ada sesi staf yang aktif.')
    return {
        id: penggunaAktif.id,
        nama: penggunaAktif.nama,
        peran: penggunaAktif.peran,
        hak_akses: penggunaAktif.hak_akses,
    }
}