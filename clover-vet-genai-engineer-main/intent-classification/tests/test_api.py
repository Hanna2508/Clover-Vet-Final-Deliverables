
from fastapi.testclient import TestClient

from src.api import app

client = TestClient(app)


def test_home():
    response = client.get("/")

    assert response.status_code == 200
    assert "running" in response.json()["message"]


def test_predict_booking():
    response = client.post(
        "/predict",
        json={"text": "Halo, saya mau booking vaksin!"}
    )

    assert response.status_code == 200
    assert response.json()["intent"] == "booking"
    assert "decision_scores" in response.json()
    assert "processed_text" in response.json()


def test_predict_empty_text():
    response = client.post(
        "/predict",
        json={"text": ""}
    )

    assert response.status_code == 400


def test_predict_missing_text():
    response = client.post(
        "/predict",
        json={}
    )

    assert response.status_code == 422
    

def test_predict_tanya_harga():
    response = client.post(
        "/predict",
        json={"text": "Berapa harga vaksin untuk kucing?"}
    )

    assert response.status_code == 200
    assert response.json()["intent"] == "tanya_harga"


def test_predict_sapaan():
    response = client.post(
        "/predict",
        json={"text": "Halo, selamat pagi!"}
    )

    assert response.status_code == 200
    assert response.json()["intent"] == "sapaan"


def test_predict_tanya_layanan():
    response = client.post(
        "/predict",
        json={"text": "Apakah Clover Vet menyediakan layanan grooming?"}
    )

    assert response.status_code == 200
    assert response.json()["intent"] == "tanya_layanan"

