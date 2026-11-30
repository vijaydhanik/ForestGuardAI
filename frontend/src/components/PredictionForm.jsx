import { useState } from 'react';
import { Sparkles, LoaderCircle, SlidersHorizontal, MapPin } from 'lucide-react';
import LocationSelector from './LocationSelector';
import { getWeather, predict } from '../services/api';

const fields = [
  ['temperature_c', 'Temperature (°C)', -60, 60, '25'],
  ['relative_humidity', 'Relative humidity (%)', 0, 100, '45'],
  ['wind_speed_kmh', 'Wind speed (km/h)', 0, 300, '12'],
  ['rain_24h_mm', 'Rainfall in last 24h (mm)', 0, 1000, '0'],
];

export default function PredictionForm({
  location,
  onLocation,
  weather,
  onPredict,
  onLocationPredict,
  loading,
  formState,
  onFormState,
}) {
  const { manual, values } = formState;
  const setManual = (m) => onFormState((prev) => ({ ...prev, manual: m }));
  const setValues = (fn) => onFormState((prev) => ({ ...prev, values: fn(prev.values) }));

  const [error, setError] = useState('');
  const [locLoading, setLocLoading] = useState(false);

  function submit() {
    setError('');
    if (!location) {
      setError('Select an Indian forest location first.');
      return;
    }
    if (manual) {
      const parsed = {};
      for (const [key, label, min, max] of fields) {
        const value = Number(values[key]);
        if (!Number.isFinite(value) || value < min || value > max) {
          setError(`${label} must be between ${min} and ${max}.`);
          return;
        }
        parsed[key] = value;
      }
      onPredict(parsed);
    } else {
      if (!weather) {
        setError('Weather data is not available. Please wait or use manual scenario.');
        return;
      }
      const parsed = {
        temperature_c: Number(weather.temperature_c),
        relative_humidity: Number(weather.relative_humidity),
        wind_speed_kmh: Number(weather.wind_speed_kmh),
        rain_24h_mm: Number(weather.rain_24h_mm || 0),
      };
      if (!Number.isFinite(parsed.temperature_c) || !Number.isFinite(parsed.relative_humidity)) {
        setError('Invalid weather data. Please use manual scenario.');
        return;
      }
      onPredict(parsed);
    }
  }

  const handleGetLocation = async () => {
    setLocLoading(true);
    setError('');

    let lat = 29.39;
    let lon = 79.12;
    let locName = 'Jim Corbett National Park';
    let state = 'Uttarakhand';
    let district = 'Nainital';

    const processLocation = async (gpsLat, gpsLon, name) => {
      try {
        const w = await getWeather(gpsLat, gpsLon);
        const data = await predict({
          location_id: 'Detected Location',
          latitude: Number(gpsLat),
          longitude: Number(gpsLon),
          weather: {
            temperature_c: Number(w.temperature_c),
            relative_humidity: Number(w.relative_humidity),
            wind_speed_kmh: Number(w.wind_speed_kmh),
            rain_24h_mm: Number(w.rain_24h_mm || 0),
          },
        });

        const newLoc = {
          name,
          state: data.detected_state || state,
          district: data.detected_district || district,
          country: 'India',
          latitude: gpsLat,
          longitude: gpsLon,
        };

        if (onLocationPredict) {
          onLocationPredict(data);
          onLocation(newLoc);
          // FIX: dropdown ki selection reset karo taaki Detect wali location clean dikhe
          onFormState((prev) => ({
            ...prev,
            selection: { state: '', district: '', area: '' },
          }));
        }
      } catch (err) {
        console.error('Detect location predict error:', err?.response?.data || err);
        const msg = err?.response?.data?.detail || err?.response?.data?.message || err?.message;
        setError(msg ? `Prediction failed: ${msg}` : 'Prediction failed. Please try again.');
      } finally {
        setLocLoading(false);
      }
    };

    try {
      try {
        const locResponse = await fetch('https://ipapi.co/json/');
        const locData = await locResponse.json();
        if (locData.country_code === 'IN') {
          lat = locData.latitude;
          lon = locData.longitude;
          locName = locData.city ? `${locData.city}` : 'India';
          state = locData.region;
          district = locData.city;
        }
      } catch (ipErr) {
        // IP lookup fail ho to default location use hogi
      }

      if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
          (position) => processLocation(position.coords.latitude, position.coords.longitude, 'My Current Location'),
          () => processLocation(lat, lon, locName),
          { enableHighAccuracy: true, timeout: 5000, maximumAge: 0 }
        );
      } else {
        await processLocation(lat, lon, locName);
      }
    } catch (err) {
      setError('Could not detect location.');
      setLocLoading(false);
    }
  };

  return (
    <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
      <div className="flex justify-between items-center">
        <div>
          <h3 className="font-bold text-lg">Risk assessment</h3>
          <p className="text-xs text-slate-500 mt-1">Select an area, then assess its conditions.</p>
        </div>
        <span className="text-[10px] bg-amber-50 text-amber-800 px-2 py-1 rounded-full border border-amber-100">
          Decision support
        </span>
      </div>

      <LocationSelector
        selected={location}
        onSelect={onLocation}
        selection={formState.selection}
        onSelection={(sel) => onFormState((prev) => ({ ...prev, selection: sel }))}
      />

      <button
        onClick={handleGetLocation}
        disabled={locLoading}
        className="w-full flex items-center justify-center gap-2 border-2 border-green-600 text-green-700 hover:bg-green-50 rounded-xl py-2.5 text-sm font-semibold transition-colors"
      >
        {locLoading ? <LoaderCircle className="animate-spin" size={16} /> : <MapPin size={16} />}
        {locLoading ? 'Fetching Location & Risk...' : '📍 Detect My Location & Predict'}
      </button>

      <div className="border-t border-slate-100 pt-3">
        <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
          <input
            type="checkbox"
            checked={manual}
            onChange={(e) => {
              setManual(e.target.checked);
              setError('');
            }}
            className="rounded text-emerald-600 focus:ring-emerald-500"
          />
          <SlidersHorizontal size={14} /> Use manual weather scenario
        </label>

        {manual ? (
          <div className="grid grid-cols-2 gap-3 mt-3">
            {fields.map(([key, label, min, max]) => (
              <label key={key} className="block text-xs text-slate-600">
                {label}
                <input
                  type="number"
                  min={min}
                  max={max}
                  step="any"
                  value={values[key]}
                  onChange={(e) => setValues((prev) => ({ ...prev, [key]: e.target.value }))}
                  className="mt-1 w-full p-2 border border-slate-300 rounded-lg outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </label>
            ))}
          </div>
        ) : (
          <p className="text-[11px] text-slate-500 mt-2">
            Using current weather retrieved from the weather service: {weather ? 'weather is loaded' : 'waiting for weather'}.
          </p>
        )}
      </div>

      {error && (
        <p role="alert" className="text-xs text-red-700 bg-red-50 border border-red-100 rounded-lg p-2">
          {error}
        </p>
      )}

      <button
        disabled={loading}
        onClick={submit}
        className="w-full rounded-xl bg-[#102b22] hover:bg-[#1d513d] disabled:opacity-40 text-white py-3 text-sm font-semibold flex justify-center items-center gap-2 transition-colors"
      >
        {loading ? <LoaderCircle className="animate-spin" size={17} /> : <Sparkles size={17} />}
        {loading ? 'Assessing…' : 'Predict fire risk'}
      </button>
    </div>
  );
}