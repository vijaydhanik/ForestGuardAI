import { Thermometer, Droplets, Wind, CloudRain } from 'lucide-react';

export default function StatCards({ weather }) {
  const stats = [
    { title: 'Temperature', value: weather?.temperature_c, unit: '°C', icon: Thermometer, color: 'text-orange-500', bg: 'bg-orange-50' },
    { title: 'Humidity', value: weather?.relative_humidity, unit: '%', icon: Droplets, color: 'text-blue-500', bg: 'bg-blue-50' },
    { title: 'Wind Speed', value: weather?.wind_speed_kmh, unit: 'km/h', icon: Wind, color: 'text-teal-500', bg: 'bg-teal-50' },
    { title: 'Rain (24h)', value: weather?.rain_24h_mm || 0, unit: 'mm', icon: CloudRain, color: 'text-indigo-500', bg: 'bg-indigo-50' },
  ];

  return (
    <>
      {stats.map((s, i) => (
        <div key={i} className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm flex flex-col justify-center">
          <div className="flex items-center gap-3 mb-2">
            <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${s.bg} ${s.color}`}>
              <s.icon size={16} />
            </div>
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">{s.title}</p>
          </div>
          <div className="flex items-baseline gap-1 mt-1">
            <h3 className="text-3xl font-bold text-slate-800">{s.value !== undefined && s.value !== null ? s.value : '--'}</h3>
            <span className="text-sm font-semibold text-slate-400">{s.unit}</span>
          </div>
        </div>
      ))}
    </>
  );
}