import { fasilitas } from '../constants/beranda.js'
import './Fasilitas.css'

function Fasilitas() {
    return (
        <section className="section">
            <div className="container">
                <h1 className="section-title">Fasilitas Kami</h1>
                <p className="section-subtitle">
                    Dari ruang tunggu menenangkan hingga ruang operasi yang steril, fasilitas kami menjamin kenyamanan dan keamanan anabul Anda.
                </p>

                <div className="fasilitas-list">
                    {fasilitas.map((item, i) => (
                        <article
                            key={item.title}
                            className={`fasilitas-row ${i % 2 === 1 ? 'reverse' : ''}`}
                        >
                            <img src={item.image} alt={item.title} />
                            <div className='fasilitas-row-body'>
                                <h3>{item.title}</h3>
                                <p>{item.description}</p>
                            </div>
                        </article>
                    ))}
                </div>
            </div>
        </section>
    )
}

export default Fasilitas