// PLACEHOLDER: apna asli Dashboard component yahan laga dena.
// Yahan sirf logged-in user ka data aata hai (profile = users/{uid}).
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function Dashboard() {
  const { user, profile, logout } = useAuth();
  return (
    <div className="min-h-screen bg-[#f4f7f5] p-8">
      <div className="max-w-3xl mx-auto bg-white rounded-2xl shadow p-8 space-y-4">
        <h1 className="text-2xl font-bold text-slate-800">
          Welcome, {profile?.name || user.displayName || user.email}
        </h1>
        <p className="text-slate-500 text-sm">uid: {user.uid}</p>
        <div className="flex gap-3">
          <Link to="/profile" className="text-emerald-600 font-semibold hover:underline">Profile</Link>
          <button onClick={logout} className="text-red-600 font-semibold hover:underline">Log out</button>
        </div>
      </div>
    </div>
  );
}
