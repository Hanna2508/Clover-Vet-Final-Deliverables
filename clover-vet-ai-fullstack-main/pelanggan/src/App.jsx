// import { useEffect } from 'react'
import { Routes, Route } from 'react-router-dom'
// import { clearCustomerSession } from './services/authService'
import Layout from './components/Layout.jsx'
import Beranda from './pages/Beranda.jsx'
import Layanan from './pages/Layanan.jsx'
import Fasilitas from './pages/Fasilitas.jsx'
import Dokter from './pages/Dokter.jsx'
import Login from './pages/Login.jsx'
import NotFound from './pages/NotFound.jsx'

function App() {
    // useEffect(() => {
    //     const url = new URL(window.location.href)
    //     if (url.searchParams.get('logout') === '1') {
    //         clearCustomerSession()
    //         window.history.replaceState(null, '', `${url.pathname}${url.hash}`)
    //     }
    // }, [])

    return (
        <Routes>
            <Route path="/login" element={<Login />} />
            <Route element={<Layout />}>
                <Route path="/" element={<Beranda />} />
                <Route path="/layanan" element={<Layanan />} />
                <Route path="/fasilitas" element={<Fasilitas />} />
                <Route path="/dokter" element={<Dokter />} />
                <Route path="*" element={<NotFound />} />
            </Route>
        </Routes>
    )
}

export default App