import { useEffect, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { MailCheck, LoaderCircle } from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import { getAuthErrorMessage } from '../utils/authErrors';
import AuthLayout from '../components/AuthLayout';
import FullScreenLoader from '../components/FullScreenLoader';

export default function VerifyEmail() {
  const { user, loading, resendVerification, refreshUser, logout } = useAuth();
  const navigate = useNavigate();
  const [cooldown, setCooldown] = useState(0);
  const [sending, setSending] = useState(false);
  const [checking, setChecking] = useState(false);

  // Har 5 sec me check karo ki user ne email verify kiya ya nahi
  useEffect(() => {
    if (!user || user.emailVerified) return;
    const id = setInterval(async () => {
      const u = await refreshUser();
      if (u?.emailVerified) {
        toast.success('Email verified!');
        navigate('/', { replace: true });
      }
    }, 5000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.uid, user?.emailVerified]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(id);
  }, [cooldown]);

  if (loading) return <FullScreenLoader />;
  if (!user) return <Navigate to="/login" replace />;
  if (user.emailVerified) return <Navigate to="/" replace />;

  const handleResend = async () => {
    setSending(true);
    try {
      await resendVerification();
      toast.success('Verification email sent again.');
      setCooldown(60);
    } catch (err) {
      toast.error(getAuthErrorMessage(err));
    } finally {
      setSending(false);
    }
  };

  const handleCheck = async () => {
    setChecking(true);
    try {
      const u = await refreshUser();
      if (u?.emailVerified) {
        toast.success('Email verified!');
        navigate('/', { replace: true });
      } else {
        toast.error('Email not verified yet. Please click the link in your inbox.');
      }
    } finally {
      setChecking(false);
    }
  };

  return (
    <AuthLayout title="Verify your email" subtitle="One last step before you can continue">
      <div className="text-center space-y-4">
        <div className="mx-auto w-14 h-14 bg-emerald-50 rounded-full flex items-center justify-center">
          <MailCheck className="text-emerald-600" size={28} />
        </div>
        <p className="text-sm text-slate-600">
          We sent a verification link to <span className="font-semibold text-slate-800">{user.email}</span>.
          Open it, then come back here. Check spam if you don't see it.
        </p>

        <button
          onClick={handleCheck}
          disabled={checking}
          className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-semibold py-2.5 rounded-lg flex items-center justify-center gap-2 disabled:opacity-70"
        >
          {checking ? <LoaderCircle className="animate-spin" size={20} /> : "I've verified my email"}
        </button>

        <button
          onClick={handleResend}
          disabled={sending || cooldown > 0}
          className="w-full border border-slate-300 text-slate-700 font-semibold py-2.5 rounded-lg hover:bg-slate-50 flex items-center justify-center gap-2 disabled:opacity-60"
        >
          {sending ? <LoaderCircle className="animate-spin" size={20} /> : cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend verification email'}
        </button>

        <button onClick={logout} className="text-sm text-slate-500 hover:text-emerald-600">
          Use a different account
        </button>
      </div>
    </AuthLayout>
  );
}
