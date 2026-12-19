import { FiChevronLeft, FiChevronRight } from 'react-icons/fi'
import useSlider from '../../hooks/useSlider.js'
import SliderDots from '../SliderDots.jsx'
import pemeriksaanImage from '../../assets/images/layanan-pemeriksaan-card-main-bg.jpeg'
import vaksinasiImage from '../../assets/images/layanan-vaksinasi-card-main-bg.jpeg'
import sterilisasiImage from '../../assets/images/layanan-sterilisasi-card-main-bg.jpeg'
import operasiImage from '../../assets/images/layanan-operasi-card-main-bg.jpeg'
import groomingImage from '../../assets/images/layanan-grooming-card-main-bg.jpeg'
import rawatInapImage from '../../assets/images/layanan-rawat-inap-card-main-bg.jpeg'
import petHotelImage from '../../assets/images/layanan-pet-hotel-card-main-bg.jpeg'
import houseCallImage from '../../assets/images/layanan-house-call-card-main-bg.jpeg'
import antarJemputImage from '../../assets/images/layanan-antar-jemput-card-main-bg.jpeg'
import laboratoriumImage from '../../assets/images/layanan-laboratorium-card-main-bg.jpeg'
import dentalScalingImage from '../../assets/images/layanan-dental-scaling-card-main-bg.jpeg'

const layanan = [
    {
        title: 'Pemeriksaan & Pengobatan',
        category: 'Medis Umum',
        description: 'Konsultasi kesehatan menyeluruh, diagnosis penyakit, dan penanganan medis tepat untuk anabul kesayangan Anda.',
        image: pemeriksaanImage,
    },
    {
        title: 'Grooming',
        category: 'Perawatan & Spa',
        description: 'Perawatan kebersihan bulu, mandi sehat, potong kuku, dan pembersihan telinga agar anabul tetap segar dan nyaman.',
        image: groomingImage,
    },
    {
        title: 'Sterilisasi',
        category: 'Bedah Reproduksi',
        description: 'Tindakan kebiri dan ovariohisterektomi yang aman oleh dokter bedah berpengalaman untuk kesehatan jangka panjang.',
        image: sterilisasiImage,
    },
    {
        title: 'Pet Hotel',
        category: 'Penitipan Hewan',
        description: 'Penitipan harian maupun menginap dengan kandang higienis, jadwal makan teratur, dan perhatian penuh saat Anda bepergian.',
        image: petHotelImage,
    },
    {
        title: 'Vaksinasi',
        category: 'Pencegahan',
        description: 'Program imunisasi lengkap dan terjadwal untuk melindungi anjing dan kucing dari berbagai penyakit virus menular.',
        image: vaksinasiImage,
    },
    {
        title: 'Rawat Inap',
        category: 'Perawatan Intensif',
        description: 'Fasilitas perawatan intensif yang bersih dan nyaman dengan pengawasan tim medis selama masa pemulihan.',
        image: rawatInapImage,
    },
    {
        title: 'Cek Laboratorium',
        category: 'Diagnostik',
        description: 'Pemeriksaan hematologi, kimia darah, mikroskopis, dan tes cepat untuk mendukung akurasi diagnosis medis.',
        image: laboratoriumImage,
    },
    {
        title: 'Dental Scaling',
        category: 'Perawatan Gigi',
        description: 'Pembersihan karang gigi dan perawatan kesehatan mulut secara menyeluruh untuk mencegah infeksi gusi dan bau mulut.',
        image: dentalScalingImage,
    },
    {
        title: 'Operasi Mayor & Minor',
        category: 'Tindakan Bedah',
        description: 'Penanganan bedah jaringan lunak maupun tindakan medis khusus dengan standar sterilisasi dan pemantauan ketat.',
        image: operasiImage,
    },
    {
        title: 'Antar Jemput',
        category: 'Transportasi Pet',
        description: 'Armada transportasi khusus hewan yang aman dan ber-AC untuk antar jemput pasien dari rumah ke klinik.',
        image: antarJemputImage,
    },
    {
        title: 'House Call',
        category: 'Kunjungan Rumah',
        description: 'Layanan pemeriksaan dan tindakan medis langsung di rumah Anda untuk mengurangi stres perjalanan pada hewan peliharaan.',
        image: houseCallImage,
    },
]

function posisiKartu(index, aktif, total) {
    const selisih = (index - aktif + total) % total
    const relatif = selisih > total / 2 ? selisih - total : selisih
    const jarak = Math.abs(relatif)

    if (jarak === 0) return 'center'
    return `${relatif < 0 ? 'left' : 'right'}-${jarak}`
}

function LayananSection() {
    const { index, goTo, next, prev, pause, resume, dragging, dragHandlers } =
        useSlider(layanan.length, 7000, 6)

    return (
        <section id="layanan" className="section layanan-section">
            <div className="container">
                <span className="layanan-eyebrow">LAYANAN KAMI</span>
                <h2 className="section-title">11 Layanan Kesehatan &amp; Perawatan Hewan</h2>
                <p className="section-subtitle">
                    Pelayanan medis, bedah, diagnostik, hingga perawatan harian terpadu
                    <br className="layanan-subtitle-break" /> untuk hewan kesayangan Anda.
                </p>

                <div
                    className={`layanan-stage ${dragging ? 'dragging' : ''}`}
                    onMouseEnter={pause}
                    onMouseLeave={resume}
                    role="region"
                    aria-label="Pilihan layanan Clover Vet"
                    {...dragHandlers}
                >
                    {layanan.map((item, i) => {
                        const posisi = posisiKartu(i, index, layanan.length)
                        const tersembunyi = posisi.endsWith('-4') || posisi.endsWith('-5')

                        return (
                            <button
                                type="button"
                                key={item.title}
                                className={`layanan-card layanan-card--${posisi}`}
                                onClick={() => goTo(i)}
                                aria-label={`${item.category}: ${item.title}. ${item.description}`}
                                aria-pressed={i === index}
                                aria-hidden={tersembunyi}
                                tabIndex={tersembunyi ? -1 : 0}
                            >
                                <img src={item.image} alt="" draggable="false" />
                            </button>
                        )
                    })}
                </div>

                <div className="layanan-controls">
                    <button type="button" className="layanan-control" onClick={prev} aria-label="Layanan sebelumnya">
                        <FiChevronLeft aria-hidden="true" />
                        <span>Sebelumnya</span>
                    </button>
                    <SliderDots total={layanan.length} active={index} onChange={goTo} />
                    <button type="button" className="layanan-control" onClick={next} aria-label="Layanan selanjutnya">
                        <span>Selanjutnya</span>
                        <FiChevronRight aria-hidden="true" />
                    </button>
                </div>
            </div>
        </section>
    )
}

export default LayananSection