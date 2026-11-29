from pathlib import Path
import cfgrib
import numpy as np

BASE_DIR = Path(__file__).resolve().parent.parent
FOLDERS = [
    BASE_DIR / "data/raw/copernicus/2018 - 2019",
    BASE_DIR / "data/raw/copernicus/2020 - 2021",
    BASE_DIR / "data/raw/copernicus/2022 - 2023",
    BASE_DIR / "data/raw/copernicus/2024 - 2025",
]

for folder in FOLDERS:
    grib_file = folder / "data.grib"
    print(f"\n{'=' * 70}\nFILE: {grib_file}\nEXISTS: {grib_file.exists()}", flush=True)
    if not grib_file.exists():
        continue

    groups = []
    try:
        groups = cfgrib.open_datasets(
            str(grib_file),
            backend_kwargs={"indexpath": ""}
        )
        for number, ds in enumerate(groups, start=1):
            print(f"\nDATASET {number}")
            print("variables:", list(ds.data_vars))
            print("dimensions:", dict(ds.sizes))

            if "tp" in ds.data_vars:
                tp = ds["tp"]
                print("tp dims:", tp.dims)
                print("tp shape:", tp.shape)
                print("tp units:", tp.attrs.get("units"))
                print("tp GRIB_stepType:", tp.attrs.get("GRIB_stepType"))
                print("tp GRIB_stepUnits:", tp.attrs.get("GRIB_stepUnits"))
                print("step values:", ds.step.values)
                print("time sample:", ds.time.values[:3])
                if "valid_time" in ds.coords:
                    print("valid_time sample:", ds.valid_time.values[:2])
                print("latitude sample:", ds.latitude.values[:3])
                print("longitude sample:", ds.longitude.values[:3])
    except Exception as exc:
        print("GRIB OPEN ERROR:", type(exc).__name__, str(exc), flush=True)
    finally:
        for ds in groups:
            try:
                ds.close()
            except Exception:
                pass
