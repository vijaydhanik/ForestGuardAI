# ForestGuard AI — India wildfire intelligence

React + Vite + Tailwind + Leaflet frontend, Django REST backend, Open-Meteo weather, NASA FIRMS active-fire observations, and a documented ML training pipeline.

## What is included in this upgrade

- **Real India basemap:** interactive OpenStreetMap street tiles and Esri satellite imagery toggle; Leaflet pan/zoom, selected forest-site marker, assessment-radius ring, and FIRMS point markers. Default map view is India-wide.
- **NASA FIRMS:** server-side MAP_KEY integration, source whitelist, CSV validation, safe error handling, 10-minute backend cache, fire metadata and map display. The dashboard polls the selected area's fire data every 10 minutes and supports manual refresh.
- **Live weather:** Open-Meteo current conditions plus previous-24-hour precipitation and hourly series, cached for 10 minutes; frontend refreshes every 10 minutes.
- **Advanced ML pipeline:** training code for a calibrated soft-voting ensemble (Random Forest + Extra Trees + HistGradientBoosting) with calibration and holdout metrics. No model artifact is fabricated: a validated labeled dataset is required. Until trained, the API remains in clearly labeled DEMO index mode.
- **Fire alert center:** NASA FIRMS observations are stored as deduplicated alerts with severity, source, coordinates, FRP, confidence and observed time. Alerts are refreshed from the frontend and listed in the dashboard.
- **Admin dashboard:** Django Admin at `/admin/`, FireAlert search/filter/action support, plus a staff-protected metrics endpoint. Create a Django superuser to access it.
- Existing India state/district/forest-area selector, risk guide, risk gauge, recommendations, environmental charts and prediction API are retained.

## Start on Windows / VS Code

### 1. Backend

```powershell
cd backend
py -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
Copy-Item .env.example .env
```

Edit `backend/.env` and set a private `NASA_FIRMS_MAP_KEY`. Never commit or share `.env`.

```powershell
python manage.py migrate
python manage.py createsuperuser
python manage.py runserver 127.0.0.1:8000
```

Open `http://127.0.0.1:8000/admin/` and sign in with the superuser. The frontend's administrator metrics panel uses the same backend session; sign in to Django Admin in the same browser first.

### 2. Frontend (new terminal)

```powershell
cd frontend
npm install
Copy-Item .env.example .env
npm run dev
```

Open the Vite URL shown in the terminal (normally `http://localhost:5173`). The frontend API base defaults to `http://127.0.0.1:8000/api`.

## ML training (optional, requires a real dataset)

See `machine_learning/README.md`. The CSV must contain the four weather features and binary `fire_next_7d` target. Include `location_id` for grouped holdout. Document dataset license, target construction, time horizon and geographic coverage. At least 100 labeled rows and both classes are required. The training script writes the model and evaluation metadata under `machine_learning/model/`.

Do not use randomly generated or synthetic labels to claim real-world accuracy. Before operational use, perform temporal and geographic holdout validation, calibration assessment, bias/coverage review and monitoring for data/model drift.

## API overview

- `GET /api/locations/countries/`, `/states/`, `/districts/`, `/areas/`
- `GET /api/weather/?latitude=...&longitude=...`
- `GET /api/fires/?bbox=west,south,east,north`
- `POST /api/predict/`
- `GET /api/model-info/`
- `GET /api/alerts/`
- `GET /api/admin/overview/` (Django staff only)
- `POST /api/admin/alerts/<id>/acknowledge/` (Django staff only)
- Django Admin: `/admin/`

## Production deployment checklist

1. Use PostgreSQL (preferably PostGIS for spatial queries) instead of the included SQLite development database.
2. Set a strong `SECRET_KEY`, `DEBUG=False`, exact `ALLOWED_HOSTS`, `CORS_ALLOWED_ORIGINS`, and `CSRF_TRUSTED_ORIGINS`; serve only over HTTPS.
3. Use Redis for shared caching and a background worker/scheduler for scheduled FIRMS ingestion and outbound email/SMS/push delivery. Current alert ingestion is request-driven; notifications are displayed in-app, not sent as SMS/email.
4. Put NASA credentials only in backend secrets. Rotate a key if it has ever been exposed.
5. Configure monitoring, backups, structured logs, API rate limits, dependency scanning and model artifact versioning.
6. Use official forest boundaries and a complete, licensed India administrative/protected-area GIS dataset before treating the curated location selector as exhaustive.
7. This is decision-support software, not an emergency warning service. FIRMS thermal anomalies are observations, not proof of a ground fire; ML risk is not confirmation of a fire. Follow official forest and disaster-management authorities.

## Verification status

Python syntax compilation passed during packaging. Django tests and migrations were not executed in this environment because Django dependencies are not installed here. Frontend production build was not run because `node_modules` is not present. No live NASA FIRMS request or live Open-Meteo request was made during packaging. Install dependencies and run the commands above to verify in your environment.
