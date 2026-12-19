import { Link } from "react-router-dom";

function NotFound() {
    return (
        <div style={{ textAlign: 'center', marginTop: 120 }}>
            <h1>404</h1>
            <p style={{ margin: '12px 0 24px' }}>Halaman tidak ditemukan.</p>
            <Link to="/dashboard" className="btn-primary">Kembali ke Dashboard</Link>
        </div>
    )
}

export default NotFound