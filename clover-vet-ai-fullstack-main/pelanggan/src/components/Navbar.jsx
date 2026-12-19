import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import logo from "../assets/images/logo-clover.png";
import { FiMenu } from "react-icons/fi";
import './Navbar.css'

const menus = [
    { to: '/', hash: '', label: 'Beranda' },
    { to: '/#fasilitas', hash: '#fasilitas', label: 'Fasilitas' },
    { to: '/#layanan', hash: '#layanan', label: 'Layanan' },
    { to: '/#ulasan', hash: '#ulasan', label: 'Ulasan' },
]

function Navbar() {
    const [open, setOpen] = useState(false)
    const [activeHash, setActiveHash] = useState('')
    const location = useLocation()

    useEffect(() => {
        if (location.pathname !== '/') {
            setActiveHash('')
            return
        }

        const updateActiveSection = () => {
            const navbarHeight = document.querySelector('.navbar')?.getBoundingClientRect().height ?? 64
            const activationLine = navbarHeight + 32
            const sectionIds = ['fasilitas', 'layanan', 'ulasan']
            let currentHash = ''

            for (const id of sectionIds) {
                const section = document.getElementById(id)
                if (section && section.getBoundingClientRect().top <= activationLine) {
                    currentHash = `#${id}`
                }
            }

            setActiveHash((current) => current === currentHash ? current : currentHash)
        }

        if (location.hash) {
            setActiveHash(location.hash)
        }
        updateActiveSection()
        window.addEventListener('scroll', updateActiveSection, { passive: true })
        window.addEventListener('resize', updateActiveSection)

        return () => {
            window.removeEventListener('scroll', updateActiveSection)
            window.removeEventListener('resize', updateActiveSection)
        }
    }, [location.pathname, location.hash])

    return (
        <header className="navbar">
            <div className="container navbar-inner">
                <Link to="/" className="navbar-logo" onClick={() => setOpen(false)}>
                    <img src={logo} alt="" className="navbar-logo-icon" />
                    Clover Vet Pamulang
                </Link>

                <button
                className="navbar-toggle"
                onClick={() => setOpen(!open)}
                aria-label="Buka Menu"
                >
                    <FiMenu />
                </button>

                <nav className={`navbar-menu ${open ? 'open' : ''}`}>
                    {menus.map((menu) => (
                        <Link
                            key={menu.to}
                            to={menu.to}
                            className={location.pathname === '/' && activeHash === menu.hash ? 'active' : undefined}
                            aria-current={
                                location.pathname === '/' && activeHash === menu.hash
                                    ? menu.hash ? 'location' : 'page'
                                    : undefined
                            }
                            onClick={() => setOpen(false)}
                        >
                            {menu.label}
                        </Link>
                    ))}
                    <Link to="/login" className="navbar-login-link" onClick={() => setOpen(false)}>
                        Masuk Staf
                    </Link>
                </nav>
            </div>
        </header>
    )
}

export default Navbar