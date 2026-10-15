"""
FastAPI Service for Mysuru-Yatra ETA Engine (ML-Ready Scaffold)
Purpose: Serves baseline and ML ETA predictions, evaluation benchmarks, and model status.
By design, the ML model stays switched off for production until >= 30 trips are gathered.
"""

from fastapi import FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from typing import Optional, Dict, Any
import os
import json
import logging
from pathlib import Path

from app.config import (
    BASE_DIR,
    TRAINING_CSV_PATH,
    MODEL_ARTIFACT_PATH,
    MODEL_METADATA_PATH,
    EVALUATION_REPORT_PATH,
    MIN_TRIPS_REQUIRED,
    HONEST_DECLARATION,
    DEFAULT_SWITCHED_OFF
)
from app.schemas import (
    PredictRequest,
    PredictResponse,
    CompareResponse,
    StatusResponse,
    SwitchToggleRequest,
    ToggleSwitchResponse,
    TrainResponse,
    EvaluationResponse,
    EtaPredictionRequest,
    EtaPredictionResponse,
    CompareEtaResponse,
    ModelStatusResponse
)
from app.baseline_model import BaselineETAModel
from app.ml_model import MLRegressorModel

# Configure logging
logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("ml_service")

app = FastAPI(
    title="Mysuru-Yatra ETA ML Service",
    description="ML-Ready Scaffold and Calibrated Baseline ETA Engine with Benchmark Comparisons",
    version="1.0.0",
)

# Enable CORS for frontend and Node.js backend
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Core model instances
baseline_engine = BaselineETAModel()
ml_engine = MLRegressorModel()

# Runtime state
runtime_state = {
    "is_switched_off": DEFAULT_SWITCHED_OFF,
    "model_loaded": False,
}

@app.on_event("startup")
def startup_event():
    """Attempt to load trained ML model if present on disk."""
    if ml_engine.is_trained():
        runtime_state["model_loaded"] = True
        logger.info("Trained ML model successfully loaded on startup.")
    else:
        logger.info("No trained ML model found on disk yet. Ready for single-command training.")


@app.get("/", tags=["Info"])
def root():
    """Service status and honest declaration."""
    return {
        "service": "Mysuru-Yatra ETA ML Service",
        "version": "1.0.0",
        "status": "operational",
        "is_switched_off": runtime_state["is_switched_off"],
        "min_trips_required": MIN_TRIPS_REQUIRED,
        "honest_declaration": HONEST_DECLARATION,
        "docs_url": "/docs",
    }


@app.get("/status", response_model=StatusResponse, tags=["Model Governance"])
def get_model_status():
    """
    Get ML Scaffold status, metadata, whether it is switched off, and trips collected vs needed.
    """
    metadata = {}
    is_trained = ml_engine.is_trained()
    trips_contributed = 1
    total_samples = 0
    test_metrics = {}

    if MODEL_METADATA_PATH.exists():
        try:
            with open(MODEL_METADATA_PATH, "r", encoding="utf-8") as f:
                metadata = json.load(f)
                trips_contributed = metadata.get("trips_contributed", 1)
                total_samples = metadata.get("total_samples", 0)
                test_metrics = metadata.get("test_metrics", {})
        except Exception as e:
            logger.warning(f"Could not read metadata: {e}")

    ready = (trips_contributed >= MIN_TRIPS_REQUIRED and not runtime_state["is_switched_off"])

    return StatusResponse(
        service_name="Mysuru-Yatra ETA ML Service",
        version="1.0.0",
        status="operational",
        is_switched_off=runtime_state["is_switched_off"],
        trips_collected=trips_contributed,
        min_trips_required=MIN_TRIPS_REQUIRED,
        ready_for_production=ready,
        baseline_model_available=True,
        ml_model_trained=is_trained,
        total_training_samples=total_samples,
        model_version=metadata.get("model_version", "v1.0.0-gbr"),
        metrics_summary=test_metrics,
        honest_declaration=HONEST_DECLARATION,
        dataset_csv_exists=TRAINING_CSV_PATH.exists(),
        # Aliases
        production_ready=ready,
        model_is_trained=is_trained,
        metrics=test_metrics,
    )


