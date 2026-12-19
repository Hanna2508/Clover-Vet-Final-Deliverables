import { Outlet } from "react-router-dom";
import Navbar from './Navbar.jsx'
import Footer from './Footer.jsx'
import ScrollToTop from "./ScrollToTop.jsx";

function Layout() {
    return (
        <div className="layout">
            <ScrollToTop />
            <Navbar />
            <main>
                <Outlet />
            </main>
            <Footer />
        </div>
    )
}

export default Layout