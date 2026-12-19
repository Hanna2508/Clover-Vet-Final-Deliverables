const NOMOR_WA = import.meta.env.VITE_WA_NUMBER

if (!NOMOR_WA) {
    console.warn('VITE_WA_NUMBER belum diisi di .env')
}

const PESAN = 'Halo Clover Vet, saya ingin membuat janji temu.'

export const WA_LINK = `https://wa.me/${NOMOR_WA ?? ''}?text=${encodeURIComponent(PESAN)}`

export function formatTelepon(nomor) {
    if (!nomor) return ''
    const lokal = nomor.replace(/^62/, '')
    return `+62 ${lokal.slice(0, 3)} ${lokal.slice(3, 7)} ${lokal.slice(7)}`.trim()
}

export const kontak = {
    telepon: NOMOR_WA ?? '',
    alamat: 'Jl. Pd. Cabe Raya No.71g, Pd. Cabe Udik, Kec. Pamulang, Kota Tangerang Selatan, Banten 15418',
    email: 'clovervetpamulang@gmail.com',
    maps: 'https://maps.app.goo.gl/WqQZpEASE5DBgpJd8'
}

export const sosmed = {
    instagram: 'https://www.instagram.com/clover.vet?hvrq=MW5oZHcycXY0cnZyZw==',
}

export const layananFooter = [
    'Vaksinasi & Pengobatan',
    'Operasi Mayor & Minor',
    'Cek Laboratorium',
    'Steril Kucing & Anjing',
    'Rawat Inap',
    'Pet Hotel',
    'Dental Scaling',
    'Grooming',
    'House Call',
    'Antar Jemput',
]