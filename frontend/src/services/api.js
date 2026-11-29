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
export const getWeather = (lat, lon) => api.get('/weather/', { params: { latitude: lat, longitude: lon } }).then(r => r.data);
export const getFires = (bbox) => api.get('/fires/', { params: { bbox: bbox.join(',') } }).then(r => r.data);
export const predict = (payload) => api.post('/predict/', payload).then(r => r.data);
export const getModelInfo = () => api.get('/model-info/').then(r => r.data);
export const getAlerts = () => api.get('/alerts/').then(r => r.data);
export const getAdminOverview = () => api.get('/admin/overview/').then(r => r.data);
export const acknowledgeAlert = (id) => api.post(`/admin/alerts/${id}/acknowledge/`).then(r => r.data);

// NEW: click on any map point, backend fetches live weather and runs the ML model
export const predictByLocation = (lat, lon) =>
  api.post('/predict-location/', { latitude: lat, longitude: lon }).then(r => r.data);