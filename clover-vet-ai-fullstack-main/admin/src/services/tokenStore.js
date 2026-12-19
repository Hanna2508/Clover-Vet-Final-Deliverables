// Token login dari backend. Disimpan di localStorage supaya sesi bertahan saat tab ditutup
// dan dibuka lagi; masa berlakunya diatur backend (JWT_BERLAKU, bawaan 8 jam).
const KUNCI_TOKEN = 'clover_vet_token'

export function ambilToken() {
    try {
        return localStorage.getItem(KUNCI_TOKEN)
    } catch {
        return null
    }
}

export function simpanToken(token) {
    localStorage.setItem(KUNCI_TOKEN, token)
}

export function hapusToken() {
    try {
        localStorage.removeItem(KUNCI_TOKEN)
    } catch {
        // abaikan: penyimpanan tidak tersedia
    }
}