const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const path = require('path');
const fs = require('fs');
const mongoose = require('mongoose');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, '../.env') });

const mlController = require('../controllers/mlController');

const ML_DIR = path.join(__dirname, '../../ml_service');
const CSV_PATH = path.join(ML_DIR, 'data/training_trips.csv');
const MODEL_PATH = path.join(ML_DIR, 'models/eta_regressor.joblib');
const METADATA_PATH = path.join(ML_DIR, 'models/model_metadata.json');
const EVALUATION_PATH = path.join(ML_DIR, 'models/evaluation_report.json');

describe('WP5: ML-Ready Scaffold, FastAPI & Benchmark Evaluation', () => {

  before(async () => {
    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(process.env.MONGO_URI || 'mongodb://localhost:27017/smart-bus-tracking');
    }
  });

  after(async () => {
    await mongoose.disconnect();
  });

  test('1. Training Dataset CSV Export Integrity', () => {
    assert.ok(fs.existsSync(CSV_PATH), 'training_trips.csv must exist');
    const content = fs.readFileSync(CSV_PATH, 'utf-8');
    const lines = content.trim().split('\n');

    assert.ok(lines.length > 1000, `Expected > 1000 training segments, found ${lines.length}`);
    const header = lines[0].split(',');

    // Verify critical columns
    assert.ok(header.includes('segment_id'), 'CSV must include segment_id');
    assert.ok(header.includes('trip_id'), 'CSV must include trip_id');
    assert.ok(header.includes('distance_m'), 'CSV must include distance_m');
    assert.ok(header.includes('stop_count'), 'CSV must include stop_count');
    assert.ok(header.includes('in_route_halts'), 'CSV must include in_route_halts');
    assert.ok(header.includes('actual_travel_seconds'), 'CSV must include actual_travel_seconds');
  });

  test('2. ML Artifacts & Single-Command Training Metadata', () => {
    assert.ok(fs.existsSync(MODEL_PATH), 'Model artifact eta_regressor.joblib must exist');
    assert.ok(fs.existsSync(METADATA_PATH), 'model_metadata.json must exist');

    const meta = JSON.parse(fs.readFileSync(METADATA_PATH, 'utf-8'));
    assert.strictEqual(meta.model_type, 'GradientBoostingRegressor');
    assert.strictEqual(meta.min_trips_threshold, 30);
    assert.strictEqual(meta.ready_for_production, false, 'Model must NOT be ready for production with only 1 trip');
    assert.ok(meta.total_samples > 1000, 'Trained on significant segment samples');
    assert.ok(meta.test_metrics.r2_score > 0.65, `R2 fit should be solid (>0.65), got ${meta.test_metrics.r2_score}`);
    assert.ok(meta.test_metrics.mae_minutes < 6.0, `MAE should be reasonable, got ${meta.test_metrics.mae_minutes} min`);
  });

  test('3. Benchmark Evaluation: Baseline vs ML Model Comparison', () => {
    assert.ok(fs.existsSync(EVALUATION_PATH), 'evaluation_report.json must exist');
    const report = JSON.parse(fs.readFileSync(EVALUATION_PATH, 'utf-8'));

    assert.ok(report.baseline_model, 'Report must contain baseline_model metrics');
    assert.ok(report.ml_model, 'Report must contain ml_model metrics');

    // Both models evaluated on same test set
    assert.ok(report.test_samples_count > 500);
    assert.ok(report.baseline_model.mae_minutes > 0);
    assert.ok(report.ml_model.mae_minutes > 0);
    assert.ok(report.baseline_model.latency_ms < 1.0, 'Baseline latency must be fast (<1ms)');
    assert.ok(report.ml_model.latency_ms < 1.0, 'ML latency must be fast (<1ms)');

    // Honest recommendation
    assert.ok(
      report.comparison.recommendation.toLowerCase().includes('switched off') ||
      report.comparison.recommendation.toLowerCase().includes('calibrated baseline'),
      'Recommendation must state calibrated baseline is authoritative while ML stays switched off'
    );
  });

  test('4. Model Governance: Ground Rule & Switched Off State Enforcement', async () => {
    let capturedJson = null;
    let capturedStatus = null;

    const fakeReq = {};
    const fakeRes = {
      status: (code) => {
        capturedStatus = code;
        return {
          json: (data) => { capturedJson = data; }
        };
      }
    };

    await mlController.getStatus(fakeReq, fakeRes);

    assert.strictEqual(capturedStatus, 200);
    assert.ok(capturedJson, 'Response must not be null');
    assert.strictEqual(capturedJson.is_switched_off, true, 'ML model must stay switched off by default');
    assert.strictEqual(capturedJson.min_trips_required, 30);
    assert.strictEqual(capturedJson.ready_for_production, false);
    assert.ok(capturedJson.honest_declaration.includes('stays switched off'));
  });

  test('5. Side-by-Side Comparison Endpoint (Calibrated Baseline vs ML)', async () => {
    let capturedJson = null;

    const fakeReq = {
      body: {
        distance_meters: 18500,
        stop_count: 35,
        live_speed_kmh: 29.5,
        hour_of_day: 17
      }
    };

    const fakeRes = {
      status: () => ({
        json: (data) => { capturedJson = data; }
      })
    };

    await mlController.predictCompare(fakeReq, fakeRes);

    assert.ok(capturedJson.baseline_eta, 'Must have baseline_eta');
    assert.ok(capturedJson.ml_eta, 'Must have ml_eta');
    assert.ok(capturedJson.baseline_eta.eta_seconds > 1800, 'Trip of 18.5km with 35 stops should take > 30 mins');
    assert.ok(capturedJson.difference_seconds >= 0);
    assert.strictEqual(capturedJson.is_ml_switched_off, true);
    assert.ok(capturedJson.honest_declaration.includes('claim nothing from it'));
  });

  test('6. Experimental Toggle with Mandatory Project Ground Rule Warning', async () => {
    let capturedJson = null;

    // Toggle ON
    const toggleReq = {
      body: {
        is_switched_off: false,
        reason: 'Automated governance test'
      }
    };
    const toggleRes = {
      status: () => ({
        json: (data) => { capturedJson = data; }
      })
    };

    await mlController.toggleSwitch(toggleReq, toggleRes);
    assert.strictEqual(capturedJson.is_switched_off, false);
    assert.ok(capturedJson.warning, 'Must issue explicit warning when turned on');
    assert.ok(capturedJson.warning.includes('Per project ground rules'));

    // Toggle back OFF to preserve production default
    await mlController.toggleSwitch({ body: { is_switched_off: true } }, toggleRes);
    assert.strictEqual(capturedJson.is_switched_off, true);
  });
});
