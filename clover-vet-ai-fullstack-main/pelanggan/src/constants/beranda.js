import heroimg from '../assets/images/hero.jpg'
import fasilitaslobi from '../assets/images/fasilitas-lobi.jpg'
import fasilitaspemeriksaan from '../assets/images/fasilitas-pemeriksaan.jpg'
import fasilitassteril from '../assets/images/fasilitas-steril.jpg'
import layananpemeriksaan from '../assets/images/layanan-pemeriksaan.jpg'
import layanansterilisasi from '../assets/images/layanan-sterilisasi.jpg'
import layananvaksinasi from '../assets/images/layanan-vaksinasi.jpg'
import reviewimg from '../assets/images/review-1.jpg'

// SEMUA TITLE DAN DESK MASIH DUMMY (GAK TAU ISINYA HARUSNYA GIMANA 😔🥀)
export const hero = {
    title: 'Perawatan Terbaik untuk Anabul Kesayangan',
    description: 
        'Kesehatan dan kebahagiaan hewan kesayangan Anda adalah prioritas kami. Bersama Clover Vet Pamulang, mereka selalu dalam tangan yang tepat.',
    image: heroimg
}



export const fasilitas = [
    {
        title: 'Ruang Tunggu & Lobi',
        description: 
            'Bersantai sejenak di area ruang tunggu kami yang hangat dan nyaman, didesain khusus agar Anda dan anabul merasa tenang layaknya di rumah sendiri sebelum jadwal konsultasi dimulai.',
        image: fasilitaslobi
    },
    {
        title: 'Ruang Pemeriksaan Medis',
        description: 
            'Fasilitas pemeriksaan yang bersih dan fungsional, tempat dokter hewan kami melakukan deteksi kesehatan menyeluruh dengan sentuhan penuh kasih sayang dan peralatan medis yang lengkap.',
        image: fasilitaspemeriksaan
    },
    {
        title: 'Ruang Sterilisasi & Operasi',
        description: 
            'Ruang tindakan khusus yang dijaga ketat kebersihannya (higienis dan steril), disiapkan dengan standar medis terbaik untuk menjamin keamanan anabul Anda selama proses bedah.',
        image: fasilitassteril
    }
]


export const layanan = [
    {
        title: 'Pemeriksaan Umum & Konsultasi Medis',
        description: 
            'Pastikan anabul selalu ceria dengan pemeriksaan kesehatan rutin dan konsultasi hangat bersama dokter kami.',
        image: layananpemeriksaan
    },
    {
        title: 'Vaksinasi & Pencegahan Penyakit',
        description: 
            'Berikan perlindungan maksimal dari virus berbahaya lewat layanan vaksinasi dan pencegahan parasit yang lengkap.',
        image: layananvaksinasi
    },
    {
        title: 'Sterilisasi Dan Perawatan Mulut',
        description: 
            'Percayakan kebutuhan sterilisasi, perawatan mulut dan gigi pada tim dokter ahli di ruangan yang steril.',
        image: layanansterilisasi
    }
]

export const reviewFoto = reviewimg

export const ulasan = [
    {
        nama: 'Rina & Mochi',
        rating: 5,
        komentar:
            'Dokternya sangat sabar dan teliti! Mochi yang biasanya penakut kalau dibawa ke klinik jadi super tenang saat diperiksa. Penjelasan dari dokter juga sangat jelas dan mudah dipahami. Terima kasih Clover Vet!'
    },
    {
        nama: 'Budi Wijaya',
        rating: 5,
        komentar:
            'Tempatnya bersih dan nyaman. Setelah perawatan di Clover Vet, kondisi Bruno semakin membaik. Terima kasih banyak!'
    },
    {
        nama: 'Sari Puspita',
        rating: 5,
        komentar:
            'Pelayanan sangat memuaskan, dokter penuh perhatian. Senang sekali menemukan klinik yang benar-benar peduli.'
    },
]