import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, LoaderCircle, LogOut, Mail, CheckCircle2, Circle } from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import { getAuthErrorMessage } from '../utils/authErrors';
import GoogleIcon from '../components/GoogleIcon';

export default function Profile() {
  const { user, profile, updateName, linkGoogle, logout } = useAuth();
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const [linking, setLinking] = useState(false);

  useEffect(() => {
    setName(profile?.name || user?.displayName || '');
  }, [profile?.name, user?.displayName]);

  const providerIds = user.providerData.map((p) => p.providerId);
  const hasPassword = providerIds.includes('password');
  const hasGoogle = providerIds.includes('google.com');
  const photo = profile?.photoURL || user.photoURL;

  const handleSave = async (e) => {
    e.preventDefault();
    if (name.trim().length < 2) return toast.error('Please enter a valid name.');
    setSaving(true);
    try {
      await updateName(name);
      toast.success('Profile updated');
    } catch (err) {
      toast.error(getAuthErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleLink = async () => {
    setLinking(true);
    try {
      await linkGoogle();
      toast.success('Google account connected');
    } catch (err) {
      toast.error(getAuthErrorMessage(err));
    } finally {
      setLinking(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    toast.success('Logged out');
  };

  return (
    <div className="min-h-screen bg-[#f4f7f5] px-4 py-8">
      <div className="max-w-2xl mx-auto space-y-6">
        <Link to="/" className="inline-flex items-center gap-2 text-sm text-slate-600 hover:text-emerald-600">
          <ArrowLeft size={16} /> Back to dashboard
        </Link>

        <div className="bg-white rounded-2xl shadow-xl p-6 sm:p-8 space-y-8">
          <div className="flex items-center gap-4">
            {photo ? (
              <img src={photo} alt="" referrerPolicy="no-referrer" className="w-16 h-16 rounded-full object-cover" />
            ) : (
              <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-700 text-2xl font-bold flex items-center justify-center">
                {(name || user.email || '?').charAt(0).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <h1 className="text-xl font-bold text-slate-800 truncate">{profile?.name || user.displayName || 'Your profile'}</h1>
              <p className="text-sm text-slate-500 truncate">{user.email}</p>
            </div>
          </div>

          {/* Profile details */}
          <form onSubmit={handleSave} className="space-y-4">
            <h2 className="font-semibold text-slate-800">Profile details</h2>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Full name</label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500 outline-none"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Email</label>
              <input value={user.email} disabled className="w-full px-4 py-2 border border-slate-200 rounded-lg bg-slate-50 text-slate-500" />
            </div>
            <button
              type="submit"
              disabled={saving}
              className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold px-5 py-2.5 rounded-lg flex items-center gap-2 disabled:opacity-70"
            >
              {saving ? <LoaderCircle className="animate-spin" size={18} /> : 'Save changes'}
            </button>
          </form>

          {/* Connected accounts */}
          <div className="space-y-3">
            <h2 className="font-semibold text-slate-800">Connected accounts</h2>

            <div className="flex items-center justify-between border border-slate-200 rounded-lg p-4">
              <div className="flex items-center gap-3">
                <Mail className="text-slate-500" size={20} />
                <div>
                  <p className="text-sm font-medium text-slate-800">Email & password</p>
                  <p className="text-xs text-slate-500">{hasPassword ? 'Enabled' : 'Not set'}</p>
                </div>
              </div>
              {hasPassword ? <CheckCircle2 className="text-emerald-600" size={20} /> : <Circle className="text-slate-300" size={20} />}
            </div>

            <div className="flex items-center justify-between border border-slate-200 rounded-lg p-4">
              <div className="flex items-center gap-3">
                <GoogleIcon size={20} />
                <div>
                  <p className="text-sm font-medium text-slate-800">Google</p>
                  <p className="text-xs text-slate-500">{hasGoogle ? 'Connected' : 'Not connected'}</p>
                </div>
              </div>
              {hasGoogle ? (
                <CheckCircle2 className="text-emerald-600" size={20} />
              ) : (
                <button
                  onClick={handleLink}
                  disabled={linking}
                  className="text-sm font-semibold text-emerald-600 border border-emerald-200 hover:bg-emerald-50 px-3 py-1.5 rounded-lg flex items-center gap-2 disabled:opacity-70"
                >
                  {linking ? <LoaderCircle className="animate-spin" size={16} /> : 'Connect'}
                </button>
              )}
            </div>
          </div>

          <button
            onClick={handleLogout}
            className="w-full sm:w-auto border border-red-200 text-red-600 hover:bg-red-50 font-semibold px-5 py-2.5 rounded-lg flex items-center justify-center gap-2"
          >
            <LogOut size={18} /> Log out
          </button>
        </div>
      </div>
    </div>
  );
}
