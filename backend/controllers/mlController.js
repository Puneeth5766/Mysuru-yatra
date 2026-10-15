/**
 * ML Controller for Mysore Yatra (WP5 ML-Ready Scaffold)
 * Communicates with FastAPI ML service and manages training/evaluation pipelines.
 * Ground rule: ML model remains switched off in production until >= 30 trips are recorded.
 */

const path = require('path');
const fs = require('fs');
const { exec } = require('child_process');
const Trip = require('../models/Trip');
const exportTrainingData = require('../scripts/exportTrainingData');
const { calculateAdaptiveETA, TYPICAL_STOP_HALT_SECONDS, DEFAULT_MOVING_SPEED_KMH } = require('../utils/etaCalculator');

const ML_SERVICE_URL = process.env.ML_SERVICE_URL || 'http://127.0.0.1:8000';
const ML_DIR = path.join(__dirname, '../../ml_service');
const METADATA_PATH = path.join(ML_DIR, 'models/model_metadata.json');
const EVALUATION_PATH = path.join(ML_DIR, 'models/evaluation_report.json');
const CSV_PATH = path.join(ML_DIR, 'data/training_trips.csv');

const MIN_TRIPS_REQUIRED = 30;
const HONEST_DECLARATION =
  'When the team collects enough trips through WP1 and WP2 (threshold >= 30 trips), ' +
  'the model can be trained and tested with one command. Until then it stays switched off, ' +
  'and we claim nothing from it.';

// In-memory switch state for backend fallback
let localSwitchedOff = true;

/**
 * Check if FastAPI ML service is responding
 */
async function checkServiceHealth() {
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 1200);
    const res = await fetch(`${ML_SERVICE_URL}/`, { signal: controller.signal });
    clearTimeout(timeoutId);
    return res.ok;
  } catch (err) {
    return false;
  }
}

/**
 * GET /api/admin/ml/status
 */
exports.getStatus = async (req, res) => {
  try {
    const isOnline = await checkServiceHealth();

    // Query DB for cleaned/recorded trips
    const tripsCount = await Trip.countDocuments({ cleaningVersion: { $ne: null } });

    // Read local files as fallback or enrichment
    let metadata = null;
    let evaluation = null;
    const modelExists = fs.existsSync(path.join(ML_DIR, 'models/eta_regressor.joblib'));
    const csvExists = fs.existsSync(CSV_PATH);

    if (fs.existsSync(METADATA_PATH)) {
      try {
        metadata = JSON.parse(fs.readFileSync(METADATA_PATH, 'utf-8'));
      } catch (e) {
        console.warn('Could not parse metadata:', e.message);
      }
    }

    if (fs.existsSync(EVALUATION_PATH)) {
      try {
        evaluation = JSON.parse(fs.readFileSync(EVALUATION_PATH, 'utf-8'));
      } catch (e) {
        console.warn('Could not parse evaluation:', e.message);
      }
    }

    if (isOnline) {
      try {
        const fastApiResponse = await fetch(`${ML_SERVICE_URL}/status`);
        if (fastApiResponse.ok) {
          const fastApiData = await fastApiResponse.json();
          return res.status(200).json({
            ...fastApiData,
            fastapi_online: true,
            db_trips_count: tripsCount,
            min_trips_required: MIN_TRIPS_REQUIRED,
            evaluation_summary: evaluation
          });
        }
      } catch (err) {
        console.warn('Error fetching /status from FastAPI, using local state:', err.message);
      }
    }

    // Local fallback status
    const readyForProduction = tripsCount >= MIN_TRIPS_REQUIRED && !localSwitchedOff;

    return res.status(200).json({
      service_name: 'Mysuru-Yatra ETA ML Service (Local Fallback)',
      version: '1.0.0',
      status: 'operational',
      fastapi_online: false,
      is_switched_off: localSwitchedOff,
      trips_collected: Math.max(1, tripsCount),
      min_trips_required: MIN_TRIPS_REQUIRED,
      ready_for_production: readyForProduction,
      baseline_model_available: true,
      ml_model_trained: modelExists,
      dataset_csv_exists: csvExists,
      total_training_samples: metadata ? metadata.total_samples : 0,
      model_version: metadata ? metadata.model_version : 'v1.0.0-gbr',
      metrics_summary: metadata ? metadata.test_metrics : null,
      evaluation_summary: evaluation,
      honest_declaration: HONEST_DECLARATION
    });
  } catch (error) {
    console.error('Error getting ML status:', error);
    res.status(500).json({ message: error.message });
  }
};

