import math
from typing import Dict, Any, Optional
from app.config import (
    DEFAULT_BASELINE_SPEED_KMH,
    TYPICAL_STOP_HALT_SECONDS,
    HONEST_DECLARATION
)

class BaselineETAModel:
    """
    Calibrated Empirical Baseline Model for ETA estimation.
    Delays come from halts, not slow driving.
    - Moving speed: empirical baseline profile (28-31 km/h, default 29.5 km/h).
    - Stop dwell: 30 seconds per intermediate stop.
    - Traffic halts: empirical traffic bottleneck halt duration.
    - Live speed: adapts with distance-weighted decay.
    """
    def __init__(self, baseline_speed_kmh: float = DEFAULT_BASELINE_SPEED_KMH):
        self.version = "v1.0.0-baseline"
        self.baseline_speed_kmh = baseline_speed_kmh

    def predict(
        self,
        distance_m: float,
        stop_count_ahead: int = 0,
        in_route_halts_ahead: int = 0,
        recent_speed_kmh: Optional[float] = None,
        avg_halt_duration_s: float = 90.0,
        **kwargs
    ) -> Dict[str, Any]:
        distance_km = distance_m / 1000.0

        # Halt delay calculation
        stop_dwell_seconds = stop_count_ahead * TYPICAL_STOP_HALT_SECONDS
        traffic_halt_seconds = in_route_halts_ahead * avg_halt_duration_s
        total_halt_seconds = stop_dwell_seconds + traffic_halt_seconds

        # Speed evaluation with live speed adjustment
        effective_speed = self.baseline_speed_kmh
        if recent_speed_kmh is not None and recent_speed_kmh > 0:
            if recent_speed_kmh >= 5.0:
                ratio = recent_speed_kmh / self.baseline_speed_kmh
                clamped_ratio = max(0.6, min(1.4, ratio))
                # Live speed weight decays over 2.5 km
                live_weight = math.exp(-distance_m / 2500.0)
                effective_speed = live_weight * (self.baseline_speed_kmh * clamped_ratio) + (1.0 - live_weight) * self.baseline_speed_kmh
                effective_speed = max(10.0, min(60.0, effective_speed))
            else:
                # Vehicle stationary in halt
                effective_speed = self.baseline_speed_kmh

        moving_hours = distance_km / effective_speed
        moving_seconds = moving_hours * 3600.0

        total_seconds = moving_seconds + total_halt_seconds
        eta_minutes = max(1, math.ceil(total_seconds / 60.0))

        return {
            "eta_minutes": eta_minutes,
            "eta_seconds": round(total_seconds, 1),
            "moving_seconds": round(moving_seconds, 1),
            "halt_seconds": round(total_halt_seconds, 1),
            "model_type": "empirical-calibrated-baseline",
            "model_version": self.version,
            "is_switched_off": False,
            "honest_notice": (
                "Calibrated empirical baseline model (28–31 km/h moving + 30s stop dwell). "
                "Deterministic baseline, not an ML model."
            ),
            "features_used": {
                "distance_km": round(distance_km, 2),
                "effective_speed_kmh": round(effective_speed, 1),
                "stop_count_ahead": stop_count_ahead,
                "in_route_halts_ahead": in_route_halts_ahead,
                "recent_speed_kmh": recent_speed_kmh
            }
        }
