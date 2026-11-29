import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { applyActionCode, verifyPasswordResetCode, confirmPasswordReset } from 'firebase/auth';
import { LoaderCircle, CheckCircle2, AlertTriangle } from 'lucide-react';
import toast from 'react-hot-toast';
import { auth } from '../firebase';
import { getAuthErrorMessage } from '../utils/authErrors';
import { validatePassword, PASSWORD_RULES } from '../utils/validation';
import AuthLayout from '../components/AuthLayout';
import PasswordInput from '../components/PasswordInput';

// Firebase email links yahan aate hain: /auth-action?mode=resetPassword|verifyEmail&oobCode=...
export default function AuthAction() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const mode = params.get('mode');
  const oobCode = params.get('oobCode');

  const [status, setStatus] = useState('loading'); // loading | ready | done | error
  const [message, setMessage] = useState('');
  const [accountEmail, setAccountEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!oobCode || !mode) {
      setStatus('error');
      setMessage('This link is invalid. Please request a new one.');
      return;
    }
    (async () => {
      try {
        if (mode === 'verifyEmail') {
          await applyActionCode(auth, oobCode);
          if (auth.currentUser) await auth.currentUser.reload();
          setStatus('done');
          setMessage('Your email has been verified. You can now sign in.');
        } else if (mode === 'resetPassword') {
          const email = await verifyPasswordResetCode(auth, oobCode);
          setAccountEmail(email);
          setStatus('ready');
        } else {
          setStatus('error');
          setMessage('Unsupported action.');
        }
      } catch (err) {
        setStatus('error');
        setMessage(getAuthErrorMessage(err));
      }
    })();
  }, [mode, oobCode]);

  const handleReset = async (e) => {
    e.preventDefault();
    if (!validatePassword(password)) return toast.error('Password does not meet all requirements.');
    if (password !== confirm) return toast.error('Passwords do not match.');
    setSubmitting(true);
    try {
      await confirmPasswordReset(auth, oobCode, password);
      toast.success('Password updated. Please sign in with your new password.');
      navigate('/login', { replace: true });
    } catch (err) {
      toast.error(getAuthErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  if (status === 'loading') {
    return (
      <AuthLayout title="ForestGuard AI">
        <div className="flex justify-center py-6">
          <LoaderCircle className="animate-spin text-emerald-600" size={32} />
        </div>
      </AuthLayout>
    );
  }

  if (status === 'error' || status === 'done') {
    const ok = status === 'done';
    return (
      <AuthLayout title={ok ? 'All set' : 'Link problem'}>
        <div className="text-center space-y-4">
          {ok ? <CheckCircle2 className="mx-auto text-emerald-600" size={40} /> : <AlertTriangle className="mx-auto text-amber-500" size={40} />}
          <p className="text-sm text-slate-600">{message}</p>
          <Link to={ok ? '/' : '/login'} className="inline-block text-emerald-600 font-semibold hover:underline">
            {ok ? 'Continue' : 'Back to Login'}
          </Link>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="Set a new password" subtitle={accountEmail}>
      <form onSubmit={handleReset} className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">New password</label>
          <PasswordInput value={password} onChange={setPassword} autoComplete="new-password" placeholder="New password" />
          {password && (
            <ul className="mt-2 space-y-1">
              {PASSWORD_RULES.map((r) => (
                <li key={r.id} className={`text-xs ${r.test(password) ? 'text-emerald-600' : 'text-slate-400'}`}>
                  {r.test(password) ? '✓' : '•'} {r.label}
                </li>
              ))}
            </ul>
          )}
        </div>
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">Confirm new password</label>
          <PasswordInput value={confirm} onChange={setConfirm} autoComplete="new-password" placeholder="Re-enter new password" />
        </div>
        <button
          type="submit"
          disabled={submitting}
          className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-semibold py-2.5 rounded-lg flex items-center justify-center gap-2 disabled:opacity-70"
        >
          {submitting ? <LoaderCircle className="animate-spin" size={20} /> : 'Update password'}
        </button>
      </form>
    </AuthLayout>
  );
}
