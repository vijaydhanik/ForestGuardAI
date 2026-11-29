"""NASA FIRMS near-real-time active-fire observations (not a fire-risk forecast)."""
import csv
import io
import os
from datetime import datetime, timezone

import requests
from django.core.cache import cache

FIRMS_BASE_URL = "https://firms.modaps.eosdis.nasa.gov/api/area/csv"
DEFAULT_SOURCE = "VIIRS_NOAA20_NRT"
ALLOWED_SOURCES = {
    "VIIRS_NOAA20_NRT", "VIIRS_NOAA21_NRT", "VIIRS_SNPP_NRT",
    "MODIS_NRT", "LANDSAT_NRT",
}


def _unavailable(message, source=None):
    return {
        "available": False,
        "detections": None,
        "count": None,
        "source": source or "NASA FIRMS",
        "last_refresh": None,
        "coverage": None,
        "message": message,
    }


def get_fires(bbox):
    """Return detections for west,south,east,north over the previous 24 hours."""
    token = os.getenv("NASA_FIRMS_MAP_KEY", "").strip()
    source = os.getenv("FIRMS_SOURCE", DEFAULT_SOURCE).strip()
    if not token:
        return _unavailable("NASA FIRMS is not configured. Set NASA_FIRMS_MAP_KEY in backend/.env.")
    if source not in ALLOWED_SOURCES:
        return _unavailable("Unsupported FIRMS_SOURCE. Choose a documented source in backend/.env.", source)

    cache_key = "firms:v2:" + source + ":" + ",".join(f"{float(v):.3f}" for v in bbox)
    cached = cache.get(cache_key)
    if cached is not None:
        cached = dict(cached)
        cached["cached"] = True
        return cached

    # Keep the key in the URL only for the server-to-server request. Never return/log the URL.
    url = f"{FIRMS_BASE_URL}/{token}/{source}/{','.join(str(v) for v in bbox)}/1"
    try:
        response = requests.get(url, timeout=(4, 15), headers={"User-Agent": "ForestGuardAI/1.0"})
        if response.status_code == 401:
            return _unavailable("NASA FIRMS rejected the MAP_KEY (HTTP 401). Check the key in backend/.env.", source)
        if response.status_code == 404:
            return _unavailable("NASA FIRMS source or area endpoint was not found (HTTP 404). Check FIRMS_SOURCE.", source)
        response.raise_for_status()

        reader = csv.DictReader(io.StringIO(response.text))
        required = {"latitude", "longitude"}
        if not reader.fieldnames or not required.issubset(set(reader.fieldnames)):
            return _unavailable("NASA FIRMS returned an unexpected CSV format.", source)

        detections = []
        for row in reader:
            try:
                lat, lon = float(row["latitude"]), float(row["longitude"])
            except (TypeError, ValueError):
                continue
            if not (-90 <= lat <= 90 and -180 <= lon <= 180):
                continue
            acq_date, acq_time = row.get("acq_date", ""), row.get("acq_time", "")
            confidence = row.get("confidence") or row.get("confidence_cat") or None
            detections.append({
                "id": f"{source}:{acq_date}:{acq_time}:{lat:.5f}:{lon:.5f}:{row.get('satellite','')}",
                "latitude": lat,
                "longitude": lon,
                "confidence": confidence,
                "acq_datetime": f"{acq_date} {acq_time} UTC".strip(),
                "satellite": row.get("satellite") or None,
                "instrument": row.get("instrument") or None,
                "frp_mw": _as_float(row.get("frp")),
                "daynight": row.get("daynight") or None,
                "source": source,
            })

        refreshed = datetime.now(timezone.utc).isoformat()
        result = {
            "available": True,
            "detections": detections,
            "count": len(detections),
            "source": source,
            "last_refresh": refreshed,
            "coverage": "Requested bounding box · previous 24 hours",
            "message": "No detections returned for this area and time window." if not detections else None,
            "cached": False,
        }
        # Provider-compliant conservative cache window; avoid repeatedly hitting FIRMS.
        cache.set(cache_key, result, 600)
        return result
    except requests.Timeout:
        return _unavailable("NASA FIRMS request timed out. Retry later.", source)
    except requests.RequestException as exc:
        # Do not include str(exc): it may contain the request URL and MAP_KEY.
        code = getattr(getattr(exc, "response", None), "status_code", None)
        detail = f"NASA FIRMS request failed (HTTP {code})." if code else "NASA FIRMS is temporarily unreachable."
        return _unavailable(detail, source)
    except (csv.Error, UnicodeError):
        return _unavailable("NASA FIRMS response could not be parsed.", source)


def _as_float(value):
    try:
        return float(value) if value not in (None, "") else None
    except (TypeError, ValueError):
        return None
