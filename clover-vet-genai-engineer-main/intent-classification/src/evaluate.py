
import pandas as pd
from pathlib import Path

from sklearn.metrics import (
    accuracy_score,
    classification_report,
    confusion_matrix
)

from src.inference import predict_intent


# ==========================================
# 1. LOAD VALIDATION DATASET
# ==========================================

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_PATH = BASE_DIR / "data" / "validation_data.csv"

df = pd.read_csv(DATA_PATH)

required_columns = {"text", "intent"}

if not required_columns.issubset(df.columns):
    raise ValueError("Dataset harus memiliki kolom text dan intent.")

if df.empty:
    raise ValueError("Validation dataset tidak boleh kosong.")

if df["text"].isna().any() or df["intent"].isna().any():
    raise ValueError("Dataset memiliki nilai kosong pada text atau intent.")


# ==========================================
# 2. GENERATE PREDICTIONS AND SCORES
# ==========================================

y_true = df["intent"].astype(str).tolist()

results = [
    predict_intent(text)
    for text in df["text"]
]

y_pred = [result["intent"] for result in results]

analysis_data = []

for index, result in enumerate(results):

    scores = result["decision_scores"]

    sorted_scores = sorted(
        scores.items(),
        key=lambda item: item[1],
        reverse=True
    )

    top_intent, top_score = sorted_scores[0]
    second_intent, second_score = sorted_scores[1]

    score_margin = top_score - second_score

    analysis_data.append({
        "text": df.iloc[index]["text"],
        "actual_intent": y_true[index],
        "predicted_intent": result["intent"],
        "correct": y_true[index] == result["intent"],
        "top_intent": top_intent,
        "top_score": top_score,
        "second_intent": second_intent,
        "second_score": second_score,
        "score_margin": score_margin
    })


results_df = pd.DataFrame(analysis_data)


# ==========================================
# 3. EVALUATION METRICS
# ==========================================

print("\n=== EVALUATION RESULTS ===")

print("Accuracy:", accuracy_score(y_true, y_pred))

print("\nClassification Report:")
print(
    classification_report(
        y_true,
        y_pred,
        zero_division=0
    )
)

labels = sorted(set(y_true) | set(y_pred))

print("\nConfusion Matrix:")
print(confusion_matrix(y_true, y_pred, labels=labels))

print("\nClass Labels:")
print(labels)


# ==========================================
# 4. DECISION SCORE ANALYSIS
# ==========================================

print("\n=== DECISION SCORE ANALYSIS ===")

print("\nOverall Score Statistics:")
print(
    results_df[
        ["top_score", "second_score", "score_margin"]
    ].describe()
)

print("\nScore Statistics by Prediction Correctness:")
print(
    results_df.groupby("correct")[
        ["top_score", "score_margin"]
    ].agg(["count", "mean", "median", "min", "max"])
)


# ==========================================
# 5. SAVE ANALYSIS RESULTS
# ==========================================

OUTPUT_PATH = BASE_DIR / "data" / "validation_score_analysis.csv"

results_df.to_csv(
    OUTPUT_PATH,
    index=False
)

print("\nAnalysis results saved to:")
print(OUTPUT_PATH)


# ==========================================
# 6. THRESHOLD SIMULATION
# ==========================================

print("\n=== THRESHOLD SIMULATION ===")

top_score_thresholds = [-0.2, 0.0, 0.2, 0.4, 0.6]
margin_thresholds = [0.2, 0.4, 0.6, 0.8, 1.0]

simulation_results = []

for top_threshold in top_score_thresholds:
    for margin_threshold in margin_thresholds:

        accepted = (
            (results_df["top_score"] >= top_threshold) &
            (results_df["score_margin"] >= margin_threshold)
        )

        accepted_data = results_df[accepted]

        total = len(results_df)
        accepted_count = len(accepted_data)
        rejected_count = total - accepted_count

        coverage = accepted_count / total

        if accepted_count > 0:
            selective_accuracy = accepted_data["correct"].mean()
        else:
            selective_accuracy = 0.0

        false_acceptance = (
            (~accepted_data["correct"]).sum()
            if accepted_count > 0 else 0
        )

        simulation_results.append({
            "top_threshold": top_threshold,
            "margin_threshold": margin_threshold,
            "accepted": accepted_count,
            "rejected": rejected_count,
            "coverage": coverage,
            "selective_accuracy": selective_accuracy,
            "false_acceptance": false_acceptance
        })

simulation_df = pd.DataFrame(simulation_results)

print(
    simulation_df.to_string(
        index=False,
        formatters={
            "coverage": "{:.2%}".format,
            "selective_accuracy": "{:.2%}".format
        }
    )
)

simulation_df.to_csv(
    BASE_DIR / "data" / "threshold_simulation.csv",
    index=False
)

print("\nThreshold simulation saved.")


# ==========================================
# 7. CLASS-LEVEL THRESHOLD ANALYSIS
# ==========================================

print("\n=== CLASS-LEVEL THRESHOLD ANALYSIS ===")

