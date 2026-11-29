import argparse
import csv
import random
import time
from pathlib import Path

import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

API = "https://archive-api.open-meteo.com/v1/archive"

DAILY_FIELDS = (
    "temperature_2m_mean,"
    "relative_humidity_2m_mean,"
    "wind_speed_10m_max,"
    "precipitation_sum"
)

CSV_FIELDS = [
    "date",
    "latitude",
    "longitude",
    "location_id",
    "temperature_c",
    "relative_humidity",
    "wind_speed_kmh",
    "rain_24h_mm",
]


def grid(step):
    points = []
    lat = 6.5
    while lat <= 37.5:
        lon = 68.5
        while lon <= 97.5:
            points.append((round(lat, 3), round(lon, 3)))
            lon += step
        lat += step
    return points


def chunks(sequence, size):
    for i in range(0, len(sequence), size):
        yield sequence[i:i + size]


def make_session():
    session = requests.Session()
    retry = Retry(
        total=5,
        connect=5,
        read=5,
        status=5,
        backoff_factor=2,
        status_forcelist=(429, 500, 502, 503, 504),
        allowed_methods=frozenset(["GET"]),
        respect_retry_after_header=True,
    )
    adapter = HTTPAdapter(max_retries=retry, pool_connections=4, pool_maxsize=4)
    session.mount("https://", adapter)
    session.headers.update({"User-Agent": "ForestGuardAI-weather-data-downloader/1.0"})
    return session


def load_seen(path):
    seen = set()
    if path.exists() and path.stat().st_size > 0:
        with path.open(newline="", encoding="utf-8") as file:
            for row in csv.DictReader(file):
                seen.add((row["date"], row["location_id"]))
    return seen


def main():
    parser = argparse.ArgumentParser(
        description="Download daily Open-Meteo ERA5 weather data for an India grid."
    )
    parser.add_argument("--start-date", default="2018-01-01")
    parser.add_argument("--end-date", default="2025-12-31")
    parser.add_argument("--grid-step", type=float, default=1.0)
    parser.add_argument("--batch-size", type=int, default=1)
    parser.add_argument("--pause", type=float, default=3.0)
    parser.add_argument("--out", default="data/raw/openmeteo/india_era5_daily.csv")
    parser.add_argument("--retries", type=int, default=5)
    parser.add_argument("--timeout", type=int, default=300)
    args = parser.parse_args()

    if args.grid_step <= 0 or args.batch_size < 1:
        raise SystemExit("Invalid grid-step or batch-size.")
    if args.retries < 1 or args.timeout < 1 or args.pause < 0:
        raise SystemExit("Retries/timeout must be positive and pause cannot be negative.")

    points = grid(args.grid_step)
    output = Path(args.out)
    output.parent.mkdir(parents=True, exist_ok=True)

    seen = load_seen(output)
    if seen:
        print(f"Resume: {len(seen):,} date-location rows already present.")

    session = make_session()
    total_batches = (len(points) + args.batch_size - 1) // args.batch_size

    try:
        with output.open("a" if output.exists() and output.stat().st_size else "w",
                         newline="", encoding="utf-8") as file:
            writer = csv.DictWriter(file, fieldnames=CSV_FIELDS)
            if file.tell() == 0:
                writer.writeheader()
                file.flush()

            for batch_number, batch in enumerate(chunks(points, args.batch_size), 1):
                # Use separate coordinates in each batch. Batch size 1 is the
                # safest setting for networks that reset larger API requests.
                params = {
                    "latitude": ",".join(str(point[0]) for point in batch),
                    "longitude": ",".join(str(point[1]) for point in batch),
                    "start_date": args.start_date,
                    "end_date": args.end_date,
                    "daily": DAILY_FIELDS,
                    "timezone": "GMT",
                    "wind_speed_unit": "kmh",
                    "precipitation_unit": "mm",
                    "temperature_unit": "celsius",
                    "models": "era5",
                }

                payload = None
                last_error = None
                for attempt in range(1, args.retries + 1):
                    try:
                        response = session.get(
                            API, params=params, timeout=(30, args.timeout)
                        )
                        response.raise_for_status()
                        payload = response.json()
                        break
                    except (requests.RequestException, ValueError) as error:
                        last_error = error
                        if attempt == args.retries:
                            break
                        delay = min(60, (2 ** (attempt - 1)) * 3) + random.uniform(0, 1)
                        print(
                            f"Batch {batch_number}/{total_batches}: "
                            f"attempt {attempt}/{args.retries} failed: {error}"
                        )
                        print(f"Retrying in {delay:.1f} seconds...")
                        time.sleep(delay)

                if payload is None:
                    print(f"Batch {batch_number} failed after retries: {last_error}")
                    print("Run the same command again later; saved rows will be skipped.")
                    raise SystemExit(1)

                locations = payload if isinstance(payload, list) else [payload]
                if len(locations) != len(batch):
                    raise RuntimeError(
                        f"API returned {len(locations)} location result(s) "
                        f"for {len(batch)} requested location(s)."
                    )

                new_rows = []
                for location, requested in zip(locations, batch):
                    daily = location.get("daily") or {}
                    latitude = float(location.get("latitude", requested[0]))
                    longitude = float(location.get("longitude", requested[1]))
                    location_id = f"{latitude:.3f}_{longitude:.3f}"

                    arrays = {
                        "temperature_c": daily.get("temperature_2m_mean", []),
                        "relative_humidity": daily.get("relative_humidity_2m_mean", []),
                        "wind_speed_kmh": daily.get("wind_speed_10m_max", []),
                        "rain_24h_mm": daily.get("precipitation_sum", []),
                    }

                    for index, day in enumerate(daily.get("time", [])):
                        key = (day, location_id)
                        if key in seen:
                            continue
                        row = {
                            "date": day,
                            "latitude": latitude,
                            "longitude": longitude,
                            "location_id": location_id,
                        }
                        for column, values in arrays.items():
                            row[column] = values[index] if index < len(values) else ""
                        new_rows.append(row)
                        seen.add(key)

                writer.writerows(new_rows)
                file.flush()
                print(
                    f"Batch {batch_number}/{total_batches}: "
                    f"saved {len(new_rows):,} new rows "
                    f"({len(seen):,} total date-location rows)"
                )

                if args.pause:
                    time.sleep(0.2)

    finally:
        session.close()

    print(f"Finished: {output.resolve()} | {len(seen):,} rows")


if __name__ == "__main__":
    main()
