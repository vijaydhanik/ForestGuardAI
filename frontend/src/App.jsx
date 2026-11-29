import { useEffect, useState, useRef, useMemo } from 'react';
import { BrowserRouter, Routes, Route, Navigate, Link } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { MapPinned, RefreshCw, AlertTriangle, LogOut } from 'lucide-react';
import toast from 'react-hot-toast';

import { AuthProvider, useAuth } from './context/AuthContext';
import ProtectedRoute from './components/ProtectedRoute';
import PublicRoute from './components/PublicRoute';
import Login from './components/Login';
import VerifyEmail from './pages/VerifyEmail';
import AuthAction from './pages/AuthAction';
import Profile from './pages/Profile';

import Sidebar, { MenuButton } from './components/Sidebar';
import StatCards from './components/StatCards';
import PredictionForm from './components/PredictionForm';
import FireMap from './components/FireMap';
import RiskGauge from './components/RiskGauge';
import EnvironmentalChart from './components/EnvironmentalChart';
import RiskGuide from './components/RiskGuide';
import SafetyRecommendations from './components/SafetyRecommendations';
import ModelInfo from './components/ModelInfo';
import AlertsPanel from './components/AlertsPanel';
import AdminDashboard from './components/AdminDashboard';
import {
  getWeather,
  getFires,
  predict,
  getModelInfo,
  getDistrictHeatmap,
} from './services/api';

const pageMeta = {
  Overview: ['Command centre', 'A live operational snapshot of weather, observed fires and assessment status.'],
  'Live map': ['Live fire map', 'Explore the selected area and satellite observations.'],
  'Risk assessment': ['Risk assessment', 'Choose a location and assess its environmental conditions.'],
  'Risk guide': ['Risk intelligence guide', 'Understand the illustrative risk bands and recommended precautions.'],
  'Model & data': ['Model and data', 'Review model status, data sources and limitations.'],
  Alerts: ['Fire alerts', 'Review stored satellite detections. These are observations, not official emergency warnings.'],
  Admin: ['Administration', 'Protected operational metrics and Django administration.'],
};

