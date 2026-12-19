import { apiFetch } from './apiClient'

const BATAS_PER_HALAMAN = 100

function bentukRekamMedis(record) {
    const pasien = record.pasien

    return {
        id: record.no_rm,
        tanggal: record.tanggal,
        pasienId: String(pasien.id),
        pasien: {
            id: pasien.id,
            nama: pasien.nama_hewan,
            jenis: pasien.jenis_hewan,
            pemilik: pasien.nama_owner,
        },
        booking: record.booking,
        dokter: record.dokter?.nama || 'Belum ditentukan',
        dokterId: record.dokter?.id ?? null,
        diagnosis: record.diagnosa,
        perawatan: record.perawatan,
        tindakan: record.perawatan,
        status: record.status,
        kategori: record.kategori,
        berat: record.berat_kg,
        suhu: record.suhu_c,
        keluhan: record.keluhan,
        pemeriksaan: record.pemeriksaan,
        kontrolBerikutnya: record.kontrol_berikutnya,
        items: record.items || [],
        final: record.final,
    }
}

export async function getRekamMedisList() {
    const records = []
    for (let halaman = 1; ; halaman += 1) {
        const hasil = await apiFetch(`/api/rekam-medis?per_halaman=${BATAS_PER_HALAMAN}&halaman=${halaman}`)
        records.push(...hasil.data)
        if (records.length >= hasil.total || hasil.data.length === 0) break
    }
    return records.map(bentukRekamMedis)
}

export async function getDokterAktif() {
    const hasil = await apiFetch('/api/dokter?aktif=true')
    return hasil.data
}

export async function tambahRekamMedis(data) {
    const hasil = await apiFetch('/api/rekam-medis', {
        method: 'POST',
        body: {
            hewan_id: Number(data.pasienId),
            dokter_id: data.dokterId ? Number(data.dokterId) : null,
            tanggal: data.tanggal,
            diagnosa: data.diagnosis,
            perawatan: data.perawatan,
            keluhan: data.keluhan || null,
            pemeriksaan: data.pemeriksaan || null,
            berat_kg: data.berat === '' ? null : Number(data.berat),
            suhu_c: data.suhu === '' ? null : Number(data.suhu),
            status: data.status,
            kategori: data.kategori,
            kontrol_berikutnya: data.kontrolBerikutnya || null,
            items: data.items.map((item) => ({
                nama: item.nama,
                dosis: item.dosis || '',
                biaya: Number(item.biaya) || 0,
            })),
        },
    })
    return bentukRekamMedis(hasil)
}
