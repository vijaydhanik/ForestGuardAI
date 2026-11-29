import { Leaf, LayoutDashboard, Map, Activity, Info, Bell, ShieldCheck, X, ClipboardCheck, Menu } from 'lucide-react';

const links = [
  ['Overview', LayoutDashboard, 'Dashboard summary'],
  ['Live map', Map, 'Satellite observations'],
  ['Risk assessment', ClipboardCheck, 'Select area & assess'],
  ['Risk guide', Activity, 'Risk levels & safety'],
  ['Model & data', Info, 'Model transparency'],
  ['Alerts', Bell, 'Observed fire alerts'],
  ['Admin', ShieldCheck, 'Administration']
];

export default function Sidebar({ active, setActive, open, setOpen }) {
  return (
    <>
      <aside className={`fixed lg:sticky top-0 z-40 h-screen w-[260px] shrink-0 bg-[#102b22] text-white px-4 py-5 flex flex-col transition-transform duration-300 ease-in-out overflow-y-auto ${open ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}>
        <div className="flex items-center gap-3 px-2 pb-6 border-b border-white/10 shrink-0">
          <div className="w-10 h-10 rounded-xl bg-emerald-400/15 flex items-center justify-center">
            <Leaf className="text-emerald-300" size={22} />
          </div>
          <div>
            <div className="font-bold text-[15px] tracking-wide">ForestGuard <span className="text-emerald-300">AI</span></div>
            <div className="text-[9px] tracking-[.15em] text-emerald-100/50 mt-1">INDIA WILDFIRE</div>
          </div>
          <button className="ml-auto lg:hidden text-white/70 hover:text-white" onClick={() => setOpen(false)}>
            <X size={20} />
          </button>
        </div>

        <nav className="space-y-1.5 flex-1 mt-6">
          {links.map(([label, Icon, desc]) => (
            <button key={label} onClick={() => setActive(label)} className={`group w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left transition-all ${active === label ? 'bg-emerald-400 text-[#102b22] shadow-lg shadow-black/10' : 'text-emerald-50/70 hover:text-white hover:bg-white/[.07]'}`}>
              <Icon size={18} strokeWidth={active === label ? 2.5 : 1.8} />
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] font-semibold">{label}</span>
                <span className={`block text-[10px] mt-0.5 ${active === label ? 'text-[#102b22]/65' : 'text-emerald-100/35'}`}>{desc}</span>
              </span>
            </button>
          ))}
        </nav>

        <div className="mt-6 rounded-2xl border border-white/10 bg-white/[.04] p-4 shrink-0">
          <div className="flex items-center gap-2 text-emerald-200 text-[11px] font-bold tracking-wide">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" /> SYSTEM CONNECTION
          </div>
          <p className="text-[11px] text-white/45 mt-2 leading-5">Live data appears when the Django API is available.</p>
        </div>
      </aside>

      {open && <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-30 lg:hidden transition-opacity" onClick={() => setOpen(false)} />}
    </>
  );
}

export function MenuButton({ onClick }) {
  return (
    <button onClick={onClick} className="lg:hidden p-2 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-50">
      <Menu size={20} />
    </button>
  );
}