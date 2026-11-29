import cfgrib
import numpy as np

file = "data/raw/copernicus/2018 - 2019/data.grib"

datasets = cfgrib.open_datasets(
    file,
    backend_kwargs={"indexpath": ""}
)

rain = next(ds for ds in datasets if "tp" in ds.data_vars)
tp = rain["tp"]

for i in range(min(10, tp.sizes["time"])):
    values = tp.isel(time=i).values
    missing = np.isnan(values).sum()

    print("\nInitialization:", rain.time.values[i])
    print("Missing per step:", np.isnan(values).sum(axis=(1, 2)).tolist())