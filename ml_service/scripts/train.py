import sys
import json
from pathlib import Path

# Add app parent to path
BASE_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BASE_DIR))

from app.config import TRAINING_CSV_PATH, HONEST_DECLARATION
from app.ml_model import MLRegressorModel

def main():
    print("=" * 60)
    print("MYSORE YATRA - WP5 ML MODEL TRAINING PIPELINE")
    print("=" * 60)
    print(f"Target CSV: {TRAINING_CSV_PATH}")

    if not TRAINING_CSV_PATH.exists():
        print(f"\n[ERROR] Training CSV not found at: {TRAINING_CSV_PATH}")
        print("Run the export script first: npm run export:training")
        sys.exit(1)

    print("\nTraining scikit-learn GradientBoostingRegressor...")
    model = MLRegressorModel()
    
    try:
        metadata = model.train_from_csv(TRAINING_CSV_PATH)
        print("\n" + "=" * 60)
        print("MODEL TRAINING SUCCESSFUL")
        print("=" * 60)
        print(f"Model Type:            {metadata['model_type']} ({metadata['model_version']})")
        print(f"Total Observations:    {metadata['total_samples']} segments")
        print(f"Train / Test Split:    {metadata['trained_samples']} train / {metadata['test_samples']} test")
        print(f"Trips Contributed:     {metadata['trips_contributed']}")
        print(f"Min Trips Required:    {metadata['min_trips_threshold']}")
        print("-" * 60)
        print("TEST SET EVALUATION METRICS:")
        print(f"  • MAE (Mean Absolute Error):    {metadata['test_metrics']['mae_seconds']} s ({metadata['test_metrics']['mae_minutes']} min)")
        print(f"  • RMSE (Root Mean Squared Err): {metadata['test_metrics']['rmse_seconds']} s ({metadata['test_metrics']['rmse_minutes']} min)")
        print(f"  • R² Score (Variance Explained): {metadata['test_metrics']['r2_score']}")
        print("-" * 60)
        print(f"Production Ready:      {metadata['ready_for_production']}")
        print(f"Declaration:           {HONEST_DECLARATION}")
        print("=" * 60 + "\n")
    except Exception as e:
        print(f"\n[ERROR] Training failed: {e}")
        sys.exit(1)

if __name__ == "__main__":
    main()