@app.post("/predict/baseline", response_model=PredictResponse, tags=["Predictions"])
def predict_baseline(req: PredictRequest):
    """
    Predict ETA using the calibrated adaptive baseline (28-31 km/h moving + 30s stop dwell + live adjustment).
    This is always available and safe for production dispatch.
    """
    raw = baseline_engine.predict(
        distance_m=req.get_distance_m(),
        stop_count_ahead=req.get_stop_count(),
        in_route_halts_ahead=req.get_halts_ahead(),
        recent_speed_kmh=req.get_recent_speed()
    )

    return PredictResponse(
        eta_minutes=raw["eta_minutes"],
        eta_seconds=raw["eta_seconds"],
        moving_seconds=raw["moving_seconds"],
        halt_seconds=raw["halt_seconds"],
        model_type=raw["model_type"],
        model_version=raw["model_version"],
        is_switched_off=False,
        honest_notice=raw["honest_notice"],
        features_used=raw["features_used"],
        breakdown={
            "moving_time_seconds": raw["moving_seconds"],
            "halt_time_seconds": raw["halt_seconds"],
            "total_seconds": raw["eta_seconds"]
        },
        model_used="Calibrated Adaptive Baseline (WP4)"
    )


@app.post("/predict/ml", response_model=PredictResponse, tags=["Predictions"])
def predict_ml(req: PredictRequest):
    """
    Predict ETA using the trained Machine Learning regressor.
    If the model is switched off, returns fallback to baseline with disclaimer.
    """
    # Check if switched off
    if runtime_state["is_switched_off"]:
        base_res = baseline_engine.predict(
            distance_m=req.get_distance_m(),
            stop_count_ahead=req.get_stop_count(),
            in_route_halts_ahead=req.get_halts_ahead(),
            recent_speed_kmh=req.get_recent_speed()
        )
        return PredictResponse(
            eta_minutes=base_res["eta_minutes"],
            eta_seconds=base_res["eta_seconds"],
            moving_seconds=base_res["moving_seconds"],
            halt_seconds=base_res["halt_seconds"],
            model_type=base_res["model_type"],
            model_version=base_res["model_version"],
            is_switched_off=True,
            honest_notice=HONEST_DECLARATION,
            features_used=base_res["features_used"],
            disclaimer=f"ML model is switched off for production dispatch until {MIN_TRIPS_REQUIRED} trips are gathered. Calibrated baseline was used as fallback.",
            model_used="Calibrated Adaptive Baseline (ML Switched Off)"
        )

    if not ml_engine.is_trained():
        raise HTTPException(
            status_code=400,
            detail="ML model is not trained yet. Run train endpoint or scripts/train.py first."
        )

    raw = ml_engine.predict(
        distance_m=req.get_distance_m(),
        start_chainage_m=req.start_chainage_m or 0.0,
        end_chainage_m=req.end_chainage_m,
        stop_count_ahead=req.get_stop_count(),
        in_route_halts_ahead=req.get_halts_ahead(),
        recent_speed_kmh=req.get_recent_speed(),
        hour_of_day=req.hour_of_day or 8,
        day_of_week=req.day_of_week or 1
    )

    return PredictResponse(
        eta_minutes=raw["eta_minutes"],
        eta_seconds=raw["eta_seconds"],
        moving_seconds=raw["moving_seconds"],
        halt_seconds=raw["halt_seconds"],
        model_type=raw["model_type"],
        model_version=raw["model_version"],
        is_switched_off=False,
        honest_notice=raw["honest_notice"],
        features_used=raw["features_used"],
        model_used="Gradient Boosting Regressor (Scikit-Learn)"
    )


