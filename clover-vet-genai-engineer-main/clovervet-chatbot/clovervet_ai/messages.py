"""Template balasan Clovie. Semua kalimat tetap ada di satu file supaya tim UI/UX bisa
meninjau gaya bahasa tanpa membaca logika (Spesifikasi 6 poin 10).

Gaya bahasa mengikuti persona Clovie (AI-Sales-Agent, prompts/system.md bagian COMMUNICATION STYLE):
- seperti admin klinik di WhatsApp: ramah, peduli ke hewannya, tetap sopan. Formalitas 5/10.
- menyebut diri "saya" (bukan "aku"), menyapa "kak". Kata santai: buat, kalo, udah, aja, gimana, sampe, "yaa kak".
  Hindari yang terlalu formal ("untuk", "sudah", "bagaimana") dan terlalu gaul ("nih", "dong", "wkwk", "gaskeun").
- tanpa markdown dan tanpa bullet; tanda pisah panjang diganti koma. Daftar hanya di recap booking.
- emoji secukupnya: 😊 🙏 🥰 🥹 😅 🐾 (🐾 tidak untuk kondisi sakit/darurat).
- satu pertanyaan per balasan, ditaruh di akhir.
- "\n\n" memisahkan bubble chat. FS/WhatsApp mengirim tiap bubble sebagai pesan terpisah
  (lihat `ChatResult.bubbles`).
- nama pelanggan tidak dipakai di percakapan; hanya muncul di recap booking. Nama hewan boleh.

Satu aturan Clovie yang sengaja TIDAK diikuti: "jangan pernah mengaku AI". Clovie tidak menyebut dirinya
bot kalau tidak ditanya, tapi kalau pelanggan bertanya, jawabannya jujur (BOT_IDENTITY).
"""
from __future__ import annotations

from datetime import date, time, timedelta

BOT_NAME = "Clovie"

# ---------------------------------------------------------------- sapaan & penutup
GREETING = ("Halo kak, selamat {waktu} 😊 Saya Clovie dari Clover Vet Pamulang\n\n"
            "Ada yang bisa saya bantu kak? Mau tanya layanan buat anabulnya, jam & lokasi klinik, "
            "atau mau langsung booking jadwal? 🐾")
GREETING_AGAIN = "Iya kak, ada yang bisa saya bantu lagi? 😊"
GREETING_QR = ["Booking jadwal", "Info layanan", "Jam & lokasi"]
CLOSING = ("Sama-sama kak 😊 Semoga anabulnya sehat selalu yaa\n\n"
           "Kapan-kapan chat lagi ya kalo mau booking atau ada yang mau ditanyakan 🐾")
OPEN_CLOSING = "Ada lagi yang mau ditanyakan kak? 😊"

CLARIFY = ("Maaf kak, saya belum nangkep maksudnya 🙏\n\n"
           "Kakak mau tanya layanan, jam & lokasi klinik, atau mau booking jadwal?")
CLARIFY_QR = ["Booking jadwal", "Info layanan", "Jam & lokasi", "Hubungi admin"]

BOT_IDENTITY = (f"Iya kak, saya {BOT_NAME}, asisten otomatis Clover Vet Pamulang 😊\n\n"
                "Kalo kakak lebih nyaman ngobrol langsung sama admin, bilang aja ya kak, nanti saya sambungkan 🙏")

# ---------------------------------------------------------------- handover ke admin
_ADMIN_REPLIES_HERE = "Mohon tunggu sebentar ya kak, admin akan balas langsung di chat ini 🙏"
HANDOVER = "Baik kak, saya hubungkan ke admin kami sekarang ya 😊\n\n" + _ADMIN_REPLIES_HERE
HANDOVER_UNCLEAR = ("Mohon maaf kak, sepertinya saya belum bisa bantu dengan tepat 🙏\n\n"
                    "Saya hubungkan ke admin kami ya. " + _ADMIN_REPLIES_HERE)
HANDOVER_RESUME = (f"Kakak udah terhubung lagi sama {BOT_NAME}, asisten otomatis Clover Vet 😊\n\n"
                   "Ada yang bisa saya bantu kak?")
