import time
import requests
from datetime import datetime, timedelta
from django.core.cache import cache

URLS = [
    'https://api.open-meteo.com/v1/forecast',
    'https://api.open-meteo.com/v1/forecast',
]


def _fetch(params):
    last_error = None
    for attempt in range(3):
        for url in URLS:
            try:
                response = requests.get(url, params=params, timeout=10)
                if response.status_code == 429:
                    last_error = Exception('429 Too Many Requests')
                    continue
                response.raise_for_status()
                return response.json()
            except Exception as e:
                last_error = e
        time.sleep(1.5 * (attempt + 1))
    raise last_error


def get_weather(lat, lon):
    key = f'weather:{lat:.3f}:{lon:.3f}'
    cached = cache.get(key)
    if cached:
        return cached
    params = {
        'latitude': lat,
        'longitude': lon,
        'current': 'temperature_2m,relative_humidity_2m,wind_speed_10m',
        'hourly': 'temperature_2m,precipitation',
        'past_days': 1,
        'forecast_days': 2,
        'timezone': 'auto',
    }
    data = _fetch(params)
    current = data.get('current', {})
    hourly = data.get('hourly', {})
    times = hourly.get('time', [])
    rain = hourly.get('precipitation', [])
    now = datetime.fromisoformat(current['time'])
    cut = now - timedelta(hours=24)
    rain24 = sum(v or 0 for t, v in zip(times, rain) if cut <= datetime.fromisoformat(t) <= now)
    result = {
        'temperature_c': current.get('temperature_2m'),
        'relative_humidity': current.get('relative_humidity_2m'),
        'wind_speed_kmh': current.get('wind_speed_10m'),
        'rain_24h_mm': round(rain24, 1),
        'source': 'Open-Meteo',
        'observed_at': current.get('time'),
        'hourly': [
            {'time': t, 'temperature_2m': v, 'precipitation': p}
            for t, v, p in zip(times, hourly.get('temperature_2m', []), rain)
            if t >= current.get('time', '')
        ][:24],
    }
    cache.set(key, result, 600)
    return result