candidates = [
    {
        "name": "Candidate A",
        "top_threshold": -0.2,
        "margin_threshold": 0.4
    },
    {
        "name": "Candidate B",
        "top_threshold": -0.2,
        "margin_threshold": 0.8
    }
]

class_analysis = []

for candidate in candidates:

    accepted = (
        (results_df["top_score"] >= candidate["top_threshold"]) &
        (results_df["score_margin"] >= candidate["margin_threshold"])
    )

    candidate_df = results_df.copy()
    candidate_df["accepted"] = accepted

    print(f"\n--- {candidate['name']} ---")
    print(
        f"Top threshold: {candidate['top_threshold']}, "
        f"Margin threshold: {candidate['margin_threshold']}"
    )

    summary = candidate_df.groupby("actual_intent").agg(
        total=("correct", "count"),
        accepted=("accepted", "sum")
    )

    summary["rejected"] = summary["total"] - summary["accepted"]

    accepted_correct = (
        candidate_df[candidate_df["accepted"]]
        .groupby("actual_intent")["correct"]
        .sum()
    )

    summary["accepted_correct"] = accepted_correct.reindex(
        summary.index, fill_value=0
    )

    summary["accepted_wrong"] = (
        summary["accepted"] - summary["accepted_correct"]
    )

    summary["accepted_accuracy"] = (
        summary["accepted_correct"] / summary["accepted"]
    )

    print("\nResults by actual intent:")
    print(summary.fillna(0).to_string())

    # Special check for emergency intent
    emergency_data = candidate_df[
        candidate_df["actual_intent"] == "darurat"
    ]

    emergency_accepted = emergency_data[
        emergency_data["accepted"]
    ]

    emergency_rejected = emergency_data[
        ~emergency_data["accepted"]
    ]

    print("\nEmergency intent check:")
    print("Total emergency messages:", len(emergency_data))
    print("Accepted:", len(emergency_accepted))
    print("Rejected:", len(emergency_rejected))
    print(
        "Accepted but misclassified:",
        (~emergency_accepted["correct"]).sum()
    )

    print("\nRejected emergency messages:")
    print(
        emergency_rejected[
            ["text", "predicted_intent", "top_score", "score_margin"]
        ].to_string(index=False)
    )


# ==========================================
# 8. EMERGENCY-SPECIFIC THRESHOLD SIMULATION
# ==========================================

print("\n=== EMERGENCY-SPECIFIC THRESHOLD ===")

# Candidate A thresholds
TOP_THRESHOLD = -0.2
MARGIN_THRESHOLD = 0.4

# General threshold condition
general_accepted = (
    (results_df["top_score"] >= TOP_THRESHOLD) &
    (results_df["score_margin"] >= MARGIN_THRESHOLD)
)

# Emergency prediction bypass:
# Accept predictions classified as darurat
# regardless of general score and margin thresholds.
emergency_predicted = (
    results_df["predicted_intent"] == "darurat"
)

accepted_with_emergency_rule = (
    general_accepted | emergency_predicted
)

simulation_df = results_df.copy()
simulation_df["accepted"] = accepted_with_emergency_rule

accepted_data = simulation_df[
    simulation_df["accepted"]
]

rejected_data = simulation_df[
    ~simulation_df["accepted"]
]

print("Total data:", len(simulation_df))
print("Accepted:", len(accepted_data))
print("Rejected:", len(rejected_data))

print(
    "Coverage:",
    f"{len(accepted_data) / len(simulation_df):.2%}"
)

print(
    "Selective accuracy:",
    f"{accepted_data['correct'].mean():.2%}"
)

print(
    "False acceptance:",
    (~accepted_data["correct"]).sum()
)

print("\nEmergency Analysis:")

emergency_data = simulation_df[
    simulation_df["actual_intent"] == "darurat"
]

emergency_accepted = emergency_data[
    emergency_data["accepted"]
]

print("Total emergency:", len(emergency_data))
print("Accepted emergency:", len(emergency_accepted))
print(
    "Correctly accepted emergency:",
    emergency_accepted["correct"].sum()
)

print("\nNon-emergency predicted as emergency:")

false_emergency = simulation_df[
    (simulation_df["actual_intent"] != "darurat") &
    (simulation_df["predicted_intent"] == "darurat")
]

print("Count:", len(false_emergency))

print(
    false_emergency[
        ["text", "actual_intent", "predicted_intent"]
    ].to_string(index=False)
)


# ==========================================
# 9. ERROR AND REJECTION ANALYSIS
# ==========================================

print("\n=== ACCEPTED BUT INCORRECT ===")

accepted_wrong = simulation_df[
    (simulation_df["accepted"]) &
    (~simulation_df["correct"])
]

print(
    accepted_wrong[
        [
            "text",
            "actual_intent",
            "predicted_intent",
            "top_score",
            "score_margin"
        ]
    ].to_string(index=False)
)


print("\n=== REJECTED PREDICTIONS ===")

rejected_predictions = simulation_df[
    ~simulation_df["accepted"]
]

print(
    rejected_predictions[
        [
            "text",
            "actual_intent",
            "predicted_intent",
            "top_score",
            "score_margin"
        ]
    ].to_string(index=False)
)
