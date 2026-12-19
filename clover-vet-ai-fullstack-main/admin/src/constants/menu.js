import {
    FiHome, FiUsers, FiCalendar, FiFileText, 
    FiCreditCard, FiMessageCircle, FiDollarSign, FiLayers, FiBriefcase, FiFile,
} from 'react-icons/fi'

export const menu = [
    { to: '/dashboard', label: 'Dashboard', icon: FiHome },
    { to: '/pasien', label: 'Pasien', icon: FiUsers },
    { to: '/booking', label: 'Booking', icon: FiCalendar },
    { to: '/rekam-medis', label: 'Rekam Medis', icon: FiFileText },
    { to: '/tagihan', label: 'Tagihan', icon: FiCreditCard },
    { to: '/chatbot', label: 'Chatbot', icon: FiMessageCircle },
    { to: '/laporan-gaji', label: 'Laporan Gaji', icon: FiDollarSign },
    { to: '/slip-gaji', label: 'Slip Gaji', icon: FiFile },
    { to: '/layanan', label: 'Layanan', icon: FiLayers },
    { to: '/karyawan', label: 'Karyawan', icon: FiBriefcase },
]