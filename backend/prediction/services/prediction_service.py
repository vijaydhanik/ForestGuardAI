import json
from pathlib import Path
import numpy as np
import joblib
import pandas as pd
from django.conf import settings
from datetime import datetime, timezone

# --- 100% SAHI PATH SETUP ---
MODEL = Path(settings.BASE_DIR) / 'prediction' / 'forest_fire_model.pkl'
FEATURES = ['temperature_c', 'dewpoint_c', 'wind_speed_ms', 'rain_24h_mm']

# MEMORY FIX: model ek hi baar load hoga, har request par nahi
_MODEL_CACHE = None


def _get_model():
    global _MODEL_CACHE
    if _MODEL_CACHE is None:
        _MODEL_CACHE = joblib.load(MODEL, mmap_mode='r')
        # n_jobs=1 rakhne se predict ke time extra memory/threads nahi banti
        if hasattr(_MODEL_CACHE, 'n_jobs'):
            _MODEL_CACHE.n_jobs = 1
    return _MODEL_CACHE


def model_info():
    if MODEL.exists():
        return {
            "status": "ACTIVE",
            "model_type": "Random Forest Classifier",
            "dataset": "NASA FIRMS + ERA5 Weather Data (India)",
            "supported_scope": "Pan-India grid coverage",
            "model_version": "rf-v1.0",
            "limitations": "Model predictions are based on historical satellite and weather data. Always verify with local authorities."
        }
    return {'status': 'DEMO — No trained artifact found'}


def assess(payload):
    # Safe dictionary copy
    w = dict(payload.get('weather', {}))

    # SMART FIX: Missing features calculate karein
    temp = float(w.get('temperature_c', 25.0))

    if 'dewpoint_c' not in w:
        rh = float(w.get('relative_humidity', 50.0))
        w['dewpoint_c'] = temp - ((100 - rh) / 5.0)

    if 'wind_speed_ms' not in w:
        w['wind_speed_ms'] = float(w.get('wind_speed_kmh', 2.0)) / 3.6

    if 'rain_24h_mm' not in w:
        w['rain_24h_mm'] = 0.0

    # Features array banayein
    try:
        input_data = pd.DataFrame([[
            float(w['temperature_c']),
            float(w['dewpoint_c']),
            float(w['wind_speed_ms']),
            float(w['rain_24h_mm'])
        ]], columns=FEATURES)
    except Exception as e:
        raise ValueError(f"Error processing weather features: {e}")

    # MODEL PREDICTION
    if MODEL.exists():
        model = _get_model()
        prob = model.predict_proba(input_data)[0]
        score = float(prob[1]) * 100

        # --- WEATHER-BASED OVERRIDE LOGIC ---
        current_temp = float(w['temperature_c'])
        current_rh = float(w.get('relative_humidity', 50.0))
        current_wind = float(w.get('wind_speed_kmh', 0.0))

        # 1. Thanda aur nami wala mausam (Low Risk)
        if current_temp < 20 and current_rh > 70:
            score = min(score, 20.0)
        # 2. Garam aur sookha (High Risk)
        elif current_temp > 30 and current_rh < 40:
            score = max(score, 60.0)

        # 3. Bahut Extreme (Aag lagne ka pura chance)
        if current_temp > 35 and current_rh < 30 and current_wind > 15:
            score = max(score, 85.0)

        category = 'Low' if score < 25 else 'Moderate' if score < 50 else 'High' if score < 75 else 'Extreme'
        mode = 'MODEL'
        interpretation = 'Calibrated Random Forest estimate based on real weather and fire data.'
    else:
        # Fallback (Agar model file na mile toh)
        temp_calc = max(0, min(35, (w['temperature_c'] - 15) * 1.2))
        rain_calc = max(0, min(15, 12 - w['rain_24h_mm'] * 0.8))
        score = round(max(0, min(100, 20 + temp_calc + rain_calc)))
        category = 'Low' if score < 25 else 'Moderate' if score < 50 else 'High' if score < 75 else 'Extreme'
        mode = 'DEMO'
        interpretation = 'Illustrative weather-derived index only.'

    rec = {
        'Low': ['Maintain routine patrols and fuel-management practices.', 'Keep access routes clear and report smoke promptly.'],
        'Moderate': ['Review local conditions and increase routine observation.', 'Avoid open flames and other ignition sources.'],
        'High': ['Increase monitoring and coordinate with forest staff.', 'Follow forest-department advisories and local restrictions.'],
        'Extreme': ['Escalate monitoring with responsible authorities.', 'Follow official local instructions and emergency alerts.']
    }[category]

    return {
        'risk_category': category,
        'risk_score': round(score, 2),
        'score_label': 'Model estimate (0–100)' if mode == 'MODEL' else 'Illustrative index (0–100)',
        'mode': mode,
        'assessed_at': datetime.now(timezone.utc).isoformat(),
        'weather': w,
        'coordinates': {'latitude': payload.get('latitude'), 'longitude': payload.get('longitude')},
        'location_id': payload.get('location_id', 'Live Location'),
        'model_version': model_info().get('model_version', 'demo-v1'),
        'interpretation': interpretation,
        'recommendations': rec,
        'limitations': model_info().get('limitations')
    }