import { useEffect, useRef, useState } from 'react'
import { FiArrowLeft, FiSearch, FiSend, FiAlertTriangle } from 'react-icons/fi'
import {
    getPercakapanList, getPercakapan, kirimBalasanAdmin, ubahPenanganan,
    labelAlasan, tampilNoHp, labelPengirim, labelPengirimSingkat,
} from '../services/chatbotService'
import './Chatbot.css'

const FILTER = [
    { value: 'semua', label: 'Semua' },
    { value: 'admin', label: 'Perlu Admin' },
    { value: 'ai', label: 'Ditangani AI' },
]

const JEDA_REFRESH_MS = 2000

function jam(waktu) {
    return new Date(waktu).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
}

function tanggal(waktu) {
    return new Date(waktu).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })
}

function waktuSingkat(waktu) {
    const d = new Date(waktu)
    const hariIni = new Date().toDateString() === d.toDateString()
    return hariIni ? jam(waktu) : d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })
}

function namaTampil(p) {
    return p.nama || tampilNoHp(p.no_hp)
}

function Chatbot() {
    const [list, setList] = useState([])
    const [loading, setLoading] = useState(true)
    const [keyword, setKeyword] = useState('')
    const [filter, setFilter] = useState('semua')
    const [aktifId, setAktifId] = useState(null)
    const [percakapan, setPercakapan] = useState(null)
    const [galatMuat, setGalatMuat] = useState('')
    const aktifRef = useRef(null)

    function muatList() {
        return getPercakapanList().then((data) => {
            setList(data)
            setGalatMuat('')
        }).catch((error) => {
            setGalatMuat(error.message)
        }).finally(() => {
            setLoading(false)
        })
    }

    useEffect(() => {
        muatList()
        let sedangMuat = false

        const timer = setInterval(async () => {
            if (document.hidden || sedangMuat) return
            sedangMuat = true
            try {
                await muatList()
                if (aktifRef.current) setPercakapan(await getPercakapan(aktifRef.current))
            } catch (error) {
                setGalatMuat(error.message)
            } finally {
                sedangMuat = false
            }
        }, JEDA_REFRESH_MS)

        return () => clearInterval(timer)
    }, [])

    async function bukaPercakapan(id) {
        setAktifId(id)
        aktifRef.current = id
        try {
            setPercakapan(await getPercakapan(id))
            muatList()
        } catch (error) {
            setGalatMuat(error.message)
        }
    }

    async function handleKirim(teks) {
        const data = await kirimBalasanAdmin(percakapan.id, teks)
        setPercakapan(data)
        muatList()
    }

    async function handleToggleAI(aiAktif) {
        try {
            const data = await ubahPenanganan(percakapan.id, !aiAktif)
            setPercakapan(data)
            muatList()
        } catch (error) {
            setGalatMuat(error.message)
        }
    }

    const jumlahPerluAdmin = list.filter((p) => p.handover).length
    const listTampil = list.filter((p) => {
        const kata = keyword.toLowerCase()
        const cocokKata =
            (p.nama || '').toLowerCase().includes(kata) ||
            p.no_hp.includes(kata) ||
            p.pesan_terakhir.teks.toLowerCase().includes(kata)
        const cocokFilter =
            filter === 'semua' ||
            (filter === 'admin' && p.handover) ||
            (filter === 'ai' && !p.handover)
        return cocokKata && cocokFilter
    })

    return (
        <div className="chatbot-page">
            <div className="chatbot-header">
                <div>
                    <h1>Chatbot</h1>
                    <p>Pantau percakapan WhatsApp dan balas pelanggan yang perlu dibantu admin</p>
                </div>
            </div>

            {galatMuat && <p className="chat-galat">{galatMuat}</p>}

            <div className={`chat-wrap ${aktifId ? 'ada-aktif' : ''}`}>
                <aside className="chat-sidebar">
                    <div className="chat-search">
                        <FiSearch />
                        <input
                            type="text"
                            placeholder="Cari nama, no. HP, atau pesan"
                            value={keyword}
                            onChange={(e) => setKeyword(e.target.value)}
                        />
                    </div>
                    <div className="chat-filter">
                        {FILTER.map((f) => (
                            <button
                                key={f.value}
                                className={filter === f.value ? 'aktif' : ''}
                                onClick={() => setFilter(f.value)}
                            >
                                {f.label}
                                {f.value === 'admin' && jumlahPerluAdmin > 0 && (
                                    <span className="filter-jumlah">{jumlahPerluAdmin}</span>
                                )}
                            </button>
                        ))}
                    </div>

                    <ul className="chat-list">
                        {loading && <li className="chat-kosong">Memuat percakapan...</li>}
                        {!loading && listTampil.length === 0 && (
                            <li className="chat-kosong">
                                {list.length === 0 ? 'Belum ada percakapan' : 'Tidak ada percakapan yang cocok'}
                            </li>
                        )}
                        {listTampil.map((p) => (
                            <li key={p.id}>
                                <button
                                    className={`chat-item ${aktifId === p.id ? 'terpilih' : ''}`}
                                    onClick={() => bukaPercakapan(p.id)}
                                >
                                    <div className="avatar">{namaTampil(p).charAt(0).toUpperCase()}</div>
                                    <div className="chat-item-isi">
                                        <div className="chat-item-atas">
                                            <span className="chat-item-nama">{namaTampil(p)}</span>
                                            <span className="chat-item-waktu">{waktuSingkat(p.pesan_terakhir.waktu)}</span>
                                        </div>
                                        <div className="chat-item-bawah">
                                            <span className="chat-item-pesan">
                                                {p.pesan_terakhir.pengirim !== 'pelanggan' && `${labelPengirimSingkat(p.pesan_terakhir)}: `}
                                                {p.pesan_terakhir.teks}
                                            </span>
                                            {p.belum_dibaca > 0 && <span className="unread">{p.belum_dibaca}</span>}
                                        </div>
                                        <div className="chat-item-label">
                                            {p.reason === 'darurat' && p.handover && (
                                                <span className="label label-darurat"><FiAlertTriangle /> Darurat</span>
                                            )}
                                            <span className={`label ${p.handover ? 'label-admin' : 'label-ai'}`}>
                                                {p.handover ? (p.ditangani_oleh || 'Admin') : 'AI'}
                                            </span>
                                        </div>
                                    </div>
                                </button>
                            </li>
                        ))}
                    </ul>
                </aside>

                <section className="chat-panel">
                    {!percakapan ? (
                        <div className="chat-belum-pilih">Pilih percakapan di sebelah kiri untuk melihat isinya</div>
                    ) : (
                        <RuangChat
                            key={percakapan.id}
                            percakapan={percakapan}
                            onKembali={() => { setAktifId(null); aktifRef.current = null; setPercakapan(null) }}
                            onKirim={handleKirim}
                            onToggleAI={handleToggleAI}
                        />
                    )}
                </section>
            </div>
        </div>
    )
}