function DashboardApp() {
  const { user, profile, logout } = useAuth();
  const locStorageKey = `fg_location_${user.uid}`;

  const [active, setActive] = useState('Overview');
  const [open, setOpen] = useState(false);
  const [location, setLocationState] = useState(() => {
    const saved = localStorage.getItem(locStorageKey);
    return saved ? JSON.parse(saved) : null;
  });
  const [weather, setWeather] = useState(null);
  const [weatherState, setWeatherState] = useState('Select an area');
  const [assessment, setAssessment] = useState(null);
  const [predictTrigger, setPredictTrigger] = useState(null);

  // Form state lives HERE so it survives page switches (reset only on browser refresh)
  const [formState, setFormState] = useState({
    manual: false,
    selection: { state: '', district: '', area: '' },

    values: { temperature_c: '25', relative_humidity: '45', wind_speed_kmh: '12', rain_24h_mm: '0' },
  });

  const [loading, setLoading] = useState(false);
  const [fires, setFires] = useState(null);
  const [fireState, setFireState] = useState('Not configured');
  const [modelInfo, setModelInfo] = useState(null);
  const [fireLoading, setFireLoading] = useState(false);
  const [heatmapData, setHeatmapData] = useState(null);

  const loadedLocationId = useRef(null);
  const locKey = (loc) => (loc ? `${loc.latitude},${loc.longitude}` : null);

  const full = location ? `${location.name}, ${location.district}, ${location.state}` : '';
  const mapKey = useMemo(() => `${location?.latitude}-${location?.longitude}`, [location]);

  const setLocation = (loc) => {
    setLocationState(loc);
    if (loc) localStorage.setItem(locStorageKey, JSON.stringify(loc));
    else localStorage.removeItem(locStorageKey);
  };

  async function loadWeather(loc, force = false) {
    if (!loc) return;
    if (!force && loadedLocationId.current === locKey(loc)) return;
    setWeather(null);
    setWeatherState('Loading weather…');
    try {
      const data = await getWeather(loc.latitude, loc.longitude);
      setWeather(data);
      setWeatherState('Weather updated');
      loadedLocationId.current = locKey(loc);
    } catch (e) {
      setWeatherState(e.response?.data?.detail || 'Weather unavailable');
    }
  }

  async function refreshFires(loc = location, force = false) {
    if (!loc) return;
    if (!force && loadedLocationId.current === locKey(loc) && fires) return;
    setFireLoading(true);
    setFireState('Loading NASA FIRMS…');
    try {
      const box = [
        Math.max(-180, loc.longitude - 0.5),
        Math.max(-90, loc.latitude - 0.5),
        Math.min(180, loc.longitude + 0.5),
        Math.min(90, loc.latitude + 0.5),
      ];
      const data = await getFires(box);
      setFires(data);
      setFireState(data.available ? `${data.count} detections` : (data.message || 'Unavailable'));
    } catch (e) {
      setFireState('Satellite data unavailable');
    } finally {
      setFireLoading(false);
    }
  }

  useEffect(() => {
    getModelInfo().then(setModelInfo).catch(() => {});
  }, []);

  useEffect(() => {
    if (location) {
      loadWeather(location);
      refreshFires(location);
      if (location.district_id) {
        getDistrictHeatmap(location.district_id)
          .then(setHeatmapData)
          .catch((err) => console.error('Heatmap error:', err));
      } else {
        setHeatmapData(null);
      }
    } else {
      setWeather(null);
      setWeatherState('Select an area');
      setFires(null);
      setFireState('Not configured');
      setHeatmapData(null);
      loadedLocationId.current = null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location?.latitude, location?.longitude, location?.district_id]);

  useEffect(() => {
    if (assessment && (assessment.risk_category === 'High' || assessment.risk_category === 'Extreme')) {
      const audio = new Audio('https://actions.google.com/sounds/v1/alarms/alarm_clock.ogg');
      audio.play().catch(() => {});
      alert(`🚨 FIRE ALARM: ${assessment.risk_category} Risk Detected!`);
    }
  }, [assessment]);

  async function runPrediction(values) {
    if (!location) {
      window.alert('Please select a location first.');
      return;
    }
    let source = values;
    if (values.temperature_c === undefined && weather) {
      source = weather;
    }
    if (!source || source.temperature_c === undefined) {
      window.alert('Weather data is not available. Please wait or use manual scenario.');
      return;
    }
    setLoading(true);
    try {
      const payload = {
        location_id: location.id || 'Live Location',
        latitude: Number(location.latitude),
        longitude: Number(location.longitude),
        weather: {
          temperature_c: Number(source.temperature_c),
          relative_humidity: Number(source.relative_humidity),
          wind_speed_kmh: Number(source.wind_speed_kmh),
          rain_24h_mm: Number(source.rain_24h_mm || 0),
        },
      };
      const res = await predict(payload);
      setAssessment(res);
      setPredictTrigger({
        key: `${Number(location.latitude)},${Number(location.longitude)}`,
        ts: Date.now(),
      });
    } catch (e) {
      const errorMsg =
        e.response?.data?.detail || e.response?.data?.message || e.message || 'Unknown backend error';
      console.error('Backend Error:', e.response?.data);
      window.alert(`Prediction failed: ${errorMsg}`);
    } finally {
      setLoading(false);
    }
  }

  function handleLocationPredict(resultData) {
    if (!resultData) return;
    setLoading(false);
    setAssessment(resultData);
    const pLat = resultData.detected_lat ?? location?.latitude;
    const pLon = resultData.detected_lon ?? location?.longitude;
    if (pLat != null && pLon != null) {
      setPredictTrigger({ key: `${Number(pLat)},${Number(pLon)}`, ts: Date.now() });
    }
    if (resultData.detected_lat && resultData.detected_lon) {
      setLocation({
        name: resultData.detected_location_name || 'My Location',
        district: 'Live',
        state: 'India',
        latitude: Number(resultData.detected_lat),
        longitude: Number(resultData.detected_lon),
      });
    }
  }

  // FIX: browser se weather lo, phir wahi weather /predict/ ko bhejo.
  // Backend ko Open-Meteo se weather mangna nahi padta (429 se bachav).
  async function handleInspectLocation({ latitude, longitude }) {
    const w = await getWeather(latitude, longitude);
    const ml = await predict({
      location_id: 'Clicked Location',
      latitude: Number(latitude),
      longitude: Number(longitude),
      weather: {
        temperature_c: Number(w.temperature_c),
        relative_humidity: Number(w.relative_humidity),
        wind_speed_kmh: Number(w.wind_speed_kmh),
        rain_24h_mm: Number(w.rain_24h_mm || 0),
      },
    });
    return { ...ml, weather: w };
  }  const go = (page) => {
    setActive(page);
    setOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleLogout = async () => {
    await logout();
    toast.success('Logged out');
  };

  const title = pageMeta[active] || pageMeta.Overview;
  const displayName = profile?.name || user.displayName || user.email;

  const overview = (
    <div className="space-y-6 w-full">
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 w-full">
        <StatCards weather={weather} />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <span>{weather?.source || weatherState}</span>
        <button
          onClick={() => location && loadWeather(location, true)}
          className="flex items-center gap-2 text-emerald-800 font-semibold hover:text-emerald-600"
        >
          <RefreshCw size={13} /> Refresh weather
        </button>
      </div>

      <section className="bg-white p-4 md:p-5 rounded-2xl border border-slate-200 shadow-sm w-full">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-lg font-bold flex items-center gap-2">
              <MapPinned size={18} /> Interactive fire map
            </h2>
            <p className="text-sm text-slate-500 mt-1">{full || 'India overview'}</p>
          </div>
          <button
            onClick={() => refreshFires(location, true)}
            disabled={!location || fireLoading}
            className="px-4 py-2 bg-slate-100 hover:bg-slate-200 rounded-lg text-sm font-semibold flex items-center gap-2 disabled:opacity-50 transition-colors"
          >
            <RefreshCw size={13} /> Refresh
          </button>
        </div>
        <FireMap
          key={mapKey}
          location={location}
          assessment={assessment}
          fires={fires}
          heatmapData={heatmapData}
          onInspectLocation={handleInspectLocation}
          predictTrigger={predictTrigger}
        />
      </section>

      <section className="w-full">
        <PredictionForm
          location={location}
          onLocation={setLocation}
          weather={weather}
          onPredict={runPrediction}
          onLocationPredict={handleLocationPredict}
          formState={formState}
          onFormState={setFormState}
          loading={loading}
        />
      </section>

      <section className="w-full">
        <SafetyRecommendations assessment={assessment} />
      </section>

      <div className="grid xl:grid-cols-2 gap-6 w-full items-start">
        <RiskGauge assessment={assessment} />
        <EnvironmentalChart weather={weather} />
      </div>
    </div>
  );

  let content;
  if (active === 'Overview') content = overview;
  else if (active === 'Live map')
    content = (
      <div className="bg-white p-4 md:p-5 rounded-2xl border border-slate-200 shadow-sm w-full">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <h2 className="text-lg font-bold">India fire observation map</h2>
          <button
            onClick={() => refreshFires(location, true)}
            disabled={!location || fireLoading}
            className="px-4 py-2 bg-slate-100 hover:bg-slate-200 rounded-lg text-sm font-semibold flex items-center gap-2 disabled:opacity-50"
          >
            <RefreshCw size={14} /> Refresh
          </button>
        </div>
        <FireMap
          key={mapKey}
          location={location}
          assessment={assessment}
          fires={fires}
          heatmapData={heatmapData}
          onInspectLocation={handleInspectLocation}
          predictTrigger={predictTrigger}
        />
      </div>
    );
  else if (active === 'Risk assessment')
    content = (
      <div className="space-y-5 w-full">
        <PredictionForm
          location={location}
          onLocation={setLocation}
          weather={weather}
          onPredict={runPrediction}
          onLocationPredict={handleLocationPredict}
          formState={formState}
          onFormState={setFormState}
          loading={loading}
        />
        <SafetyRecommendations assessment={assessment} />
        <div className="grid xl:grid-cols-2 gap-5">
          <RiskGauge assessment={assessment} />
          <EnvironmentalChart weather={weather} />
        </div>
      </div>
    );
  else if (active === 'Risk guide')
    content = (
      <div className="grid lg:grid-cols-2 gap-5 w-full">
        <RiskGuide />
        <section className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
          <h2 className="text-lg font-bold">Safety principles</h2>
          <ul className="mt-4 space-y-3 text-sm text-slate-600 list-disc pl-5">
            <li>Follow Forest Department instructions.</li>
            <li>Do not approach flames.</li>
            <li>Report incidents.</li>
          </ul>
        </section>
      </div>
    );
  else if (active === 'Model & data')
    content = (
      <div className="grid lg:grid-cols-2 gap-5 w-full">
        <ModelInfo info={modelInfo} />
        <section className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
          <h2 className="text-lg font-bold mb-4">Data source status</h2>
          <div className="divide-y text-sm">
            <div className="py-3 flex justify-between">
              <span>Weather</span>
              <b>{weather ? 'Received' : 'Waiting'}</b>
            </div>
            <div className="py-3 flex justify-between">
              <span>NASA FIRMS</span>
              <b>{fireState}</b>
            </div>
          </div>
        </section>
      </div>
    );
  else if (active === 'Alerts') content = <AlertsPanel />;
  else if (active === 'Admin') content = <AdminDashboard />;

  return (
    <div className="min-h-screen flex bg-[#f4f7f5] text-slate-900 font-sans">
      <Sidebar active={active} setActive={go} open={open} setOpen={setOpen} />

      <main className="min-w-0 flex-1 flex flex-col min-h-screen">
        <header className="sticky top-0 z-20 h-[68px] bg-white/90 backdrop-blur border-b border-slate-200/80 flex items-center justify-between px-4 md:px-8 shrink-0">
          <div className="flex items-center gap-3">
            <MenuButton onClick={() => setOpen(true)} />
            <div className="hidden sm:flex items-center gap-2 text-xs font-semibold text-emerald-800">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              FORESTGUARD AI
            </div>
          </div>

          <div className="flex items-center gap-3 md:gap-5">
            <div className="text-right hidden sm:block">
              <div className="text-xs font-semibold text-slate-700 truncate max-w-[30vw]">
                {location?.name || 'No area selected'}
              </div>
              <div className="text-[11px] text-slate-400">{weatherState}</div>
            </div>

            <Link
              to="/profile"
              className="text-xs font-semibold text-slate-700 hover:text-emerald-700 truncate max-w-[28vw] sm:max-w-[160px]"
              title="Open profile"
            >
              {displayName}
            </Link>

            <button
              onClick={handleLogout}
              className="flex items-center gap-2 text-xs font-semibold text-red-600 border border-red-200 hover:bg-red-50 px-3 py-1.5 rounded-lg"
            >
              <LogOut size={14} /> <span className="hidden sm:inline">Log out</span>
            </button>
          </div>
        </header>

        <div className="flex-1 w-full max-w-[1920px] mx-auto px-4 md:px-8 pt-8 pb-6">
          <div className="mb-6">
            <div className="text-[11px] uppercase tracking-[.2em] font-bold text-emerald-700 mb-2">
              Forest intelligence platform
            </div>
            <h1 className="text-2xl md:text-[34px] font-bold tracking-tight text-slate-800">{title[0]}</h1>
            <p className="text-sm text-slate-500 mt-2">{title[1]}</p>
          </div>

          <div className="rounded-xl border border-amber-200 bg-amber-50/80 text-amber-900 px-4 py-3 flex gap-3 text-xs leading-5 mb-6">
            <AlertTriangle size={16} className="shrink-0 mt-0.5" />
            <span>Decision-support prototype. Always follow official Forest Department advisories.</span>
          </div>

          {content}

          <footer className="text-center text-[11px] text-slate-400 py-10 mt-auto">
            ForestGuard AI · India forest monitoring prototype
          </footer>
        </div>
      </main>
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Toaster position="top-right" toastOptions={{ duration: 4000 }} />
        <Routes>
          <Route path="/login" element={<PublicRoute><Login /></PublicRoute>} />
          <Route path="/verify-email" element={<VerifyEmail />} />
          <Route path="/auth-action" element={<AuthAction />} />

          <Route path="/" element={<ProtectedRoute><DashboardApp /></ProtectedRoute>} />
          <Route path="/profile" element={<ProtectedRoute><Profile /></ProtectedRoute>} />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}