@app.post("/predict/compare", response_model=CompareResponse, tags=["Benchmarking"])
def compare_predictions(req: PredictRequest):
    """
    Compare Baseline vs ML Model side-by-side on the exact same inputs.
    Calculates absolute delta, percentage divergence, and recommendation.
    """
    base_raw = baseline_engine.predict(
        distance_m=req.get_distance_m(),
        stop_count_ahead=req.get_stop_count(),
        in_route_halts_ahead=req.get_halts_ahead(),
        recent_speed_kmh=req.get_recent_speed()
    )

    # ML raw prediction (train if not trained)
    if not ml_engine.is_trained() and TRAINING_CSV_PATH.exists():
        ml_engine.train_from_csv(TRAINING_CSV_PATH)

    ml_raw = ml_engine.predict(
        distance_m=req.get_distance_m(),
        start_chainage_m=req.start_chainage_m or 0.0,
        end_chainage_m=req.end_chainage_m,
        stop_count_ahead=req.get_stop_count(),
        in_route_halts_ahead=req.get_halts_ahead(),
        recent_speed_kmh=req.get_recent_speed(),
        hour_of_day=req.hour_of_day or 8,
        day_of_week=req.day_of_week or 1
    )

    delta_sec = round(abs(base_raw["eta_seconds"] - ml_raw["eta_seconds"]), 1)
    delta_min = round(abs(base_raw["eta_minutes"] - ml_raw["eta_minutes"]), 2)
    base_sec = max(base_raw["eta_seconds"], 1.0)
    pct_diff = round((delta_sec / base_sec) * 100.0, 2)

    if runtime_state["is_switched_off"]:
        rec = "Use Calibrated Baseline: ML is switched off until sufficient trip data is gathered."
    elif pct_diff < 15.0:
        rec = "Agreement: ML and Baseline agree within 15%. ML prediction is consistent."
    else:
        rec = f"Divergence: Models differ by {pct_diff}%. Baseline remains authoritative."

    return CompareResponse(
        distance_km=round(req.get_distance_m() / 1000.0, 2),
        baseline_eta=base_raw,
        ml_eta=ml_raw,
        difference_minutes=delta_min,
        difference_seconds=delta_sec,
        is_ml_switched_off=runtime_state["is_switched_off"],
        recommendation=rec,
        honest_declaration=HONEST_DECLARATION,
        # Aliases
        delta_seconds=delta_sec,
        delta_minutes=delta_min,
        percentage_difference=pct_diff,
        baseline=base_raw,
        ml_model=ml_raw
    )


@app.post("/train", response_model=TrainResponse, tags=["Operations"])
def train_endpoint():
    """
    One-command train endpoint: trains the ML regressor from exported CSV data
    and updates active model artifacts.
    """
    if not TRAINING_CSV_PATH.exists():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Exported training CSV not found at {TRAINING_CSV_PATH}. Run CSV export first.",
        )

    try:
        metadata = ml_engine.train_from_csv(TRAINING_CSV_PATH)
        runtime_state["model_loaded"] = True
        return TrainResponse(
            status="success",
            message=f"Model successfully trained on {metadata.get('total_samples')} samples.",
            metrics=metadata.get("test_metrics", {}),
            model_path=str(MODEL_ARTIFACT_PATH),
            trained_at=metadata.get("trained_at"),
            trips_contributed=metadata.get("trips_contributed", 1),
            honest_declaration=HONEST_DECLARATION,
        )
    except Exception as e:
        logger.error(f"Training failed: {e}")
        raise HTTPException(status_code=500, detail=f"Training pipeline error: {str(e)}")


@app.post("/evaluate", response_model=EvaluationResponse, tags=["Operations"])
def evaluate_endpoint():
    """
    One-command evaluation endpoint: evaluates Baseline vs ML Model on holdout set
    and returns comprehensive error benchmarks (MAE, RMSE, MAPE, R2, Latency).
    """
    from scripts.evaluate import evaluate_models

    if not TRAINING_CSV_PATH.exists():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Exported CSV not found at {TRAINING_CSV_PATH}. Run CSV export first.",
        )

    try:
        eval_result = evaluate_models(TRAINING_CSV_PATH)
        return EvaluationResponse(
            status="success",
            sample_size=eval_result.get("test_samples_count", 0),
            baseline_metrics=eval_result.get("baseline_model", {}),
            ml_metrics=eval_result.get("ml_model", {}),
            conclusion=eval_result.get("comparison", {}).get("recommendation", ""),
            honest_declaration=HONEST_DECLARATION,
        )
    except Exception as e:
        logger.error(f"Evaluation failed: {e}")
        raise HTTPException(status_code=500, detail=f"Evaluation pipeline error: {str(e)}")


@app.post("/toggle-switch", response_model=ToggleSwitchResponse, tags=["Model Governance"])
def toggle_ml_switch(req: SwitchToggleRequest):
    """
    Admin toggle for development / testing purposes only.
    Warns that production dispatch requires >= 30 trips.
    """
    new_state = req.get_switched_off()
    old_state = runtime_state["is_switched_off"]
    runtime_state["is_switched_off"] = new_state

    warning = None
    if not new_state:
        warning = f"CAUTION: ML model is enabled for testing. Per project ground rules, it must NOT be claimed as validated until >= {MIN_TRIPS_REQUIRED} trips are collected."

    logger.warning(f"ML Model switch toggled from {old_state} to {new_state}. Reason: {req.reason}")

    return ToggleSwitchResponse(
        is_switched_off=runtime_state["is_switched_off"],
        message=f"ML model switch set to {'OFF (Safe Baseline Only)' if runtime_state['is_switched_off'] else 'ON (Experimental ML Active)'}.",
        warning=warning,
    )
