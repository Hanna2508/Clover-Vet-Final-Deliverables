import { hero } from '../../constants/beranda.js'
import { WA_LINK } from '../../constants/kontak.js'

function Hero() {
    return (
        <section className="container beranda-hero-section">
            <div className="hero">
                <img src={hero.image} alt="Dokter Clover Vet" className="hero-bg" />

                <div className="hero-content">
                    <h1>{hero.title}</h1>
                    <p>{hero.description}</p>
                    <a href={WA_LINK} target="_blank" rel="noopener noreferrer" className="btn-primary">
                        Buat Janji Temu
                    </a>
                </div>
            </div>
        </section>
    )
}

export default Hero