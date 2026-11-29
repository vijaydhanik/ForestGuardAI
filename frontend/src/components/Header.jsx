import { useState } from 'react';
import { Bell, ShieldCheck, X } from 'lucide-react';

export default function Header({ location, status }) {
  const [showStatus, setShowStatus] = useState(false);

  return (
    <header className="relative flex items-center justify-between gap-4 border-b border-slate-200/60 px-4 md:px-8 py-3 bg-white/90 backdrop-blur-md z-20 shrink-0">
      <div className="min-w-0">
        <div className="text-[10px] font-bold tracking-wider text-slate-400 uppercase">Monitoring Area</div>
        <div className="font-semibold text-sm md:text-base text-slate-800 truncate max-w-[60vw] md:max-w-xs">
          {location || 'Select a forest zone'}
        </div>
      </div>
      
      <div className="flex items-center gap-3 shrink-0">
        <span className="hidden md:flex items-center gap-2 text-xs font-medium text-emerald-800 bg-emerald-50 rounded-full px-3 py-1.5 border border-emerald-100">
          <ShieldCheck size={14} /> {status}
        </span>
        
        <button 
          type="button" 
          aria-label="Show system notifications" 
          aria-expanded={showStatus} 
          onClick={() => setShowStatus(v => !v)} 
          className="p-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 transition-colors"
        >
          <Bell size={18} />
        </button>
        
        <div className="w-9 h-9 rounded-full bg-[#102b22] text-white grid place-items-center text-xs font-bold shadow-sm" title="ForestGuard AI">
          FG
        </div>
      </div>

      {showStatus && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setShowStatus(false)} />
          <div className="absolute right-4 top-[calc(100%+8px)] z-50 w-72 rounded-xl border border-slate-200 bg-white p-4 shadow-xl">
            <div className="flex items-center justify-between mb-3">
              <b className="text-sm text-slate-800">System Status</b>
              <button aria-label="Close notifications" onClick={() => setShowStatus(false)} className="p-1 rounded-md hover:bg-slate-100 text-slate-500">
                <X size={16} />
              </button>
            </div>
            <p className="text-xs text-slate-600 bg-slate-50 p-2 rounded-lg border border-slate-100">
              <b>Weather:</b> {status}
            </p>
            <p className="text-xs text-slate-500 mt-3 leading-relaxed">
              NASA FIRMS status and prediction results are shown in their respective dashboard sections.
            </p>
          </div>
        </>
      )}
    </header>
  );
}