import os
from pathlib import Path

# Paths
BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"
MODELS_DIR = BASE_DIR / "models"
TRAINING_CSV_PATH = DATA_DIR / "training_trips.csv"
MODEL_ARTIFACT_PATH = MODELS_DIR / "eta_regressor.joblib"
MODEL_METADATA_PATH = MODELS_DIR / "model_metadata.json"
EVALUATION_REPORT_PATH = MODELS_DIR / "evaluation_report.json"

# Ensure directories exist
DATA_DIR.mkdir(parents=True, exist_ok=True)
MODELS_DIR.mkdir(parents=True, exist_ok=True)

# WP5 Research Thresholds & Ground Rules
MIN_TRIPS_REQUIRED = int(os.getenv("MIN_TRIPS_REQUIRED", "30"))
DEFAULT_SWITCHED_OFF = os.getenv("ML_MODEL_ENABLED", "false").lower() != "true"

# Aliases
MODEL_DIR = MODELS_DIR
MODEL_PATH = MODEL_ARTIFACT_PATH
METADATA_PATH = MODEL_METADATA_PATH
CSV_EXPORT_PATH = TRAINING_CSV_PATH
IS_SWITCHED_OFF_DEFAULT = DEFAULT_SWITCHED_OFF

HONEST_DECLARATION = (
    "When the team collects enough trips through WP1 and WP2 (threshold >= 30 trips), "
    "the model can be trained and tested with one command. Until then it stays switched off, "
    "and we claim nothing from it."
)

DEFAULT_BASELINE_SPEED_KMH = 29.5 # Typical empirical moving speed (28-31 km/h)
TYPICAL_STOP_HALT_SECONDS = 30    # Delays come from halts (30s dwell per stop)