EXISTING_BOOKING_CHANGE = ("Baik kak, permintaan ubah atau batal booking-nya saya teruskan ke admin ya 😊\n\n"
                           "Admin kami yang akan memproses dan mengabari kakak di chat ini 🙏")
COMPLAINT = ("Mohon maaf banget ya kak 🥺🙏\n\n"
             "Saya hubungkan ke admin kami biar segera ditindaklanjuti ya kak. " + _ADMIN_REPLIES_HERE)

# ---------------------------------------------------------------- darurat & medis
# Setiap balasan yang mengarahkan pasien ke klinik menyebut nama klinik dan link Google Maps
# ({nama}, {alamat}, {maps} dari clinic_info.json): darurat, konsultasi "segera", booking berhasil, lokasi.
EMERGENCY = ("Kak, kondisi ini perlu segera ditangani dokter ya 🙏\n\n"
             "Mohon langsung dibawa ke {nama} sekarang kak, alamatnya {alamat}. "
             "Saya kabari tim kami supaya dokter siap ya kak 🙏\n\n"
             "Ini link Google Maps-nya: {maps}")
EMERGENCY_CLOSED = ("Kak, kondisi ini perlu segera ditangani dokter ya 🙏\n\n"
                    "Klinik saat ini sedang di luar jam operasional, saya hubungkan ke admin kami sekarang "
                    "buat penanganan darurat ya kak, admin akan balas langsung di chat ini 🙏")

MEDICAL = ("Baik kak, saya mengerti kakak pasti khawatir 🙏\n\n"
           "Buat keluhan, obat, atau dosis, anabulnya perlu diperiksa dokter dulu yaa kak, biar tau penyebabnya "
           "dan dapet penanganan yang tepat. Obat cuma bisa dikasih dokter setelah diperiksa{price}")
MEDICAL_PRICE = ", biaya konsultasi & pemeriksaannya {harga} 😊"
# aturan Clovie no. 5: saran ke dokter tidak diulang di giliran berikutnya
MEDICAL_SHORT = ("Mohon maaf kak, buat obat dan dosis harus diresepkan dokter setelah diperiksa ya, "
                 "biar aman dan sesuai penyebabnya 🙏")
MEDICAL_OFFER = "Mau saya bantu jadwalkan pemeriksaannya kak? 😊"

# keluhan setelah tindakan di klinik: kontrol pasca tindakan GRATIS, bukan konsultasi berbayar
POST_PROCEDURE = ("Saya mengerti kekhawatiran kakak 🙏\n\n"
                  "Anabulnya perlu dicek dokter kami ya kak biar bisa ditangani. Tenang aja, kontrol pasca tindakan "
                  "di Clover Vet GRATIS kalo keluhannya muncul maksimal {hari} hari setelah tindakan 😊")
POST_PROCEDURE_OFFER = "Mau saya bantu jadwalkan kontrolnya kak? 🙏"
POST_PROCEDURE_NOTE = "Kontrol pasca tindakan (gratis). Keluhan: {keluhan}"

# konsultasi singkat oleh Gemini (engine._consult): empati hanya di tanggapan pertama, saran ke dokter
# dan tawaran booking ditambahkan engine, bukan ditulis Gemini
CONSULT_EMPATHY = "Saya mengerti kakak pasti khawatir 🙏"
CONSULT_URGENT = ("Dari ceritanya, sebaiknya anabulnya dibawa ke dokter di {nama} hari ini ya kak 🙏\n\n"
                  "Ini link Google Maps-nya: {maps}")
CONSULT_FIRST_OFFER = ("Biar tau penyebab pastinya tetap perlu diperiksa dokter ya kak 🙏 "
                       "Mau saya bantu jadwalkan pemeriksaannya?")
CONSULT_NOTED = "Noted kak, makasih infonya 🙏 Biar lebih pasti kondisinya, tetap perlu dicek langsung sama dokter ya kak"
CONSULT_SOFT_OFFER ="Kalo mau diperiksa langsung sama dokter, bilang aja ya kak, nanti saya bantu jadwalkan 😊"

