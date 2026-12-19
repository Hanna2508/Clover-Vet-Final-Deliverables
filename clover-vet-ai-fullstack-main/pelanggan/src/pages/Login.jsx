import { useState } from 'react'
import { Link } from 'react-router-dom'
import { handleLogin, getAdminUrl } from '../services/authService'
import './Login.css'

function Login() {
    // const [email, setEmail] = useState('')
    const [namaPengguna, setNamaPengguna] = useState('')
    const [password, setPassword] = useState('')
    const [error, setError] = useState('')
    const [loading, setLoading] = useState(false)

    async function submit(event) {
        event.preventDefault()
        setError('')
        setLoading(true)
        try {
            const session = 
            // await handleLogin(email, password)
            await handleLogin(namaPengguna, password)
            window.location.assign(getAdminUrl(session))
        } catch (loginError) {
            setError(loginError.message)
            setLoading(false)
        }
    }

    return (
        <main className="staff-login">
            <section className="staff-login-card">
                <Link to="/" className="staff-login-brand">Clover Vet Pamulang</Link>
                <h1>Masuk Staf</h1>
                <p className="staff-login-intro">Gunakan akun staf untuk membuka dashboard klinik.</p>
                <form onSubmit={submit}>
                    {/* <label htmlFor="staff-email">Email</label>
                    <input
                        id="staff-email"
                        type="email"
                        autoComplete="username"
                        value={email}
                        onChange={(event) => setEmail(event.target.value)}
                        required
                    /> */}
                    <label htmlFor="staff-username">Nama pengguna</label>
                    <input
                        id="staff-username"
                        type="text"
                        autoComplete="username"
                        value={namaPengguna}
                        onChange={(event) => setNamaPengguna(event.target.value)}
                        required
                    />
                    <label htmlFor="staff-password">Password</label>
                    <input
                        id="staff-password"
                        type="password"
                        autoComplete="current-password"
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                        required
                    />
                    {error && <p className="staff-login-error" role="alert">{error}</p>}
                    <button className="staff-login-submit" type="submit" disabled={loading}>
                        {loading ? 'Memeriksa...' : 'Masuk'}
                    </button>
                </form>
                <Link to="/" className="staff-login-back">Kembali ke halaman utama</Link>
            </section>
        </main>
    )
}

export default Login
