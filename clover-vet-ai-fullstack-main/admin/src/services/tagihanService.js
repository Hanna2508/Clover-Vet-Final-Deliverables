import { apiFetch } from './apiClient'

export const STATUS = {
    menunggu_pembayaran: 'Belum Dibayar',
    deposit: 'Deposit',
    lunas_bersyarat: 'Lunas Bersyarat',
    dibayar: 'Lunas',
}

export const METODE_BAYAR = {
    cash: 'Cash',
    qris: 'QRIS',
    transfer: 'Transfer',
    debit_mandiri: 'Debit Mandiri',
    debit_lain: 'Debit Bank Lain',
    kartu_kredit: 'Kartu Kredit',
}

export const PAJAK_METODE = { debit_mandiri: 0.15, debit_lain: 1 }

export const KETERANGAN_BAYAR = {
    dp: 'DP',
    pelunasan: 'Pelunasan',
    lunas: 'Lunas',
    lunas_bersyarat: 'Lunas Bersyarat',
    penyelesaian_lunas_bersyarat: 'Penyelesaian Lunas Bersyarat',
}

export const JENIS_HEWAN = ['Kucing', 'Anjing', 'Kelinci', 'Hamster']

export function hitungKotor(item) {
    return Number(item.harga || 0) * Number(item.qty || 0)
}

export function hitungPotongan(item) {
    const kotor = hitungKotor(item)
    const potongan = item.diskonTipe === '%'
        ? kotor * Number(item.diskon || 0) / 100
        : Number(item.diskon || 0)

    return Math.min(kotor, Math.max(0, Math.round(potongan)))
}

export function hitungSubtotal(item) {
    return hitungKotor(item) - hitungPotongan(item)
}

export function hitungTotal(items) {
    return items.reduce((sum, item) => sum + hitungSubtotal(item), 0)
}

export function hitungTotalDiskon(items) {
    return items.reduce((sum, item) => sum + hitungPotongan(item), 0)
}

export function hitungPajak(jumlah, metode) {
    return Math.round(Number(jumlah || 0) * (PAJAK_METODE[metode] || 0) / 100)
}

export function statusDariPembayaran(total, jumlahDibayar, adaBersyarat = false) {
    if (total <= 0 || jumlahDibayar >= total) return 'dibayar'
    if (adaBersyarat) return 'lunas_bersyarat'
    if (jumlahDibayar <= 0) return 'menunggu_pembayaran'
    return 'deposit'
}

export function tebakKeterangan(tagihan, nominal, bersyarat) {
    if (tagihan.status === 'lunas_bersyarat') {
        return 'penyelesaian_lunas_bersyarat'
    }

    const sisa = tagihan.sisa ?? tagihan.total

    if (nominal >= sisa) {
        return (tagihan.riwayat_bayar || []).length === 0
            ? 'lunas'
            : 'pelunasan'
    }

    return bersyarat ? 'lunas_bersyarat' : 'dp'
}

export function sudahFinal(tagihan) {
    return tagihan?.final === true || tagihan?.status === 'dibayar'
}

const KATEGORI_BARANG = {
    obat: 'Obat',
    alat: 'Alat Hewan',
    makanan: 'Pakan',
}

const KATEGORI_GAJI = {
    grooming: 'Grooming',
    cukur: 'Cukur',
    rawat_inap: 'Rawat Inap',
    operasi: 'Operasi',
}

const enc = (value) => encodeURIComponent(String(value))

function normalisasiPasien(p = {}) {
    const pemilik = p.pemilik || {}

    return {
        ...p,
        id: Number(p.id),
        patient_no: p.patient_no || '',
        name: p.nama_hewan || p.name || '',
        species: p.jenis_hewan || p.species || '',
        breed: p.ras_hewan || p.breed || '',
        sex: p.jenis_kelamin || p.sex || '',
        color: p.warna_bulu || p.color || '',
        birth_date: p.tanggal_lahir || p.birth_date || '',
        weight: p.berat_kg ?? p.weight ?? null,
        owner_name: pemilik.nama_owner || p.nama_owner || p.owner_name || '',
        owner_phone: pemilik.no_hp || p.no_hp || p.owner_phone || '',
        owner_email: pemilik.email || p.email || p.owner_email || '',
        owner_address: pemilik.alamat || p.alamat || p.owner_address || '',
        sterilized: p.steril ?? p.sterilized ?? false,
        vaccinated: p.vaksin ?? p.vaccinated ?? false,
        allergy: p.alergi || p.allergy || '',
        registered_at: p.tanggal_daftar || p.registered_at || '',
    }
}

