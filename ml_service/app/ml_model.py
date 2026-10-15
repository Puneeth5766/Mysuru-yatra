import json
import math
import os
from pathlib import Path
from typing import Dict, Any, Optional, Tuple

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import GradientBoostingRegressor, RandomForestRegressor
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

from app.config import (
    MODEL_ARTIFACT_PATH,
    MODEL_METADATA_PATH,
    HONEST_DECLARATION,
    MIN_TRIPS_REQUIRED
)

FEATURE_COLUMNS = [
    'distance_m',
    'start_chainage_m',
    'end_chainage_m',
    'stop_count',
    'in_route_halts',
    'recent_speed_kmh',
    'hour_of_day',
    'day_of_week'
]

class MLRegressorModel:
    """
    ML Regressor for Travel Time & ETA Estimation (WP5 Scaffold).
    Scikit-learn GradientBoosting Pipeline predicting segment traversal seconds.
    """
    def __init__(self):
        self.version = "v1.0.0-gbr"
        self.pipeline: Optional[Pipeline] = None
        self.metadata: Dict[str, Any] = {}
        self.load_if_exists()

    def is_trained(self) -> bool:
        return MODEL_ARTIFACT_PATH.exists() and self.pipeline is not None

    def load_if_exists(self) -> bool:
        if MODEL_ARTIFACT_PATH.exists():
            try:
                self.pipeline = joblib.load(MODEL_ARTIFACT_PATH)
                if MODEL_METADATA_PATH.exists():
                    with open(MODEL_METADATA_PATH, "r", encoding="utf-8") as f:
                        self.metadata = json.load(f)
                return True
            except Exception as e:
                print(f"[ML Model] Error loading model artifact: {e}")
                self.pipeline = None
        return False

    def train_from_csv(self, csv_path: Path) -> Dict[str, Any]:
        """
        Trains the ML regressor model from exported research CSV.
        Can be run with one command!
        """
        if not csv_path.exists():
            raise FileNotFoundError(f"Training CSV not found at: {csv_path}")

        df = pd.read_csv(csv_path)
        required_cols = FEATURE_COLUMNS + ['actual_travel_seconds', 'trip_id']
        for col in required_cols:
            if col not in df.columns:
                raise ValueError(f"Missing required column in CSV: {col}")

        # Drop any nulls
        df = df.dropna(subset=required_cols)
        if len(df) < 50:
            raise ValueError(f"Insufficient training observations: {len(df)} samples found (need >= 50)")

        # Unique trips count check
        trips_count = int(df['trip_id'].nunique())

        X = df[FEATURE_COLUMNS].copy()
        y = df['actual_travel_seconds'].copy()

        # Train / test split (80% train, 20% holdout test)
        X_train, X_test, y_train, y_test = train_test_split(
            X, y, test_size=0.20, random_state=42
        )

        pipeline = Pipeline([
            ('scaler', StandardScaler()),
            ('regressor', GradientBoostingRegressor(
                n_estimators=100,
                max_depth=4,
                learning_rate=0.08,
                random_state=42
            ))
        ])

        pipeline.fit(X_train, y_train)

        # Train metrics
        y_train_pred = pipeline.predict(X_train)
        train_mae = float(mean_absolute_error(y_train, y_train_pred))
        train_rmse = float(np.sqrt(mean_squared_error(y_train, y_train_pred)))
        train_r2 = float(r2_score(y_train, y_train_pred))

        # Test metrics
        y_test_pred = pipeline.predict(X_test)
        test_mae = float(mean_absolute_error(y_test, y_test_pred))
        test_rmse = float(np.sqrt(mean_squared_error(y_test, y_test_pred)))
        test_r2 = float(r2_score(y_test, y_test_pred))

        # Save model artifact
        joblib.dump(pipeline, MODEL_ARTIFACT_PATH)
        self.pipeline = pipeline

        metadata = {
            "model_type": "GradientBoostingRegressor",
            "model_version": self.version,
            "trained_samples": int(len(X_train)),
            "test_samples": int(len(X_test)),
            "total_samples": int(len(df)),
            "trips_contributed": trips_count,
            "min_trips_threshold": MIN_TRIPS_REQUIRED,
            "features": FEATURE_COLUMNS,
            "train_metrics": {
                "mae_seconds": round(train_mae, 2),
                "rmse_seconds": round(train_rmse, 2),
                "r2_score": round(train_r2, 4)
            },
            "test_metrics": {
                "mae_seconds": round(test_mae, 2),
                "rmse_seconds": round(test_rmse, 2),
                "mae_minutes": round(test_mae / 60.0, 2),
                "rmse_minutes": round(test_rmse / 60.0, 2),
                "r2_score": round(test_r2, 4)
            },
            "honest_declaration": HONEST_DECLARATION,
            "ready_for_production": trips_count >= MIN_TRIPS_REQUIRED
        }

        with open(MODEL_METADATA_PATH, "w", encoding="utf-8") as f:
            json.dump(metadata, f, indent=2)

        self.metadata = metadata
        return metadata

    def predict(
        self,
        distance_m: float,
        start_chainage_m: float = 0.0,
        end_chainage_m: Optional[float] = None,
        stop_count_ahead: int = 0,
        in_route_halts_ahead: int = 0,
        recent_speed_kmh: Optional[float] = None,
        hour_of_day: int = 8,
        day_of_week: int = 1
    ) -> Dict[str, Any]:
        """
        Runs ML prediction for a given segment or trip query.
        """
        if not self.is_trained():
            raise RuntimeError("ML model has not been trained yet. Run training script first.")

        if end_chainage_m is None:
            end_chainage_m = start_chainage_m + distance_m

        speed = float(recent_speed_kmh) if recent_speed_kmh is not None else 28.8

        feature_dict = {
            'distance_m': distance_m,
            'start_chainage_m': start_chainage_m,
            'end_chainage_m': end_chainage_m,
            'stop_count': stop_count_ahead,
            'in_route_halts': in_route_halts_ahead,
            'recent_speed_kmh': speed,
            'hour_of_day': hour_of_day,
            'day_of_week': day_of_week
        }

        X_input = pd.DataFrame([feature_dict])[FEATURE_COLUMNS]
        pred_seconds = float(self.pipeline.predict(X_input)[0])
        pred_seconds = max(10.0, pred_seconds)
        pred_minutes = max(1, math.ceil(pred_seconds / 60.0))

        trips_used = self.metadata.get("trips_contributed", 1)
        ready = self.metadata.get("ready_for_production", False)

        return {
            "eta_minutes": pred_minutes,
            "eta_seconds": round(pred_seconds, 1),
            "moving_seconds": round(max(0.0, pred_seconds - (stop_count_ahead * 30.0)), 1),
            "halt_seconds": round(stop_count_ahead * 30.0, 1),
            "model_type": "gradient-boosting-regressor",
            "model_version": self.version,
            "is_switched_off": not ready,
            "honest_notice": (
                f"ML Regressor prediction based on {trips_used} trip(s). "
                f"Production ready: {ready}. {HONEST_DECLARATION}"
            ),
            "features_used": feature_dict
        }
