from pathlib import Path
import gc
import warnings
import os
import pandas as pd
import cfgrib
import numpy as np
import xarray as xr

warnings.filterwarnings("ignore")

BASE_DIR = Path(__file__).resolve().parent.parent
FOLDER = BASE_DIR / "data/raw/copernicus/2024 - 2025"

# SAME FILE - Yeh usi purani file mein data add karega
OUTPUT = BASE_DIR / "data/processed/data_2025.csv"
REQUIRED = {"t2m", "d2m", "u10", "v10"}

# DATA YAHAN SE SHURU HOGA (27 July ke baad se)
START = pd.Timestamp("2025-07-28") 
END = pd.Timestamp("2025-12-31")

def get_grid(ds):
    lat = np.asarray(ds.latitude.values)
    lon = np.asarray(ds.longitude.values)
    lat_grid, lon_grid = np.meshgrid(lat, lon, indexing="ij")
    return lat, lon, lat_grid, lon_grid

def main():
    # Yahan check hata diya hai taaki purani file delete na ho
    grib_file = FOLDER / "data.grib"
    print(f"\nResuming from 2025-07-28...")
    
    try:
        xr.set_options(use_new_combine_kwarg_defaults=True)
        groups = cfgrib.open_datasets(str(grib_file), backend_kwargs={"indexpath": ""})
        
        weather = [ds for ds in groups if REQUIRED.issubset(set(ds.data_vars))][0]
        rain = [ds for ds in groups if "tp" in ds.data_vars][0]

        lat, lon, lat_grid, lon_grid = get_grid(weather)
        grid_shape = (len(lat), len(lon))
        
        weather_times = pd.DatetimeIndex(pd.to_datetime(weather.time.values))
        weather_dates = weather_times.normalize()
        
        unique_days = [d for d in weather_dates.unique() if START <= d <= END]
        print(f"Total remaining days to process: {len(unique_days)}")

        total_days = 0
        for day in unique_days:
            try:
                time_indices = np.flatnonzero(weather_dates == day)
                if len(time_indices) != 24:
                    continue
                    
                def hourly(var):
                    return np.stack([weather[var].isel(time=int(idx)).transpose("latitude", "longitude").values for idx in time_indices], axis=0)

                temp = np.mean(hourly("t2m") - 273.15, axis=0)
                dew = np.mean(hourly("d2m") - 273.15, axis=0)
                u = np.mean(hourly("u10"), axis=0)
                v = np.mean(hourly("v10"), axis=0)
                wind = np.sqrt(u**2 + v**2)
                
                rain_sum = np.zeros(grid_shape)
                for ti in range(rain.time.size):
                    for si in range(rain.step.size):
                        v_time = pd.Timestamp(rain.valid_time.values[ti, si])
                        if v_time.normalize() == day:
                            rain_sum += np.maximum(rain["tp"].isel(time=ti, step=si).values * 1000.0, 0.0)

                frame = pd.DataFrame({
                    "date": np.repeat(day.strftime("%Y-%m-%d"), len(lat) * len(lon)),
                    "latitude": lat_grid.ravel(),
                    "longitude": lon_grid.ravel(),
                    "temperature_c": temp.ravel(),
                    "dewpoint_c": dew.ravel(),
                    "wind_speed_ms": wind.ravel(),
                    "rain_24h_mm": rain_sum.ravel()
                })
                
                # mode="a" ka matlab hai purani file ke aage add karna
                frame.to_csv(OUTPUT, mode="a", header=False, index=False, float_format="%.4f")
                
                total_days += 1
                if total_days % 10 == 0:
                    print(f"Processed {total_days} days | Last: {day.date()}")
                    
                del frame, temp, dew, u, v, wind, rain_sum
                gc.collect()
                
            except Exception as e:
                print(f"Skipping {day.date()}: {e}")

    except Exception as e:
        print(f"Error: {e}")
    finally:
        if 'groups' in locals():
            for ds in groups: ds.close()

    print(f"\n✅ DONE! Processed remaining {total_days} days.")

if __name__ == "__main__":
    main()