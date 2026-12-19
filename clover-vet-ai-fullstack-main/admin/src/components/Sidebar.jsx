import { useEffect, useState } from 'react'
import { NavLink } from "react-router-dom";
import { menu } from "../constants/menu";
import { getPercakapanList } from "../services/chatbotService";
import { useAuth } from './useAuth'
// import { canAccessPath, getCustomerLogoutUrl } from '../services/mockAuth'
import { canAccessPath, getCustomerUrl } from '../services/akses'
import { FiLogOut } from 'react-icons/fi'
import './Sidebar.css'

const JEDA_REFRESH_MS = 3000

function Sidebar() {
    const [jumlahPerluDibalas, setJumlahPerluDibalas] = useState(0)
    const { user, logout } = useAuth()

    function handleLogout() {
        logout()
        window.location.replace(getCustomerUrl())
    }

    useEffect(() => {
        let aktif = true
        let sedangMuat = false

        async function muatJumlahPerluDibalas() {
            if (sedangMuat) return
            sedangMuat = true

            try {
                const percakapan = await getPercakapanList()
                if (aktif) {
                    setJumlahPerluDibalas(percakapan.filter((item) =>
                        item.handover && item.pesan_terakhir?.pengirim === 'pelanggan'
                    ).length)
                }
            } catch (error) {
                console.error('Gagal memuat jumlah chat yang perlu dibalas.', error)
            } finally {
                sedangMuat = false
            }
        }

        muatJumlahPerluDibalas()
        const timer = window.setInterval(() => {
            if (!document.hidden) muatJumlahPerluDibalas()
        }, JEDA_REFRESH_MS)

        return () => {
            aktif = false
            window.clearInterval(timer)
        }
    }, [])

    return (
        <aside className="sidebar">
            <div className="sidebar-logo">
                Clover Vet
                <span>Admin Dashboard</span>
            </div>

            <div className="sidebar-content">
                <nav className="sidebar-menu">
                {menu.filter(({ to }) => canAccessPath(user.role, to)).map(({ to, label, icon: Icon }) => (  
                    <NavLink key={to} to={to} className="sidebar-link">
                        <Icon />
                        <span>{label}</span>
                        {to === '/chatbot' && jumlahPerluDibalas > 0 && (
                            <span
                                className="sidebar-badge"
                                aria-label={`${jumlahPerluDibalas} percakapan perlu dibalas`}
                                title={`${jumlahPerluDibalas} percakapan perlu dibalas`}
                            >
                                {jumlahPerluDibalas}
                            </span>
                        )}
                    </NavLink>
                ))}
                </nav>
                <button className="sidebar-logout" type="button" onClick={handleLogout}>
                    <FiLogOut aria-hidden="true" />
                    <span>Logout</span>
                </button>
            </div>
        </aside>
    )
}

export default Sidebar