function normalisasiTagihan(data = {}) {
    const dokter = data.dokter || null
    const pembayaran = data.pembayaran || []

    const items = (data.items || []).map((item, index) => {
        const layananId = item.harga_layanan_id ?? item.layanan_id
        const barangId = item.barang_id

        return {
            ...item,
            layananId: item.tipe === 'layanan'
                ? `L${layananId ?? item.id ?? index}`
                : `B${barangId ?? item.id ?? index}`,
            nama: item.nama_item || item.nama || '-',
            harga: Number(item.harga_satuan ?? item.harga ?? 0),
            qty: Number(item.jumlah ?? item.qty ?? 1),
            diskon: Number(item.diskon_nilai ?? item.diskon ?? 0),
            diskonTipe: item.diskon_tipe || item.diskonTipe || 'Rp',
            karyawan_id: item.pelaksana?.id ?? item.karyawan_id ?? null,
            subtotal: Number(item.subtotal_bersih ?? item.subtotal ?? 0),
        }
    })

    return {
        ...data,
        id: data.no_tagihan || data.id,
        invoice_no: data.no_tagihan || data.invoice_no,
        date: data.tanggal_tagihan || data.date,
        patient_id: data.hewan_id ?? data.patient_id ?? '',
        patient_name: data.nama_hewan || data.patient_name || '-',
        owner_name: data.nama_owner || data.owner_name || '',
        owner_phone: data.no_hp || data.owner_phone || '',
        dokter_id: dokter?.id ?? data.dokter_id ?? '',
        dokter_nama: dokter?.nama ?? data.dokter_nama ?? '',
        status: data.status_tagihan || data.status,
        total: Number(data.total || 0),
        jumlah_dibayar: Number(data.total_dibayar ?? data.jumlah_dibayar ?? 0),
        sisa: Number(data.sisa_tagihan ?? data.sisa ?? 0),
        total_diskon: Number(data.total_diskon || 0),
        total_pajak: Number(data.total_pajak || 0),
        final: data.final ?? data.status_tagihan === 'dibayar',
        items,
        riwayat_bayar: pembayaran.map((b) => ({
            ...b,
            waktu: b.dibayar_pada || b.waktu,
        })),
    }
}

function itemKeApi(item) {
    const tipe = item.tipe || (item.barang_id ? 'obat' : 'layanan')

    const hasil = {
        tipe,
        jumlah: Number(item.jumlah ?? item.qty ?? 1),
        harga_satuan: Number(item.harga_satuan ?? item.harga ?? 0),
        diskon: Number(item.diskon_nilai ?? item.diskon ?? 0),
        diskon_tipe: item.diskon_tipe || item.diskonTipe || 'Rp',
    }

    if (tipe === 'layanan') {
        if (item.harga_layanan_id != null) {
            hasil.harga_layanan_id = Number(item.harga_layanan_id)
        } else if (item.layanan_id != null) {
            hasil.layanan_id = Number(item.layanan_id)
        }
    } else {
        hasil.barang_id = Number(item.barang_id)
    }

    const karyawanId = item.karyawan_id ?? item.pelaksana?.id

    if (karyawanId != null && karyawanId !== '') {
        hasil.karyawan_id = Number(karyawanId)
    }

    return hasil
}

async function ambilSemuaHalaman(path) {
    const hasil = []
    let halaman = 1
    let total = Infinity

    while (hasil.length < total) {
        const params = new URLSearchParams({
            halaman: String(halaman),
            per_halaman: '100',
        })

        const respons = await apiFetch(
            `${path}${path.includes('?') ? '&' : '?'}${params}`
        )

        const data = respons.data || []

        hasil.push(...data)
        total = Number(respons.total ?? data.length)

        if (data.length === 0 || data.length < 100) break

        halaman += 1
    }

    return hasil
}

export async function getTagihanList() {
    const hasil = await ambilSemuaHalaman('/api/tagihan')
    return hasil.map(normalisasiTagihan)
}

export async function getTagihan(id) {
    const data = await apiFetch(`/api/tagihan/${enc(id)}`)
    return normalisasiTagihan(data)
}

