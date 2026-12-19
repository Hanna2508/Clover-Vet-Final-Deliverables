import { dokter, testimoni } from '../constants/dokter.js'
import useSlider from '../hooks/useSlider.js'
import SliderDots from '../components/SliderDots.jsx'
import Bintang from '../components/Bintang.jsx'
import './Dokter.css'

const PER_HALAMAN = 12
const JUMLAH_HALAMAN = 3

const semuaTestimoni = Array.from(
    { length: PER_HALAMAN * JUMLAH_HALAMAN },
    (_, i) => testimoni[i % testimoni.length]
)

function inisial(nama) {
    return nama
        .split(' ')
        .map((kata) => kata[0])
        .slice(0, 2)
        .join('')
}

function Dokter() {
    const { index, goTo, dragging, dragHandlers } = useSlider(JUMLAH_HALAMAN, 0)
    const halaman = semuaTestimoni.slice(index * PER_HALAMAN, (index + 1) * PER_HALAMAN)

    return (
        <>
            <section className="section">
                <div className="container">
                    <h1 className="section-title">Tim Dokter Kami</h1>

                    <div className="dokter-grid">
                        {dokter.map((item) => (
                            <article key={item.nama} className="dokter-card">
                                <img src={item.image} alt={item.nama} />
                                <div className="dokter-body">
                                    <h3>{item.nama}</h3>
                                    <p>{item.spesialis}</p>
                                    <small>{item.pengalaman}</small>
                                </div>
                            </article>
                        ))}
                    </div>
                </div>
            </section>

            <section className="section testimoni-section">
                <div className="container">
                    <h2 className="section-title">Testimoni Klien</h2>

                    <div
                        className={`testimoni-grid ${dragging ? 'dragging' : ''}`}
                        {...dragHandlers}
                    >
                        {halaman.map((item, i) => (
                            <article key={i} className="testimoni-card">
                                <div className="testimoni-header">
                                    <span className="testimoni-avatar">{inisial(item.nama)}</span>
                                    <div>
                                        <strong>{item.nama}</strong>
                                        <Bintang nilai={item.rating} />
                                    </div>
                                </div>
                                <p>{item.komentar}</p>
                            </article>
                        ))}
                    </div>

                    <SliderDots total={JUMLAH_HALAMAN} active={index} onChange={goTo} />
                </div>
            </section>
        </>
    )
}

export default Dokter