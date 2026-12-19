"""Integrasi model AE-1: pipeline TF-IDF + LinearSVC (tanpa predict_proba) dengan preprocessing AE-1.
Model di sini hanya PENGGANTI yang dilatih dari 100 baris dataset spesifikasi untuk menguji
jalur kode; akurasinya bukan ukuran model Hanna."""
import csv
from pathlib import Path

import pytest

sk = pytest.importorskip("sklearn")
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.pipeline import Pipeline
from sklearn.svm import LinearSVC

from clovervet_ai.intents import Intent, SklearnIntentClassifier, build_classifier
from clovervet_ai.preprocessing import preprocess_for_model

DATA = Path(__file__).parents[1] / "clovervet_ai" / "data" / "intent_dataset.csv"


@pytest.fixture(scope="module")
def standin_model():
    rows = list(csv.DictReader(open(DATA, encoding="utf-8")))
    X = [preprocess_for_model(r["text"]) for r in rows]
    y = [r["label"] for r in rows]
    model = Pipeline([("tfidf", TfidfVectorizer(lowercase=False, sublinear_tf=True, ngram_range=(1, 2), max_df=0.9)),
                      ("classifier", LinearSVC(C=10.0, random_state=42))])
    return model.fit(X, y)


def test_preprocessing_sama_dengan_notebook():
    assert preprocess_for_model("  Brp   biaya utk steril?? ") == "berapa biaya untuk steril??"
    assert preprocess_for_model("Ok kak thx bgt") == "ok kak thanks banget"


def test_softmax_decision_score(standin_model):
    clf = SklearnIntentClassifier(standin_model)
    sc = clf.scores("biaya vaksin rabies berapa ya kak?")
    assert abs(sum(sc.values()) - 1) < 1e-6 and set(sc) == {i.value for i in Intent}
    r = clf.predict("biaya vaksin rabies berapa ya kak?")
    assert r.intent == Intent.TANYA_HARGA and r.source == "model"


def test_aturan_darurat_mengalahkan_model(standin_model):
    r = SklearnIntentClassifier(standin_model).predict("anjing saya ketabrak motor berdarah banyak")
    assert r.intent == Intent.DARURAT and r.source == "rule"


def test_joblib_path(tmp_path, standin_model):
    import joblib
    p = tmp_path / "best_model.joblib"
    joblib.dump(standin_model, p)
    assert isinstance(build_classifier(str(p)), SklearnIntentClassifier)


def test_model_rusak_jatuh_ke_baseline(tmp_path):
    from clovervet_ai.intents import KeywordIntentClassifier
    assert isinstance(build_classifier(str(tmp_path / "tidak_ada.joblib")), KeywordIntentClassifier)


# ---------------------------------------------------------------- model asli AE-1 (models/best_model.joblib)

def test_model_asli_label_sesuai_chatbot(real_model):
    assert set(real_model.classes) == {i.value for i in Intent}


@pytest.mark.parametrize("text,label", [
    ("mau booking vaksin untuk kucing saya", "booking"),
    ("harga vaksin f4 berapa kak", "tanya_harga"),
    ("klinik buka jam berapa?", "tanya_jam_lokasi"),
    ("ada layanan usg ga?", "tanya_layanan"),
    ("mau ngobrol sama admin dong", "minta_admin"),
    ("makasih kak", "sapaan"),
])
def test_model_asli_pesan_jelas(real_model, text, label):
    r = real_model.predict(text)
    assert r.intent.value == label and r.score >= 0.3


def test_skor_model_asli_untuk_teks_asing_rendah(real_model):
    # teks acak tidak boleh dijawab dengan yakin: skornya di bawah ambang intent (0,30), jadi engine minta
    # klarifikasi; skor daruratnya juga di bawah ambang darurat (0,20). Model versi 2 memberi
    # di_luar_konteks 0,22 (versi 1: sapaan 0,15)
    from clovervet_ai.config import AISettings
    cfg = AISettings()
    assert real_model.predict("qwerty zxcv").score < cfg.intent_threshold
    assert real_model.scores("qwerty zxcv")["darurat"] < cfg.emergency_threshold


def test_skor_rendah_dibantu_aturan(real_model):
    from clovervet_ai.config import AISettings
    from clovervet_ai.engine import ChatbotAI
    from clovervet_ai.knowledge import KnowledgeBase
    from clovervet_ai.ports import MockBookingPort
    bot = ChatbotAI(real_model, None, KnowledgeBase.from_files(), MockBookingPort(), AISettings())
    assert real_model.predict("lokasinya dimana kak").score < 0.3
    r = bot._route("lokasinya dimana kak")
    assert r.intent == Intent.TANYA_JAM_LOKASI and r.source == "keyword_fallback"


def test_model_darurat_skor_rendah_tetap_dialihkan(real_model):
    from clovervet_ai.config import AISettings
    from clovervet_ai.engine import ChatbotAI
    from clovervet_ai.knowledge import KnowledgeBase
    from clovervet_ai.ports import MockBookingPort
    bot = ChatbotAI(real_model, None, KnowledgeBase.from_files(), MockBookingPort(), AISettings())
    text = "min kucingku muntah-muntah terus dan matanya melotot tidak fokus"   # darurat (versi 1: 0,34; versi 2: 0,43)
    r = bot.handle(text)
    assert r.intent == "darurat" and {"type": "emergency"} in r.events
