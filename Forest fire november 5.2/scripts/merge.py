import pandas as pd

print("Files load ho rahi hain, thoda time lagega...")
# Dono files ko read karo
df1 = pd.read_csv("data/processed/data_2024.csv")
df2 = pd.read_csv("data/processed/data_2025.csv")

print("Dono files mil rahi hain...")
# Dono ko jod do
final_df = pd.concat([df1, df2], ignore_index=True)

# Nayi final file save karein
final_df.to_csv("data/processed/full_data.csv", index=False)

print("✅ Ho gaya! Aapki final file 'full_data.csv' ready hai.")