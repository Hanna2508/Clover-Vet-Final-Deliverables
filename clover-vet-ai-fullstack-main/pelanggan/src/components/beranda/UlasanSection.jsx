import { FiArrowLeft, FiArrowRight } from 'react-icons/fi'
import useSlider from '../../hooks/useSlider.js'
import anissaImage from '../../assets/images/ulasan-anissa-card-main-bg.jpeg'
import anissaSideImage from '../../assets/images/ulasan-anissa-card-side-bg.jpeg'
import karanImage from '../../assets/images/ulasan-karan-card-main-bg.jpeg'
import karanSideImage from '../../assets/images/ulasan-karan-card-side-bg.jpeg'
import catherineImage from '../../assets/images/ulasan-catherine-card-main-bg.jpeg'
import catherineSideImage from '../../assets/images/ulasan-catherine-card-side-bg.jpeg'
import nadiaImage from '../../assets/images/ulasan-nadia-card-main-bg.jpeg'
import nadiaSideImage from '../../assets/images/ulasan-nadia-card-side-bg.jpeg'
import dimasImage from '../../assets/images/ulasan-dimas-card-main-bg.jpeg'
import dimasSideImage from '../../assets/images/ulasan-dimas-card-side-bg.jpeg'
import rakaImage from '../../assets/images/ulasan-raka-card-main-bg.jpeg'
import rakaSideImage from '../../assets/images/ulasan-raka-card-side-bg.jpeg'
import salsabilaImage from '../../assets/images/ulasan-salsabila-card-main-bg.jpeg'
import salsabilaSideImage from '../../assets/images/ulasan-salsabila-card-side-bg.jpeg'
import fajarImage from '../../assets/images/ulasan-fajar-card-main-bg.jpeg'
import fajarSideImage from '../../assets/images/ulasan-fajar-card-side-bg.jpeg'
import ceritaImage from '../../assets/images/ulasan-cerita-berikutnya-card-main-bg.jpeg'
import ceritaSideImage from '../../assets/images/ulasan-cerita-berikutnya-card-side-bg.jpeg'
import { getSlot } from '../../utils/slider.js'

const ulasan = [
    { name: 'Anissa Putri', image: anissaImage, sideImage: anissaSideImage },
    { name: 'Karan Wijaya', image: karanImage, sideImage: karanSideImage },
    { name: 'Catherine Tan', image: catherineImage, sideImage: catherineSideImage },
    { name: 'Nadia Larasati', image: nadiaImage, sideImage: nadiaSideImage },
    { name: 'Dimas Saputra', image: dimasImage, sideImage: dimasSideImage },
    { name: 'Raka Pratama', image: rakaImage, sideImage: rakaSideImage },
    { name: 'Salsabila Putri', image: salsabilaImage, sideImage: salsabilaSideImage },
    { name: 'Fajar Nugroho', image: fajarImage, sideImage: fajarSideImage },
    { name: 'Cerita berikutnya', image: ceritaImage, sideImage: ceritaSideImage },
]

function UlasanSection() {
    const { index, goTo, next, prev, pause, resume, dragging, dragOffset, dragHandlers } =
        useSlider(ulasan.length, 6000, 1)

    return (
        <section id="ulasan" className="section ulasan-section">
            <div className="container">
                <header className="ulasan-heading">
                    <h2 className="section-title">Ulasan nyata, rawat anabul dengan tenang.</h2>
                    <div className="ulasan-rating">
                        <strong>4.9/5</strong>
                        <span className="ulasan-google"><b aria-hidden="true">G</b> Google Review</span>
                        <span className="ulasan-proof">• Berdasarkan 1.250+ ulasan pemilik anabul</span>
                    </div>
                </header>

                <div className="ulasan-showcase">
                    <aside className="ulasan-intro">
                        <span className="ulasan-quote-mark" aria-hidden="true">“</span>
                        <h3>Apa kata para pemilik anabul</h3>
                        <div className="ulasan-navigation">
                            <button type="button" onClick={prev} aria-label="Ulasan sebelumnya">
                                <FiArrowLeft aria-hidden="true" />
                            </button>
                            <span className="ulasan-progress" aria-hidden="true">
                                <span style={{ left: `${((index + 0.5) / ulasan.length) * 100}%` }} />
                            </span>
                            <button type="button" onClick={next} aria-label="Ulasan selanjutnya">
                                <FiArrowRight aria-hidden="true" />
                            </button>
                        </div>
                    </aside>

                    <div
                        className={`ulasan-slider ${dragging ? 'dragging' : ''}`}
                        onMouseEnter={pause}
                        onMouseLeave={resume}
                        role="region"
                        aria-label="Ulasan pelanggan Clover Vet"
                        {...dragHandlers}
                    >
                        <div className="ulasan-track" style={{ transform: `translateX(${dragOffset}px)` }}>
                            {ulasan.map((item, i) => {
                                const slot = getSlot(i, index, ulasan.length)
                                const posisi = slot === 0 ? 'center' : slot === -1 ? 'left' : slot === 1 ? 'right' : 'hidden'

                                return (
                                    <button
                                        type="button"
                                        key={item.name}
                                        className={`ulasan-slide ulasan-slide--${posisi}`}
                                        onClick={() => goTo(i)}
                                        aria-label={`Lihat ulasan ${item.name}`}
                                        aria-hidden={posisi === 'hidden'}
                                        tabIndex={posisi === 'hidden' ? -1 : 0}
                                        aria-pressed={i === index}
                                    >
                                        <img
                                            className="ulasan-slide-image ulasan-slide-image--center"
                                            src={item.image}
                                            alt=""
                                            draggable="false"
                                        />
                                        <img
                                            className="ulasan-slide-image ulasan-slide-image--side"
                                            src={item.sideImage}
                                            alt=""
                                            draggable="false"
                                        />
                                    </button>
                                )
                            })}
                        </div>
                    </div>
                </div>
            </div>
        </section>
    )
}

export default UlasanSection
