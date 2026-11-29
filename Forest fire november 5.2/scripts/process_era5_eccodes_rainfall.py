from pathlib import Path
import gc
import warnings

import cfgrib
import numpy as np
import pandas as pd
from eccodes import codes_grib_new_from_file, codes_get, codes_get_array, codes_release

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


def load_rainfall_with_eccodes(grib_file, expected_shape, expected_lat, expected_lon):
    """Read hourly interval-accumulation tp messages directly from GRIB.

    cfgrib's merged tp array was shown by the user's raw-GRIB comparison to
    contain large negative values that are absent from the corresponding raw
    GRIB message. This reader decodes each tp message independently with
    ecCodes and keys it by the GRIB validity timestamp.
    """
    rainfall_by_time = {}
    message_count = 0
    ni_expected = int(expected_shape[1])
    nj_expected = int(expected_shape[0])

    with grib_file.open("rb") as handle:
        while True:
            gid = codes_grib_new_from_file(handle)
            if gid is None:
                break
            try:
                try:
                    short_name = codes_get(gid, "shortName")
                except Exception:
                    continue
                if short_name != "tp":
                    continue

                message_count += 1
                step_type = str(codes_get(gid, "stepType")).lower()
                if step_type != "accum":
                    raise ValueError(
                        f"Rainfall GRIB message {message_count}: stepType={step_type!r}, expected 'accum'."
                    )

                start_step = int(codes_get(gid, "startStep"))
                end_step = int(codes_get(gid, "endStep"))
                if end_step - start_step != 1:
                    raise ValueError(
                        f"Rainfall GRIB message {message_count}: stepRange is "
                        f"{start_step}-{end_step}, not a one-hour interval."
                    )

                ni = int(codes_get(gid, "Ni"))
                nj = int(codes_get(gid, "Nj"))
                if (nj, ni) != expected_shape:
                    raise ValueError(
                        f"Rainfall GRIB grid {(nj, ni)} does not match weather grid {expected_shape}."
                    )

                # The inspected ERA5 messages use a regular lat/lon grid,
                # i increasing eastward and j scanning north-to-south.
                i_negative = int(codes_get(gid, "iScansNegatively"))
                j_positive = int(codes_get(gid, "jScansPositively"))
                j_consecutive = int(codes_get(gid, "jPointsAreConsecutive"))
                if i_negative != 0 or j_positive != 0 or j_consecutive != 0:
                    raise ValueError(
                        "Unexpected GRIB scan order; refusing to reshape rainfall "
                        f"silently (iScansNegatively={i_negative}, "
                        f"jScansPositively={j_positive}, "
                        f"jPointsAreConsecutive={j_consecutive})."
                    )

                first_lat = float(codes_get(gid, "latitudeOfFirstGridPointInDegrees"))
                last_lat = float(codes_get(gid, "latitudeOfLastGridPointInDegrees"))
                first_lon = float(codes_get(gid, "longitudeOfFirstGridPointInDegrees"))
                last_lon = float(codes_get(gid, "longitudeOfLastGridPointInDegrees"))
                if not (
                    np.isclose(first_lat, expected_lat[0], atol=1e-5)
                    and np.isclose(last_lat, expected_lat[-1], atol=1e-5)
                    and np.isclose(first_lon, expected_lon[0], atol=1e-5)
                    and np.isclose(last_lon, expected_lon[-1], atol=1e-5)
                ):
                    raise ValueError(
                        "Raw GRIB rainfall coordinate extent does not match weather grid: "
                        f"GRIB lat {first_lat}->{last_lat}, lon {first_lon}->{last_lon}; "
                        f"weather lat {expected_lat[0]}->{expected_lat[-1]}, "
                        f"lon {expected_lon[0]}->{expected_lon[-1]}."
                    )

                raw = np.asarray(codes_get_array(gid, "values"), dtype=np.float64)
                if raw.size != nj * ni:
                    raise ValueError(
                        f"Rainfall GRIB message has {raw.size} values; expected {nj * ni}."
                    )
                raw = raw.reshape(nj, ni)
                try:
                    missing_value = float(codes_get(gid, "missingValue"))
                    raw[np.isclose(raw, missing_value, rtol=0, atol=0)] = np.nan
                except Exception:
                    pass
                raw[~np.isfinite(raw)] = np.nan
                # GRIB total precipitation is in metres; output is millimetres.
                hourly_mm = (raw * 1000.0).astype(np.float32)

                validity_date = int(codes_get(gid, "validityDate"))
                validity_time = int(codes_get(gid, "validityTime"))
                timestamp = pd.to_datetime(
                    f"{validity_date:08d}{validity_time:04d}",
                    format="%Y%m%d%H%M",
                    utc=True,
                ).tz_localize(None)

                if timestamp in rainfall_by_time:
                    raise ValueError(
                        f"Duplicate hourly rainfall GRIB message for {timestamp}."
                    )

                if not np.isfinite(hourly_mm).all():
                    raise ValueError(
                        f"{timestamp}: raw GRIB rainfall contains missing grid cells."
                    )
                if np.min(hourly_mm) < -0.001:
                    raise ValueError(
                        f"{timestamp}: raw GRIB rainfall is negative "
                        f"(minimum {np.min(hourly_mm):.6f} mm)."
                    )

                rainfall_by_time[pd.Timestamp(timestamp)] = hourly_mm
            finally:
                codes_release(gid)

    if message_count == 0:
        raise ValueError(f"No tp rainfall messages found in {grib_file}.")

    print(
        f"ecCodes rainfall: {message_count} messages | "
        f"{len(rainfall_by_time)} unique hourly timestamps",
        flush=True,
    )
    return rainfall_by_time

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

                # Read tp from raw GRIB messages with ecCodes. Do not use the
                # merged cfgrib tp array: the raw-message comparison showed
                # that cfgrib's merged values are corrupted for some times.
                rainfall_by_time = load_rainfall_with_eccodes(
                    grib_file, grid_shape, lat, lon
                )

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

                    # The first date is incomplete at the raw rainfall data
                    # boundary; omit it rather than invent missing hours.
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

                    # Each raw GRIB tp message is a one-hour accumulation
                    # (stepRange start-end, with end-start == 1). Values were
                    # decoded directly by ecCodes and converted from metres
                    # to millimetres; do not difference forecast steps.
                    rainfall = np.zeros(grid_shape, dtype=np.float64)
                    expected_rain_hours = set(expected_hours)
                    missing_rain_hours = expected_rain_hours - set(rainfall_by_time)
                    if missing_rain_hours:
                        raise ValueError(
                            f"{day.date()}: raw GRIB has missing hourly rainfall "
                            f"timestamps: {sorted(missing_rain_hours)[:5]}"
                        )

                    for timestamp in expected_hours:
                        hour_rain = rainfall_by_time[pd.Timestamp(timestamp)]
                        if hour_rain.shape != grid_shape:
                            raise ValueError(
                                f"{timestamp}: raw rainfall grid shape {hour_rain.shape} "
                                f"does not match weather grid {grid_shape}."
                            )
                        if not np.isfinite(hour_rain).all():
                            raise ValueError(
                                f"{timestamp}: raw rainfall contains missing/non-finite cells."
                            )
                        if np.min(hour_rain) < -0.001:
                            raise ValueError(
                                f"{timestamp}: negative hourly rainfall detected "
                                f"(minimum {np.min(hour_rain):.6f} mm)."
                            )
                        rainfall += hour_rain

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

        # 2018-01-01 is intentionally omitted because raw rainfall coverage
        # is incomplete at the beginning of the downloaded dataset.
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
