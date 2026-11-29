from pathlib import Path
import numpy as np

from eccodes import (
    codes_grib_new_from_file,
    codes_get,
    codes_get_values,
    codes_release,
)


# Project directory
BASE = Path(__file__).resolve().parent.parent

# ERA5 GRIB file
FILE = BASE / "data/raw/copernicus/2018 - 2019/data.grib"


found = False

with FILE.open("rb") as f:

    while True:

        gid = codes_grib_new_from_file(f)

        if gid is None:
            break

        try:

            # Only select total precipitation
            if codes_get(gid, "shortName") != "tp":
                continue

            date = codes_get(gid, "dataDate")
            time = codes_get(gid, "dataTime")
            step = str(codes_get(gid, "stepRange"))

            # Select the same rainfall message
            if date == 20190726 and time == 600 and step == "9-10":

                found = True

                # Read rainfall values
                values = np.asarray(
                    codes_get_values(gid),
                    dtype=np.float64
                )

                print("\n========== RAW GRIB CHECK ==========")

                print("Date:", date)
                print("Time:", time)
                print("Step:", step)

                # Additional metadata
                print("Units:", codes_get(gid, "units"))
                print("Step Type:", codes_get(gid, "stepType"))
                print("Start Step:", codes_get(gid, "startStep"))
                print("End Step:", codes_get(gid, "endStep"))

                # Rainfall statistics
                print("Total cells:", values.size)
                print("Negative cells:", np.sum(values < 0))
                print("Minimum:", np.nanmin(values))
                print("Maximum:", np.nanmax(values))

                print("First 20 values:", values[:20])

                print("====================================")

                break

        finally:
            codes_release(gid)


if not found:
    print("Matching rainfall message not found.")

    # ==========================================
# COMPARE RAW GRIB vs CFGRIB RAINFALL
# ==========================================

import cfgrib
import numpy as np

FILE = Path(
    "data/raw/copernicus/2018 - 2019/data.grib"
)

TARGET_DATE = np.datetime64("2019-07-26T15:00:00")

groups = cfgrib.open_datasets(
    str(FILE),
    backend_kwargs={"indexpath": ""}
)

try:
    rain = next(ds for ds in groups if "tp" in ds.data_vars)

    valid = np.asarray(rain.valid_time.values)

    matches = np.argwhere(valid == TARGET_DATE)

    if len(matches) == 0:
        print("Target timestamp not found in CFGRIB.")
    else:
        ti, si = matches[0]

        cf_values = np.asarray(
            rain["tp"]
            .isel(time=int(ti), step=int(si))
            .values,
            dtype=np.float64
        )

        print("\n========== CFGRIB RAINFALL ==========")
        print("Valid time:", valid[ti, si])
        print("Time index:", ti)
        print("Step index:", si)
        print("Units:", rain["tp"].attrs.get("units"))
        print("Minimum:", np.nanmin(cf_values))
        print("Maximum:", np.nanmax(cf_values))
        print("Negative cells:", np.sum(cf_values < 0))
        print("First 20 values:", cf_values.ravel()[:20])

finally:
    for ds in groups:
        ds.close()