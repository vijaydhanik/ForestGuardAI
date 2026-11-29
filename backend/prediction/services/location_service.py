import json
import os
from pathlib import Path
from django.conf import settings

BASE_DIR = Path(settings.BASE_DIR)
# Yahan apni JSON files ka exact naam daal dena
STATES_FILE = BASE_DIR / 'locations_data' / 'states.json'   
DISTRICTS_FILE = BASE_DIR / 'locations_data' / 'districts.json' 

def load_json(filepath):
    if not os.path.exists(filepath):
        return []
    with open(filepath, 'r', encoding='utf-8') as f:
        return json.load(f)

STATES_DATA = load_json(STATES_FILE)
DISTRICTS_DATA = load_json(DISTRICTS_FILE)

def get_countries():
    return [{'id': 'IN', 'name': 'India'}]

def get_states(country_id):
    if country_id == 'IN':
        return [{'id': s.get('state_code'), 'name': s.get('state_name')} for s in STATES_DATA]
    return []

def get_districts(state_id):
    if not state_id:
        return []
    districts = []
    for d in DISTRICTS_DATA:
        # JSON me jo bhi state ka field ho (jaise state_id ya state_name)
        if str(d.get('state_id')) == str(state_id):
            districts.append({'id': d.get('district_code'), 'name': d.get('district_name')})
    return districts

def get_areas(district_id):
    if district_id:
        return [{'id': district_id, 'name': f"{district_id} Forest Area", 'latitude': 21.1458, 'longitude': 79.0882}]
    return []

# Purane code ko crash hone se bachane ke liye
def children(data, key, value):
    if not data or not value:
        return []
    return [item for item in data if str(item.get(key)) == str(value)]