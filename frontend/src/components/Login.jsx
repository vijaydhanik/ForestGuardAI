import { useState } from 'react';
import { Mail, LoaderCircle, User, Check, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import { getAuthErrorMessage } from '../utils/authErrors';
import { isValidEmail, validatePassword, PASSWORD_RULES } from '../utils/validation';
import AuthLayout from './AuthLayout';
import PasswordInput from './PasswordInput';
import GoogleIcon from './GoogleIcon';

export default function Login() {
  const { login, signup, loginWithGoogle, resetPassword } = useAuth();

  // 'login', 'signup', or 'forgot'
  const [view, setView] = useState('login');

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [resetMessage, setResetMessage] = useState('');

  const fail = (err) => {
    const msg = getAuthErrorMessage(err);
    setError(msg);
    toast.error(msg);
  };

  const switchView = (newView) => {
    setView(newView);
    setError('');
    setResetMessage('');
    setPassword('');
    setConfirmPassword('');
  };

  // --- HANDLERS (sab real Firebase calls) ---

  const handleLogin = async (e) => {
    e.preventDefault();
    setError('');
    if (!isValidEmail(email)) return setError('Please enter a valid email address.');
    if (!password) return setError('Please enter your password.');

    setLoading(true);
    try {
      const user = await login({ email, password, remember });
      if (user.emailVerified) toast.success('Welcome back!');
      else toast('Please verify your email to continue.', { icon: '📧' });
      // Redirect router khud karega (PublicRoute / ProtectedRoute)
    } catch (err) {
      fail(err);
    } finally {
      setLoading(false);
    }
  };

  const handleSignup = async (e) => {
    e.preventDefault();
    setError('');
    if (name.trim().length < 2) return setError('Please enter your full name.');
    if (!isValidEmail(email)) return setError('Please enter a valid email address.');
    if (!validatePassword(password))
      return setError('Password must meet all the requirements listed below.');
    if (password !== confirmPassword) return setError('Passwords do not match.');

    setLoading(true);
    try {
      await signup({ name, email, password });
      toast.success('Account created! Verification email sent.');
    } catch (err) {
      fail(err);
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleAuth = async () => {
    setError('');
    setLoading(true);
    try {
      await loginWithGoogle();
      toast.success('Signed in with Google');
    } catch (err) {
      fail(err);
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async (e) => {
    e.preventDefault();
    setError('');
    if (!isValidEmail(email)) return setError('Please enter a valid email address.');

    setLoading(true);
    try {
      await resetPassword(email);
      setResetMessage(`If an account exists for ${email.trim()}, a password reset link has been sent. Check your inbox and spam folder.`);
      toast.success('Reset link sent');
    } catch (err) {
      fail(err);
    } finally {
      setLoading(false);
    }
  };

  const inputCls =
    'w-full pl-10 pr-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500 outline-none';
  const btnCls =
    'w-full bg-emerald-600 hover:bg-emerald-700 text-white font-semibold py-2.5 rounded-lg flex items-center justify-center gap-2 transition-colors disabled:opacity-70';
  const Spinner = <LoaderCircle className="animate-spin" size={20} />;

  const subtitle = {
    login: 'Sign in to access the platform',
    signup: 'Create a new account',
    forgot: 'Reset your password',
  }[view];

  return (
    <AuthLayout title="ForestGuard AI" subtitle={subtitle}>
      {/* --- 1. LOGIN VIEW --- */}
      {view === 'login' && (
        <>
          <form onSubmit={handleLogin} className="space-y-4" noValidate>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Email Address</label>
              <div className="relative">
                <Mail className="absolute left-3 top-3 text-slate-400" size={18} />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                  className={inputCls}
                  placeholder="you@example.com"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Password</label>
              <PasswordInput
                value={password}
                onChange={setPassword}
                autoComplete="current-password"
                placeholder="••••••••"
              />
            </div>

            <div className="flex items-center justify-between text-sm">
              <label className="flex items-center gap-2 text-slate-600">
                <input
                  type="checkbox"
                  checked={remember}
                  onChange={(e) => setRemember(e.target.checked)}
                  className="rounded text-emerald-600 focus:ring-emerald-500"
                />
                Remember me
              </label>
              <button type="button" onClick={() => switchView('forgot')} className="text-emerald-600 hover:underline">
                Forgot password?
              </button>
            </div>

            {error && <p className="text-red-500 text-sm text-center bg-red-50 p-2 rounded">{error}</p>}

            <button type="submit" disabled={loading} className={btnCls}>
              {loading ? Spinner : 'Sign In'}
            </button>
          </form>

          <div className="text-center text-sm text-slate-600">
            Don't have an account?{' '}
            <button onClick={() => switchView('signup')} className="text-emerald-600 font-semibold hover:underline">
              Create one
            </button>
          </div>
        </>
      )}

      {/* --- 2. SIGN UP VIEW --- */}
      {view === 'signup' && (
        <>
          <form onSubmit={handleSignup} className="space-y-4" noValidate>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Full Name</label>
              <div className="relative">
                <User className="absolute left-3 top-3 text-slate-400" size={18} />
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  autoComplete="name"
                  className={inputCls}
                  placeholder="Your full name"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Email Address</label>
              <div className="relative">
                <Mail className="absolute left-3 top-3 text-slate-400" size={18} />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                  className={inputCls}
                  placeholder="you@example.com"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Password</label>
              <PasswordInput
                value={password}
                onChange={setPassword}
                autoComplete="new-password"
                placeholder="Create a strong password"
              />
              {password && (
                <ul className="mt-2 grid grid-cols-1 gap-1">
                  {PASSWORD_RULES.map((r) => {
                    const ok = r.test(password);
                    return (
                      <li key={r.id} className={`flex items-center gap-2 text-xs ${ok ? 'text-emerald-600' : 'text-slate-400'}`}>
                        {ok ? <Check size={14} /> : <X size={14} />} {r.label}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Confirm Password</label>
              <PasswordInput
                value={confirmPassword}
                onChange={setConfirmPassword}
                autoComplete="new-password"
                placeholder="Re-enter your password"
              />
              {confirmPassword && password !== confirmPassword && (
                <p className="text-xs text-red-500 mt-1">Passwords do not match.</p>
              )}
            </div>

            {error && <p className="text-red-500 text-sm text-center bg-red-50 p-2 rounded">{error}</p>}

            <button type="submit" disabled={loading} className={btnCls}>
              {loading ? Spinner : 'Sign Up'}
            </button>
          </form>

          <div className="text-center text-sm text-slate-600">
            Already have an account?{' '}
            <button onClick={() => switchView('login')} className="text-emerald-600 font-semibold hover:underline">
              Sign In
            </button>
          </div>
        </>
      )}

      {/* --- 3. FORGOT PASSWORD VIEW --- */}
      {view === 'forgot' && (
        <div className="space-y-4">
          {resetMessage ? (
            <div className="text-center space-y-4">
              <div className="bg-emerald-50 text-emerald-700 p-4 rounded-lg text-sm">{resetMessage}</div>
              <button onClick={() => switchView('login')} className="text-emerald-600 font-semibold hover:underline">
                Back to Login
              </button>
            </div>
          ) : (
            <form onSubmit={handleForgotPassword} className="space-y-4" noValidate>
              <p className="text-sm text-slate-500 text-center">
                Enter your registered email address and we'll send you a link to reset your password.
              </p>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Email Address</label>
                <div className="relative">
                  <Mail className="absolute left-3 top-3 text-slate-400" size={18} />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className={inputCls}
                    placeholder="you@example.com"
                  />
                </div>
              </div>
              {error && <p className="text-red-500 text-sm text-center bg-red-50 p-2 rounded">{error}</p>}
              <button type="submit" disabled={loading} className={btnCls}>
                {loading ? Spinner : 'Send Reset Link'}
              </button>
              <div className="text-center pt-2">
                <button type="button" onClick={() => switchView('login')} className="text-sm text-slate-500 hover:text-emerald-600">
                  Back to Sign In
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* Divider and Google Button (Only on Login/Signup views) */}
      {view !== 'forgot' && (
        <>
          <div className="relative flex items-center">
            <div className="flex-grow border-t border-slate-300"></div>
            <span className="flex-shrink-0 mx-4 text-slate-400 text-sm">or</span>
            <div className="flex-grow border-t border-slate-300"></div>
          </div>

          <button
            onClick={handleGoogleAuth}
            disabled={loading}
            className="w-full flex items-center justify-center gap-3 bg-white border border-slate-300 text-slate-700 font-semibold py-2.5 rounded-lg hover:bg-slate-50 transition-colors disabled:opacity-70"
          >
            <GoogleIcon /> Continue with Google
          </button>
        </>
      )}
    </AuthLayout>
  );
}
