"""Skema keluaran terstruktur (structured output) untuk Gemini."""
from __future__ import annotations

from typing import Literal, Optional

from pydantic import BaseModel, Field


class BookingExtraction(BaseModel):
    """Data booking yang disebut eksplisit oleh konsumen. Nama pemilik dan nomor HP
    sengaja tidak ada di sini: keduanya diambil dengan aturan, tanpa Gemini."""

    pet_name: Optional[str] = Field(None, description="Nama hewan, persis seperti ditulis. Null jika tidak disebut.")
    pet_type: Optional[Literal["kucing", "anjing", "kelinci", "hamster", "lainnya"]] = Field(
        None, description="Jenis hewan. Null jika tidak disebut.")
    pet_breed: Optional[str] = Field(
        None, description="Ras atau breed hewan. Null jika tidak disebut secara eksplisit.")
    pet_gender: Optional[Literal["jantan", "betina"]] = Field(
        None, description="Jenis kelamin hewan, jantan atau betina. Null jika tidak disebut.")
    pet_age: Optional[str] = Field(
        None, description="Umur hewan beserta satuannya, misalnya 8 bulan atau 2 tahun. Null jika tidak disebut.")
    pet_color: Optional[str] = Field(
        None, description="Warna bulu hewan. Null jika tidak disebut secara eksplisit.")
    keperluan: Optional[str] = Field(
        None, description="Kode keperluan dari daftar yang diberikan. Null jika tidak disebut atau tidak ada padanannya.")
    keperluan_lain: Optional[str] = Field(
        None, description="Kata-kata konsumen bila ia menyebut keperluan yang tidak ada di daftar.")
    date: Optional[str] = Field(None, description="Tanggal kunjungan, format YYYY-MM-DD. Null jika tidak disebut.")
    time: Optional[str] = Field(None, description="Jam kunjungan, format HH:MM 24 jam. Null jika tidak disebut.")
    notes: Optional[str] = Field(None, description="Keluhan atau catatan singkat dari konsumen, maks. 200 karakter.")


class ConsultAnswer(BaseModel):
    """Konsultasi singkat: penjelasan umum soal keluhan hewan, tanpa diagnosis, obat, atau dosis."""

    relevant: bool = Field(description="False jika pesan tidak berhubungan dengan kesehatan atau perawatan hewan.")
    urgency: Literal["darurat", "segera", "biasa"] = Field(
        description="darurat = tanda bahaya, harus ditangani sekarang; segera = sebaiknya diperiksa hari ini atau "
                    "besok; biasa = keluhan ringan atau pertanyaan perawatan umum.")
    answer: str = Field(description="Tanggapan untuk pemilik hewan, maksimal 3 kalimat pendek. Kosong jika relevant false.")


class FaqAnswer(BaseModel):
    answerable: bool = Field(description="True hanya jika jawaban seluruhnya ada di INFORMASI KLINIK.")
    answer: str = Field(description="Jawaban untuk konsumen, maksimal 3 kalimat. Kosong jika answerable false.")
    related_keperluan: Optional[str] = Field(
        None, description="Kode keperluan yang ditanyakan jika ada, dari daftar kode keperluan.")
