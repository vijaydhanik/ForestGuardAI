import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  MapContainer, TileLayer, Marker, Popup, Circle, useMap, useMapEvents, Tooltip,
} from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import {
  Layers, Flame, MapPin, Plus, Minus, Crosshair, ShieldAlert,
  Thermometer, Droplets, Wind, CloudRain, X,
} from 'lucide-react';

import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png';
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';

delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconUrl: markerIcon,
  iconRetinaUrl: markerIcon2x,
  shadowUrl: markerShadow,
});

const GEOFENCE_RADIUS_M = 5000;
const GEOFENCE_AREA_KM2 = (Math.PI * (GEOFENCE_RADIUS_M / 1000) ** 2).toFixed(1);

const createCommandPin = (accentColor) =>
  new L.DivIcon({
    html: `
      <div class="relative flex items-center justify-center w-9 h-9">
        <span class="animate-ping absolute inline-flex h-full w-full rounded-full opacity-25" style="background-color: ${accentColor};"></span>
        <div class="relative flex items-center justify-center w-8 h-8 rounded-full bg-emerald-900 border-[3px] border-white shadow-lg">
          <div class="w-3 h-3 rounded-full border-2 border-white bg-emerald-400"></div>
        </div>
      </div>`,
    className: 'bg-transparent',
    iconSize: [36, 36],
    iconAnchor: [18, 18],
  });

const createFireDotIcon = (isSelected = false) =>
  new L.DivIcon({
    html: `
      <div class="relative flex items-center justify-center ${isSelected ? 'w-7 h-7' : 'w-5 h-5'} transition-all">
        <span class="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-500 opacity-75"></span>
        <div class="relative flex items-center justify-center ${isSelected ? 'w-5 h-5' : 'w-4 h-4'} rounded-full bg-red-600 border-2 border-white shadow-[0_0_12px_rgba(220,38,38,0.9)]">
          <div class="w-1.5 h-1.5 rounded-full bg-white"></div>
        </div>
      </div>`,
    className: 'bg-transparent',
    iconSize: isSelected ? [28, 28] : [20, 20],
    iconAnchor: isSelected ? [14, 14] : [10, 10],
  });

// Pin for a random spot the user clicks on the map
const createClickPin = () =>
  new L.DivIcon({
    html: `
      <div class="relative flex items-center justify-center w-8 h-8">
        <span class="animate-ping absolute inline-flex h-full w-full rounded-full bg-sky-400 opacity-40"></span>
        <div class="relative w-5 h-5 rounded-full bg-sky-600 border-[3px] border-white shadow-lg"></div>
      </div>`,
    className: 'bg-transparent',
    iconSize: [32, 32],
    iconAnchor: [16, 16],
  });

// Orange dot for a village found inside the 5km circle
const villageDotIcon = new L.DivIcon({
  html: `<div class="w-4 h-4 rounded-full bg-amber-500 border-[3px] border-white shadow-lg"></div>`,
  className: 'bg-transparent',
  iconSize: [16, 16],
  iconAnchor: [8, 8],
});

// Real villages from OpenStreetMap (Overpass) inside the circle
const villageCache = new Map();
const VILLAGE_RANK = { village: 0, hamlet: 1, town: 2, suburb: 3, locality: 4 };

async function fetchNearbyVillages(lat, lng, radiusM) {
  const key = `${lat.toFixed(3)},${lng.toFixed(3)}`;
  if (villageCache.has(key)) return villageCache.get(key);

  const query =
    `[out:json][timeout:10];` +
    `node(around:${radiusM},${lat},${lng})["place"~"^(village|hamlet|town|suburb|locality)$"]["name"];` +
    `out body 80;`;
  const endpoints = [
    'https://overpass-api.de/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
  ];

  // Ask both servers at the same time, take whichever answers first
  const askServer = async (ep) => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 12000);
    try {
      const res = await fetch(ep, {
        method: 'POST',
        body: new URLSearchParams({ data: query }),
        signal: ctrl.signal,
      });
      if (!res.ok) throw new Error('bad response');
      return await res.json();
    } finally {
      clearTimeout(timer);
    }
  };

  let json = null;
  try {
    json = await Promise.any(endpoints.map(askServer));
  } catch { /* both servers failed */ }
  if (!json) throw new Error('OpenStreetMap (Overpass) unavailable');

  const centerLL = L.latLng(lat, lng);
  const seen = new Set();
  const candidates = (json.elements || [])
    .filter((el) => el.lat !== undefined && el.lon !== undefined)
    .map((el) => ({
      id: `village-${el.id}`,
      name: el.tags?.['name:en'] || el.tags?.name,
      lat: el.lat,
      lng: el.lon,
      rank: VILLAGE_RANK[el.tags?.place] ?? 9,
      dist: centerLL.distanceTo(L.latLng(el.lat, el.lon)),
    }))
    .filter((c) => c.name && c.dist <= radiusM && c.dist > 300)
    .sort((a, b) => a.rank - b.rank || a.dist - b.dist)
    .filter((c) => {
      const k = c.name.toLowerCase();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });

  // pick up to 4, spread apart (800m+); top up to at least 3 if needed
  const picked = [];
  for (const c of candidates) {
    if (picked.length >= 4) break;
    const far = picked.every(
      (p) => L.latLng(p.lat, p.lng).distanceTo(L.latLng(c.lat, c.lng)) >= 800
    );
    if (far) picked.push(c);
  }
  for (const c of candidates) {
    if (picked.length >= 3) break;
    if (!picked.includes(c)) picked.push(c);
  }

  const result = picked.map((c) => ({ id: c.id, name: c.name, lat: c.lat, lng: c.lng }));
  villageCache.set(key, result);
  return result;
}

