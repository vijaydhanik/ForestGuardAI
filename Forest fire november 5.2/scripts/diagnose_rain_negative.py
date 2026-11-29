from pathlib import Path
import cfgrib
import numpy as np
import pandas as pd

BASE = Path(__file__).resolve().parent.parent
FILE = BASE / "data/raw/copernicus/2018 - 2019/data.grib"
TARGET_DAY = pd.Timestamp("2019-07-26")

print("Expected GRIB path:", FILE)
# Run this script from the project scripts folder; resolve project root from cwd fallback.
if not FILE.exists():
    FILE = Path.cwd() / "data/raw/copernicus/2018 - 2019/data.grib"
print("Opening:", FILE)
groups = cfgrib.open_datasets(str(FILE), backend_kwargs={"indexpath": ""})
try:
    rain = next(ds for ds in groups if "tp" in ds.data_vars)
    tp_da = rain["tp"]
    valid = np.asarray(rain.valid_time.values)
    best = None
    for ti in range(valid.shape[0]):
        step_indices = [si for si in range(valid.shape[1]) if not pd.isna(valid[ti, si]) and pd.Timestamp(valid[ti, si]).normalize() == TARGET_DAY]
        if not step_indices:
            continue
        values = np.asarray(tp_da.isel(time=ti).transpose("step", "latitude", "longitude").values, dtype=np.float64)
        increments = values * 1000.0
        for si in step_indices:
            finite = np.isfinite(increments[si])
            if not finite.any():
                continue
            masked = np.where(finite, increments[si], np.inf)
            iy, ix = np.unravel_index(np.argmin(masked), masked.shape)
            minimum = float(masked[iy, ix])
            if best is None or minimum < best.get("minimum_mm", float("inf")):
                best = {
                    "minimum_mm": minimum,
                    "time_index": ti,  # <-- Backslash yahan se hata diya hai
                    "step_number": si + 1,
                    "valid_time": str(valid[ti, si]),
                    "latitude": float(rain.latitude.values[iy]),
                    "longitude": float(rain.longitude.values[ix]),
                    "previous_cumulative_mm": float(values[si - 1, iy, ix] * 1000.0) if si > 0 else 0.0,
                    "current_cumulative_mm": float(values[si, iy, ix] * 1000.0),
                    "cumulative_steps_at_cell_mm": (values[:, iy, ix] * 1000.0).round(4).tolist()
                }
    print("\nRAINFALL STEP METADATA:")

    print("\nRAINFALL STEP METADATA:")

    for key in [
            "GRIB_stepType",
            "GRIB_stepUnits",
            "GRIB_startStep",
            "GRIB_endStep",
            "GRIB_stepRange",
        ]:
        print(f"{key}: {tp_da.attrs.get(key, 'NOT AVAILABLE')}")
        print(f"{key}: {tp_da.attrs.get(key, 'NOT AVAILABLE')}")
        print("TP ATTRIBUTES:", dict(tp_da.attrs))
        print("STEP VALUES:", rain.step.values)
    if best is None:
        print("\nMOST NEGATIVE HOURLY RAINFALL FOR", TARGET_DAY.date())
        print("No forecast valid times found for target day")
    else:
        print("TIME:", rain.time.values[best["time_index"]])
        print("\nMOST NEGATIVE HOURLY RAINFALL FOR", TARGET_DAY.date())
        for key, value in best.items():
            print(f"{key}: {value}")
finally:
    for ds in groups:
        ds.close()
ti = best["time_index"]
si = best["step_number"] - 1

check = np.asarray(
    tp_da.isel(time=ti, step=si).values,
    dtype=np.float64
)

print("\nNEGATIVE CELL CHECK")
print("Total cells:", check.size)
print("Negative cells:", np.sum(check < 0))
print("Minimum:", np.nanmin(check))
print("Maximum:", np.nanmax(check))
print("Negative percentage:", 100 * np.sum(check < 0) / check.size)