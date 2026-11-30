import { useEffect, useMemo, useState } from 'react';
import { State } from 'country-state-city';
import { MapPin, LoaderCircle, Search, Check } from 'lucide-react';

const INDIA_CODE = 'IN';

// Our repo files use these names. Left side = name from country-state-city,
// right side = file name inside public/states. Add more here if a state does not load.
const FILE_NAME_FIX = {
  'Andaman and Nicobar Islands': 'Andaman & Nicobar Islands',
  'Dadra and Nagar Haveli and Daman and Diu': 'Dadra & Nagar Haveli',
  'Jammu and Kashmir': 'Jammu & Kashmir',
  'Delhi': 'Delhi',
};

const stateFileUrl = (stateName) =>
  `/states/${encodeURIComponent(FILE_NAME_FIX[stateName] || stateName)}.json`;

// Cache so a state file is downloaded only once
const stateCache = {};

// Show at most this many rows at once so a huge district stays fast.
const MAX_VISIBLE = 200;

export default function LocationSelector({ selected, onSelect, selection, onSelection }) {
  const { state: selectedState, district: selectedDistrict, area: selectedArea } = selection;

  const [stateData, setStateData] = useState(null); // { districts: [...] }
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [areaSearch, setAreaSearch] = useState('');

  const states = useMemo(() => State.getStatesOfCountry(INDIA_CODE), []);
  const stateObj = states.find((s) => s.isoCode === selectedState);
  const stateName = stateObj?.name || '';

  // Load the chosen state's file
  useEffect(() => {
    if (!stateName) {
      setStateData(null);
      setLoadError('');
      return;
    }
    if (stateCache[stateName]) {
      setStateData(stateCache[stateName]);
      setLoadError('');
      return;
    }
    let cancelled = false;
    setLoading(true);
    setLoadError('');
    setStateData(null);
    fetch(stateFileUrl(stateName))
      .then((r) => {
        if (!r.ok) throw new Error('not found');
        return r.json();
      })
      .then((json) => {
        if (cancelled) return;
        stateCache[stateName] = json;
        setStateData(json);
      })
      .catch(() => {
        if (!cancelled)
          setLoadError(`Could not load districts for ${stateName}. Check that public/states has its JSON file.`);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [stateName]);

  // Districts: ONLY the chosen state's districts
  const districts = useMemo(() => {
    const list = stateData?.districts || [];
    return list.map((d) => d.district).sort((a, b) => a.localeCompare(b));
  }, [stateData]);

  // Areas: all villages of the chosen district (every sub district merged)
  const areas = useMemo(() => {
    if (!selectedDistrict || !stateData) return [];
    const d = stateData.districts.find((x) => x.district === selectedDistrict);
    if (!d) return [];
    const out = [];
    d.subDistricts.forEach((sd) => {
      sd.villages.forEach((v) => out.push({ name: v, subDistrict: sd.subDistrict }));
    });
    return out.sort((a, b) => a.name.localeCompare(b.name));
  }, [selectedDistrict, stateData]);

  // Villages that match what is typed (name or sub district)
  const matches = useMemo(() => {
    const q = areaSearch.trim().toLowerCase();
    if (!q) return areas;
    return areas.filter(
      (a) => a.name.toLowerCase().includes(q) || a.subDistrict.toLowerCase().includes(q)
    );
  }, [areas, areaSearch]);

  const visible = matches.slice(0, MAX_VISIBLE);

  const handleState = (value) => {
    setAreaSearch('');
    onSelection({ state: value, district: '', area: '' });
  };

  const handleDistrict = (value) => {
    setAreaSearch('');
    onSelection({ state: selectedState, district: value, area: '' });
  };

  const clearArea = () => {
    setAreaSearch('');
    onSelection({ state: selectedState, district: selectedDistrict, area: '' });
  };

  // Villages have no coordinates in this data, so we look the place up by name.
  const handleArea = async (value) => {
    setAreaSearch('');
    onSelection({ state: selectedState, district: selectedDistrict, area: value });
    onSelect(null); // FIX: purani Detect wali location hatao
    if (!value) return;
    try {
      const q = encodeURIComponent(`${value}, ${selectedDistrict}, ${stateName}, India`);
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=in&q=${q}`
      );
      const hits = await res.json();
      let lat;
      let lon;
      if (hits.length) {
        lat = parseFloat(hits[0].lat);
        lon = parseFloat(hits[0].lon);
      } else {
        // fall back to the district itself
        const q2 = encodeURIComponent(`${selectedDistrict}, ${stateName}, India`);
        const r2 = await fetch(
          `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=in&q=${q2}`
        );
        const h2 = await r2.json();
        if (!h2.length) return;
        lat = parseFloat(h2[0].lat);
        lon = parseFloat(h2[0].lon);
      }
      onSelect({
        name: value,
        district: selectedDistrict,
        state: stateName,
        country: 'India',
        latitude: lat,
        longitude: lon,
      });
    } catch (e) {
      console.error('Location lookup failed', e);
    }
  };

  const labelCls = 'block text-xs font-bold text-slate-500 uppercase tracking-wide mb-1';
  const selectCls =
    'w-full p-2.5 border border-slate-300 rounded-lg text-sm text-slate-800 focus:ring-2 focus:ring-emerald-500 outline-none disabled:bg-slate-50 disabled:text-slate-400';

  return (
    <div className="space-y-4">
      <div>
        <label className={labelCls}>Country</label>
        <input
          type="text"
          value="India"
          disabled
          className="w-full p-2.5 border border-slate-200 rounded-lg text-sm bg-slate-50 text-slate-500 font-medium"
        />
      </div>

      <div>
        <label className={labelCls}>State / UT</label>
        <select value={selectedState} onChange={(e) => handleState(e.target.value)} className={selectCls}>
          <option value="">Select State</option>
          {states.map((s) => (
            <option key={s.isoCode} value={s.isoCode}>{s.name}</option>
          ))}
        </select>
      </div>

      <div>
        <label className={labelCls}>District</label>
        <select
          value={selectedDistrict}
          onChange={(e) => handleDistrict(e.target.value)}
          disabled={!selectedState || loading || !stateData}
          className={selectCls}
        >
          <option value="">{loading ? 'Loading districts…' : 'Select District'}</option>
          {districts.map((name) => (
            <option key={name} value={name}>{name}</option>
          ))}
        </select>
        {loading && (
          <p className="flex items-center gap-2 text-xs text-slate-500 mt-1">
            <LoaderCircle className="animate-spin" size={14} /> Loading {stateName}…
          </p>
        )}
        {loadError && <p className="text-xs text-red-600 mt-1">{loadError}</p>}
      </div>

      {selectedDistrict && areas.length > 0 && (
        <div>
          <label className={labelCls}>Area / Location</label>

          {selectedArea && (
            <div className="mb-2 flex items-center justify-between gap-2 bg-emerald-50 border border-emerald-300 rounded-lg px-3 py-2 text-sm">
              <span className="flex items-center gap-2 font-semibold text-emerald-900 min-w-0">
                <Check size={14} className="shrink-0" />
                <span className="truncate">{selectedArea}</span>
              </span>
              <button
                type="button"
                onClick={clearArea}
                className="text-xs font-bold text-emerald-700 hover:text-emerald-900 shrink-0"
              >
                Clear
              </button>
            </div>
          )}

          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={areaSearch}
              onChange={(e) => setAreaSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  if (areaSearch.trim() && visible.length > 0) {
                    handleArea(visible[0].name);
                  }
                }
              }}
              placeholder={`Search among ${areas.length} areas…`}
              className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-lg text-sm text-slate-800 focus:ring-2 focus:ring-emerald-500 outline-none"
            />
          </div>

          <div className="mt-2 max-h-56 overflow-y-auto rounded-lg border border-emerald-300 bg-emerald-50/60 divide-y divide-emerald-100">
            {visible.length === 0 ? (
              <p className="px-3 py-3 text-sm text-slate-500 text-center">
                No area matches your search.
              </p>
            ) : (
              visible.map((a, i) => (
                <button
                  type="button"
                  key={`${a.name}-${a.subDistrict}-${i}`}
                  onClick={() => handleArea(a.name)}
                  className={`w-full text-left px-3 py-2 text-sm hover:bg-emerald-100 transition ${
                    a.name === selectedArea ? 'bg-emerald-100 font-semibold text-emerald-900' : 'text-slate-800'
                  }`}
                >
                  {a.name} <span className="text-slate-500">({a.subDistrict})</span>
                </button>
              ))
            )}
          </div>

          <p className="text-xs text-slate-500 mt-1">
            {areaSearch.trim()
              ? `${matches.length} match${matches.length === 1 ? '' : 'es'} found`
              : `${areas.length} areas`}
            {matches.length > MAX_VISIBLE ? ` · showing first ${MAX_VISIBLE}, type more to narrow` : ''}
          </p>
        </div>
      )}

      {selected && (
        <div className="bg-emerald-50 border border-emerald-200 p-3 rounded-lg mt-2 flex gap-3 items-center">
          <MapPin size={20} className="text-emerald-600" />
          <div>
            <p className="text-xs text-emerald-800 font-bold mb-0.5">Selected Location:</p>
            <p className="text-sm text-emerald-900 font-semibold">{selected.name}</p>
            <p className="text-xs text-emerald-700">{selected.district}, {selected.state}</p>
          </div>
        </div>
      )}
    </div>
  );
}