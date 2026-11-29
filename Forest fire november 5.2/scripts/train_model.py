import pandas as pd
import numpy as np
import os
from sklearn.model_selection import train_test_split
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import accuracy_score, classification_report
import joblib

def main():
    print("Step 1: Loading Weather Data (This may take a moment due to large file size)...")
    weather_df = pd.read_csv("data/processed/full_data.csv")
    
    print("Step 2: Loading Fire Data...")
    fire_df = pd.read_csv("data/raw/fire_data.csv")

    # Convert date columns to datetime format
    weather_df['date'] = pd.to_datetime(weather_df['date'])
    fire_df['acq_date'] = pd.to_datetime(fire_df['acq_date'])

    print("Step 3: Preparing coordinates for accurate merging...")
    # NASA data has high precision coordinates. Rounding them to match the weather grid.
    weather_df['lat_round'] = weather_df['latitude'].round(1)
    weather_df['lon_round'] = weather_df['longitude'].round(1)
    
    fire_df['lat_round'] = fire_df['latitude'].round(1)
    fire_df['lon_round'] = fire_df['longitude'].round(1)

    # Create a target column 'is_fire' (1 indicates fire)
    fire_df['is_fire'] = 1

    print("Step 4: Merging datasets based on Date, Latitude, and Longitude...")
    merged_df = pd.merge(
        weather_df, 
        fire_df[['acq_date', 'lat_round', 'lon_round', 'is_fire']], 
        left_on=['date', 'lat_round', 'lon_round'], 
        right_on=['acq_date', 'lat_round', 'lon_round'], 
        how='left'
    )

    # Fill missing fire values with 0 (No Fire)
    merged_df['is_fire'] = merged_df['is_fire'].fillna(0)

    print("Step 5: Preparing features and target variables...")
    features = ['temperature_c', 'dewpoint_c', 'wind_speed_ms', 'rain_24h_mm']
    X = merged_df[features]
    y = merged_df['is_fire']

    # Due to large dataset size, taking a sample for efficient training
    if len(X) > 1000000:
        print("Dataset is very large. Sampling 1,000,000 rows for training...")
        X = X.sample(n=1000000, random_state=42)
        y = y.loc[X.index]

    print(f"Total samples for training: {len(X)}")
    print(f"Total fire incidents in sample: {int(y.sum())}")

    print("Step 6: Splitting data into Train and Test sets (80/20)...")
    X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, random_state=42)

    print("Step 7: Training the Random Forest Model (Balanced Class Weights)...")
    # class_weight='balanced' helps the model focus on the minority class (Fire incidents)
    model = RandomForestClassifier(
        n_estimators=100, 
        random_state=42, 
        n_jobs=-1, 
        class_weight='balanced' 
    )
    model.fit(X_train, y_train)

    print("Step 8: Evaluating Model Performance...")
    predictions = model.predict(X_test)
    accuracy = accuracy_score(y_test, predictions)
    
    print("\n" + "="*40)
    print(f"MODEL ACCURACY: {accuracy * 100:.2f}%")
    print("="*40)
    print("\nDetailed Classification Report:\n")
    print(classification_report(y_test, predictions))
    print("Model training completed successfully.")
    joblib.dump(model, "data/processed/forest_fire_model.pkl")
    print("✅ Model saved as 'forest_fire_model.pkl' in data/processed/ folder.")

if __name__ == "__main__":
    main()