import joblib
from pathlib import Path

from src.preprocessing import preprocess_text

BASE_DIR = Path(__file__).resolve().parent.parent
MODEL_PATH = BASE_DIR / "models" / "best_model.joblib"

model = joblib.load(MODEL_PATH)

# Threshold policy kandidat AE-1
TOP_THRESHOLD = -0.2
MARGIN_THRESHOLD = 0.4


def predict_intent(text: str) -> dict:
    if not isinstance(text, str) or not text.strip():
        raise ValueError("Input text tidak boleh kosong.")

    processed_text = preprocess_text(text)

    predicted_intent = model.predict([processed_text])[0]
    decision_scores = model.decision_function([processed_text])

    scores = {
        str(intent): float(score)
        for intent, score in zip(model.classes_, decision_scores[0])
    }

    sorted_scores = sorted(
        scores.items(),
        key=lambda item: item[1],
        reverse=True
    )

    top_intent, top_score = sorted_scores[0]
    second_intent, second_score = sorted_scores[1]

    score_margin = top_score - second_score

    # Pemeriksaan threshold umum
    threshold_passed = (
        top_score >= TOP_THRESHOLD
        and score_margin >= MARGIN_THRESHOLD
    )

    accepted = threshold_passed

    if threshold_passed:
        acceptance_reason = "threshold_passed"
    else:
        acceptance_reason = "below_threshold"

    return {
        "intent": str(predicted_intent),
        "decision_scores": scores,
        "top_intent": top_intent,
        "top_score": top_score,
        "second_intent": second_intent,
        "second_score": second_score,
        "score_margin": score_margin,
        "accepted": accepted,
        "needs_fallback": not accepted,
        "acceptance_reason": acceptance_reason,
        "processed_text": processed_text
    }