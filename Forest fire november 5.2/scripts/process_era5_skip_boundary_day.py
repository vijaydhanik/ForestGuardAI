from pathlib import Path
import gc
import warnings

import cfgrib
import numpy as np
import pandas as pd

warnings.filterwarnings("ignore", category=RuntimeWarning)

BASE_DIR = Path(__file__).resolve().parent.parent

FOLDERS = [
    BASE_DIR / "data/raw/copernicus/2018 - 2019",
    BASE_DIR / "data/raw/copernicus/2020 - 2021",
    BASE_DIR / "data/raw/copernicus/2022 - 2023",
    BASE_DIR / "data/raw/copernicus/2024 - 2025",
]

OUTPUT = BASE_DIR / "data/processed/india_era5_daily_2018_2025.csv"
TEMP_OUTPUT = OUTPUT.with_name("india_era5_daily_2018_2025.partial.csv")

REQUIRED = {"t2m", "d2m", "u10", "v10"}
START = pd.Timestamp("2018-01-01")
END = pd.Timestamp("2025-12-31")


def rh_from_temperature(temp_c, dew_c):
    """Calculate relative humidity (%) from air and dewpoint temperatures."""
    a = 17.625
    b = 243.04
    numerator = a * dew_c / (b + dew_c)
    denominator = a * temp_c / (b + temp_c)
    return np.clip(100.0 * np.exp(numerator - denominator), 0.0, 100.0)


def get_grid(ds):
    if "latitude" not in ds.coords or "longitude" not in ds.coords:
        raise ValueError("Weather dataset is missing latitude/longitude coordinates.")

    lat = np.asarray(ds.latitude.values)
    lon = np.asarray(ds.longitude.values)
    lat_grid, lon_grid = np.meshgrid(lat, lon, indexing="ij")
    return lat, lon, lat_grid, lon_grid


def assert_same_grid(reference, candidate, label):
    """Check grid dimensions AND coordinate values, not just array shape."""
    if candidate.sizes.get("latitude") != reference.sizes.get("latitude"):
        raise ValueError(f"{label}: latitude grid size does not match weather grid.")
    if candidate.sizes.get("longitude") != reference.sizes.get("longitude"):
        raise ValueError(f"{label}: longitude grid size does not match weather grid.")

    if not np.allclose(
        np.asarray(candidate.latitude.values),
        np.asarray(reference.latitude.values),
        rtol=0,
        atol=1e-6,
        equal_nan=True,
    ):
        raise ValueError(f"{label}: latitude coordinates do not match weather grid.")

    if not np.allclose(
        np.asarray(candidate.longitude.values),
        np.asarray(reference.longitude.values),
        rtol=0,
        atol=1e-6,
        equal_nan=True,
    ):
        raise ValueError(f"{label}: longitude coordinates do not match weather grid.")


