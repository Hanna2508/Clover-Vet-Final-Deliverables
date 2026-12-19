import { Link } from "react-router-dom";
import './NotFound.css'

function NotFound() {
    return (
        <section className="section">
            <div className="container notfound">
                <p className="notfound-kode">404</p>
                <h1 className="section-title">Halaman Tidak Ditemukan</h1>
                <p className="section-subtitle">
                    Sepertinya halaman yang kamu cari sudah pindah atau tidak ada.
                </p>
                <Link to="/" className="btn-primary">
                    Kembali ke Beranda
                </Link>
            </div>
        </section>
    )
}

export default NotFound