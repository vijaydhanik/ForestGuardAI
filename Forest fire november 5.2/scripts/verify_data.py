import pandas as pd
import numpy as np

def verify_data(filepath):
    df = pd.read_csv(filepath)
    print("Data summary:", df.describe())
    print("\nMissing values:\n", df.isna().sum())

    if 'rain' in df.columns:
        outliers = df[df['rain'] < 0]
        print(f"\nNegative rainfall entries found: {len(outliers)}")


verify_data("data/processed/full_data.csv")