import { useRef, useEffect } from 'react'
import { FiArrowDown } from 'react-icons/fi'
import { fasilitas } from '../../constants/beranda.js'
import useSlider from '../../hooks/useSlider.js'
import { getSlot } from '../../utils/slider.js'
import avatarImage1 from '../../assets/images/fasilitas-avatar-1.png'
import avatarImage2 from '../../assets/images/fasilitas-avatar-2.png'
import avatarImage3 from '../../assets/images/fasilitas-avatar-3.png'

function FasilitasSection() {
    const { index, goTo, pause, resume, dragging, dragOffset, dragHandlers } =
        useSlider(fasilitas.length, 5000, 1)

    const prevIndex = useRef(index)
    useEffect(() => {
        prevIndex.current = index
    }, [index])

    return (
        <section id="fasilitas" className="section fasilitas-section">
            <div className="container">
                <header className="fasilitas-heading">
                    <h2>Fasilitas Kami</h2>
                    <p>
                        Dari ruang tunggu yang menenangkan hingga ruang operasi yang steril,
                        fasilitas kami dirancang untuk kenyamanan dan keamanan anabul
                    </p>
                </header>

                <div className="fasilitas-showcase">
                    <aside className="fasilitas-award">
                        <svg viewBox="0 0 120 120" aria-hidden="true">
                            <g fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="2">
                                <path d="M42 104C20 89 10 67 14 46c2-13 9-24 19-33" />
                                <path d="M78 104c22-15 32-37 28-58-2-13-9-24-19-33" />
                            </g>
                            <g fill="currentColor">
                                <path d="M31 22c-10 1-17-3-21-12 11 0 18 4 21 12Zm-12 20C9 44 2 40 0 31c11 1 17 5 19 11Zm-1 20C8 61 2 56 2 47c10 3 15 8 16 15Zm5 19c-10-3-15-9-14-18 10 4 14 10 14 18Zm11 17c-9-5-12-12-9-21 8 6 11 13 9 21Z" />
                                <path d="M89 22c10 1 17-3 21-12-11 0-18 4-21 12Zm12 20c10 2 17-2 19-11-11 1-17 5-19 11Zm1 20c10-1 16-6 16-15-10 3-15 8-16 15Zm-5 19c10-3 15-9 14-18-10 4-14 10-14 18Zm-11 17c9-5 12-12 9-21-8 6-11 13-9 21Z" />
                            </g>
                        </svg>
                        <span>Klinik Hewan<br />Terpercaya<br />Pamulang</span>
                    </aside>

                    <div
                        className={`fasilitas-slider ${dragging ? 'dragging' : ''}`}
                        onMouseEnter={pause}
                        onMouseLeave={resume}
                        role="region"
                        aria-label="Fasilitas Clover Vet"
                        {...dragHandlers}
                    >
                        <div
                            className="fasilitas-track"
                            style={{ transform: `translateX(${dragOffset}px)` }}
                        >
                            {fasilitas.map((item, i) => {
                                const slot = getSlot(i, index, fasilitas.length)
                                const prevSlot = getSlot(i, prevIndex.current, fasilitas.length)
                                const jump = Math.abs(slot - prevSlot) > 1
                                const posisi = slot === 0 ? 'center' : slot === -1 ? 'left' : slot === 1 ? 'right' : 'hidden'

                                return (
                                    <button
                                        type="button"
                                        key={item.title}
                                        className={`fasilitas-card fasilitas-card--${posisi} ${jump ? 'no-anim' : ''}`}
                                        onClick={() => goTo(i)}
                                        aria-label={`Lihat fasilitas ${item.title}`}
                                        aria-hidden={posisi === 'hidden'}
                                        tabIndex={posisi === 'hidden' ? -1 : 0}
                                        aria-pressed={i === index}
                                    >
                                        <img src={item.image} alt="" draggable="false" />
                                        <span className="fasilitas-body">
                                            <span className="fasilitas-card-title">{item.title}</span>
                                            <span className="fasilitas-card-description">{item.description}</span>
                                        </span>
                                    </button>
                                )
                            })}
                        </div>
                    </div>

                    <aside className="fasilitas-proof" aria-label="Lebih dari 1.250 pemilik anabul aktif">
                        <div className="fasilitas-avatars" aria-hidden="true">
                            <span><img src={avatarImage1} alt="" /></span>
                            <span><img src={avatarImage2} alt="" /></span>
                            <span><img src={avatarImage3} alt="" /></span>
                        </div>
                        <strong>1.250+ Pemilik<br />Anabul Aktif</strong>
                    </aside>
                </div>
            </div>

            <div className="fasilitas-footer">
                <button
                    type="button"
                    className="fasilitas-explore"
                    onClick={() => goTo((index + 1) % fasilitas.length)}
                    aria-label="Jelajahi fasilitas berikutnya"
                >
                    <svg viewBox="0 0 100 100" aria-hidden="true">
                        <defs>
                            <path
                                id="fasilitas-explore-path"
                                d="M 50,50 m -35,0 a 35,35 0 1,1 70,0 a 35,35 0 1,1 -70,0"
                            />
                        </defs>
                        <text>
                            <textPath href="#fasilitas-explore-path">EXPLORE MORE · EXPLORE MORE ·</textPath>
                        </text>
                    </svg>
                    <FiArrowDown aria-hidden="true" />
                </button>
            </div>
        </section>
    )
}

export default FasilitasSection