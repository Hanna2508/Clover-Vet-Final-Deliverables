import { Routes, Route, Navigate } from "react-router-dom";
import AdminLayout from './components/AdminLayout.jsx'
import Login from './pages/Login.jsx'
import Dashboard from './pages/Dashboard.jsx'
import Pasien from './pages/Pasien.jsx'
import Booking from './pages/Booking.jsx'
import RekamMedis from './pages/RekamMedis.jsx'
import Tagihan from './pages/Tagihan.jsx'
import TagihanForm from "./pages/TagihanForm.jsx";
import Chatbot from './pages/Chatbot.jsx'
import LaporanGaji from './pages/LaporanGaji.jsx'
import SlipGaji from './pages/SlipGaji.jsx'
import Layanan from './pages/Layanan.jsx'
import Karyawan from './pages/Karyawan.jsx'
import NotFound from './pages/NotFound.jsx'
import { AuthProvider } from './components/AuthContext.jsx'
import { RequireAuth, RequireAuthPage, RequireRole } from './components/ProtectedRoute.jsx'

function akses(path, page) {
  return <RequireRole path={path}>{page}</RequireRole>
}

function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/login" element={<Login />} />

        <Route element={<RequireAuth />}>
          <Route element={<AdminLayout />}>
            <Route path="/" element={<Navigate to="/dashboard" replace />} />
            <Route path="/dashboard" element={akses('/dashboard', <Dashboard />)} />
            <Route path="/pasien" element={akses('/pasien', <Pasien />)} />
            <Route path="/booking" element={akses('/booking', <Booking />)} />
            <Route path="/rekam-medis" element={akses('/rekam-medis', <RekamMedis />)} />
            <Route path="/tagihan" element={akses('/tagihan', <Tagihan />)} />
            <Route path="/tagihan/baru" element={akses('/tagihan', <TagihanForm />)} />
            <Route path="/tagihan/:id/edit" element={akses('/tagihan', <TagihanForm />)} />
            <Route path="/chatbot" element={akses('/chatbot', <Chatbot />)} />
            <Route path="/laporan-gaji" element={akses('/laporan-gaji', <LaporanGaji />)} />
            <Route path="/slip-gaji" element={akses('/slip-gaji', <SlipGaji />)} />
            <Route path="/layanan" element={akses('/layanan', <Layanan />)} />
            <Route path="/karyawan" element={akses('/karyawan', <Karyawan />)} />
          </Route>
        </Route>

        <Route path="*" element={<RequireAuthPage><NotFound /></RequireAuthPage>} />
      </Routes>
    </AuthProvider>
  )
}

export default App