GRIEF = ("Turut berduka cita ya kak 🙏\n\n"
         "Terima kasih udah merawat anabulnya dengan penuh sayang. Kalo ada yang bisa kami bantu, "
         "kakak bisa chat saya kapan aja 🙏")
GOOD_NEWS = ("Seneng denger anabulnya udah sehat lagi kak 🥰\n\n"
             "Kalo butuh apa-apa lagi buat anabulnya, tinggal chat aja ya 😊🐾")

OUT_OF_SCOPE = ("Maaf kak, kalo soal itu saya kurang bisa bantu 😅\n\n"
                "Kalo ada yang mau ditanya soal layanan klinik atau mau booking buat anabulnya, saya siap bantu kak 😊")

# ---------------------------------------------------------------- informasi
PRICE_UNAVAILABLE = ("Maaf kak, daftar harganya lagi belum bisa saya buka sekarang 🙏\n\n"
                     "Boleh coba tanya lagi sebentar lagi ya kak, atau bilang \"admin\" kalo mau langsung dibantu admin kami 😊")
PRICE_NEEDS_ADMIN = ("Buat diskon, promo, atau rincian biaya perawatan yang lagi berjalan, admin kami yang bantu "
                     "ya kak 🙏\n\nSaya sambungkan ke admin sekarang. " + _ADMIN_REPLIES_HERE)
# aturan Clovie "DISKON SPESIAL DARI DOKTER": percayai, jangan koreksi harganya
DOCTOR_PRICE = "Oh baik kak, kalo udah dikasih harga segitu sama dokternya, kita langsung jadwalkan aja ya 😊"
PRICE_LIST_HEAD = "Ini biaya layanannya sesuai daftar harga Clover Vet ya kak 😊"
PRICE_LIST_TAIL = "Total biayanya nanti dipastikan lagi sama tim kami di klinik ya kak 🙏"
INFO_UNKNOWN = ("Buat info itu saya belum punya detailnya kak 😊\n\n"
                "Saya sambungkan ke admin kami ya. " + _ADMIN_REPLIES_HERE)
INFO_FALLBACK_SERVICES = "Clover Vet melayani {layanan} kak 😊"
FACT_WITH_ADMIN = "{fact} kak 😊"

HOURS = "Clover Vet buka {jam} kak 😊"
LOCATION = "Alamat {nama} di {alamat} ya kak 🐾\n\nIni link Google Maps-nya: {maps}"

# ---------------------------------------------------------------- tawaran booking
OFFER = "Gimana kak, mau sekalian saya bantu jadwalkan{for_service}? 😊"
OFFER_QR = ["Ya, booking", "Tidak dulu"]
OFFER_DECLINED = ("Oke gapapa kak 😊\n\n"
                  "Kalo nanti mau booking atau ada yang mau ditanya lagi, langsung chat saya aja ya 🙏")
# aturan Clovie "PIKIR-PIKIR DULU" / "MAHAL": satu kali usaha, lalu dilepas dengan sopan
SAVE_ATTEMPT = ("Gapapa kak, pelan-pelan aja 😊\n\n"
                "Boleh tau apa yang bikin kakak masih ragu? Biar saya bantu jelasin 🙏")
PRICE_HESITATION = ("Gapapa kak, saya paham 😊\n\n"
                    "Kalo nanti udah siap, langsung chat saya aja ya kak 🙏")

# "mau konsultasi": ajak pelanggan bercerita dulu, Gemini memberi konsultasi singkat (engine._consult)
CONSULT_INVITE = ("Ceritain aja keluhan atau kondisi anabulnya kak, nanti saya bantu jelasin sedikit 😊\n\n"
                  "Buat diagnosis dan obat tetap harus lewat pemeriksaan dokter ya kak 🙏")
CONSULT = "Boleh kak 😊 " + CONSULT_INVITE

BOOKING_STOPPED = "Oke gapapa kak, booking-nya ga saya lanjutkan ya 😊"
NO_BOOKING_ACK = ("Oke gapapa kak 😊\n\n"
                  "Ada yang mau ditanyakan? Saya bisa bantu info layanan, jam & lokasi, atau sambungkan ke admin "
                  "kalo kakak mau ngobrol langsung 🙏")