export async function getLayananList() {
    const [layananRes, katalogRes, barangRes] = await Promise.all([
        apiFetch('/api/layanan?aktif=true'),
        apiFetch('/api/katalog-layanan?aktif=true'),
        apiFetch('/api/barang?aktif=true'),
    ])

    const itemMenuLayanan = (layananRes.data || [])
        .filter((l) => l.aktif !== false && l.harga != null)
        .map((l) => ({
            id: `M${l.id}`,
            tipe: 'layanan',
            layanan_id: Number(l.id),
            nama: l.nama,
            kategori: KATEGORI_GAJI[l.kategori_kode] || 'Tindakan',
            harga: Number(l.harga),
        }))

    const itemKatalog = (katalogRes.data || [])
        .filter((l) => l.aktif !== false && l.bisa_ditagih !== false && l.harga != null)
        .map((l) => ({
            id: `L${l.id}`,
            tipe: 'layanan',
            harga_layanan_id: Number(l.id),
            nama: l.nama,
            kategori: KATEGORI_GAJI[l.kategori_gaji] || 'Tindakan',
            harga: Number(l.harga),
        }))

    const itemBarang = (barangRes.data || []).map((b) => ({
        id: `B${b.id}`,
        tipe: b.jenis,
        barang_id: Number(b.id),
        nama: b.nama,
        kategori: KATEGORI_BARANG[b.jenis] || b.jenis,
        harga: Number(b.harga),
    }))

    return [...itemMenuLayanan, ...itemKatalog, ...itemBarang]
}

export async function getGroomerList() {
    const respons = await apiFetch('/api/karyawan?aktif=true')

    return (respons.data || [])
        .filter((k) => ['groomer', 'paramedis_groomer'].includes(k.jabatan))
        .map((k) => ({ ...k, id: Number(k.id) }))
}

export async function getDokterList() {
    const respons = await apiFetch(
        '/api/karyawan?aktif=true&jabatan=dokter'
    )

    return (respons.data || [])
        .filter((k) => k.dokter_id != null)
        .map((k) => ({ ...k, id: Number(k.dokter_id) }))
}

export async function getPasienList() {
    const data = await ambilSemuaHalaman('/api/pasien')
    return data.map(normalisasiPasien)
}

export async function tambahPasien(data) {
    const body = {
        nama_owner: data.owner_name?.trim(),
        no_hp: data.owner_phone?.trim(),
        email: data.owner_email?.trim() || null,
        alamat: data.owner_address?.trim() || null,

        nama_hewan: data.name?.trim(),
        jenis_hewan: data.species,
        ras_hewan: data.breed?.trim() || null,
        jenis_kelamin: data.sex || null,
        warna_bulu: data.color?.trim() || null,

        steril: Boolean(data.sterilized),
        tanggal_lahir: data.birth_date || null,
        berat_kg: data.weight ? Number(data.weight) : null,
        vaksin: Boolean(data.vaccinated),
        alergi: data.allergy?.trim() || null,
    }

    const hasil = await apiFetch('/api/pasien', {
        method: 'POST',
        body,
    })

    return normalisasiPasien(hasil)
}

export async function createTagihan(data) {
    const body = {
        ...(data.booking_id
            ? { booking_id: data.booking_id }
            : { hewan_id: Number(data.patient_id) }),
        dokter_id: data.dokter_id ? Number(data.dokter_id) : undefined,
        items: data.items.map(itemKeApi),
        bayar_awal: Number(data.bayar_awal || 0),
        metode_bayar_awal: data.metode_bayar_awal || 'cash',
    }

    const hasil = await apiFetch('/api/tagihan', {
        method: 'POST',
        body,
    })

    return normalisasiTagihan(hasil)
}

export async function updateTagihan(id, data) {
    const body = {
        dokter_id: data.dokter_id ? Number(data.dokter_id) : undefined,
        items: data.items.map(itemKeApi),
    }

    const hasil = await apiFetch(
        `/api/tagihan/${enc(id)}/revisi`,
        {
            method: 'POST',
            body,
        }
    )

    return normalisasiTagihan(hasil)
}


export async function tambahPembayaran(id, jumlah, opsi = {}) {
    const body = {
        jumlah: Number(jumlah),
        metode: opsi.metode || 'cash',
        bersyarat: Boolean(opsi.bersyarat),
        catatan: (opsi.catatan || '').trim() || undefined,
    }

    const hasil = await apiFetch(
        `/api/tagihan/${enc(id)}/pembayaran`,
        {
            method: 'POST',
            body,
        }
    )

    return normalisasiTagihan(hasil)
}

export async function tandaiLunas(id, opsi = {}) {
    const tagihan = await getTagihan(id)
    return tambahPembayaran(id, tagihan.sisa, opsi)
}