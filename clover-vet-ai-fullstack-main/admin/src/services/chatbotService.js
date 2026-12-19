import { apiFetch, API_URL } from './apiClient'

export const PENGIRIM = {
    pelanggan: 'Pelanggan',
    ai: 'AI',
    admin: 'Admin',
    dokter: 'Dokter',
    sistem: 'Sistem',
}

export function labelPengirim(pesan) {
    const peran = PENGIRIM[pesan.pengirim] || pesan.pengirim
    return pesan.pengirim_nama ? `${peran} · ${pesan.pengirim_nama}` : peran
}

export function labelPengirimSingkat(pesan) {
    return pesan.pengirim_nama || PENGIRIM[pesan.pengirim] || pesan.pengirim
}

export const ALASAN_HANDOVER = {
    darurat: 'Darurat',
    minta_admin: 'Minta bicara dengan admin',
    tidak_dipahami: 'AI tidak memahami pesan',
    ubah_booking_lama: 'Ingin ubah booking lama',
    duplikat_booking: 'Booking ganda',
    data_ditolak_backend: 'Data booking ditolak sistem',
    backend_tidak_tersedia: 'Sistem booking tidak tersedia',
    layanan_ditolak_backend: 'Layanan tidak bisa dibooking',
    diambil_admin: 'Diambil alih admin',
}

export function labelAlasan(reason) {
    if (!reason) return '-'
    if (ALASAN_HANDOVER[reason]) return ALASAN_HANDOVER[reason]
    if (reason.startsWith('keperluan_')) return 'Keperluan perlu dibantu admin'
    return reason
}

export const SAMARKAN_NO_HP = false

export function tampilNoHp(noHP) {
    if (!SAMARKAN_NO_HP || !noHP) return noHP
    return noHP.slice(0, 4) + '****' + noHP.slice(-3)
}

// ---------- Penanda "sudah dibaca" (disimpan di browser ini saja) ----------
// Backend belum punya status baca, jadi: percakapan dianggap belum dibaca kalau pesan terakhirnya
// dari pelanggan dan lebih baru daripada saat percakapan itu terakhir dibuka di browser ini.
const KUNCI_DIBACA = 'clover:chat-dibaca'

function bacaDibaca() {
    try {
        return JSON.parse(localStorage.getItem(KUNCI_DIBACA)) || {}
    } catch {
        return {}
    }
}

function tandaiDibaca(roomId, waktu) {
    if (!waktu) return
    try {
        localStorage.setItem(KUNCI_DIBACA, JSON.stringify({ ...bacaDibaca(), [roomId]: waktu }))
    } catch {
        // penyimpanan penuh atau dimatikan: tidak apa-apa, hanya penanda belum dibaca yang hilang
    }
}

// ---------- Bentuk data backend -> bentuk yang dipakai halaman ----------
function petaPengirim(peran) {
    if (peran === 'ai' || peran === 'pelanggan' || peran === 'dokter' || peran === 'sistem') return peran
    return 'admin' // admin dan superadmin sama-sama tampil sebagai Admin
}

// Foto pelanggan disajikan backend di /media/... (di luar /api), jadi perlu alamat server penuh
function alamatGambar(url) {
    if (!url) return null
    return url.startsWith('/') ? `${API_URL}${url}` : url
}

// Tampil seperti sebelumnya (08xxx), bukan 62xxx. Alamat @lid bukan nomor HP, jadi dibiarkan apa adanya.
function noHpDariRoom(roomId) {
    const nomor = String(roomId).split('@')[0].split(':')[0]
    return String(roomId).endsWith('@s.whatsapp.net') && nomor.startsWith('62') ? `0${nomor.slice(2)}` : nomor
}

function bentukPesan(m) {
    const pengirim = petaPengirim(m.dikirim_oleh?.peran)
    return {
        id: m.id,
        pengirim,
        pengirim_nama: pengirim === 'admin' || pengirim === 'dokter' ? m.dikirim_oleh?.nama ?? null : null,
        teks: m.isi || '',
        jenis: m.jenis,
        url_gambar: alamatGambar(m.url_media),
        waktu: m.dibuat_pada,
    }
}

function alasanHandover(r, handover) {
    if (!handover) return null
    if (r.darurat) return 'darurat'
    return r.alasan_handover ?? 'diambil_admin'
}

function bentukRingkas(r, dibaca) {
    const handover = !r.chatbot_aktif
    const terakhir = r.pesan_terakhir
    const pengirimTerakhir = terakhir ? (terakhir.pengirim === 'chatbot' ? 'ai' : terakhir.pengirim) : 'sistem'
    const belumDibaca = pengirimTerakhir === 'pelanggan'
        && Date.parse(r.pesan_terakhir_pada) > Date.parse(dibaca[r.room_id] ?? 0)

    return {
        id: r.room_id,
        channel: r.saluran,
        nama: r.nama_kontak,
        no_hp: noHpDariRoom(r.room_id),
        handover,
        reason: alasanHandover(r, handover),
        ditangani_oleh: null,
        belum_dibaca: belumDibaca ? 1 : 0,
        pesan_terakhir: {
            pengirim: pengirimTerakhir,
            teks: terakhir?.isi || (terakhir?.jenis === 'gambar' ? 'Foto dari pelanggan' : ''),
            waktu: r.pesan_terakhir_pada,
        },
    }
}

function urutkan(list) {
    const skor = (p) => (p.reason === 'darurat' && p.handover ? 2 : p.handover ? 1 : 0)
    return [...list].sort((a, b) =>
        skor(b) - skor(a) || b.pesan_terakhir.waktu.localeCompare(a.pesan_terakhir.waktu)
    )
}

// ---------- Dashboard: GET /api/chat, GET /api/chat/:room_id/pesan, dst. ----------
export async function getPercakapanList() {
    const data = await apiFetch('/api/chat?per_halaman=100')
    const dibaca = bacaDibaca()
    return urutkan(data.data.map((r) => bentukRingkas(r, dibaca)))
}

export async function getPercakapan(id) {
    const data = await apiFetch(`/api/chat/${encodeURIComponent(id)}/pesan?batas=100`)
    const pesan = data.pesan.map(bentukPesan)
    const handover = !data.chatbot_aktif
    const terakhirStaf = [...pesan].reverse().find((m) => m.pengirim_nama)

    tandaiDibaca(id, data.pesan.at(-1)?.dibuat_pada)

    return {
        id: data.room_id,
        channel: data.saluran,
        nama: data.nama_kontak,
        no_hp: noHpDariRoom(data.room_id),
        handover,
        reason: alasanHandover(data, handover),
        ditangani_oleh: handover ? terakhirStaf?.pengirim_nama ?? null : null,
        belum_dibaca: 0,
        pesan,
    }
}

export async function kirimBalasanAdmin(id, teks) {
    await apiFetch(`/api/chat/${encodeURIComponent(id)}/pesan`, { method: 'POST', body: { isi: teks } })
    return getPercakapan(id)
}

// handover=true: AI dimatikan, admin mengambil alih. handover=false: AI dinyalakan lagi.
export async function ubahPenanganan(id, handover) {
    await apiFetch(`/api/chat/${encodeURIComponent(id)}/chatbot`, { method: 'PATCH', body: { aktif: !handover } })
    return getPercakapan(id)
}