function RuangChat({ percakapan, onKembali, onKirim, onToggleAI }) {
    const [teks, setTeks] = useState('')
    const [mengirim, setMengirim] = useState(false)
    const [galatKirim, setGalatKirim] = useState('')
    const bawahRef = useRef(null)

    const aiAktif = !percakapan.handover

    useEffect(() => {
        bawahRef.current?.scrollIntoView({ behavior: 'smooth' })
    }, [percakapan.pesan.length])

    async function kirim(e) {
        e.preventDefault()
        const isi = teks.trim()
        if (!isi || aiAktif) return
        setMengirim(true)
        setGalatKirim('')
        try {
            await onKirim(isi)
            setTeks('')
        } catch (error) {
            setGalatKirim(error.message)
        } finally {
            setMengirim(false)
        }
    }

    function handleKeyDown(e) {
        if (e.key === 'Enter' && !e.shiftKey) kirim(e)
    }

    return (
        <>
            <div className="chat-panel-header">
                <button className="btn-kembali-chat" onClick={onKembali} aria-label="Kembali ke daftar">
                    <FiArrowLeft />
                </button>
                <div className="avatar">{namaTampil(percakapan).charAt(0).toUpperCase()}</div>
                <div className="chat-panel-info">
                    <strong>{namaTampil(percakapan)}</strong>
                    <small>
                        WhatsApp
                        {percakapan.handover && ` · ${labelAlasan(percakapan.reason)}`}
                        {percakapan.handover && percakapan.ditangani_oleh && ` · Ditangani ${percakapan.ditangani_oleh}`}
                    </small>
                </div>

                <label className="toggle-ai" title={aiAktif ? 'Matikan AI untuk membalas sendiri' : 'Nyalakan AI lagi'}>
                    <span className="toggle-teks">AI</span>
                    <input
                        type="checkbox"
                        checked={aiAktif}
                        onChange={(e) => onToggleAI(e.target.checked)}
                    />
                    <span className="toggle-track">
                        <span className="toggle-label">{aiAktif ? 'ON' : 'OFF'}</span>
                        <span className="toggle-bulat" />
                    </span>
                </label>
            </div>

            <div className="chat-pesan-wrap">
                {percakapan.pesan.map((m, i) => {
                    const sebelumnya = percakapan.pesan[i - 1]
                    const hariBaru = !sebelumnya ||
                        new Date(sebelumnya.waktu).toDateString() !== new Date(m.waktu).toDateString()
                    return (
                        <div key={m.id}>
                            {hariBaru && <div className="pemisah-tanggal"><span>{tanggal(m.waktu)}</span></div>}
                            <Bubble pesan={m} />
                        </div>
                    )
                })}
                <div ref={bawahRef} />
            </div>

            {galatKirim && <p className="chat-galat chat-galat-kirim">{galatKirim}</p>}

            <form className="chat-input" onSubmit={kirim}>
                {aiAktif ? (
                    <p className="chat-input-info">
                        AI sedang membalas percakapan ini. Matikan toggle AI untuk membalas sendiri.
                    </p>
                ) : (
                    <>
                        <textarea
                            rows={1}
                            placeholder="Tulis balasan... (Enter untuk kirim, Shift + Enter untuk baris baru)"
                            value={teks}
                            onChange={(e) => setTeks(e.target.value)}
                            onKeyDown={handleKeyDown}
                            maxLength={1000}
                        />
                        <button type="submit" className="btn-kirim" disabled={!teks.trim() || mengirim} aria-label="Kirim">
                            <FiSend />
                        </button>
                    </>
                )}
            </form>
        </>
    )
}

function Bubble({ pesan }) {
    if (pesan.pengirim === 'sistem') {
        return (
            <div className="pesan-sistem">
                <span>
                    {pesan.teks}
                    {pesan.booking_code && <strong> {pesan.booking_code}</strong>}
                    {' · '}{jam(pesan.waktu)}
                </span>
            </div>
        )
    }

    return (
        <div className={`pesan pesan-${pesan.pengirim}`}>
            <div className="bubble">
                {pesan.pengirim !== 'pelanggan' && (
                    <span className="bubble-pengirim">{labelPengirim(pesan)}</span>
                )}
                {pesan.url_gambar && (
                    <a href={pesan.url_gambar} target="_blank" rel="noreferrer">
                        <img className="bubble-gambar" src={pesan.url_gambar} alt="Foto dari pelanggan" loading="lazy" />
                    </a>
                )}
                {pesan.jenis === 'gambar' && !pesan.url_gambar && <p className="bubble-info">Foto tidak bisa ditampilkan</p>}
                {pesan.teks && <p>{pesan.teks}</p>}
                <span className="bubble-jam">{jam(pesan.waktu)}</span>
            </div>
        </div>
    )
}

export default Chatbot