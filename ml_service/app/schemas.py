from pydantic import BaseModel, Field, root_validator, model_validator
from typing import Optional, Dict, Any, List

class PredictRequest(BaseModel):
    # Core distance
    distance_m: Optional[float] = Field(None, description="Segment or trip distance in meters", gt=0)
    distance_meters: Optional[float] = Field(None, description="Alias for distance_m", gt=0)

    start_chainage_m: Optional[float] = Field(0.0, description="Start chainage along route in meters", ge=0)
    end_chainage_m: Optional[float] = Field(None, description="End chainage along route in meters", ge=0)

    # Stops & halts
    stop_count_ahead: Optional[int] = Field(0, description="Intermediate passenger stops ahead", ge=0)
    stop_count: Optional[int] = Field(None, description="Alias for stop_count_ahead", ge=0)

    in_route_halts_ahead: Optional[int] = Field(0, description="Traffic/signal halts ahead", ge=0)
    in_route_halts: Optional[int] = Field(None, description="Alias for in_route_halts_ahead", ge=0)

    # Telemetry speed
    recent_speed_kmh: Optional[float] = Field(None, description="Recent vehicle telemetry speed in km/h", ge=0)
    live_speed_kmh: Optional[float] = Field(None, description="Alias for recent_speed_kmh", ge=0)

    # Temporal context
    hour_of_day: Optional[int] = Field(8, description="Hour of the day (0-23)", ge=0, le=23)
    day_of_week: Optional[int] = Field(1, description="Day of the week (0=Mon, 6=Sun)", ge=0, le=6)
    is_weekend: Optional[bool] = Field(False, description="Weekend flag")

    def get_distance_m(self) -> float:
        if self.distance_m is not None:
            return float(self.distance_m)
        if self.distance_meters is not None:
            return float(self.distance_meters)
        return 1000.0

    def get_stop_count(self) -> int:
        if self.stop_count is not None:
            return int(self.stop_count)
        return int(self.stop_count_ahead or 0)

    def get_halts_ahead(self) -> int:
        if self.in_route_halts is not None:
            return int(self.in_route_halts)
        return int(self.in_route_halts_ahead or 0)

    def get_recent_speed(self) -> Optional[float]:
        if self.recent_speed_kmh is not None:
            return float(self.recent_speed_kmh)
        if self.live_speed_kmh is not None:
            return float(self.live_speed_kmh)
        return None

# Aliases for backwards compatibility
EtaPredictionRequest = PredictRequest


class PredictResponse(BaseModel):
    eta_minutes: int
    eta_seconds: float
    moving_seconds: float
    halt_seconds: float
    model_type: str
    model_version: str
    is_switched_off: bool
    honest_notice: str
    features_used: Dict[str, Any]
    breakdown: Optional[Dict[str, Any]] = None
    disclaimer: Optional[str] = None
    model_used: Optional[str] = None

EtaPredictionResponse = PredictResponse


class CompareResponse(BaseModel):
    distance_km: float
    baseline_eta: Dict[str, Any]
    ml_eta: Dict[str, Any]
    difference_minutes: float
    difference_seconds: float
    is_ml_switched_off: bool
    recommendation: str
    honest_declaration: str
    # Aliases
    delta_seconds: Optional[float] = None
    delta_minutes: Optional[float] = None
    percentage_difference: Optional[float] = None
    baseline: Optional[Dict[str, Any]] = None
    ml_model: Optional[Dict[str, Any]] = None

CompareEtaResponse = CompareResponse


class StatusResponse(BaseModel):
    service_name: str = "Mysuru-Yatra ETA ML Service"
    version: str = "1.0.0"
    status: str = "operational"
    is_switched_off: bool = True
    trips_collected: int = 1
    min_trips_required: int = 30
    ready_for_production: bool = False
    baseline_model_available: bool = True
    ml_model_trained: bool = False
    total_training_samples: Optional[int] = 0
    model_version: Optional[str] = "v1.0.0-gbr"
    metrics_summary: Optional[Dict[str, Any]] = None
    honest_declaration: str
    dataset_csv_exists: bool = False
    # Aliases
    production_ready: Optional[bool] = False
    model_is_trained: Optional[bool] = False
    metrics: Optional[Dict[str, Any]] = None

ModelStatusResponse = StatusResponse


class SwitchToggleRequest(BaseModel):
    is_switched_off: Optional[bool] = None
    switched_off: Optional[bool] = None
    reason: Optional[str] = "Manual operator override for testing"

    def get_switched_off(self) -> bool:
        if self.is_switched_off is not None:
            return bool(self.is_switched_off)
        if self.switched_off is not None:
            return bool(self.switched_off)
        return True

ToggleSwitchRequest = SwitchToggleRequest


class ToggleSwitchResponse(BaseModel):
    is_switched_off: bool
    message: str
    warning: Optional[str] = None


class TrainResponse(BaseModel):
    status: str
    message: str
    metrics: Dict[str, Any]
    model_path: Optional[str] = None
    trained_at: Optional[str] = None
    trips_contributed: int = 1
    honest_declaration: str


class EvaluationResponse(BaseModel):
    status: str
    sample_size: int
    baseline_metrics: Dict[str, Any]
    ml_metrics: Dict[str, Any]
    conclusion: Optional[str] = None
    honest_declaration: str
