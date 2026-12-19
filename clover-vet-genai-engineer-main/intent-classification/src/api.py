
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

from src.inference import predict_intent

app = FastAPI(
    title="Clover Vet Intent Classification API",
    description=(
        "API untuk mengklasifikasikan intent pesan pengguna "
        "Clover Vet menggunakan model Machine Learning."
    ),
    version="1.0.0"
)


class PredictionRequest(BaseModel):
    text: str = Field(
        ...,
        description="Pesan pengguna yang akan diklasifikasikan.",
        examples=["Saya mau booking vaksin kucing"]
    )


class PredictionResponse(BaseModel):
    intent: str = Field(
        description="Intent hasil prediksi model."
    )
    decision_scores: dict[str, float] = Field(
        description="Decision score untuk setiap kelas intent."
    )
    top_intent: str = Field(
        description="Intent dengan decision score tertinggi."
    )
    top_score: float = Field(
        description="Decision score tertinggi."
    )
    second_intent: str = Field(
        description="Intent dengan decision score tertinggi kedua."
    )
    second_score: float = Field(
        description="Decision score tertinggi kedua."
    )
    score_margin: float = Field(
        description="Selisih antara top_score dan second_score."
    )
    accepted: bool = Field(
        description="Menunjukkan apakah prediksi memenuhi threshold."
    )
    needs_fallback: bool = Field(
        description="Menunjukkan apakah prediksi memerlukan fallback."
    )
    acceptance_reason: str = Field(
        description="Alasan prediksi diterima atau ditolak."
    )
    processed_text: str = Field(
        description="Teks setelah preprocessing."
    )


@app.get("/")
def home():
    return {
        "message": "Clover Vet Intent Classification API is running."
    }


@app.post(
    "/predict",
    response_model=PredictionResponse,
    responses={
        400: {
            "description": "Input tidak valid atau kosong."
        },
        422: {
            "description": "Format request tidak sesuai."
        },
        500: {
            "description": "Terjadi kesalahan internal pada API."
        }
    }
)
def predict(request: PredictionRequest):
    try:
        result = predict_intent(request.text)
        return result

    except ValueError as error:
        raise HTTPException(
            status_code=400,
            detail=str(error)
        )
