
import { apiFetch } from './apiClient'

export const JALUR_LAYANAN = [
    { value: '', label: 'Tanpa jalur (slot tidak dicek)' },
    { value: 'medis', label: 'Medis' },
    { value: 'grooming', label: 'Grooming' },
]

export const MAKS_NAMA = 50
export const MAKS_KODE = 30
export const POLA_KODE = /^[a-z0-9_]+$/

function nilaiHarga(harga) {
    return harga === '' || harga == null ? null : Number(harga)
}

function nilaiKategori(id) {
    return id === '' || id == null ? null : Number(id)
}

function rapikanLayanan(data) {
    return {
        ...data,
        harga: data.harga == null ? null : Number(data.harga),
        kategori_id: data.kategori_id == null
            ? null
            : Number(data.kategori_id),
    }
}

export async function getKategoriLayanan() {
    return apiFetch('/api/kategori-layanan')
}

export async function getSemuaLayanan({ aktif } = {}) {
    const query = aktif === undefined
        ? ''
        : `?aktif=${String(aktif)}`

    const hasil = await apiFetch(`/api/layanan${query}`)

    return {
        ...hasil,
        data: (hasil.data || []).map(rapikanLayanan),
    }
}

export function getLayananAktif() {
    return getSemuaLayanan({ aktif: true })
}

export async function tambahLayanan(data) {
    const body = {
        kode: data.kode.trim(),
        nama: data.nama.trim(),
        jalur: data.jalur || null,
        harga: nilaiHarga(data.harga),
        aktif: data.aktif ?? true,
        bisa_dibooking: data.bisa_dibooking ?? true,
        kategori_id: nilaiKategori(data.kategori_id),
    }

    return rapikanLayanan(
        await apiFetch('/api/layanan', {
            method: 'POST',
            body,
        })
    )
}

export async function ubahLayanan(id, data) {
    const body = {}

    if (data.nama !== undefined) {
        body.nama = data.nama.trim()
    }

    if (data.jalur !== undefined) {
        body.jalur = data.jalur || null
    }

    if (data.harga !== undefined) {
        body.harga = nilaiHarga(data.harga)
    }

    if (data.aktif !== undefined) {
        body.aktif = data.aktif
    }

    if (data.bisa_dibooking !== undefined) {
        body.bisa_dibooking = data.bisa_dibooking
    }

    if (data.kategori_id !== undefined) {
        body.kategori_id = nilaiKategori(data.kategori_id)
    }

    return rapikanLayanan(
        await apiFetch(`/api/layanan/${id}`, {
            method: 'PATCH',
            body,
        })
    )
}

export function ubahStatusLayanan(id, aktif) {
    return ubahLayanan(id, { aktif })
}

export function hapusLayanan(id) {
    return apiFetch(`/api/layanan/${id}`, {
        method: 'DELETE',
    })
}

export async function getBarangAktif() {
    return apiFetch('/api/barang?aktif=true')
}
