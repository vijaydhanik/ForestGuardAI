# ForestGuard AI — Open-Meteo weather download (India, 2018–2025)

1. Install dependency:
   `python -m pip install requests`

2. First test with one month and a coarse grid:
   `python scripts/download_openmeteo.py --start-date 2018-01-01 --end-date 2018-01-31 --grid-step 2.0 --out data/raw/openmeteo/test_jan_2018.csv`

3. If the test CSV looks correct, download the 2018–2025 national baseline:
   `python scripts/download_openmeteo.py --start-date 2018-01-01 --end-date 2025-12-31 --grid-step 1.0 --batch-size 10 --out data/raw/openmeteo/india_era5_daily.csv`

Output fields: temperature_c, relative_humidity, wind_speed_kmh, rain_24h_mm,
location_id, date, latitude, longitude.

The default 1-degree grid is a manageable national sample, NOT every 0.25-degree
ERA5 grid cell. Use --grid-step 0.5 for a denser grid, with substantially more
requests and data. This downloads daily summaries: mean temperature, mean RH,
daily maximum 10m wind speed, and daily precipitation sum.

This script downloads weather only. It does not create fire_next_7d labels.
Those labels must be joined to real NASA FIRMS historical detections, and
negative labels must only be assigned where fire archive coverage is verified.
FIRMS thermal detections are not automatically confirmed forest fires.

Open-Meteo documentation:
https://open-meteo.com/en/docs/historical-weather-api
Terms:
https://open-meteo.com/en/terms