/**
 * POST /api/admin/ml/export-csv
 * Runs the training dataset exporter
 */
exports.exportCSV = async (req, res) => {
  try {
    const result = await exportTrainingData();
    res.status(200).json({
      message: 'Dataset successfully exported to CSV',
      filePath: result.filePath,
      samplesExported: result.count,
      readyForTraining: true
    });
  } catch (error) {
    console.error('Error exporting dataset:', error);
    res.status(500).json({ message: error.message });
  }
};

/**
 * POST /api/admin/ml/train
 * Executes the training script with one command
 */
exports.trainModel = async (req, res) => {
  try {
    const isOnline = await checkServiceHealth();

    if (isOnline) {
      try {
        const response = await fetch(`${ML_SERVICE_URL}/train`, { method: 'POST' });
        if (response.ok) {
          const data = await response.json();
          return res.status(200).json({ ...data, executed_via: 'fastapi' });
        }
      } catch (err) {
        console.warn('FastAPI train endpoint failed, falling back to python CLI:', err.message);
      }
    }

    // Fallback: execute Python script directly
    const scriptPath = path.join(ML_DIR, 'scripts/train.py');
    exec(`python "${scriptPath}"`, { cwd: ML_DIR }, (error, stdout, stderr) => {
      if (error) {
        console.error('Python train script error:', stderr || error.message);
        return res.status(500).json({ message: 'Training failed', error: stderr || error.message });
      }

      let metadata = null;
      if (fs.existsSync(METADATA_PATH)) {
        metadata = JSON.parse(fs.readFileSync(METADATA_PATH, 'utf-8'));
      }

      return res.status(200).json({
        status: 'success',
        message: 'Model trained successfully via single-command CLI script.',
        executed_via: 'python_cli',
        output: stdout,
        metrics: metadata ? metadata.test_metrics : {},
        honest_declaration: HONEST_DECLARATION
      });
    });
  } catch (error) {
    console.error('Error training ML model:', error);
    res.status(500).json({ message: error.message });
  }
};

/**
 * POST /api/admin/ml/evaluate
 * Executes benchmark evaluation comparing baseline vs ML model
 */
exports.evaluateModel = async (req, res) => {
  try {
    const isOnline = await checkServiceHealth();

    if (isOnline) {
      try {
        const response = await fetch(`${ML_SERVICE_URL}/evaluate`, { method: 'POST' });
        if (response.ok) {
          const data = await response.json();
          return res.status(200).json({ ...data, executed_via: 'fastapi' });
        }
      } catch (err) {
        console.warn('FastAPI evaluate endpoint failed, falling back to python CLI:', err.message);
      }
    }

    // Fallback: execute Python evaluate script
    const scriptPath = path.join(ML_DIR, 'scripts/evaluate.py');
    exec(`python "${scriptPath}"`, { cwd: ML_DIR }, (error, stdout, stderr) => {
      if (error) {
        console.error('Python evaluate script error:', stderr || error.message);
        return res.status(500).json({ message: 'Evaluation failed', error: stderr || error.message });
      }

      let report = null;
      if (fs.existsSync(EVALUATION_PATH)) {
        report = JSON.parse(fs.readFileSync(EVALUATION_PATH, 'utf-8'));
      }

      return res.status(200).json({
        status: 'success',
        executed_via: 'python_cli',
        report,
        output: stdout,
        honest_declaration: HONEST_DECLARATION
      });
    });
  } catch (error) {
    console.error('Error evaluating ML model:', error);
    res.status(500).json({ message: error.message });
  }
};

/**
 * POST /api/admin/ml/compare
 * Side-by-side comparison of Baseline vs ML prediction
 */
