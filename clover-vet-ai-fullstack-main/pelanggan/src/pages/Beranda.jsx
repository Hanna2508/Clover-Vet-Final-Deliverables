import Hero from '../components/beranda/Hero.jsx'
import FasilitasSection from '../components/beranda/FasilitasSection.jsx'
import LayananSection from '../components/beranda/LayananSection.jsx'
import UlasanSection from '../components/beranda/UlasanSection.jsx'
import './Beranda.css'

function Beranda() {
    return (
        <>
            <Hero />
            <FasilitasSection />
            <LayananSection />
            <UlasanSection />
        </>
    )
}

export default Beranda