// Real Open-Meteo, same source your backend uses. Used for elevation and as a fallback.
const weatherCache = new Map();
async function fetchRealOpenMeteo(lat, lon) {
  const key = `${Number(lat).toFixed(3)},${Number(lon).toFixed(3)}`;
  if (weatherCache.has(key)) return weatherCache.get(key);

  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${Number(lat)}&longitude=${Number(lon)}` +
    `&current=temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m&timezone=auto`;

  const res = await fetch(url);
  if (!res.ok) throw new Error('Open-Meteo request failed');
  const json = await res.json();
  const curr = json?.current || {};

  const parsed = {
    temperature: curr.temperature_2m ?? null,
    humidity: curr.relative_humidity_2m ?? null,
    wind: curr.wind_speed_10m ?? null,
    rain: curr.precipitation ?? null,
    elevation: json?.elevation ?? null,
  };
  weatherCache.set(key, parsed);
  return parsed;
}

// Your Django weather service returns temperature_c, relative_humidity,
// wind_speed_kmh, rain_24h_mm. This maps either shape to one format.
function normalizeWeather(w) {
  if (!w) return null;
  const pick = (...vals) => vals.find((v) => v !== undefined && v !== null) ?? null;
  return {
    temperature: pick(w.temperature, w.temperature_c),
    humidity: pick(w.humidity, w.relative_humidity),
    wind: pick(w.wind, w.wind_speed_kmh),
    rain: pick(w.rain, w.rain_24h_mm),
    elevation: pick(w.elevation),
  };
}

function normalizeMlAssessment(mlObj) {
  if (!mlObj) return null;
  const raw = mlObj.risk_score ?? mlObj.probability ?? mlObj.score;
  if (raw === undefined || raw === null || Number.isNaN(Number(raw))) {
    return mlObj.risk_category ? { score: null, category: mlObj.risk_category } : null;
  }
  const num = Number(raw);
  const score = num <= 1 && num > 0 ? num * 100 : num;
  const category = mlObj.risk_category || mlObj.category || 'ML Output';
  return { score, category };
}

function riskTheme(category) {
  const c = String(category || '').toLowerCase();
  if (c === 'high' || c === 'extreme' || c === 'very high') return 'high';
  if (c === 'moderate' || c === 'medium') return 'mod';
  return 'low';
}
function MapFlyController({ target, trigger }) {
  const map = useMap();
  useEffect(() => {
    if (target && Array.isArray(target) && target.length === 2) {
      map.flyTo(target, map.getZoom() < 12 ? 13 : map.getZoom(), { duration: 0.9 });
    }
  }, [target, trigger, map]);
  return null;
}

// Listens for a click on any random place on the map
function MapClickHandler({ onPick }) {
  useMapEvents({
    click(e) {
      onPick({ lat: e.latlng.lat, lng: e.latlng.lng });
    },
  });
  return null;
}

function MapZoomOverlay({ onRecenter }) {
  const map = useMap();
  return (
    <div className="absolute top-3 right-3 z-[500] flex flex-col gap-1.5">
      <div className="bg-white/95 backdrop-blur-md rounded-xl shadow-md border border-slate-200 overflow-hidden flex flex-col">
        <button type="button" onClick={() => map.zoomIn()} title="Zoom In"
          className="p-2.5 text-slate-700 hover:bg-slate-100 border-b border-slate-100 transition">
          <Plus size={16} />
        </button>
        <button type="button" onClick={() => map.zoomOut()} title="Zoom Out"
          className="p-2.5 text-slate-700 hover:bg-slate-100 transition">
          <Minus size={16} />
        </button>
      </div>
      <button type="button" onClick={onRecenter} title="Center on Sector"
        className="bg-white/95 backdrop-blur-md p-2.5 rounded-xl shadow-md border border-slate-200 text-slate-700 hover:text-emerald-700 hover:bg-emerald-50 transition">
        <Crosshair size={16} />
      </button>
    </div>
  );
}

export default function FireMap({
  location,
  assessment,
  fires,
  heatmapData,
  onInspectLocation,
  predictTrigger,
}) {
  const [mapType, setMapType] = useState('street');
  const [geofenceOn, setGeofenceOn] = useState(true);
  const [hotspotDrawerOpen, setHotspotDrawerOpen] = useState(false);
  const [selectedHotspotId, setSelectedHotspotId] = useState(null);

  const [flyTarget, setFlyTarget] = useState(null);
  const [flyTrigger, setFlyTrigger] = useState(0);

  const [inspectedPoint, setInspectedPoint] = useState(null);
  const [inspectedWeather, setInspectedWeather] = useState(null);
  const [inspectedMl, setInspectedMl] = useState(null);
  const [loadingInspect, setLoadingInspect] = useState(false);
  const [inspectError, setInspectError] = useState(null);

  // The pin dropped by clicking a random place on the map
  const [clickedPin, setClickedPin] = useState(null);

  // Villages inside the 5km circle (shown on location select, refreshed on Predict) and their live data
  const [villages, setVillages] = useState([]);
  const [villageData, setVillageData] = useState({});

  const [sectorElevation, setSectorElevation] = useState(
    location?.elevation ?? assessment?.elevation ?? null
  );

  const lat = Number(location?.latitude);
  const lng = Number(location?.longitude);
  const hasLocation = Boolean(location) && !Number.isNaN(lat) && !Number.isNaN(lng);
  const center = useMemo(() => [lat, lng], [lat, lng]);

  // Real elevation for the legend, from Open-Meteo
  useEffect(() => {
    if (!hasLocation) return undefined;
    if (location?.elevation || assessment?.elevation) {
      setSectorElevation(location?.elevation ?? assessment?.elevation);
      return undefined;
    }
    let active = true;
    fetchRealOpenMeteo(lat, lng)
      .then((w) => {
        if (active && w?.elevation !== null && w?.elevation !== undefined) {
          setSectorElevation(w.elevation);
        }
      })
      .catch(() => {});
    return () => { active = false; };
  }, [hasLocation, lat, lng, location?.elevation, assessment?.elevation]);

  // CHANGED: clear old village dots as soon as the location changes
  useEffect(() => {
    setVillages([]);
    setVillageData({});
  }, [lat, lng]);

  // CHANGED: on location select (and again on Predict): real villages from OpenStreetMap, then live weather + ML for each
  useEffect(() => {
    if (!hasLocation) {
      setVillages([]);
      setVillageData({});
      return undefined;
    }
    let active = true;

    (async () => {
      let found = [];
      try {
        found = await fetchNearbyVillages(lat, lng, GEOFENCE_RADIUS_M);
      } catch (err) {
        console.warn('Village lookup failed:', err);
      }
      if (!active) return;
      setVillages(found);
      setVillageData({});

      found.forEach(async (v) => {
        let weather = null;
        let ml = null;
        try {
          if (typeof onInspectLocation === 'function') {
            const res = await onInspectLocation({ latitude: v.lat, longitude: v.lng, name: v.name });
            if (res) {
              weather = normalizeWeather(res.weather || res.weather_used || res.inputs);
              ml = normalizeMlAssessment(res);
            }
          }
        } catch { /* fall back to live weather below */ }
        if (!weather) {
          try { weather = await fetchRealOpenMeteo(v.lat, v.lng); } catch { /* leave empty */ }
        }
        if (active) setVillageData((prev) => ({ ...prev, [v.id]: { weather, ml } }));
      });
    })();

    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasLocation, lat, lng, predictTrigger?.key, predictTrigger?.ts]);

  const tileUrls = {
    street: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    satellite:
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
  };

  // Your fires endpoint returns { available, count, detections: [...] }
  const rawFires = Array.isArray(fires)
    ? fires
    : Array.isArray(fires?.detections)
    ? fires.detections
    : Array.isArray(fires?.data)
    ? fires.data
    : [];

  const fireHotspots = rawFires
    .map((f, idx) => ({
      id: f.id ?? `fire-${idx}`,
      name: f.name || f.location_name || `Satellite Detection #${idx + 1}`,
      lat: Number(f.latitude ?? f.lat),
      lng: Number(f.longitude ?? f.lng ?? f.lon),
      source: f.source || 'NASA FIRMS / VIIRS',
      confidence: f.confidence ?? null,
      brightness: f.brightness ?? f.bright_ti4 ?? null,
      frp: f.frp_mw ?? f.frp ?? null,
      detectedAt: f.acq_datetime || f.detected_at || null,
      raw: f,
    }))
    .filter((item) => !Number.isNaN(item.lat) && !Number.isNaN(item.lng));

  // District heatmap rows from your backend (real ML score per area)
  const areaPoints = (Array.isArray(heatmapData) ? heatmapData : [])
    .map((a, idx) => ({
      id: `area-${idx}`,
      name: a.name,
      lat: Number(a.latitude),
      lng: Number(a.longitude),
      score: Number(a.risk_score),
      category: a.risk_category,
    }))
    .filter((a) => !Number.isNaN(a.lat) && !Number.isNaN(a.lng));

  const mainMl = normalizeMlAssessment(assessment);
  const riskScore = mainMl?.score ?? 0;
  const riskCategory = mainMl?.category || 'Pending';
  const theme = riskTheme(riskCategory);
  const isHigh = theme === 'high';
  const isMod = theme === 'mod';

  const fenceColor = isHigh ? '#dc2626' : isMod ? '#eab308' : '#16a34a';
  const overlayTint = isHigh ? 'bg-red-500/15' : isMod ? 'bg-yellow-500/10' : 'bg-transparent';

  // Fetch live weather and ML risk for any point. Real data only.
  const handleInspectPoint = useCallback(
    async (point) => {
      if (!point || Number.isNaN(point.lat) || Number.isNaN(point.lng)) return;

      setInspectedPoint(point);
      setLoadingInspect(true);
      setInspectError(null);
      setInspectedWeather(null);
      setInspectedMl(normalizeMlAssessment(point.assessment));

      try {
        if (typeof onInspectLocation === 'function') {
          // One call: backend gets Open-Meteo weather and runs the ML model
          const res = await onInspectLocation({
            latitude: point.lat,
            longitude: point.lng,
            name: point.name,
          });
          if (res) {
            const w = normalizeWeather(res.weather || res.weather_used || res.inputs);
            if (w) setInspectedWeather(w);
            setInspectedMl(normalizeMlAssessment(res));
            if (!w) {
              const live = await fetchRealOpenMeteo(point.lat, point.lng);
              setInspectedWeather(live);
            }
          }
        } else {
          const live = await fetchRealOpenMeteo(point.lat, point.lng);
          setInspectedWeather(live);
        }
      } catch (err) {
        setInspectError('Live data unavailable for this point');
        try {
          const live = await fetchRealOpenMeteo(point.lat, point.lng);
          setInspectedWeather(live);
        } catch {
          /* leave weather empty rather than show fake numbers */
        }
      } finally {
        setLoadingInspect(false);
      }
    },
    [onInspectLocation]
  );

  // Click on any random place on the map
  const handleMapPick = useCallback(
    ({ lat: pLat, lng: pLng }) => {
      setClickedPin([pLat, pLng]);
      setSelectedHotspotId(null);
      handleInspectPoint({
        name: 'Selected Location',
        lat: pLat,
        lng: pLng,
        source: 'Map Selection',
      });
    },
    [handleInspectPoint]
  );

  const handleSelectHotspot = (spot, shouldFly = false) => {
    setSelectedHotspotId(spot.id);
    setClickedPin(null);
    if (shouldFly) {
      setFlyTarget([spot.lat, spot.lng]);
      setFlyTrigger((n) => n + 1);
    }
    handleInspectPoint({
      name: spot.name,
      lat: spot.lat,
      lng: spot.lng,
      source: spot.source,
      confidence: spot.confidence,
      brightness: spot.brightness,
      frp: spot.frp,
      detectedAt: spot.detectedAt,
      raw: spot.raw,
    });
  };

  const handleSelectVillage = (v) => {
    setSelectedHotspotId(null);
    setClickedPin(null);
    handleInspectPoint({
      name: v.name,
      lat: v.lat,
      lng: v.lng,
      source: 'Village (OpenStreetMap)',
    });
  };

  const handleRecenter = () => {
    setSelectedHotspotId(null);
    setClickedPin(null);
    setFlyTarget(center);
    setFlyTrigger((n) => n + 1);
  };

  const closeInspect = () => {
    setInspectedPoint(null);
    setClickedPin(null);
    setSelectedHotspotId(null);
  };

  // Safe early return, now AFTER every hook
  if (!hasLocation) {
    return (
      <div className="w-full h-[560px] bg-slate-50 rounded-2xl border border-slate-200 flex flex-col items-center justify-center gap-2">
        <MapPin className="text-slate-400 animate-bounce" size={28} />
        <p className="text-slate-600 font-semibold text-sm">
          Select a location to load ML fire telemetry
        </p>
      </div>
    );
  }
    return (
    <div className="w-full rounded-2xl border border-slate-200 bg-white shadow-lg overflow-hidden">
      {/* TOP STRIP */}
      <div className="px-4 py-3 bg-white border-b border-slate-100 flex flex-col gap-2.5">
        <div className="flex items-center gap-2 text-xs font-bold text-slate-700">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" />
          <span>Geospatial Fire Risk &amp; Satellite Thermal Feed</span>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => setGeofenceOn((p) => !p)}
            className={`px-3 py-2 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 transition ${
              geofenceOn
                ? 'bg-red-50/80 text-red-600 border-red-200 hover:bg-red-50'
                : 'bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100'
            }`}
          >
            <span className={`w-2.5 h-2.5 rounded-full ${geofenceOn ? 'bg-red-600 animate-pulse' : 'bg-slate-400'}`} />
            <span>5km Geo-Fence: {geofenceOn ? 'ON' : 'OFF'}</span>
          </button>

          <button
            type="button"
            onClick={() => setHotspotDrawerOpen((p) => !p)}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/80 hover:bg-slate-100 text-slate-700 text-xs font-bold flex items-center justify-center gap-2 transition"
          >
            <Flame size={14} className="text-red-500" />
            <span>Inspect Hotspots ({fireHotspots.length})</span>
          </button>
        </div>
      </div>

      {/* MAP CANVAS */}
      <div className="relative w-full h-[390px] sm:h-[440px]">
        <div className={`absolute inset-0 z-[400] pointer-events-none mix-blend-multiply transition-colors duration-700 ${overlayTint}`} />

        <button
          type="button"
          onClick={() => setMapType((m) => (m === 'street' ? 'satellite' : 'street'))}
          className="absolute bottom-3 right-3 z-[500] bg-white/95 backdrop-blur-md px-3 py-1.5 rounded-lg shadow border border-slate-200 text-[11px] font-bold text-slate-700 hover:bg-slate-50 flex items-center gap-1.5"
        >
          <Layers size={13} className="text-emerald-700" />
          <span>{mapType === 'street' ? 'Satellite' : 'Street'}</span>
        </button>

        {/* Hotspots drawer: real NASA detections only */}
        {hotspotDrawerOpen && (
          <div className="absolute top-3 left-3 z-[600] w-64 max-h-[340px] overflow-y-auto bg-white/95 backdrop-blur-md rounded-xl shadow-xl border border-slate-200 p-3 space-y-2">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <span className="text-xs font-extrabold text-slate-800">
                NASA Detections ({fireHotspots.length})
              </span>
              <button type="button" onClick={() => setHotspotDrawerOpen(false)}
                className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100">
                <X size={14} />
              </button>
            </div>

            {fireHotspots.length === 0 ? (
              <p className="text-xs text-slate-500 py-3 text-center">
                No satellite fire detections in this sector right now.
              </p>
            ) : (
              fireHotspots.map((spot) => (
                <button
                  key={spot.id}
                  type="button"
                  onClick={() => {
                    setHotspotDrawerOpen(false);
                    handleSelectHotspot(spot, true);
                  }}
                  className={`w-full text-left p-2 rounded-lg border text-xs transition ${
                    selectedHotspotId === spot.id
                      ? 'bg-red-50 border-red-200 text-red-900'
                      : 'bg-white border-slate-100 hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between font-bold">
                    <span className="truncate">{spot.name}</span>
                    <span className="w-2 h-2 rounded-full bg-red-600 shrink-0 ml-1" />
                  </div>
                  <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                    {spot.lat.toFixed(4)}° N, {spot.lng.toFixed(4)}° E
                  </div>
                </button>
              ))
            )}
          </div>
        )}

        {/* INSPECT CARD: opens on click of any point, hotspot or pin */}
        {inspectedPoint && (
          <div className="absolute top-3 left-3 z-[550] w-[285px] sm:w-[310px] bg-white/95 backdrop-blur-md rounded-xl shadow-2xl border border-slate-200/90 p-3.5 text-slate-800">
            <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2">
              <div>
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-red-600">
                  {inspectedPoint.source}
                </div>
                <h4 className="text-sm font-extrabold text-slate-900 leading-snug mt-0.5">
                  {inspectedPoint.name}
                </h4>
                <p className="text-[10px] font-mono text-slate-400">
                  {Number(inspectedPoint.lat).toFixed(4)}° N, {Number(inspectedPoint.lng).toFixed(4)}° E
                </p>
              </div>
              <button type="button" onClick={closeInspect}
                className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100">
                <X size={14} />
              </button>
            </div>

            {loadingInspect ? (
              <div className="py-4 text-center text-xs font-semibold text-slate-500 animate-pulse">
                Loading live weather &amp; ML data...
              </div>
            ) : (
              <div className="mt-2.5 space-y-2.5 text-xs">
                {inspectError && (
                  <p className="text-[11px] font-semibold text-amber-600">{inspectError}</p>
                )}

                {inspectedMl && inspectedMl.score !== null && (() => {
                  const t = riskTheme(inspectedMl.category);
                  const txt = t === 'high' ? 'text-red-600' : t === 'mod' ? 'text-amber-500' : 'text-emerald-600';
                  const chip = t === 'high' ? 'bg-red-100 text-red-700' : t === 'mod' ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800';
                  return (
                    <div className="flex items-center justify-between bg-slate-50 px-2.5 py-2 rounded-lg border border-slate-100">
                      <span className="font-semibold text-slate-600">ML Fire Risk</span>
                      <div className="flex items-center gap-1.5">
                        <span className={`font-black ${txt}`}>{Number(inspectedMl.score).toFixed(1)}%</span>
                        <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded uppercase ${chip}`}>
                          {inspectedMl.category}
                        </span>
                      </div>
                    </div>
                  );
                })()}

                {inspectedWeather && (
                  <div className="grid grid-cols-2 gap-1.5">
                    <div className="bg-orange-50/70 border border-orange-100 rounded-lg px-2 py-1.5 flex items-center justify-between">
                      <span className="flex items-center gap-1 text-[11px] text-slate-600">
                        <Thermometer size={12} className="text-orange-500" /> Temp
                      </span>
                      <span className="font-bold text-slate-900">
                        {inspectedWeather.temperature !== null ? `${inspectedWeather.temperature}°C` : '—'}
                      </span>
                    </div>
                    <div className="bg-sky-50/70 border border-sky-100 rounded-lg px-2 py-1.5 flex items-center justify-between">
                      <span className="flex items-center gap-1 text-[11px] text-slate-600">
                        <Droplets size={12} className="text-sky-500" /> Humidity
                      </span>
                      <span className="font-bold text-slate-900">
                        {inspectedWeather.humidity !== null ? `${inspectedWeather.humidity}%` : '—'}
                      </span>
                    </div>
                    <div className="bg-teal-50/70 border border-teal-100 rounded-lg px-2 py-1.5 flex items-center justify-between">
                      <span className="flex items-center gap-1 text-[11px] text-slate-600">
                        <Wind size={12} className="text-teal-600" /> Wind
                      </span>
                      <span className="font-bold text-slate-900">
                        {inspectedWeather.wind !== null ? `${inspectedWeather.wind} km/h` : '—'}
                      </span>
                    </div>
                    <div className="bg-indigo-50/70 border border-indigo-100 rounded-lg px-2 py-1.5 flex items-center justify-between">
                      <span className="flex items-center gap-1 text-[11px] text-slate-600">
                        <CloudRain size={12} className="text-indigo-500" /> Rain
                      </span>
                      <span className="font-bold text-slate-900">
                        {inspectedWeather.rain !== null ? `${inspectedWeather.rain} mm` : '—'}
                      </span>
                    </div>
                  </div>
                )}

                {(inspectedPoint.confidence || inspectedPoint.brightness || inspectedPoint.frp || inspectedPoint.detectedAt) && (
                  <div className="pt-1.5 border-t border-slate-100 space-y-1 text-[11px]">
                    {inspectedPoint.confidence && (
                      <div className="flex justify-between">
                        <span className="text-slate-500">Confidence:</span>
                        <span className="font-bold text-red-600">{inspectedPoint.confidence}</span>
                      </div>
                    )}
                    {inspectedPoint.brightness && (
                      <div className="flex justify-between">
                        <span className="text-slate-500">Brightness Temp:</span>
                        <span className="font-bold text-slate-800">{inspectedPoint.brightness} K</span>
                      </div>
                    )}
                    {inspectedPoint.frp && (
                      <div className="flex justify-between">
                        <span className="text-slate-500">Radiative Power:</span>
                        <span className="font-bold text-orange-600">{inspectedPoint.frp} MW</span>
                      </div>
                    )}
                    {inspectedPoint.detectedAt && (
                      <div className="flex justify-between">
                        <span className="text-slate-500">Detected:</span>
                        <span className="font-semibold text-slate-700">{inspectedPoint.detectedAt}</span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        <MapContainer
          key={`${lat}-${lng}`}
          center={center}
          zoom={12}
          style={{ height: '100%', width: '100%' }}
          zoomControl={false}
        >
          <TileLayer attribution="&copy; OpenStreetMap contributors" url={tileUrls[mapType]} />

          <MapFlyController target={flyTarget} trigger={flyTrigger} />
          <MapZoomOverlay onRecenter={handleRecenter} />
          <MapClickHandler onPick={handleMapPick} />

          {geofenceOn && (
            <Circle
              center={center}
              radius={GEOFENCE_RADIUS_M}
              pathOptions={{
                color: fenceColor,
                fillColor: fenceColor,
                fillOpacity: isHigh ? 0.16 : 0.12,
                weight: 2.5,
                dashArray: '8, 8',
              }}
            />
          )}

          {/* Sector Command Pin */}
          <Marker
            position={center}
            icon={createCommandPin(fenceColor)}
            eventHandlers={{
              click: () => {
                setClickedPin(null);
                setSelectedHotspotId(null);
                handleInspectPoint({
                  name: `${location.name}${location.state ? `, ${location.state}` : ''}`,
                  lat,
                  lng,
                  source: 'Sector Command Pin',
                  assessment,
                  raw: location,
                });
              },
            }}
          />

          {/* Pin for a random clicked place */}
          {clickedPin && (
            <Marker position={clickedPin} icon={createClickPin()} />
          )}

          {/* Villages inside the 5km circle: hover = live data, click = full card */}
          {villages.map((v) => {
            const d = villageData[v.id];
            const t = riskTheme(d?.ml?.category);
            const riskTxt = t === 'high' ? 'text-red-600' : t === 'mod' ? 'text-amber-600' : 'text-emerald-600';
            return (
              <Marker
                key={v.id}
                position={[v.lat, v.lng]}
                icon={villageDotIcon}
                eventHandlers={{ click: () => handleSelectVillage(v) }}
              >
                <Tooltip direction="top" offset={[0, -8]} opacity={1}>
                  <div className="text-xs space-y-0.5 min-w-[150px]">
                    <div className="font-extrabold text-slate-900">{v.name}</div>
                    {!d ? (
                      <div className="text-slate-500">Loading live data...</div>
                    ) : !d.ml && !d.weather ? (
                      <div className="text-slate-500">Live data unavailable</div>
                    ) : (
                      <>
                        {d.ml && d.ml.score !== null && (
                          <div>
                            ML Risk: <b className={riskTxt}>{Number(d.ml.score).toFixed(1)}% {d.ml.category}</b>
                          </div>
                        )}
                        {d.weather && (
                          <>
                            <div>Temp: <b>{d.weather.temperature !== null ? `${d.weather.temperature}°C` : '—'}</b></div>
                            <div>Humidity: <b>{d.weather.humidity !== null ? `${d.weather.humidity}%` : '—'}</b></div>
                            <div>Wind: <b>{d.weather.wind !== null ? `${d.weather.wind} km/h` : '—'}</b></div>
                            <div>Rain: <b>{d.weather.rain !== null ? `${d.weather.rain} mm` : '—'}</b></div>
                          </>
                        )}
                      </>
                    )}
                  </div>
                </Tooltip>
              </Marker>
            );
          })}

          {/* District areas coloured by their real ML risk score */}
          {areaPoints.map((a) => {
            const t = riskTheme(a.category);
            const color = t === 'high' ? '#dc2626' : t === 'mod' ? '#eab308' : '#16a34a';
            return (
              <Circle
                key={a.id}
                center={[a.lat, a.lng]}
                radius={900}
                pathOptions={{ color, fillColor: color, fillOpacity: 0.35, weight: 1.5 }}
                eventHandlers={{
                  click: (e) => {
                    e.originalEvent?.stopPropagation?.();
                    setClickedPin(null);
                    handleInspectPoint({
                      name: a.name,
                      lat: a.lat,
                      lng: a.lng,
                      source: 'District Area',
                      assessment: { risk_score: a.score, risk_category: a.category },
                    });
                  },
                }}
              />
            );
          })}

          {/* NASA FIRMS blinking fire dots, real detections only */}
          {fireHotspots.map((spot) => (
            <Marker
              key={spot.id}
              position={[spot.lat, spot.lng]}
              icon={createFireDotIcon(selectedHotspotId === spot.id)}
              eventHandlers={{ click: () => handleSelectHotspot(spot, false) }}
            >
              <Popup>
                <div className="text-xs space-y-1 min-w-[155px]">
                  <div className="flex items-center gap-1 font-bold text-red-600">
                    <ShieldAlert size={13} />
                    <span>{spot.name}</span>
                  </div>
                  <p className="text-[11px] font-mono text-slate-500">
                    {spot.lat.toFixed(4)}° N, {spot.lng.toFixed(4)}° E
                  </p>
                </div>
              </Popup>
            </Marker>
          ))}
        </MapContainer>
      </div>

      {/* BOTTOM CARD: AI FIRE PROBABILITY + LEGEND */}
      <div className="p-5 bg-white space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-extrabold tracking-wider text-slate-400 uppercase">
              AI Fire Probability
            </p>
            <div className="flex items-center gap-2.5 mt-1">
              <h2 className={`text-4xl font-black tracking-tight ${
                isHigh ? 'text-red-600' : isMod ? 'text-amber-500' : 'text-emerald-600'
              }`}>
                {mainMl?.score !== null && mainMl?.score !== undefined ? `${riskScore.toFixed(1)}%` : '—'}
              </h2>
              <span className={`text-[11px] font-extrabold px-2.5 py-1 rounded-md uppercase tracking-wide ${
                isHigh ? 'bg-red-100 text-red-700'
                : isMod ? 'bg-amber-100 text-amber-800'
                : 'bg-emerald-100 text-emerald-800'
              }`}>
                {riskCategory}
              </span>
            </div>
          </div>

          <div className={`w-12 h-12 rounded-2xl flex items-center justify-center border ${
            isHigh ? 'bg-red-50 text-red-500 border-red-100'
            : isMod ? 'bg-amber-50 text-amber-500 border-amber-100'
            : 'bg-emerald-50 text-emerald-600 border-emerald-100'
          }`}>
            <Flame size={24} />
          </div>
        </div>

        <div className="w-full h-2.5 rounded-full bg-slate-100 overflow-hidden">
          <div
            className="h-full rounded-full transition-all duration-700"
            style={{
              width: `${Math.min(Math.max(riskScore, 0), 100)}%`,
              background: 'linear-gradient(90deg, #f59e0b 0%, #ef4444 75%, #b91c1c 100%)',
            }}
          />
        </div>

        <div className="pt-3 border-t border-slate-100 space-y-2.5">
          <p className="text-[11px] font-extrabold tracking-wider text-slate-400 uppercase">Map Legend</p>

          <div className="flex items-center justify-between text-xs">
            <div className="flex items-center gap-2.5 font-semibold text-slate-700">
              <span className="w-3.5 h-3.5 rounded-full border-2 border-dashed inline-block"
                style={{ borderColor: fenceColor, backgroundColor: `${fenceColor}22` }} />
              <span>5km Geo-Fence</span>
            </div>
            <span className="font-mono font-bold text-slate-500">{GEOFENCE_AREA_KM2} km²</span>
          </div>

          <div className="flex items-center justify-between text-xs">
            <div className="flex items-center gap-2.5 font-semibold text-slate-700">
              <span className="w-3.5 h-3.5 rounded-full bg-red-600 inline-block" />
              <span>Satellite Thermal Detections</span>
            </div>
            <span className="font-mono font-bold text-slate-500">VIIRS 375m</span>
          </div>

          <div className="flex items-center justify-between text-xs">
            <div className="flex items-center gap-2.5 font-semibold text-slate-700">
              <span className="w-3.5 h-3.5 rounded-full bg-emerald-700 inline-block" />
              <span>Sector Command Pin</span>
            </div>
            <span className="font-mono font-bold text-slate-500">
              {sectorElevation !== null && sectorElevation !== undefined
                ? `${Number(sectorElevation).toLocaleString()}m Elev`
                : 'Live Elev'}
            </span>
          </div>

          <div className="flex items-center justify-between text-xs">
            <div className="flex items-center gap-2.5 font-semibold text-slate-700">
              <span className="w-3.5 h-3.5 rounded-full bg-sky-600 inline-block" />
              <span>Clicked Location</span>
            </div>
            <span className="font-mono font-bold text-slate-500">Tap map</span>
          </div>
        </div>
      </div>
    </div>
  );
}