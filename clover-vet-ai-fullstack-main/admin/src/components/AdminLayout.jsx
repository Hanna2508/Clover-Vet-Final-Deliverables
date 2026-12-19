import { Outlet } from "react-router-dom";
import Sidebar from "./Sidebar";
import ScrollToTop from "./ScrollToTop";
import './AdminLayout.css'

function AdminLayout() {
    return (
        <div className="admin-layout">
            <ScrollToTop />
            <Sidebar />
            <main className="admin-main">
                <Outlet />
            </main>
        </div>
    )
}

export default AdminLayout