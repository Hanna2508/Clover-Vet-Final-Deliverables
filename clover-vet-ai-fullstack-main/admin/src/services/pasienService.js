import { apiFetch } from './apiClient'

const BATAS_PER_HALAMAN = 100

function bentukPasien(pasien) {
    const pemilik = pasien.pemilik || {}
    const riwayatMedis = pasien.rekam_medis
    const riwayatBooking = pasien.riwayat_booking || []

    return {
        id: Number(pasien.id),
        patient_no: pasien.patient_no,
        name: pasien.nama_hewan,
        species: pasien.jenis_hewan,
        breed: pasien.ras_hewan,
        sex: pasien.jenis_kelamin,
        birth_date: pasien.tanggal_lahir,
        weight: pasien.berat_kg,
        owner_name: pemilik.nama_owner,
        owner_phone: pemilik.no_hp,
        owner_email: pemilik.email,
        owner_address: pemilik.alamat,
        vaccinated: pasien.vaksin,
        sterilized: pasien.steril,
        color: pasien.warna_bulu,
        allergy: pasien.alergi,
        registered_at: pasien.tanggal_daftar,
        jumlah_booking: pasien.jumlah_booking ?? riwayatBooking.length,
        medical_history_available: Array.isArray(riwayatMedis),
        medical_history: Array.isArray(riwayatMedis) ? riwayatMedis.map((record) => ({
            date: record.tanggal,
            diagnosis: record.diagnosa,
            complaint: record.keluhan,
            doctor: record.dokter?.nama,
        })) : [],
        activity_history: riwayatBooking.map((booking) => ({
            date: booking.tanggal_kedatangan,
            type: 'Booking',
            description: `${booking.booking_id} · ${booking.layanan_nama}`,
            status: booking.status_booking,
        })),
    }
}

export async function getPasienList() {
    const pasien = []
    for (let halaman = 1; ; halaman += 1) {
        const hasil = await apiFetch(`/api/pasien?per_halaman=${BATAS_PER_HALAMAN}&halaman=${halaman}`)
        pasien.push(...hasil.data)
        if (pasien.length >= hasil.total || hasil.data.length === 0) break
    }
    return pasien.map(bentukPasien)
}

export async function getPasienDetail(id) {
    return bentukPasien(await apiFetch(`/api/pasien/${encodeURIComponent(id)}`))
}

export async function tambahPasien(data) {
    const hasil = await apiFetch('/api/pasien', {
        method: 'POST',
        body: {
            nama_owner: data.owner_name,
            no_hp: data.owner_phone,
            email: data.owner_email || null,
            alamat: data.owner_address || null,
            nama_hewan: data.name,
            jenis_hewan: data.species,
            ras_hewan: data.breed || null,
            jenis_kelamin: data.sex || null,
            warna_bulu: data.color || null,
            steril: Boolean(data.sterilized),
            tanggal_lahir: data.birth_date || null,
            berat_kg: data.weight === '' ? null : data.weight,
            alergi: data.allergy || null,
        },
    })
    return bentukPasien(hasil)
}
