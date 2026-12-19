import { layanan } from "../constants/beranda.js"
import FotoSlider from "../components/layanan/FotoSlider.jsx"
import './Layanan.css'

function Layanan() {
    return (
        <>
            {layanan.map((item) => (
                <section key={item.title} className="section layanan-blok">
                    <div className="container">
                        <h2 className="section-title">{item.title}</h2>
                        <p className="section-subtitle">{item.description}</p>

                        <FotoSlider
                            images={item.galeri ?? [item.image, item.image, item.image]}
                            alt={item.title}
                        />
                    </div>
                </section>
            ))}
        </>
    )
}

export default Layanan