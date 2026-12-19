import { Link } from "react-router-dom";
import { LuInstagram, LuMapPin, LuMail } from "react-icons/lu";
import { FaWhatsapp } from "react-icons/fa";
import logo from "../assets/images/logo-clover.png";
import { WA_LINK, kontak, sosmed, layananFooter, formatTelepon } from "../constants/kontak";
import './Footer.css'

function Footer() {
    return (
        <footer className="footer">
            <div className="container footer-grid">
                <div>
                    <div className="footer-brand">
                        <img src={logo} alt="" className="footer-brand-icon" />
                        <div>
                            <h3 className="footer-logo">Clover Vet</h3>
                            <p className="footer-sub">Pamulang</p>
                        </div>
                    </div>
                    <p className="footer-description">
                        Rawat anabul sepenuh hati, agar
                        <br />
                        sehat dan bahagia. Karena mereka
                        <br />
                        juga keluarga.
                    </p>
                </div>

                <div>
                    <h4>Navigasi</h4>
                    <ul>
                        <li><Link to="/">Beranda</Link></li>
                        <li><Link to="/layanan">Layanan</Link></li>
                        <li><Link to="/fasilitas">Fasilitas</Link></li>
                        <li><Link to="/dokter">Dokter & Ulasan</Link></li>
                        <li><a href={WA_LINK} target="_blank" rel="noopener noreferrer">Buat Janji Temu</a></li>
                    </ul>
                </div>

                <div>
                    <h4>Layanan Kami</h4>
                    <ul>
                        {layananFooter.map((nama) => (
                            <li key={nama}>{nama}</li>
                        ))}
                    </ul>
                </div>

                <div>
                    <h4>Kontak</h4>
                    <ul className="footer-kontak">
                        <li>
                            <LuInstagram aria-hidden="true" />
                            <a href={sosmed.instagram} target="_blank" rel="noopener noreferrer">
                                @clover.vet
                            </a>
                        </li>
                        <li>
                            <FaWhatsapp aria-hidden="true" />
                            <a href={WA_LINK} target="_blank" rel="noopener noreferrer">
                                {formatTelepon(kontak.telepon)}
                            </a>
                        </li>
                        <li>
                            <LuMail aria-hidden="true" />
                            <a href={`mailto:${kontak.email}`}>{kontak.email}</a>
                        </li>
                        <li>
                            <LuMapPin aria-hidden="true" />
                            <a
                                href={kontak.maps}
                                target="_blank"
                                rel="noopener noreferrer"
                            >
                                {kontak.alamat}
                            </a>
                        </li>
                    </ul>
                </div>
            </div>

            <p className="footer-copy">© 2026 Clover Vet Pamulang. All rights reserved.</p>
        </footer>
    )
}

export default Footer