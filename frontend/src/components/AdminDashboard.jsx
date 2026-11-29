import { useEffect, useState } from 'react';
import { ShieldCheck, RefreshCw, AlertTriangle, CheckCircle, Database, Activity, ExternalLink, LogOut } from 'lucide-react';
import { getAdminOverview, acknowledgeAlert } from '../services/api';

export default function AdminDashboard() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  // Django Admin ka URL
  const backendUrl = (import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000/api').replace(/\/api\/?$/, '') + '/admin/';

  async function loadData() {
    setLoading(true);
    setError('');
    try {
      const overviewData = await getAdminOverview();
      setData(overviewData);
    } catch (e) {
      if (e.response?.status === 403 || e.response?.status === 401) {
        setError('AUTH_REQUIRED');
      } else {
        setError(e.response?.data?.detail || 'Failed to load admin metrics. Check backend.');
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, []);

  const handleAcknowledge = async (id) => {
    try {
      await acknowledgeAlert(id);
      loadData(); 
    } catch (e) {
      alert("Failed to acknowledge alert");
    }
  };

  // Agar user login nahi hai
  if (error === 'AUTH_REQUIRED') {
    return (
      <div className="w-full bg-white p-8 rounded-2xl border border-slate-200 shadow-sm text-center">
        <div className="w-16 h-16 bg-amber-100 text-amber-600 rounded-full flex items-center justify-center mx-auto mb-4">
          <AlertTriangle size={32} />
        </div>
        <h2 className="text-xl font-bold text-slate-800 mb-2">Authentication Required</h2>
        <p className="text-sm text-slate-500 mb-6">You must be logged into the Django backend as a staff user to view this data.</p>
        <a 
          href={backendUrl} 
          target="_blank" 
          rel="noreferrer" 
          className="inline-flex items-center gap-2 px-6 py-3 bg-[#102b22] hover:bg-[#1d513d] text-white rounded-xl text-sm font-bold transition-colors"
        >
          Go to Backend Login
        </a>
      </div>
    );
  }

  // Agar user login hai (Data show karo)
  return (
    <div className="space-y-6">
      {/* Top Bar with Buttons */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
        <div>
          <h2 className="text-lg font-bold flex items-center gap-2 text-slate-800">
            <ShieldCheck className="text-emerald-600" size={22} /> System Administration
          </h2>
          <p className="text-sm text-slate-500 mt-1">Live operational metrics and alert management.</p>
        </div>
        
        {/* Buttons: Refresh, Open Admin, Logout */}
        <div className="flex flex-wrap gap-2">
          <button 
            onClick={loadData} 
            disabled={loading}
            className="px-4 py-2 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg text-sm font-bold flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
          >
            <RefreshCw size={16} className={loading ? 'animate-spin' : ''} /> 
            {loading ? 'Refreshing...' : 'Refresh'}
          </button>
          
          <a 
            href={backendUrl} 
            target="_blank" 
            rel="noreferrer"
            className="px-4 py-2 bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 rounded-lg text-sm font-bold flex items-center justify-center gap-2 transition-colors"
          >
            <ExternalLink size={16} /> Admin Panel
          </a>

          <a 
            href={`${backendUrl}logout/`} 
            className="px-4 py-2 bg-red-50 text-red-700 border border-red-200 hover:bg-red-100 rounded-lg text-sm font-bold flex items-center justify-center gap-2 transition-colors"
          >
            <LogOut size={16} /> Logout
          </a>
        </div>
      </div>

      {/* Error Message */}
      {error && error !== 'AUTH_REQUIRED' && (
        <div className="p-4 bg-red-50 text-red-700 border border-red-200 rounded-xl text-sm font-medium flex gap-2">
          <AlertTriangle size={18} /> {error}
        </div>
      )}

      {/* Metrics Cards & Table */}
      {data && (
        <>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {/* Card 1 */}
            <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm flex items-center gap-4">
              <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                <Activity size={24} />
              </div>
              <div>
                <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">Alerts (Last 7 Days)</p>
                <h3 className="text-3xl font-black text-slate-800 mt-1">{data.alerts_7d}</h3>
              </div>
            </div>

            {/* Card 2 */}
            <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm flex items-center gap-4">
              <div className="w-12 h-12 rounded-xl bg-orange-50 text-orange-600 flex items-center justify-center">
                <AlertTriangle size={24} />
              </div>
              <div>
                <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">Unacknowledged</p>
                <h3 className="text-3xl font-black text-orange-600 mt-1">{data.unacknowledged}</h3>
              </div>
            </div>

            {/* Card 3 */}
            <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm flex items-center gap-4">
              <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                <Database size={24} />
              </div>
              <div>
                <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">Total Data Points</p>
                <h3 className="text-3xl font-black text-slate-800 mt-1">{data.by_severity?.length || 0}</h3>
              </div>
            </div>
          </div>

          {/* Alerts Table */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-5 border-b border-slate-100 flex justify-between items-center bg-slate-50/50">
              <h3 className="font-bold text-slate-800">Recent Fire Alerts</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>
                    <th className="px-6 py-4 font-semibold">Alert Title</th>
                    <th className="px-6 py-4 font-semibold">Severity</th>
                    <th className="px-6 py-4 font-semibold">Status</th>
                    <th className="px-6 py-4 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.recent_alerts && data.recent_alerts.map((alert) => (
                    <tr key={alert.id} className="hover:bg-slate-50 transition-colors">
                      <td className="px-6 py-4 font-medium text-slate-800">{alert.title}</td>
                      <td className="px-6 py-4">
                        <span className={`px-2.5 py-1 rounded-full text-xs font-bold uppercase tracking-wide
                          ${alert.severity === 'critical' ? 'bg-red-100 text-red-700' : 
                            alert.severity === 'high' ? 'bg-orange-100 text-orange-700' : 
                            'bg-yellow-100 text-yellow-700'}`}>
                          {alert.severity}
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        {alert.acknowledged ? (
                          <span className="text-emerald-600 flex items-center gap-1 text-xs font-bold"><CheckCircle size={14}/> Acknowledged</span>
                        ) : (
                          <span className="text-slate-400 flex items-center gap-1 text-xs font-bold"><AlertTriangle size={14}/> Pending</span>
                        )}
                      </td>
                      <td className="px-6 py-4 text-right">
                        {!alert.acknowledged && (
                          <button 
                            onClick={() => handleAcknowledge(alert.id)}
                            className="px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-bold rounded-lg transition-colors border border-emerald-200"
                          >
                            Acknowledge
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                  {(!data.recent_alerts || data.recent_alerts.length === 0) && (
                    <tr>
                      <td colSpan="4" className="px-6 py-8 text-center text-slate-500">
                        No recent alerts found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}