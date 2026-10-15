import sys
import json
import time
from pathlib import Path
import pandas as pd
import numpy as np
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import train_test_split

# Add app parent to path
BASE_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BASE_DIR))

from app.config import (
    TRAINING_CSV_PATH,
    EVALUATION_REPORT_PATH,
    HONEST_DECLARATION,
    MIN_TRIPS_REQUIRED
)
from app.baseline_model import BaselineETAModel
from app.ml_model import MLRegressorModel, FEATURE_COLUMNS

def calculate_mape(y_true, y_pred):
    y_true, y_pred = np.array(y_true), np.array(y_pred)
    valid = y_true > 0
    return float(np.mean(np.abs((y_true[valid] - y_pred[valid]) / y_true[valid])) * 100.0)

def evaluate_models(csv_path: Path = TRAINING_CSV_PATH):
    print("=" * 70)
    print("MYSORE YATRA - WP5 BENCHMARK EVALUATION (BASELINE vs ML MODEL)")
    print("=" * 70)

    if not csv_path.exists():
        print(f"[ERROR] CSV not found at: {csv_path}")
        sys.exit(1)

    df = pd.read_csv(csv_path).dropna(subset=FEATURE_COLUMNS + ['actual_travel_seconds'])
    trips_count = int(df['trip_id'].nunique())

    # Use holdout 20% test split (same random seed for comparability)
    _, test_df = train_test_split(df, test_size=0.20, random_state=42)
    test_samples = len(test_df)
    print(f"Holdout Test Samples: {test_samples} segment observations from {trips_count} trip(s).")

    y_actual = test_df['actual_travel_seconds'].values

    # 1. Evaluate Baseline Model
    baseline_model = BaselineETAModel()
    t0 = time.time()
    baseline_preds = []
    for _, row in test_df.iterrows():
        res = baseline_model.predict(
            distance_m=row['distance_m'],
            stop_count_ahead=int(row['stop_count']),
            in_route_halts_ahead=int(row['in_route_halts']),
            recent_speed_kmh=float(row['recent_speed_kmh'])
        )
        baseline_preds.append(res['eta_seconds'])
    baseline_latency_ms = ((time.time() - t0) / test_samples) * 1000.0
    baseline_preds = np.array(baseline_preds)

    baseline_mae = float(mean_absolute_error(y_actual, baseline_preds))
    baseline_rmse = float(np.sqrt(mean_squared_error(y_actual, baseline_preds)))
    baseline_mape = calculate_mape(y_actual, baseline_preds)
    baseline_r2 = float(r2_score(y_actual, baseline_preds))
    baseline_p90 = float(np.percentile(np.abs(y_actual - baseline_preds), 90))

    # 2. Evaluate ML Regressor Model
    ml_model = MLRegressorModel()
    if not ml_model.is_trained():
        print("\n[Notice] ML model artifact not found. Training it first...")
        ml_model.train_from_csv(csv_path)

    t1 = time.time()
    ml_preds = ml_model.pipeline.predict(test_df[FEATURE_COLUMNS])
    ml_preds = np.maximum(10.0, ml_preds)
    ml_latency_ms = ((time.time() - t1) / test_samples) * 1000.0

    ml_mae = float(mean_absolute_error(y_actual, ml_preds))
    ml_rmse = float(np.sqrt(mean_squared_error(y_actual, ml_preds)))
    ml_mape = calculate_mape(y_actual, ml_preds)
    ml_r2 = float(r2_score(y_actual, ml_preds))
    ml_p90 = float(np.percentile(np.abs(y_actual - ml_preds), 90))

    # Comparative delta (Positive delta means ML reduced error vs Baseline)
    mae_diff = baseline_mae - ml_mae
    rmse_diff = baseline_rmse - ml_rmse

    report = {
        "evaluation_timestamp": time.strftime("%Y-%m-%d %H:%M:%SZ", time.gmtime()),
        "test_samples_count": test_samples,
        "trips_contributed": trips_count,
        "min_trips_threshold": MIN_TRIPS_REQUIRED,
        "ready_for_production": trips_count >= MIN_TRIPS_REQUIRED,
        "baseline_model": {
            "name": "Empirical Calibrated Baseline (WP4)",
            "mae_seconds": round(baseline_mae, 2),
            "mae_minutes": round(baseline_mae / 60.0, 2),
            "rmse_seconds": round(baseline_rmse, 2),
            "rmse_minutes": round(baseline_rmse / 60.0, 2),
            "mape_percent": round(baseline_mape, 2),
            "r2_score": round(baseline_r2, 4),
            "p90_error_seconds": round(baseline_p90, 2),
            "latency_ms": round(baseline_latency_ms, 3)
        },
        "ml_model": {
            "name": "GradientBoostingRegressor (WP5)",
            "mae_seconds": round(ml_mae, 2),
            "mae_minutes": round(ml_mae / 60.0, 2),
            "rmse_seconds": round(ml_rmse, 2),
            "rmse_minutes": round(ml_rmse / 60.0, 2),
            "mape_percent": round(ml_mape, 2),
            "r2_score": round(ml_r2, 4),
            "p90_error_seconds": round(ml_p90, 2),
            "latency_ms": round(ml_latency_ms, 3)
        },
        "comparison": {
            "mae_reduction_seconds": round(mae_diff, 2),
            "rmse_reduction_seconds": round(rmse_diff, 2),
            "ml_improves_over_baseline": bool(ml_mae < baseline_mae),
            "recommendation": (
                "Deploy Calibrated Baseline (WP4). Keep ML model switched off in production "
                f"until at least {MIN_TRIPS_REQUIRED} distinct trips are recorded."
                if trips_count < MIN_TRIPS_REQUIRED
                else "Dataset threshold met. ML model ready for canary shadow deployment."
            )
        },
        "honest_declaration": HONEST_DECLARATION
    }

    with open(EVALUATION_REPORT_PATH, "w", encoding="utf-8") as f:
        json.dump(report, f, indent=2)

    print("\n" + "-" * 70)
    print("BENCHMARK COMPARISON TABLE (HOLDOUT TEST SET):")
    print("-" * 70)
    print(f"{'Metric':<25} | {'Calibrated Baseline':<20} | {'ML Regressor':<20}")
    print("-" * 70)
    print(f"{'MAE (Mean Abs Error)':<25} | {report['baseline_model']['mae_minutes']:<5} min ({report['baseline_model']['mae_seconds']}s) | {report['ml_model']['mae_minutes']:<5} min ({report['ml_model']['mae_seconds']}s)")
    print(f"{'RMSE (Root Mean Sq)':<25} | {report['baseline_model']['rmse_minutes']:<5} min ({report['baseline_model']['rmse_seconds']}s) | {report['ml_model']['rmse_minutes']:<5} min ({report['ml_model']['rmse_seconds']}s)")
    print(f"{'MAPE (% Error)':<25} | {report['baseline_model']['mape_percent']:<5} %            | {report['ml_model']['mape_percent']:<5} %")
    print(f"{'R² Score (Fit)':<25} | {report['baseline_model']['r2_score']:<20} | {report['ml_model']['r2_score']:<20}")
    print(f"{'P90 Error':<25} | {round(report['baseline_model']['p90_error_seconds'] / 60, 2):<5} min            | {round(report['ml_model']['p90_error_seconds'] / 60, 2):<5} min")
    print(f"{'Latency per Query':<25} | {report['baseline_model']['latency_ms']:<5} ms           | {report['ml_model']['latency_ms']:<5} ms")
    print("-" * 70)
    print(f"Trips Collected:       {trips_count} / {MIN_TRIPS_REQUIRED} required for ML production readiness")
    print(f"Model Switched Off:    True (WP5 Ground Rule: Switch remains off until multi-trip dataset)")
    print(f"Recommendation:        {report['comparison']['recommendation']}")
    print("-" * 70)
    print(f"Saved Report to:       {EVALUATION_REPORT_PATH}")
    print("=" * 70 + "\n")

    return report

if __name__ == "__main__":
    evaluate_models()