def main():
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)

    if OUTPUT.exists():
        raise FileExistsError(
            f"Final CSV already exists: {OUTPUT}. Rename or move it before running."
        )

    if TEMP_OUTPUT.exists():
        raise FileExistsError(
            f"Partial CSV already exists: {TEMP_OUTPUT}. "
            "It has been preserved. Rename/move it manually only after checking it."
        )

    total_days = 0
    all_dates = set()

    try:
        for folder in FOLDERS:
            grib_file = folder / "data.grib"

            if not grib_file.exists():
                raise FileNotFoundError(grib_file)

            print(f"\nOpening {folder.name}", flush=True)

            groups = cfgrib.open_datasets(
                str(grib_file),
                backend_kwargs={"indexpath": ""},
            )

            try:
                weather_groups = [
                    ds for ds in groups
                    if REQUIRED.issubset(set(ds.data_vars))
                ]
                rain_groups = [ds for ds in groups if "tp" in ds.data_vars]

                if len(weather_groups) != 1 or len(rain_groups) != 1:
                    raise ValueError(
                        "Could not uniquely identify weather and rainfall groups. "
                        f"Weather groups={len(weather_groups)}, "
                        f"rain groups={len(rain_groups)}."
                    )

                weather = weather_groups[0]
                rain = rain_groups[0]

                lat, lon, lat_grid, lon_grid = get_grid(weather)
                grid_shape = (len(lat), len(lon))
                assert_same_grid(weather, rain, "Rainfall")

                if "valid_time" not in rain.coords:
                    raise ValueError("Rainfall valid_time coordinate is missing.")
                if "time" not in rain.dims or "step" not in rain.dims:
                    raise ValueError(
                        "Rainfall tp must have both 'time' and 'step' dimensions."
                    )

                valid = np.asarray(rain.valid_time.values)
                if valid.ndim != 2:
                    raise ValueError(
                        f"Expected 2D rainfall valid_time, got shape {valid.shape}."
                    )
                if valid.shape != (rain.sizes["time"], rain.sizes["step"]):
                    raise ValueError(
                        "Rainfall valid_time shape does not match time/step dimensions."
                    )

                # This processing method is valid only for cumulative
                # precipitation forecasts with hourly steps +1h through +12h.
                step_type = rain["tp"].attrs.get("GRIB_stepType")
                if step_type is not None and str(step_type).lower() != "accum":
                    raise ValueError(
                        f"tp GRIB_stepType is {step_type!r}; expected 'accum'. "
                        "Do not calculate hourly differences from this product."
                    )

                units = rain["tp"].attrs.get("units")
                if units is not None and str(units).strip().lower() not in {"m", "meter", "metre", "meters", "metres"}:
                    raise ValueError(
                        f"tp units are {units!r}; this script expects metres before "
                        "converting precipitation to millimetres."
                    )

                steps = pd.to_timedelta(rain.step.values)
                expected_steps = pd.to_timedelta(np.arange(1, 13), unit="h")
                if len(steps) != 12 or not np.array_equal(steps, expected_steps):
                    raise ValueError(
                        "Rainfall steps must be exactly 1h through 12h. "
                        f"Found: {steps}."
                    )

                rain_map = {}
                for ti in range(valid.shape[0]):
                    for si in range(valid.shape[1]):
                        timestamp = pd.Timestamp(valid[ti, si])
                        if pd.isna(timestamp):
                            continue
                        date_key = timestamp.normalize()
                        rain_map.setdefault(date_key, {}).setdefault(ti, []).append(si)

                weather_times = pd.DatetimeIndex(
                    pd.to_datetime(weather.time.values)
                )
                if weather_times.hasnans:
                    raise ValueError("Weather time coordinate contains NaT.")
                if weather_times.has_duplicates:
                    raise ValueError("Weather time coordinate contains duplicate timestamps.")
                if not weather_times.is_monotonic_increasing:
                    raise ValueError("Weather time coordinate is not increasing.")

                weather_dates = weather_times.normalize()
                days = weather_dates.unique()

                print(
                    f"Weather dates: {len(days)} | Grid: {grid_shape}",
                    flush=True,
                )

                for day_value in days:
                    day = pd.Timestamp(day_value)

                    if day < START or day > END:
                        continue

                    # The first forecast initialization in the 2018-2019
                    # file has missing cumulative tp for steps 1-5. Its
                    # step 6 is a 6-hour accumulation, so the 00:00 UTC
                    # hourly amount on 2018-01-01 cannot be isolated.
                    # Omit this entire day rather than invent rainfall.
                    if day == pd.Timestamp("2018-01-01"):
                        print(
                            "Skipping 2018-01-01: rainfall is incomplete at "
                            "the dataset boundary; no zero/imputed values used.",
                            flush=True,
                        )
                        continue

                    if day in all_dates:
                        raise ValueError(
                            f"Duplicate date across GRIB files: {day.date()}"
                        )

                    time_indices = np.flatnonzero(weather_dates == day)
                    day_weather_times = weather_times[time_indices]
                    expected_hours = pd.date_range(day, periods=24, freq="h")

                    if len(time_indices) != 24 or not day_weather_times.equals(expected_hours):
                        raise ValueError(
                            f"{day.date()}: weather timestamps must be exactly "
                            "00:00 through 23:00 UTC with 24 unique records. "
                            f"Found {len(time_indices)} records; "
                            f"first={list(day_weather_times[:3])}, "
                            f"last={list(day_weather_times[-3:])}."
                        )

                    def hourly(variable):
                        hourly_data = []
                        for idx in time_indices:
                            data = (
                                weather[variable]
                                .isel(time=int(idx))
                                .transpose("latitude", "longitude")
                                .values.astype(np.float32)
                            )
                            if data.shape != grid_shape:
                                raise ValueError(
                                    f"{variable}: unexpected hourly grid shape {data.shape}."
                                )
                            if not np.isfinite(data).all():
                                raise ValueError(
                                    f"{day.date()}: {variable} contains missing/non-finite "
                                    "grid cells."
                                )
                            hourly_data.append(data)
                            del data
                        return np.stack(hourly_data, axis=0)

                    temp_k = hourly("t2m")
                    dew_k = hourly("d2m")
                    u = hourly("u10")
                    v = hourly("v10")

                    temp_c_hourly = temp_k - 273.15
                    dew_c_hourly = dew_k - 273.15

                    temperature = np.mean(temp_c_hourly, axis=0)
                    dewpoint = np.mean(dew_c_hourly, axis=0)

                    humidity_hourly = rh_from_temperature(
                        temp_c_hourly, dew_c_hourly
                    )
                    humidity = np.mean(humidity_hourly, axis=0)

                    wind_speed = np.mean(np.sqrt(u ** 2 + v ** 2), axis=0)
                    wind_u = np.mean(u, axis=0)
                    wind_v = np.mean(v, axis=0)

                    del temp_k, dew_k
                    del temp_c_hourly, dew_c_hourly, humidity_hourly, u, v

                    # tp is cumulative precipitation (metres) from each
                    # forecast initialization. Difference consecutive steps
                    # to obtain each one-hour amount, then convert to mm.
                    rainfall = np.zeros(grid_shape, dtype=np.float64)
                    rainfall_hours = set()
                    day_forecasts = rain_map.get(day, {})

                    if not day_forecasts:
                        raise ValueError(
                            f"{day.date()}: no rainfall forecast valid times found."
                        )

                    for ti, step_indices in day_forecasts.items():
                        tp_da = (
                            rain["tp"]
                            .isel(time=int(ti))
                            .transpose("step", "latitude", "longitude")
                            .load()
                        )
                        tp = np.asarray(tp_da.values, dtype=np.float64)

                        if tp.shape != (12, *grid_shape):
                            raise ValueError(
                                f"Rainfall array has unexpected shape {tp.shape}; "
                                f"expected {(12, *grid_shape)}."
                            )

                        if not np.isfinite(tp).all():
                            raise ValueError(
                                f"{day.date()}: cumulative rainfall forecast "
                                f"initialization {rain.time.values[ti]} has missing cells."
                            )

                        increments = np.diff(
                            np.concatenate(
                                [
                                    np.zeros((1, *grid_shape), dtype=np.float64),
                                    tp,
                                ],
                                axis=0,
                            ),
                            axis=0,
                        ) * 1000.0

                        for si in step_indices:
                            timestamp = pd.Timestamp(valid[ti, si])
                            if pd.isna(timestamp) or timestamp.normalize() != day:
                                continue

                            if timestamp in rainfall_hours:
                                raise ValueError(
                                    f"Duplicate rainfall hour: {timestamp}"
                                )

                            hour_rain = increments[si]

                            if not np.isfinite(hour_rain).all():
                                raise ValueError(
                                    f"{timestamp}: rainfall contains missing grid cells."
                                )

                            # Small negative differences can occur from
                            # numerical precision; materially negative values
                            # indicate invalid accumulation/step handling.
                            if np.min(hour_rain) < -0.1:
                                raise ValueError(
                                    f"{timestamp}: negative hourly rainfall "
                                    f"detected (minimum {np.min(hour_rain):.4f} mm)."
                                )

                            rainfall += np.maximum(hour_rain, 0.0)
                            rainfall_hours.add(timestamp)

                        del tp, increments, tp_da
                        gc.collect()

                    expected_rain_hours = set(expected_hours)
                    missing_hours = expected_rain_hours - rainfall_hours
                    extra_hours = rainfall_hours - expected_rain_hours

                    if missing_hours or extra_hours or len(rainfall_hours) != 24:
                        raise ValueError(
                            f"{day.date()}: rainfall must contain exactly 24 unique "
                            f"UTC hours. Missing={sorted(missing_hours)[:3]}, "
                            f"extra={sorted(extra_hours)[:3]}, "
                            f"found={len(rainfall_hours)}."
                        )

                    if not np.isfinite(rainfall).all():
                        raise ValueError(
                            f"{day.date()}: daily rainfall contains missing/non-finite cells."
                        )

                    rainfall = np.maximum(rainfall, 0.0)

                    frame = pd.DataFrame(
                        {
                            "date": np.repeat(day.strftime("%Y-%m-%d"), len(lat) * len(lon)),
                            "latitude": lat_grid.ravel(),
                            "longitude": lon_grid.ravel(),
                            "temperature_c": temperature.ravel(),
                            "dewpoint_c": dewpoint.ravel(),
                            "relative_humidity": humidity.ravel(),
                            "wind_u_ms": wind_u.ravel(),
                            "wind_v_ms": wind_v.ravel(),
                            "wind_speed_ms": wind_speed.ravel(),
                            "rain_24h_mm": rainfall.ravel(),
                        }
                    )

                    if not np.isfinite(
                        frame[
                            [
                                "temperature_c",
                                "dewpoint_c",
                                "relative_humidity",
                                "wind_u_ms",
                                "wind_v_ms",
                                "wind_speed_ms",
                                "rain_24h_mm",
                            ]
                        ].to_numpy()
                    ).all():
                        raise ValueError(
                            f"{day.date()}: output frame contains non-finite values."
                        )

                    frame.to_csv(
                        TEMP_OUTPUT,
                        mode="a",
                        header=(total_days == 0),
                        index=False,
                        float_format="%.4f",
                    )

                    total_days += 1
                    all_dates.add(day)

                    if total_days % 5 == 0:
                        print(
                            f"Processed {total_days} days | {day.date()}",
                            flush=True,
                        )

                    del frame, rainfall
                    del temperature, dewpoint, humidity
                    del wind_u, wind_v, wind_speed
                    gc.collect()

            finally:
                for ds in groups:
                    ds.close()
                gc.collect()

        # 2018-01-01 is intentionally omitted because its first
        # rainfall hour cannot be recovered from the available GRIB data.
        expected_days = len(pd.date_range(START, END, freq="D")) - 1
        if total_days != expected_days:
            raise ValueError(
                f"Expected {expected_days} daily dates, processed {total_days}."
            )

        TEMP_OUTPUT.replace(OUTPUT)

        print("\n" + "=" * 55)
        print("PROCESSING COMPLETED SUCCESSFULLY")
        print("Total dates:", total_days)
        print("Omitted date: 2018-01-01 (incomplete rainfall at GRIB boundary)")
        print("Output:", OUTPUT)
        print("CSV size (GB):", round(OUTPUT.stat().st_size / (1024 ** 3), 2))
        print("=" * 55)

    except Exception:
        print(
            "\nPROCESSING FAILED. "
            "Partial CSV retained for diagnosis. "
            "Do not rename it as the final dataset."
        )
        raise


if __name__ == "__main__":
    main()
