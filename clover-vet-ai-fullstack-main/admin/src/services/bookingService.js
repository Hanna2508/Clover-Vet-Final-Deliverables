import { apiFetch } from './apiClient'

// Status di backend -> status yang dipakai halaman Booking (tampilan tidak berubah)
const KE_TAMPILAN = {
    menunggu: 'menunggu_konfirmasi',
    dikonfirmasi: 'terjadwal',
    selesai: 'selesai',
    dibatalkan: 'dibatalkan',
}
const KE_BACKEND = Object.fromEntries(Object.entries(KE_TAMPILAN).map(([backend, tampilan]) => [tampilan, backend]))

const HARI_KE_BELAKANG = 30
const BATAS_HALAMAN = 10

function tanggalLokal(offset = 0) {
    const date = new Date()
    date.setDate(date.getDate() + offset)
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

// Pesan galat untuk ditampilkan: pesan umum + alasan pertama dari backend (mis. "Slot sudah terisi")
export function pesanGalat(error) {
    const alasan = error?.detail?.fields?.[0]?.pesan
    return alasan ? `${error.message}: ${alasan}` : error?.message || 'Terjadi kesalahan'
}

function bentukBooking(b) {
    const peran = b.sumber?.peran === 'superadmin' ? 'admin' : b.sumber?.peran || 'ai'
    return {
        id: b.booking_id,
        date: b.tanggal_kedatangan,
        time: b.jam_kedatangan,
        patient: {
            id: null,
            name: b.nama_hewan,
            species: b.jenis_hewan,
            owner_name: b.nama_owner,
            owner_phone: b.no_hp,
        },
        service: b.keperluan.nama,
        serviceKode: b.keperluan.kode,
        assignee: b.dokter?.nama ?? 'Belum ditentukan',
        dokterId: b.dokter?.id ?? null,
        notes: b.notes ?? '',
        status: KE_TAMPILAN[b.status_booking] ?? b.status_booking,
        source: { role: peran, name: peran === 'ai' ? 'Clover AI' : b.sumber?.nama ?? 'Admin' },
        createdAt: b.dibuat_pada,
    }
}

// Daftar booking mulai 30 hari lalu sampai seterusnya (semua halaman). Termasuk booking dari chatbot.
export async function getBookingList() {
    const dari = tanggalLokal(-HARI_KE_BELAKANG)
    const hasil = []
    for (let halaman = 1; halaman <= BATAS_HALAMAN; halaman += 1) {
        const data = await apiFetch(`/api/booking?tanggal_dari=${dari}&urut=jadwal_asc&per_halaman=100&halaman=${halaman}`)
        hasil.push(...data.data)
        if (hasil.length >= data.total || data.data.length === 0) break
    }
    return hasil.map(bentukBooking)
}

// Layanan yang bisa dibooking dan daftar dokter, dari backend
export async function getKatalogBooking() {
    const [layanan, dokter] = await Promise.all([
        apiFetch('/api/layanan?aktif=true'),
        apiFetch('/api/dokter?aktif=true'),
    ])
    return {
        layanan: layanan.data
            .filter((item) => item.bisa_dibooking)
            .map((item) => ({ kode: item.kode, nama: item.nama, jalur: item.jalur })),
        petugas: dokter.data.map((item) => ({ id: item.id, nama: item.nama, peran: 'dokter' })),
    }
}

// Pasien terdaftar (hewan + pemilik) untuk pilihan di form Buat Booking
export async function getPasienBooking() {
    const hasil = []
    for (let halaman = 1; halaman <= BATAS_HALAMAN; halaman += 1) {
        const data = await apiFetch(`/api/pasien?per_halaman=100&halaman=${halaman}`)
        hasil.push(...data.data)
        if (hasil.length >= data.total || data.data.length === 0) break
    }
    return hasil.map((p) => ({
        id: String(p.id),
        name: p.nama_hewan,
        species: p.jenis_hewan,
        owner_name: p.pemilik.nama_owner,
        owner_phone: p.pemilik.no_hp,
        ras: p.ras_hewan,
        jenis_kelamin: p.jenis_kelamin,
        warna_bulu: p.warna_bulu,
    }))
}

export async function buatBookingAdmin({ patient, layananKode, dokterId, date, time, notes }) {
    const data = await apiFetch('/api/booking', {
        method: 'POST',
        body: {
            nama_owner: patient.owner_name,
            no_hp: patient.owner_phone,
            nama_hewan: patient.name,
            jenis_hewan: patient.species,
            ...(patient.ras ? { ras_hewan: patient.ras } : {}),
            ...(patient.jenis_kelamin ? { jenis_kelamin: patient.jenis_kelamin } : {}),
            ...(patient.warna_bulu ? { warna_bulu: patient.warna_bulu } : {}),
            keperluan: layananKode,
            tanggal_kedatangan: date,
            jam_kedatangan: time,
            ...(notes ? { notes } : {}),
            saluran: 'admin_whatsapp',
            ...(dokterId ? { dokter_id: dokterId } : {}),
        },
    })
    return bentukBooking(data)
}

export async function ubahStatusBooking(id, status) {
    const data = await apiFetch(`/api/booking/${encodeURIComponent(id)}/status`, {
        method: 'PATCH',
        body: { status_booking: KE_BACKEND[status] },
    })
    return bentukBooking(data)
}

// dokterId: angka, null (hapus dokter), atau undefined (dokter tidak diubah)
export async function ubahJadwalBooking(id, { layananKode, date, time, dokterId }) {
    const data = await apiFetch(`/api/booking/${encodeURIComponent(id)}/jadwal`, {
        method: 'PATCH',
        body: {
            keperluan: layananKode,
            tanggal_kedatangan: date,
            jam_kedatangan: time,
            ...(dokterId !== undefined ? { dokter_id: dokterId } : {}),
        },
    })
    return bentukBooking(data)
}