NO_BOOKING_QR = ["Info layanan", "Jam & lokasi", "Hubungi admin"]

NOT_BOOKABLE = ("Buat {label}, penjadwalannya dibantu langsung sama admin kami ya kak 😊\n\n"
                "Saya hubungkan ke admin sekarang. " + _ADMIN_REPLIES_HERE)

# ---------------------------------------------------------------- alur booking
BOOKING_START = "Baik kak, saya bantu bookingnya yaa 😊"

# Bagian ada yang diubah Hanna 
ASK = {
    "owner_name": "Kalo boleh tau, bookingnya atas nama siapa kak? 😊",
    "owner_phone": "Noted kak 😊 Boleh minta nomor WhatsApp yang bisa dihubungi?",
    "owner_address": "Boleh minta alamat lengkap kakak? 😊",
    "pet_name": "Nama anabulnya siapa kak? 🐾",
    "pet_type": "{pet_name} itu kucing, anjing, kelinci, hamster, atau hewan lain kak?",
    "pet_breed": "Ras {pet_name} apa ya kak? 😊",
    "pet_gender": "{pet_name} jenis kelaminnya jantan atau betina kak?",
    "pet_age": "Sekarang umur {pet_name} berapa ya kak? 😊",
    "pet_color": "Warna bulu {pet_name} apa ya kak? 🐾",
    "keperluan": "Mau booking layanan apa kak buat {pet_name}? Bisa {layanan} 😊",
    "date": "Mau dibawa tanggal berapa kak? Misalnya besok, Sabtu, atau {contoh_tgl} 😊",
    "time": "Mau jam berapa kak? Jadwalnya dari {open} sampe {last}, tiap 30 menit 😊",
    "notes": "Ada catatan atau keluhan yang mau disampaikan ke dokter atau groomer kak? Kalo ga ada, balas \"tidak\" aja 😊",
}
PET_TYPE_QR = ["Kucing", "Anjing", "Kelinci", "Hamster", "Lainnya"]

# Bagian ada yang diubah Hanna 
RETRY = {
    "owner_name": "Maaf kak, boleh ditulis namanya aja? Contohnya Rina 🙏",
    "owner_phone": "Maaf kak, nomornya kayaknya kurang lengkap 🙏 Boleh ditulis ulang? Contohnya 0812xxxxxxxx",
    "owner_address": "Maaf kak, boleh tulis alamat lengkapnya ya? 🙏",
    "pet_name": "Boleh ditulis nama anabulnya aja kak? Contohnya Mochi 🙏",
    "pet_type": "Maaf kak, anabulnya kucing, anjing, kelinci, hamster, atau hewan lain? 🙏",
    "pet_breed": "Maaf kak, boleh sebutkan ras hewannya? Kalo tidak tahu, bilang saja ya kak 🙏",
    "pet_gender": "{pet_name} jantan atau betina ya kak? 😊",
    "pet_age": "Maaf kak, boleh sebutkan umur {pet_name}? Misalnya 2 bulan atau 1 tahun. Kalo ga tau, bilang aja ya kak 🙏",
    "pet_color": "Boleh sebutkan warna bulu {pet_name} kak? 😊",
    "keperluan": "Maaf kak, layanan yang bisa dibooking lewat chat ada {layanan}. Mau yang mana kak? 🙏",
    "date": "Maksud kakak tanggal berapa ya? 😊 Contohnya besok, Sabtu, {contoh_tgl}, atau {contoh_tgl_panjang}",
    "time": "Maksud kakak jam berapa ya? 😊 Contohnya jam 10, setengah 2 siang, atau jam 4 sore",
}
NOTED_STILL_NEED_NAME = ("Noted kak, {fields} udah saya catat 😊\n\n"
                         "Tinggal nama pemesannya aja ya kak, contohnya Rina 🙏")


def join_labels(labels: list[str]) -> str:
    """["tanggal", "jam"] -> "tanggal dan jam"; tiga atau lebih -> "a, b, dan c"."""
    if len(labels) <= 1:
        return "".join(labels)
    if len(labels) == 2:
        return f"{labels[0]} dan {labels[1]}"
    return ", ".join(labels[:-1]) + f", dan {labels[-1]}"


