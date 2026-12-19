import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import {
    FiCalendar, FiCheck, FiClock, FiMessageCircle, FiPlus, FiSearch,
    FiX,
} from 'react-icons/fi'
import LocalizedDateInput from '../components/LocalizedDateInput'
import {
    getBookingList, getKatalogBooking, getPasienBooking, buatBookingAdmin, ubahStatusBooking, ubahJadwalBooking, pesanGalat,
} from '../services/bookingService'
import { formatTanggalInput } from '../utils/format'
import './Booking.css'

const JEDA_REFRESH_MS = 4000

const STATUS = {
    menunggu_konfirmasi: 'Menunggu Konfirmasi',
    terjadwal: 'Terjadwal',
    selesai: 'Selesai',
    dibatalkan: 'Dibatalkan',
}

const SLOT_JAM = Array.from({ length: 23 }, (_, index) => {
    const totalMenit = 9 * 60 + index * 30
    return `${String(Math.floor(totalMenit / 60)).padStart(2, '0')}:${String(totalMenit % 60).padStart(2, '0')}`
})

const STATUS_BOOKING_AKTIF = ['menunggu_konfirmasi', 'terjadwal', 'selesai']

function tanggalLokal(offset = 0) {
    const date = new Date()
    date.setDate(date.getDate() + offset)
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function tanggalPanjang(tanggal) {
    return new Intl.DateTimeFormat('id-ID', {
        day: '2-digit', month: 'short', year: 'numeric',
    }).format(new Date(`${tanggal}T00:00:00`))
}

// 'grooming' atau 'medis'; null = layanan tanpa batas kapasitas slot (mis. rawat inap)
function jalurLayanan(katalog, service) {
    return katalog.layanan.find((item) => item.nama === service)?.jalur ?? null
}

function slotBelumLewat(date, time) {
    if (date !== tanggalLokal()) return true
    const sekarang = new Date()
    const menitSekarang = sekarang.getHours() * 60 + sekarang.getMinutes()
    const [jam, menit] = time.split(':').map(Number)
    return jam * 60 + menit > menitSekarang
}

function slotTersedia(katalog, bookings, service, date, time, excludeId) {
    if (!service || !date || !time || !slotBelumLewat(date, time)) return false
    const jalur = jalurLayanan(katalog, service)
    if (!jalur) return true
    return !bookings.some((booking) =>
        booking.id !== excludeId &&
        STATUS_BOOKING_AKTIF.includes(booking.status) &&
        booking.date === date &&
        booking.time === time &&
        jalurLayanan(katalog, booking.service) === jalur
    )
}

function daftarSlotTersedia(katalog, bookings, service, date, excludeId) {
    if (!service || !date) return []
    return SLOT_JAM.filter((time) => slotTersedia(katalog, bookings, service, date, time, excludeId))
}

function daftarLayananTersedia(katalog, bookings, date, time, excludeId) {
    const semua = katalog.layanan.map((item) => item.nama)
    if (!date) return semua
    return semua.filter((service) => {
        if (time) return slotTersedia(katalog, bookings, service, date, time, excludeId)
        return daftarSlotTersedia(katalog, bookings, service, date, excludeId).length > 0
    })
}

function daftarPetugasTersedia(katalog, bookings, service, date, time, excludeId) {
    if (!service || !date || !time) return []
    return katalog.petugas.filter((person) => {
        const sesuaiLayanan = jalurLayanan(katalog, service) === 'grooming'
            ? person.peran === 'groomer'
            : person.peran === 'dokter'
        if (!sesuaiLayanan) return false
        return !bookings.some((booking) =>
            booking.id !== excludeId &&
            STATUS_BOOKING_AKTIF.includes(booking.status) &&
            booking.date === date &&
            booking.time === time &&
            booking.assignee === person.nama
        )
    })
}

function Booking() {
    const navigate = useNavigate()
    const location = useLocation()
    const [bookings, setBookings] = useState([])
    const [pasienList, setPasienList] = useState([])
    const [katalog, setKatalog] = useState({ layanan: [], petugas: [] })
    const [memuat, setMemuat] = useState(true)
    const [galatMuat, setGalatMuat] = useState('')
    const [tanggalAktif, setTanggalAktif] = useState(tanggalLokal())
    const [keyword, setKeyword] = useState('')
    const [filterStatus, setFilterStatus] = useState('semua')
    const [detailId, setDetailId] = useState(null)
    const [formTerbuka, setFormTerbuka] = useState(Boolean(location.state?.pasienId))
    const [pesan, setPesan] = useState('')
    const pasienIdAwal = location.state?.pasienId || ''
    const detail = bookings.find((item) => item.id === detailId) ?? null

    // Daftar booking dimuat berkala, jadi booking baru dari chatbot muncul sendiri
    useEffect(() => {
        let aktif = true
        let sedangMuat = false

        async function muat() {
            if (sedangMuat) return
            sedangMuat = true
            try {
                const data = await getBookingList()
                if (aktif) {
                    setBookings(data)
                    setGalatMuat('')
                }
            } catch (error) {
                if (aktif) setGalatMuat(pesanGalat(error))
            } finally {
                sedangMuat = false
                if (aktif) setMemuat(false)
            }
        }

        muat()
        const timer = setInterval(() => { if (!document.hidden) muat() }, JEDA_REFRESH_MS)
        return () => {
            aktif = false
            clearInterval(timer)
        }
    }, [])

    useEffect(() => {
        let aktif = true
        getKatalogBooking().then((data) => {
            if (aktif) setKatalog(data)
        }).catch(() => {
            if (aktif) setPesan('Daftar layanan dan dokter belum dapat dimuat.')
        })
        return () => { aktif = false }
    }, [])

    // Pasien dimuat ulang tiap form dibuka, supaya pasien yang baru didaftarkan ikut muncul
    useEffect(() => {
        if (!formTerbuka) return undefined
        let aktif = true
        getPasienBooking().then((data) => {
            if (aktif) setPasienList(data)
        }).catch(() => {
            if (aktif) setPesan('Data pasien dari layanan belum dapat dimuat.')
        })
        return () => { aktif = false }
    }, [formTerbuka])

    const bookingTanggal = bookings.filter((item) => item.date === (tanggalAktif || tanggalLokal()))
    const bookingTampil = bookings.filter((item) => {
        const q = keyword.trim().toLowerCase()
        const sesuaiKata = !q || [
            item.id, item.patient.name, item.patient.species, item.patient.owner_name,
            item.patient.owner_phone, item.assignee, item.service, item.notes,
        ].some((value) => value?.toLowerCase().includes(q))
        const sesuaiTanggal = !tanggalAktif || item.date === tanggalAktif
        const sesuaiStatus = filterStatus === 'semua' ||
            (filterStatus === 'terjadwal' ? item.status === 'terjadwal' : item.status === filterStatus)
        return sesuaiKata && sesuaiTanggal && sesuaiStatus
    })

    const ringkasan = {
        terjadwalDitangani: bookingTanggal.filter((item) => item.status === 'terjadwal').length,
        menunggu: bookingTanggal.filter((item) => item.status === 'menunggu_konfirmasi').length,
        selesai: bookingTanggal.filter((item) => item.status === 'selesai').length,
        dibatalkan: bookingTanggal.filter((item) => item.status === 'dibatalkan').length,
    }

    // Hasil dari backend menggantikan (atau menambah) baris booking di daftar
    function terapkan(booking) {
        setBookings((sebelumnya) => sebelumnya.some((item) => item.id === booking.id)
            ? sebelumnya.map((item) => item.id === booking.id ? booking : item)
            : [booking, ...sebelumnya])
    }

    async function simpanBooking(data) {
        const booking = await buatBookingAdmin({
            patient: data.patient,
            layananKode: katalog.layanan.find((item) => item.nama === data.service)?.kode,
            dokterId: katalog.petugas.find((item) => item.nama === data.assignee)?.id,
            date: data.date,
            time: data.time,
            notes: data.notes.trim(),
        })
        terapkan(booking)
        setFormTerbuka(false)
        setPesan(`Booking ${booking.id} berhasil dibuat`)
        setTanggalAktif(booking.date)
    }

    async function ubahStatus(id, status) {
        try {
            terapkan(await ubahStatusBooking(id, status))
            setPesan(`Status booking ${id} diperbarui menjadi ${STATUS[status]}`)
        } catch (error) {
            setPesan(pesanGalat(error))
        }
    }

    async function jadwalUlang(id, jadwal) {
        const booking = await ubahJadwalBooking(id, {
            layananKode: katalog.layanan.find((item) => item.nama === jadwal.service)?.kode,
            date: jadwal.date,
            time: jadwal.time,
            dokterId: jalurLayanan(katalog, jadwal.service) === 'grooming'
                ? null
                : jadwal.assignee ? katalog.petugas.find((item) => item.nama === jadwal.assignee)?.id : undefined,
        })
        terapkan(booking)
        setPesan(`Jadwal booking ${id} berhasil diubah`)
    }

    function tampilkanDetail(booking) {
        setDetailId(booking.id)
    }

    return (
        <div className="booking-page">
            <header className="booking-header">
                <div>
                    <h1>Booking</h1>
                    <p>Kelola jadwal janji temu klinik, konfirmasi reservasi WhatsApp, dan antrean layanan</p>
                </div>
                <div className="booking-header-actions">
                    <button className="booking-primary" onClick={() => setFormTerbuka(true)}>
                        <FiPlus /> Buat Booking
                    </button>
                </div>
            </header>

            {galatMuat && (
                <div className="booking-alert" role="alert">
                    <span>{galatMuat}</span>
                </div>
            )}

            {pesan && (
                <div className="booking-alert" role="status">
                    <span>{pesan}</span>
                    <button onClick={() => setPesan('')} aria-label="Tutup notifikasi"><FiX /></button>
                </div>
            )}

            <section className="booking-summary" aria-label="Ringkasan booking">
                <Summary icon={<FiCalendar />} label="Terjadwal dan Ditangani" value={`${ringkasan.terjadwalDitangani} jadwal`} />
                <Summary icon={<FiClock />} label="Menunggu Konfirmasi" value={`${ringkasan.menunggu} jadwal`} />
                <Summary icon={<FiCheck />} label="Selesai" value={`${ringkasan.selesai} jadwal`} />
                <Summary icon={<FiX />} label="Dibatalkan" value={`${ringkasan.dibatalkan} jadwal`} />
            </section>

            <section className="booking-directory">
                <div className="booking-toolbar">
                    <div className="booking-search-group">
                        <div className="booking-date-controls">
                            <LocalizedDateInput
                                className="booking-date-input"
                                value={tanggalAktif}
                                onChange={setTanggalAktif}
                                ariaLabel="Pilih tanggal booking"
                            />
                        </div>
                        <label className="booking-search">
                            <FiSearch aria-hidden="true" />
                            <input
                                value={keyword}
                                onChange={(event) => setKeyword(event.target.value)}
                                placeholder="Cari kode booking, nama hewan, pemilik, atau dokter..."
                                aria-label="Cari booking"
                            />
                        </label>
                    </div>
                    <div className="booking-filters" aria-label="Filter status booking">
                        {[
                            { value: 'semua', label: 'Semua' },
                            { value: 'menunggu_konfirmasi', label: 'Menunggu Konfirmasi' },
                            { value: 'terjadwal', label: 'Terjadwal' },
                            { value: 'selesai', label: 'Selesai' },
                            { value: 'dibatalkan', label: 'Dibatalkan' },
                        ].map((filter) => (
                            <button
                                key={filter.value}
                                className={filterStatus === filter.value ? 'aktif' : ''}
                                onClick={() => setFilterStatus(filter.value)}
                                aria-pressed={filterStatus === filter.value}
                            >
                                {filter.label}
                            </button>
                        ))}
                    </div>
                </div>

                <div className="booking-table-wrap">
                    <table className="booking-table">
                        <thead>
                            <tr>
                                <th>Kode & Waktu</th>
                                <th>Pasien & Pemilik</th>
                                <th>Layanan & Keluhan</th>
                                <th>Dokter / Petugas</th>
                                <th>Sumber</th>
                                <th>Status</th>
                                <th>Aksi</th>
                            </tr>
                        </thead>
                        <tbody>
                            {bookingTampil.length === 0 ? (
                                <tr><td className="booking-empty" colSpan="7">{memuat ? 'Memuat data booking...' : 'Tidak ada booking untuk filter ini.'}</td></tr>
                            ) : bookingTampil.map((booking) => (
                                <tr key={booking.id}>
                                    <td>
                                        <strong className="booking-code">{booking.id}</strong>
                                        <small>{tanggalPanjang(booking.date)} · {booking.time}</small>
                                    </td>
                                    <td>
                                        <strong className="booking-cell-main">{booking.patient.name} · {booking.patient.species}</strong>
                                        <small>{booking.patient.owner_name} · {booking.patient.owner_phone}</small>
                                    </td>
                                    <td>
                                        <strong className="booking-cell-main">{booking.service}</strong>
                                        <small className="booking-note" title={booking.notes || 'Tidak ada catatan'}>{booking.notes || 'Tidak ada catatan'}</small>
                                    </td>
                                    <td>{booking.assignee}</td>
                                    <td><SourceBadge source={booking.source} /></td>
                                    <td><StatusBadge status={booking.status} /></td>
                                    <td>
                                        <div className="booking-row-actions">
                                            {booking.status === 'menunggu_konfirmasi' ? (
                                            <button className="booking-outline booking-confirm" onClick={() => tampilkanDetail(booking)}>
                                                    Konfirmasi
                                                </button>
                                            ) : booking.status !== 'dibatalkan' ? (
                                                <button className="booking-outline" onClick={() => tampilkanDetail(booking)}>Detail</button>
                                            ) : null}
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </section>

            {formTerbuka && (
                <FormDrawer
                    patients={pasienList}
                    katalog={katalog}
                    bookings={bookings}
                    initialPatientId={pasienIdAwal}
                    onClose={() => setFormTerbuka(false)}
                    onSave={simpanBooking}
                />
            )}
            {detail && (
                <DetailDrawer
                    key={detail.id}
                    booking={detail}
                    katalog={katalog}
                    bookings={bookings}
                    onClose={() => setDetailId(null)}
                    onChangeStatus={(status) => ubahStatus(detail.id, status)}
                    onReschedule={(schedule) => jadwalUlang(detail.id, schedule)}
                    onTagihan={() => navigate('/tagihan/baru', {
                        state: { pasienId: detail.patient.id, bookingId: detail.id, bookingDraft: detail },
                    })}
                />
            )}
        </div>
    )
}

function Summary({ icon, label, value }) {
    return (
        <article className="booking-summary-card">
            <div className="booking-summary-heading">
                <span>{label}</span>
                <span className="booking-summary-icon">{icon}</span>
            </div>
            <strong>{value}</strong>
        </article>
    )
}

function StatusBadge({ status }) {
    return <span className={`booking-status ${status}`}>{STATUS[status] || status}</span>
}

function labelPeranSumber(source) {
    const role = typeof source === 'string'
        ? (source === 'WhatsApp AI' ? 'ai' : source.toLowerCase())
        : source?.role || 'ai'
    return role === 'ai' ? 'AI' : role === 'dokter' ? 'Dokter' : 'Admin'
}

function sumberLengkap(source) {
    const role = labelPeranSumber(source)
    const name = typeof source === 'string'
        ? (source === 'WhatsApp AI' ? 'Clover AI' : source)
        : source?.name || 'Clover AI'
    return `${role} · ${name}`
}

function SourceBadge({ source }) {
    const role = typeof source === 'string'
        ? (source === 'WhatsApp AI' ? 'ai' : source.toLowerCase())
        : source?.role || 'ai'
    const roleLabel = labelPeranSumber(source)
    const name = typeof source === 'string'
        ? (source === 'WhatsApp AI' ? 'Clover AI' : source)
        : source?.name || 'Clover AI'
    return (
        <span className={`booking-source ${role}`}>
            {role === 'ai' && <FiMessageCircle />}
            {roleLabel} · {name}
        </span>
    )
}

function Drawer({ title, subtitle, onClose, children, className = '' }) {
    return (
        <div className="booking-overlay" onMouseDown={onClose}>
            <section
                className={`booking-drawer ${className}`}
                role="dialog"
                aria-modal="true"
                aria-label={title}
                onMouseDown={(event) => event.stopPropagation()}
            >
                <header className="booking-drawer-header">
                    <div>
                        <h2>{title}</h2>
                        {subtitle && <p>{subtitle}</p>}
                    </div>
                    <button className="booking-close" onClick={onClose} aria-label="Tutup drawer"><FiX /></button>
                </header>
                {children}
            </section>
        </div>
    )
}

function FormDrawer({ patients, katalog, bookings, initialPatientId, onClose, onSave }) {
    const [patientId, setPatientId] = useState(initialPatientId)
    const [service, setService] = useState('')
    const [assignee, setAssignee] = useState('')
    const [date, setDate] = useState('')
    const [time, setTime] = useState('')
    const [notes, setNotes] = useState('')
    const [error, setError] = useState('')
    const [saving, setSaving] = useState(false)

    const layananTersedia = daftarLayananTersedia(katalog, bookings, date, time)
    const slotTersedia = daftarSlotTersedia(katalog, bookings, service, date)
    const petugasTersedia = slotTersedia.includes(time)
        ? daftarPetugasTersedia(katalog, bookings, service, date, time)
        : []
    const pasienDipilih = patients.find((patient) => patient.id === patientId)
    const phone = pasienDipilih?.owner_phone || ''

    function ubahLayanan(value) {
        setService(value)
        setTime('')
        setAssignee('')
    }

    function ubahTanggal(value) {
        setDate(value)
        setTime('')
        setAssignee('')
        if (service && !daftarLayananTersedia(katalog, bookings, value, '').includes(service)) {
            setService('')
        }
    }

    async function submit(event) {
        event.preventDefault()
        setError('')
        const patient = patients.find((item) => item.id === patientId)
        if (!patient) {
            setError('Pilih pasien yang terdaftar terlebih dahulu.')
            return
        }

        // Dokter / petugas wajib dipilih kalau ada yang tersedia untuk layanan ini
        if (!service || !date || !slotTersedia.includes(time) ||
            (petugasTersedia.length > 0 && !petugasTersedia.some((person) => person.nama === assignee))) {
            setError('Pilih layanan, tanggal, slot yang tersedia, dan dokter / petugas.')
            return
        }

        setSaving(true)
        try {
            await onSave({
                patient,
                service,
                assignee,
                date,
                time,
                notes,
            })
        } catch (error) {
            setError(pesanGalat(error) || 'Booking belum berhasil disimpan. Silakan coba kembali.')
            setSaving(false)
        }
    }

    return (
        <Drawer title="Buat Booking" subtitle="Atur pasien, layanan, dan jadwal kunjungan" onClose={onClose} className="booking-form-drawer">
            <form className="booking-form" onSubmit={submit}>
                <div className="booking-form-content">
                    <section className="booking-form-section">
                        <div className="booking-form-grid booking-form-primary-fields">
                            <label className="booking-field">
                                Pilih Pasien *
                                <select className="booking-patient-select" value={patientId} onChange={(event) => setPatientId(event.target.value)} required>
                                    <option value="" disabled>Pilih pasien</option>
                                    {patients.map((patient) => (
                                        <option key={patient.id} value={patient.id}>{patient.name} · {patient.species} · {patient.owner_name}</option>
                                    ))}
                                </select>
                            </label>
                            <div className="booking-field booking-owner-contact">
                                <span>Kontak Pemilik</span>
                                {phone
                                    ? <span className="booking-owner-contact-value" aria-live="polite">{phone}</span>
                                    : <span className="booking-owner-contact-value booking-placeholder" aria-live="polite">08xxxxxxxxxx</span>}
                            </div>
                        </div>
                        <div className="booking-form-grid booking-form-fields">
                            <label className="booking-field">Jenis Layanan *
                                <select value={service} onChange={(event) => ubahLayanan(event.target.value)} required>
                                    <option value="" disabled>Pilih layanan</option>
                                    {layananTersedia.map((item) => <option key={item} value={item}>{item}</option>)}
                                </select>
                            </label>
                            <label className="booking-field">Tanggal Kunjungan *
                                <LocalizedDateInput
                                    className="booking-form-date"
                                    min={tanggalLokal()}
                                    required
                                    value={date}
                                    onChange={ubahTanggal}
                                    ariaLabel="Tanggal kunjungan"
                                />
                            </label>
                        </div>
                        <div className="booking-form-grid booking-form-fields">
                            <label className="booking-field">Slot Jam *
                                <select value={time} onChange={(event) => { setTime(event.target.value); setAssignee('') }} required disabled={!service || !date || !slotTersedia.length}>
                                    <option value="" disabled>00:00</option>
                                    {slotTersedia.map((slot) => <option key={slot} value={slot}>{slot}</option>)}
                                </select>
                                {service && date && !slotTersedia.length && <small>Tidak ada slot tersedia untuk layanan dan tanggal ini.</small>}
                            </label>
                            {jalurLayanan(katalog, service) === 'grooming' ? (
                                <div className="booking-field">
                                    <span>Petugas Grooming</span>
                                    <small>Penugasan groomer belum tersedia pada data booking.</small>
                                </div>
                            ) : (
                                <label className="booking-field">Dokter Pemeriksa *
                                    <select value={assignee} onChange={(event) => setAssignee(event.target.value)} required disabled={!petugasTersedia.length}>
                                        <option value="" disabled>Pilih dokter</option>
                                        {petugasTersedia.map((person) => <option key={person.nama} value={person.nama}>{person.nama}</option>)}
                                    </select>
                                </label>
                            )}
                        </div>
                        <label className="booking-field">Keluhan / Catatan Reservasi
                            <textarea rows="2" value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Catatan singkat dari pemilik atau chatbot" />
                        </label>
                    </section>
                    {error && <p className="booking-form-error" role="alert">{error}</p>}
                </div>
                <footer className="booking-form-footer">
                    <button type="button" className="booking-cancel" onClick={onClose} disabled={saving}>Batal</button>
                    <button type="submit" className="booking-primary" disabled={saving}>{saving ? 'Menyimpan...' : 'Simpan Booking'}</button>
                </footer>
            </form>
        </Drawer>
    )
}

function DetailDrawer({ booking, katalog, bookings, onClose, onChangeStatus, onReschedule, onTagihan }) {
    const [date, setDate] = useState('')
    const [time, setTime] = useState('')
    const [service, setService] = useState('')
    const [assignee, setAssignee] = useState('')
    const [tab, setTab] = useState('jadwal')
    const [error, setError] = useState('')
    const isGrooming = jalurLayanan(katalog, booking.service) === 'grooming'
    const phone = booking.patient.owner_phone || ''
    const whatsapp = phone.replace(/\D/g, '').replace(/^0/, '62')
    const slotTersedia = daftarSlotTersedia(katalog, bookings, service, date, booking.id)
    const waktuTersedia = slotTersedia.includes(time)
    const layananTersedia = daftarLayananTersedia(katalog, bookings, date, waktuTersedia ? time : '', booking.id)
    const petugasTersedia = waktuTersedia
        ? daftarPetugasTersedia(katalog, bookings, service, date, time, booking.id)
        : []
    const tampilkanReschedule = booking.status !== 'selesai'
    const bisaReschedule = tampilkanReschedule && booking.status !== 'dibatalkan'
    const tabReschedule = tab === 'reschedule' && bisaReschedule
    const nextStatus = {
        terjadwal: { status: 'selesai', label: 'Tandai Selesai' },
        menunggu_konfirmasi: { status: 'terjadwal', label: 'Konfirmasi Booking' },
    }[booking.status]

    function ubahTanggal(value) {
        setDate(value)
        setTime('')
        setAssignee('')
        if (service && !daftarLayananTersedia(katalog, bookings, value, '', booking.id).includes(service)) {
            setService('')
        }
    }

    function ubahLayanan(value) {
        setService(value)
        setTime('')
        setAssignee('')
    }

    async function reschedule() {
        if (!service || !date || !slotTersedia.includes(time) ||
            (petugasTersedia.length > 0 && !petugasTersedia.some((person) => person.nama === assignee))) {
            setError('Pilih layanan, tanggal, slot yang tersedia, dan dokter / petugas.')
            return
        }
        setError('')
        try {
            await onReschedule({ date, time, service, assignee })
            setTab('jadwal')
        } catch (error) {
            setError(pesanGalat(error))
        }
    }

    return (
        <Drawer title={booking.id} subtitle={`Dibuat ${new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(booking.createdAt))}`} onClose={onClose} className="booking-detail-drawer">
            <div className="booking-detail-layout">
                <div className="booking-detail-content">
                <div className="booking-detail-tabs" role="tablist" aria-label="Jadwal booking">
                    <button type="button" role="tab" aria-selected={!tabReschedule} className={!tabReschedule ? 'aktif' : ''} onClick={() => setTab('jadwal')}>Jadwal Saat Ini</button>
                    {tampilkanReschedule && (
                        <button type="button" role="tab" aria-selected={tabReschedule} className={tabReschedule ? 'aktif' : ''} onClick={() => setTab('reschedule')} disabled={!bisaReschedule}>Reschedule</button>
                    )}
                </div>

                {!tabReschedule ? (
                    <>
                        <section className="booking-detail-card">
                            <div className="booking-detail-pet">
                                <span className="booking-pet-avatar">{booking.patient.species === 'Kucing' ? '🐈' : booking.patient.species === 'Anjing' ? '🐕' : '🐾'}</span>
                                <div className="booking-detail-pet-info">
                                    <div className="booking-detail-pet-heading">
                                        <strong>{booking.patient.name}</strong>
                                        <StatusBadge status={booking.status} />
                                    </div>
                                    <span className="booking-detail-pet-subtitle">{booking.patient.species} · Pemilik {booking.patient.owner_name}</span>
                                </div>
                            </div>
                            <div className="booking-detail-grid">
                                <div><span>Layanan</span><strong>{booking.service}</strong></div>
                                <div>
                                    <span>Kontak Pemilik</span>
                                    {phone
                                        ? <a href={`https://wa.me/${whatsapp}`} target="_blank" rel="noreferrer">{phone}</a>
                                        : <strong>Belum dicatat</strong>}
                                </div>
                                <div><span>Dokter / Petugas</span><strong>{booking.assignee}</strong></div>
                                <div><span>Sumber</span><strong>{sumberLengkap(booking.source)}</strong></div>
                                <div><span>Tanggal</span><strong>{formatTanggalInput(booking.date)}</strong></div>
                                <div><span>Jam</span><strong>{booking.time}</strong></div>
                            </div>
                        </section>

                        <section className="booking-complaint">
                            <h3>Keluhan / Catatan Reservasi</h3>
                            <p>{booking.notes || 'Tidak ada catatan dari pemilik.'}</p>
                        </section>
                    </>
                ) : (
                    <section className="booking-reschedule">
                        <div className="booking-detail-card booking-reschedule-summary">
                            <div className="booking-detail-pet">
                                <span className="booking-pet-avatar">{booking.patient.species === 'Kucing' ? '🐈' : booking.patient.species === 'Anjing' ? '🐕' : '🐾'}</span>
                                <div className="booking-detail-pet-info">
                                    <div className="booking-detail-pet-heading">
                                        <strong>{booking.patient.name}</strong>
                                        <StatusBadge status={booking.status} />
                                    </div>
                                    <span className="booking-detail-pet-subtitle">{booking.patient.species} · Pemilik {booking.patient.owner_name}</span>
                                </div>
                            </div>
                            <div className="booking-detail-grid booking-reschedule-meta">
                                <div>
                                    <span>Kontak Pemilik</span>
                                    {phone
                                        ? <a href={`https://wa.me/${whatsapp}`} target="_blank" rel="noreferrer">{phone}</a>
                                        : <strong>Belum dicatat</strong>}
                                </div>
                                <div><span>Sumber</span><strong>{sumberLengkap(booking.source)}</strong></div>
                            </div>
                        </div>
                        <div className="booking-detail-card booking-reschedule-form-card">
                            <h3>Jadwal Baru</h3>
                            <div className="booking-form-grid booking-form-fields">
                                <label className="booking-field">Layanan *
                                    <select value={service} onChange={(event) => ubahLayanan(event.target.value)} required>
                                        <option value="" disabled>Pilih layanan</option>
                                        {layananTersedia.map((item) => <option key={item} value={item}>{item}</option>)}
                                    </select>
                                </label>
                                <label className="booking-field">Tanggal Kunjungan *
                                    <LocalizedDateInput
                                        className="booking-form-date"
                                        min={tanggalLokal()}
                                        required
                                        value={date}
                                        onChange={ubahTanggal}
                                        ariaLabel="Tanggal reschedule"
                                    />
                                </label>
                            </div>
                            <div className="booking-form-grid booking-form-fields">
                                <label className="booking-field">Slot Jam *
                                    <select value={waktuTersedia ? time : ''} onChange={(event) => { setTime(event.target.value); setAssignee('') }} required disabled={!service || !date || !slotTersedia.length}>
                                        <option value="" disabled>00:00</option>
                                        {slotTersedia.map((slot) => <option key={slot} value={slot}>{slot}</option>)}
                                    </select>
                                    {service && date && !slotTersedia.length && <small>Tidak ada slot tersedia untuk layanan dan tanggal ini.</small>}
                                </label>
                                {jalurLayanan(katalog, service) === 'grooming' ? (
                                    <div className="booking-field">
                                        <span>Petugas Grooming</span>
                                        <small>Penugasan groomer belum tersedia pada data booking.</small>
                                    </div>
                                ) : (
                                    <label className="booking-field">Dokter Pemeriksa *
                                        <select value={assignee} onChange={(event) => setAssignee(event.target.value)} required disabled={!petugasTersedia.length}>
                                            <option value="" disabled>Pilih dokter</option>
                                            {petugasTersedia.map((person) => <option key={person.nama} value={person.nama}>{person.nama}</option>)}
                                        </select>
                                    </label>
                                )}
                            </div>
                            {error && <p className="booking-form-error" role="alert">{error}</p>}
                        </div>
                    </section>
                )}

                </div>
                <footer className="booking-workflow">
                    {tab === 'reschedule' ? (
                        <>
                            <button type="button" className="booking-cancel" onClick={() => setTab('jadwal')}>Kembali</button>
                            <button type="button" className="booking-primary" onClick={reschedule}>Simpan Booking</button>
                        </>
                    ) : (
                        <>
                            {!['selesai', 'dibatalkan'].includes(booking.status) && (
                                <button className="booking-cancelled-action" onClick={() => onChangeStatus('dibatalkan')}>Batalkan Booking</button>
                            )}
                            {isGrooming && booking.status !== 'selesai' && (
                                <button className="booking-outline" onClick={onTagihan}>Buat Tagihan</button>
                            )}
                            {nextStatus && <button className="booking-primary" onClick={() => onChangeStatus(nextStatus.status)}>{nextStatus.label}</button>}
                        </>
                    )}
                </footer>
            </div>
        </Drawer>
    )
}

export default Booking
