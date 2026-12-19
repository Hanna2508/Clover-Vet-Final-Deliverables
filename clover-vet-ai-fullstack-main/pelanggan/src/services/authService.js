/* const SESSION_KEY = 'clover_vet_mock_session'

const DEMO_ACCOUNTS = [
    { id: 'K1', nama: 'drh. Indra Permana', email: 'superadmin@clovervet.id', password: 'Clover123!', role: 'super_admin', peran: 'dokter' },
    { id: 'K2', nama: 'drh. Syaiful Islam Tzar M. Yahya', email: 'dokter@clovervet.id', password: 'Clover123!', role: 'dokter', peran: 'dokter' },
    { id: 'K5', nama: 'Salsa Admin', email: 'admin@clovervet.id', password: 'Clover123!', role: 'admin', peran: 'admin' },
]

export async function handleLogin(email, password) {
    const account = DEMO_ACCOUNTS.find((item) =>
        item.email === email.trim().toLowerCase() && item.password === password
    )

    if (!account) {
        throw new Error('Email atau password tidak valid.')
    }

    const session = {
        id: account.id,
        nama: account.nama,
        email: account.email,
        role: account.role,
    }
    localStorage.setItem(SESSION_KEY, JSON.stringify(session))
    return session
}

export function clearCustomerSession() {
    localStorage.removeItem(SESSION_KEY)
}

export function getAdminUrl(session) {
    const adminUrl = import.meta.env.VITE_ADMIN_URL || `${window.location.protocol}//${window.location.hostname}:5174`
    const destination = new URL('/', adminUrl)
    destination.searchParams.set('mockUser', session.id)
    return destination.toString()
}
 */

const API_URL = (
    import.meta.env.VITE_API_URL || `${window.location.protocol}//${window.location.hostname}:3000`
).replace(/\/+$/, '')

// Login staf ke backend: POST /api/auth/masuk.
// Mengembalikan { token, peran, nama, jabatan, kedaluwarsa_pada }.
// Token tidak disimpan di sini; langsung diteruskan ke aplikasi admin (lihat getAdminUrl).
export async function handleLogin(namaPengguna, kataSandi) {
    let res
    try {
        res = await fetch(`${API_URL}/api/auth/masuk`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ nama_pengguna: namaPengguna.trim(), kata_sandi: kataSandi }),
        })
    } catch {
        throw new Error('Server tidak dapat dihubungi. Coba lagi sebentar lagi.')
    }

    let data = null
    try {
        data = await res.json()
    } catch {
        // respons tanpa isi
    }

    if (!res.ok) {
        throw new Error(data?.error?.pesan || `Login gagal (HTTP ${res.status}).`)
    }
    if (!data?.token) throw new Error('Respons login dari server tidak dikenali.')
    return data
}

// Token dikirim lewat fragmen URL (#token=...): tidak ikut terkirim ke server mana pun,
// dan aplikasi admin langsung menghapusnya dari address bar setelah dibaca.
export function getAdminUrl(session) {
    const adminUrl = import.meta.env.VITE_ADMIN_URL || `${window.location.protocol}//${window.location.hostname}:5174`
    const destination = new URL('/', adminUrl)
    destination.hash = new URLSearchParams({ token: session.token }).toString()
    return destination.toString()
}