RETRY_ADMIN_HINT = "\n\nKalo lebih gampang, kakak juga bisa bilang \"admin\" biar dibantu admin kami 🙏"

RESUME = "Lanjut booking tadi ya kak, saya masih butuh {label} 😊\n\n"
SESSION_EXPIRED = "Sesi booking sebelumnya udah berakhir karena lama ga ada balasan, jadi kita mulai lagi ya kak 🙏\n\n"

DATE_PAST = "Tanggal itu udah lewat kak 😅 Mau pilih tanggal lain?"
DATE_TOO_FAR = "Booking lewat chat bisa sampe {max_days} hari ke depan kak 🙏 Mau pilih tanggal yang lebih dekat?"
TIME_OUTSIDE = "Jadwalnya dari {open} sampe {last} kak 🙏 Mau pilih jam di rentang itu?"
TIME_NOT_ON_GRID = "Jadwalnya tiap 30 menit kak 😊 Maksudnya {a} atau {b}?"
TIME_TOO_SOON = "Buat hari ini paling cepat {earliest} kak 🙏 Mau pilih jam lain?"
TODAY_FULLY_PAST = "Buat hari ini jadwalnya udah ga tersedia kak 🥹 Mau pilih tanggal lain?"
SLOT_FULL = "Maaf kak, {date} {time} udah penuh 🥺\n\nYang terdekat masih ada {alts} kak, mau ambil yang mana? 😊"
DAY_FULL = "Maaf kak, buat {date} udah penuh semua 🥺\n\nGimana kak, mau coba tanggal lain? 🙏"
DOCTOR_OFF = ("Sebagai info, drh. Indra libur tiap hari Rabu kak, jadi hari Rabu layanan medis ditangani "
              "drh. Syaiful ya 😊\n\n")

# Bagian ada yang diubah Hanna 
SUMMARY = ("Saya recap dulu ya kak 😊\n\n"
           "Nama Pemilik: {owner_name}\n"
           "Nomor WA: {phone}\n"
           "Alamat: {owner_address}\n"
           "Hewan: {pet_name} ({pet_type})\n"
           "Detail: Ras {pet_breed}, {pet_gender}, umur {pet_age}, warna bulu {pet_color}\n"
           "Layanan: {keperluan}\n"
           "Tanggal: {date_long}\n"
           "Jam: {time} WIB\n"
           "{notes_line}\n"
           "Udah bener kak? Kalo ada yang mau diubah bilang aja ya 🙏")
SUMMARY_QR = ["Ya", "Ubah", "Batal"]
CHOOSE_FIELD = (
    "Boleh kak 😊 Mau ubah yang mana? Nama pemilik, nomor WA, alamat, nama hewan, jenis hewan, ras, jenis kelamin, umur, warna bulu, keperluan, tanggal, jam, atau catatan?"
)
CHOOSE_FIELD_QR = [
    
        "Nama pemilik",
        "Nomor WhatsApp",
        "Alamat pemilik",
        "Nama hewan",
        "Jenis hewan",
        "Ras hewan",
        "Jenis kelamin",
        "Umur hewan",
        "Warna bulu",
        "Keperluan",
        "Tanggal",
        "Jam",
        "Catatan",
]
CONFIRM_UNCLEAR = ("Maaf kak, datanya udah bener? Balas \"ya\" kalo udah bener, \"ubah\" kalo ada yang mau diganti, "
                   "atau \"batal\" kalo ga jadi ya 🙏")
BOOKING_SUCCESS = ("Booking udah jadi yaa kak 🥰 Kodenya {code}\n\n"
                   "Statusnya masih menunggu konfirmasi admin, nanti admin kami kabari ya kak 😊\n\n"
                   "{reminder}"
                   "Sampai ketemu {when} di {nama} bareng {pet_name} yaa 🐾\n\n"
                   "Ini link Google Maps-nya: {maps}")
