"""
Unit and Integration tests for FastAPI ML Service.
"""

import sys
import os
import unittest
from fastapi.testclient import TestClient

# Ensure ml_service is on sys.path
BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if BASE_DIR not in sys.path:
    sys.path.insert(0, BASE_DIR)

from app.main import app, runtime_state
from app.config import MIN_TRIPS_REQUIRED

client = TestClient(app)

class TestMLService(unittest.TestCase):
    def setUp(self):
        # Reset runtime state to switched off default
        runtime_state["is_switched_off"] = True

    def test_root_endpoint(self):
        response = client.get("/")
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(data["status"], "operational")
        self.assertEqual(data["min_trips_required"], MIN_TRIPS_REQUIRED)
        self.assertTrue(data["is_switched_off"])
        self.assertIn("switched off", data["honest_declaration"].lower())

    def test_status_endpoint(self):
        response = client.get("/status")
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertTrue(data["is_switched_off"])
        self.assertFalse(data["production_ready"]) # 1 < 30 trips
        self.assertEqual(data["min_trips_required"], 30)
        self.assertTrue(data["model_is_trained"])
        self.assertTrue(data["dataset_csv_exists"])
        self.assertIn("mae_minutes", data["metrics"])

    def test_predict_baseline(self):
        payload = {
            "distance_meters": 18500.0,
            "stop_count": 35,
            "live_speed_kmh": 29.5,
            "hour_of_day": 17,
            "is_weekend": False
        }
        response = client.post("/predict/baseline", json=payload)
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertGreater(data["eta_seconds"], 1800) # > 30 minutes
        self.assertGreater(data["eta_minutes"], 30)
        self.assertIn("breakdown", data)
        self.assertIn("halt_time_seconds", data["breakdown"])
        self.assertIn("moving_time_seconds", data["breakdown"])
        self.assertEqual(data["is_switched_off"], False)

    def test_predict_ml_switched_off(self):
        # By default ML is switched off
        payload = {
            "distance_meters": 18500.0,
            "stop_count": 35,
            "live_speed_kmh": 29.5
        }
        response = client.post("/predict/ml", json=payload)
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertTrue(data["is_switched_off"])
        self.assertIn("switched off", data["disclaimer"])
        self.assertIn("Baseline", data["model_used"])

    def test_toggle_switch_and_ml_prediction(self):
        # Toggle ON
        toggle_res = client.post("/toggle-switch", json={
            "is_switched_off": False,
            "reason": "Integration testing experimental ML regressor"
        })
        self.assertEqual(toggle_res.status_code, 200)
        toggle_data = toggle_res.json()
        self.assertFalse(toggle_data["is_switched_off"])
        self.assertIsNotNone(toggle_data["warning"])

        # Predict ML when ON
        payload = {
            "distance_meters": 18500.0,
            "stop_count": 35,
            "live_speed_kmh": 29.5
        }
        ml_res = client.post("/predict/ml", json=payload)
        self.assertEqual(ml_res.status_code, 200)
        ml_data = ml_res.json()
        self.assertFalse(ml_data["is_switched_off"])
        self.assertIn("Gradient Boosting", ml_data["model_used"])
        self.assertGreater(ml_data["eta_seconds"], 0)

        # Toggle back OFF
        client.post("/toggle-switch", json={
            "is_switched_off": True,
            "reason": "Test teardown"
        })

    def test_compare_endpoint(self):
        payload = {
            "distance_meters": 15000.0,
            "stop_count": 28,
            "live_speed_kmh": 30.0,
            "hour_of_day": 14
        }
        response = client.post("/predict/compare", json=payload)
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertIn("baseline", data)
        self.assertIn("ml_model", data)
        self.assertIn("delta_seconds", data)
        self.assertIn("delta_minutes", data)
        self.assertIn("percentage_difference", data)
        self.assertIn("recommendation", data)
        self.assertGreater(data["baseline"]["eta_seconds"], 0)
        self.assertGreater(data["ml_model"]["eta_seconds"], 0)

    def test_evaluate_endpoint(self):
        response = client.post("/evaluate")
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(data["status"], "success")
        self.assertGreater(data["sample_size"], 0)
        self.assertIn("mae_minutes", data["baseline_metrics"])
        self.assertIn("mae_minutes", data["ml_metrics"])
        self.assertIn("r2_score", data["ml_metrics"])
        self.assertIn("conclusion", data)

if __name__ == "__main__":
    unittest.main()
