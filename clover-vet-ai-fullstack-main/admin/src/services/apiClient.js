import { ambilToken, hapusToken } from './tokenStore'

export const API_URL = (
    import.meta.env.VITE_API_URL || `${window.location.protocol}//${window.location.hostname}:3000`
).replace(/\/+$/, '')

// Dikirim ke window saat backend menolak token (kedaluwarsa / tidak valid)
export const EVENT_SESI_HABIS = 'clover:sesi-habis'

// Bentuk error backend: { error: { kode, pesan, detail } }
export class GalatApi extends Error {
    constructor(status, kode, pesan, detail = {}) {
        super(pesan)
        this.name = 'GalatApi'
        this.status = status
        this.kode = kode
        this.detail = detail
    }
}

export async function apiFetch(path, { method = 'GET', body, signal } = {}) {
    const token = ambilToken()
    let res
    try {
        res = await fetch(`${API_URL}${path}`, {
            method,
            headers: {
                'ngrok-skip-browser-warning': 'true',
                ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
            body: body !== undefined ? JSON.stringify(body) : undefined,
            signal,
        })
    } catch (error) {
        if (error.name === 'AbortError') throw error
        throw new GalatApi(0, 'TIDAK_TERHUBUNG', 'Server tidak dapat dihubungi. Pastikan backend sudah berjalan.')
    }

    let data = null
    try {
        data = await res.json()
    } catch {
        // respons tanpa isi
    }

    if (!res.ok) {
        const galat = data?.error
        if (res.status === 401 && galat?.kode === 'TOKEN_TIDAK_VALID') {
            hapusToken()
            window.dispatchEvent(new Event(EVENT_SESI_HABIS))
        }
        throw new GalatApi(
            res.status,
            galat?.kode || 'GALAT',
            galat?.pesan || `Permintaan gagal (HTTP ${res.status})`,
            galat?.detail,
        )
    }
    return data
}