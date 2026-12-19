"""Conversation state (Spesifikasi bagian 3).

Modul AI tidak menyimpan apa pun. FS menyimpan `ConversationState.to_dict()` di
database (mis. kolom current_state + conversation_context) lalu mengirimkannya
kembali pada pesan berikutnya. Semua isi dict bisa di-serialize ke JSON.
"""
from __future__ import annotations

from dataclasses import asdict, dataclass, field
from enum import Enum

# Bagian ada yang diubah Hanna 
class State(str, Enum):
    IDLE = "idle"
    WAITING_OWNER_NAME = "waiting_owner_name"
    WAITING_OWNER_PHONE = "waiting_owner_phone"
    WAITING_OWNER_ADDRESS = "waiting_owner_address"
    WAITING_PET_NAME = "waiting_pet_name"
    WAITING_PET_TYPE = "waiting_pet_type"
    WAITING_PET_BREED = "waiting_pet_breed"
    WAITING_PET_GENDER = "waiting_pet_gender"
    WAITING_PET_AGE = "waiting_pet_age"
    WAITING_PET_COLOR = "waiting_pet_color"
    WAITING_SERVICE = "waiting_service"
    WAITING_BOOKING_DATE = "waiting_booking_date"
    WAITING_BOOKING_TIME = "waiting_booking_time"
    WAITING_NOTES = "waiting_notes"
    WAITING_CONFIRMATION = "waiting_confirmation"
    BOOKING_COMPLETED = "booking_completed"


REQUIRED_SLOTS: list[tuple[str, State]] = [
    ("owner_name", State.WAITING_OWNER_NAME),
    ("owner_phone", State.WAITING_OWNER_PHONE),
    ("owner_address", State.WAITING_OWNER_ADDRESS),
    ("pet_name", State.WAITING_PET_NAME),
    ("pet_type", State.WAITING_PET_TYPE),
    ("pet_breed", State.WAITING_PET_BREED),
    ("pet_gender", State.WAITING_PET_GENDER),
    ("pet_age", State.WAITING_PET_AGE),
    ("pet_color", State.WAITING_PET_COLOR),
    ("keperluan", State.WAITING_SERVICE),
    ("date", State.WAITING_BOOKING_DATE),
    ("time", State.WAITING_BOOKING_TIME),
]

STATE_TO_SLOT = {
    s: f for f, s in REQUIRED_SLOTS
} | {
    State.WAITING_NOTES: "notes"
}

BOOKING_STATES = set(STATE_TO_SLOT) | {State.WAITING_CONFIRMATION}

SLOT_LABEL = {
    "owner_name": "nama pemilik",
    "owner_phone": "nomor WhatsApp",
    "owner_address": "alamat pemilik",
    "pet_name": "nama hewan",
    "pet_type": "jenis hewan",
    "pet_breed": "ras hewan",
    "pet_gender": "jenis kelamin hewan",
    "pet_age": "umur hewan",
    "pet_color": "warna bulu",
    "keperluan": "keperluan",
    "date": "tanggal",
    "time": "jam",
    "notes": "catatan tambahan",
}

@dataclass
class ConversationState:
    state: State = State.IDLE
    slots: dict = field(default_factory=dict)
    pending_offer: dict | None = None        # {"keperluan": kode|None} saat bot menawarkan booking
    offer_declined: bool = False
    unclear_count: int = 0
    field_retry: int = 0
    notes_asked: bool = False
    choosing_field: bool = False             # konsumen memilih data yang mau diubah
    return_to_confirmation: bool = False
    alternatives: list[str] = field(default_factory=list)
    handover: bool = False
    last_activity: str | None = None         # ISO datetime, diisi engine
    # persona Clovie: sapaan tidak diulang, saran ke dokter tidak diulang, bujukan "pikir-pikir" sekali saja
    greeted: bool = False
    medical_advised: bool = False
    save_attempted: bool = False
    # cerita keluhan selama konsultasi singkat (maks. 400 karakter), supaya pesan lanjutan tetap dipahami
    consult_context: str = ""
    consult_urgent_sent: bool = False        # peringatan "sebaiknya dibawa hari ini" cukup sekali

    @property
    def in_booking(self) -> bool:
        return self.state in BOOKING_STATES

    def reset_booking(self) -> None:
        self.state = State.IDLE
        self.slots = {k: v for k, v in self.slots.items() if k == "owner_phone_from_channel"}
        if "owner_phone_from_channel" in self.slots:
            self.slots["owner_phone"] = self.slots["owner_phone_from_channel"]
        self.field_retry = 0
        self.notes_asked = False
        self.choosing_field = False
        self.return_to_confirmation = False
        self.alternatives = []

    def to_dict(self) -> dict:
        d = asdict(self)
        d["state"] = self.state.value
        return d

    @classmethod
    def from_dict(cls, d: dict | None) -> "ConversationState":
        if not d:
            return cls()
        d = dict(d)
        d["state"] = State(d.get("state", "idle"))
        known = {f for f in cls.__dataclass_fields__}
        return cls(**{k: v for k, v in d.items() if k in known})