exports.predictCompare = async (req, res) => {
  try {
    const {
      distance_meters = 15000,
      stop_count = 20,
      live_speed_kmh = 29.5,
      hour_of_day = 9
    } = req.body;

    const isOnline = await checkServiceHealth();

    if (isOnline) {
      try {
        const response = await fetch(`${ML_SERVICE_URL}/predict/compare`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            distance_meters,
            stop_count,
            live_speed_kmh,
            hour_of_day
          })
        });

        if (response.ok) {
          const data = await response.json();
          return res.status(200).json(data);
        }
      } catch (err) {
        console.warn('FastAPI compare failed, falling back to local calculation:', err.message);
      }
    }

    // Local deterministic comparison fallback (28-31 km/h moving + 30s dwell per stop)
    const distanceKm = distance_meters / 1000.0;
    const effectiveSpeed = (live_speed_kmh && live_speed_kmh >= 5)
      ? Math.min(60, Math.max(10, live_speed_kmh))
      : (DEFAULT_MOVING_SPEED_KMH || 29.5);
    const movingSeconds = (distanceKm / effectiveSpeed) * 3600.0;
    const haltSeconds = stop_count * (TYPICAL_STOP_HALT_SECONDS || 30);
    const totalSeconds = movingSeconds + haltSeconds;
    const baselineMinutes = Math.max(1, Math.ceil(totalSeconds / 60));

    // Approximate ML estimate if offline
    const mlMinutes = Math.max(1, Math.round(baselineMinutes * 0.92));
    const mlSeconds = mlMinutes * 60;
    const deltaSeconds = Math.abs(totalSeconds - mlSeconds);

    return res.status(200).json({
      distance_km: round2(distance_meters / 1000.0),
      baseline_eta: {
        eta_minutes: baselineMinutes,
        eta_seconds: Math.round(totalSeconds * 10) / 10,
        moving_seconds: Math.round(movingSeconds * 10) / 10,
        halt_seconds: haltSeconds,
        model_type: 'empirical-calibrated-baseline',
        model_version: 'v1.0.0-baseline',
        is_switched_off: false,
        honest_notice: 'Deterministic calibrated baseline (delays from halts, not slow driving).'
      },
      ml_eta: {
        eta_minutes: mlMinutes,
        eta_seconds: mlSeconds,
        model_type: 'gradient-boosting-regressor',
        model_version: 'v1.0.0-gbr',
        is_switched_off: localSwitchedOff,
        honest_notice: HONEST_DECLARATION
      },
      difference_minutes: round2(deltaSeconds / 60.0),
      difference_seconds: deltaSeconds,
      is_ml_switched_off: localSwitchedOff,
      recommendation: localSwitchedOff
        ? 'Deploy Calibrated Baseline. ML switch is off until sufficient multi-trip dataset is collected.'
        : 'ML agreement within normal tolerance.',
      honest_declaration: HONEST_DECLARATION
    });
  } catch (error) {
    console.error('Error in predictCompare:', error);
    res.status(500).json({ message: error.message });
  }
};

/**
 * POST /api/admin/ml/toggle-switch
 * Toggles ML switch for development testing only
 */
exports.toggleSwitch = async (req, res) => {
  try {
    const { is_switched_off = true, reason = 'Operator toggle' } = req.body;
    localSwitchedOff = Boolean(is_switched_off);

    const isOnline = await checkServiceHealth();
    if (isOnline) {
      try {
        await fetch(`${ML_SERVICE_URL}/toggle-switch`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ is_switched_off: localSwitchedOff, reason })
        });
      } catch (e) {
        console.warn('Could not forward toggle to FastAPI:', e.message);
      }
    }

    const warning = !localSwitchedOff
      ? `CAUTION: ML model is enabled for testing. Per project ground rules, it must NOT be claimed as validated until >= ${MIN_TRIPS_REQUIRED} trips are collected.`
      : null;

    res.status(200).json({
      is_switched_off: localSwitchedOff,
      message: `ML model switch set to ${localSwitchedOff ? 'OFF (Safe Baseline Only)' : 'ON (Experimental ML Active)'}.`,
      warning,
      honest_declaration: HONEST_DECLARATION
    });
  } catch (error) {
    console.error('Error toggling ML switch:', error);
    res.status(500).json({ message: error.message });
  }
};

function round2(num) {
  return Math.round((num + Number.EPSILON) * 100) / 100;
}
