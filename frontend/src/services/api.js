import axios from 'axios';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000/api',
  timeout: 20000,
  withCredentials: true,
  xsrfCookieName: 'csrftoken',
  xsrfHeaderName: 'X-CSRFToken',
});

export const getCountries = () => api.get('/locations/countries/').then(r => r.data);
export const getStates = (id) => api.get('/locations/states/', { params: { country_id: id } }).then(r => r.data);
export const getDistricts = (id) => api.get('/locations/districts/', { params: { state_id: id } }).then(r => r.data);
export const getAreas = (id) => api.get('/locations/areas/', { params: { district_id: id } }).then(r => r.data);
export const getDistrictHeatmap = (id) => api.get('/locations/heatmap/', { params: { district_id: id } }).then(r => r.data);

// Browser se seedha Open-Meteo. Fail ho to backend wala raasta.
const getWeatherFromBrowser = async (lat, lon) => {
  const res = await axios.get('https://api.open-meteo.com/v1/forecast', {
    params: {
      latitude: lat,
      longitude: lon,
      current: 'temperature_2m,relative_humidity_2m,wind_speed_10m',
      hourly: 'temperature_2m,precipitation',
      past_days: 1,
      forecast_days: 2,
      timezone: 'auto',
    },
    timeout: 15000,
  });
  const data = res.data;
  const current = data.current || {};
  const hourly = data.hourly || {};
  const times = hourly.time || [];
  const rain = hourly.precipitation || [];
  const temps = hourly.temperature_2m || [];
  const now = new Date(current.time);
  const cut = new Date(now.getTime() - 24 * 3600 * 1000);
  let rain24 = 0;
  times.forEach((t, i) => {
    const d = new Date(t);
    if (d >= cut && d <= now) rain24 += rain[i] || 0;
  });
  const hourlyOut = [];
  times.forEach((t, i) => {
    if (t >= (current.time || '')) {
      hourlyOut.push({ time: t, temperature_2m: temps[i], precipitation: rain[i] });
    }
  });
  return {
    temperature_c: current.temperature_2m,
    relative_humidity: current.relative_humidity_2m,
    wind_speed_kmh: current.wind_speed_10m,
    rain_24h_mm: Math.round(rain24 * 10) / 10,
    source: 'Open-Meteo',
    observed_at: current.time,
    hourly: hourlyOut.slice(0, 24),
  };
};

export const getWeather = async (lat, lon) => {
  try {
    return await getWeatherFromBrowser(lat, lon);
  } catch (e) {
    return api.get('/weather/', { params: { latitude: lat, longitude: lon } }).then(r => r.data);
  }
};

export const getFires = (bbox) => api.get('/fires/', { params: { bbox: bbox.join(',') } }).then(r => r.data);
export const predict = (payload) => api.post('/predict/', payload).then(r => r.data);
export const getModelInfo = () => api.get('/model-info/').then(r => r.data);
export const getAlerts = () => api.get('/alerts/').then(r => r.data);
export const getAdminOverview = () => api.get('/admin/overview/').then(r => r.data);
export const acknowledgeAlert = (id) => api.post(`/admin/alerts/${id}/acknowledge/`).then(r => r.data);

// NEW: click on any map point, backend fetches live weather and runs the ML model
export const predictByLocation = (lat, lon) => api.post('/predict-location/', { latitude: lat, longitude: lon }).then(r => r.data);