# steril & scaling memakai bius (clinic_info.json "pengingat_puasa")
FASTING_REMINDER = "Jangan lupa {pet_name} {puasa} sebelum jadwal ya kak 🙏\n\n"
BOOKING_CANCELLED = ("Oke kak, booking-nya saya batalkan ya 😊\n\n"
                     "Kalo nanti mau booking lagi atau ada yang mau ditanya, langsung chat saya aja 🙏")
BOOKING_ERROR = ("Maaf kak, sistem booking-nya lagi ada kendala 🥺\n\n"
                 "Data kakak udah saya teruskan ke admin biar dibantu manual ya. " + _ADMIN_REPLIES_HERE)

BOOKING_DUPLICATE = ("Kayaknya booking buat {pet} di jadwal itu udah tercatat sebelumnya kak 😊\n\n"
                     "Biar ga dobel, admin kami cek dulu dan nanti kabari kakak di chat ini ya 🙏")
BOOKING_REJECTED = ("Mohon maaf kak, ada data booking yang perlu dicek ulang sama admin kami 🙏\n\n"
                    "Data yang udah kakak isi ga hilang kok. Saya hubungkan ke admin ya. " + _ADMIN_REPLIES_HERE)
BACKEND_FIELD_REJECTED = "Maaf kak, {label}-nya belum bisa saya terima 🙏\n\n"
BACKEND_DATE_REJECTED = "Maaf kak, tanggal itu belum bisa dipilih buat booking 🙏 Mau pilih tanggal lain?"

# ---------------------------------------------------------------- format tanggal & jam
DAY_NAMES = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"]
MONTH_NAMES = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September",
               "Oktober", "November", "Desember"]


def date_long(d) -> str:
    return f"{DAY_NAMES[d.weekday()]}, {d.day} {MONTH_NAMES[d.month - 1]} {d.year}"


def date_examples(today: date, max_days_ahead: int = 14) -> dict[str, str]:
    """Contoh tanggal untuk pertanyaan tanggal booking ("20/12", "20 Desember"): seminggu dari hari ini
    (atau batas terjauh booking bila lebih dekat), supaya contohnya tidak pernah tanggal yang sudah lewat."""
    d = today + timedelta(days=max(1, min(7, max_days_ahead)))
    return {"contoh_tgl": f"{d.day}/{d.month}", "contoh_tgl_panjang": f"{d.day} {MONTH_NAMES[d.month - 1]}"}


def date_casual(d: date, today: date) -> str:
    """"hari ini", "besok", "lusa", atau "Sabtu, 21 November" (gaya chat)."""
    delta = (d - today).days
    if delta == 0:
        return "hari ini"
    if delta == 1:
        return "besok"
    if delta == 2:
        return "lusa"
    return f"{DAY_NAMES[d.weekday()]}, {d.day} {MONTH_NAMES[d.month - 1]}"


def time_of_day(h: int) -> str:
    if h < 11:
        return "pagi"
    if h < 15:
        return "siang"
    if h < 18:
        return "sore"
    return "malam"


def natural_time(t: time | str) -> str:
    """13:30 -> "jam setengah 2 siang", 15:00 -> "jam 3 sore" (aturan Clovie: jam ditulis natural)."""
    if isinstance(t, str):
        t = time.fromisoformat(t)
    h, m = t.hour, t.minute
    if m == 0:
        return f"jam {h % 12 or 12} {time_of_day(h)}"
    if m == 30:
        return f"jam setengah {(h + 1) % 12 or 12} {time_of_day(h)}"
    return f"jam {h:02d}.{m:02d}"


def join_choices(items: list[str], last: str = "atau") -> str:
    """["a", "b", "c"] -> "a, b, atau c" (pilihan ditulis di kalimat, bukan tombol)."""
    items = [i for i in items if i]
    if len(items) <= 1:
        return "".join(items)
    return f"{', '.join(items[:-1])}, {last} {items[-1]}"


def price_list(items: list[dict]) -> str:
    lines = "\n".join(f"{it['layanan']}: {it['harga']}" for it in items)
    return f"{PRICE_LIST_HEAD}\n\n{lines}\n\n{PRICE_LIST_TAIL}"
