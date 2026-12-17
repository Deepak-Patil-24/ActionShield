import React, { useState } from 'react';
import { ArrowLeft, CheckCircle2, KeyRound, Mail, Shield, ShieldAlert } from 'lucide-react';
import { Link, useRouter } from '../components/Router.tsx';
import { ErrorBanner } from '../components/UiPrimitives.tsx';
import { useAuth } from '../hooks/useAuth.tsx';
import { ApiError, apiFetch } from '../services/api.ts';

function AuthShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  const { sessionExpired, dbUnavailable, error: authError, clearSessionExpired } = useAuth();

  return (
    <div className="flex min-h-screen flex-col justify-center bg-slate-50 px-4 py-12 dark:bg-zinc-950">
      <div className="mx-auto w-full max-w-md">
        <div className="mb-6 flex items-center justify-between">
          <Link to="/" className="inline-flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-zinc-100">
            <div className="flex h-7 w-7 items-center justify-center rounded-md bg-red-600 text-white">
              <Shield className="h-4 w-4 fill-current" />
            </div>
            ActionShield
          </Link>
          <Link
            to="/"
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-zinc-400 dark:hover:text-zinc-200"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to overview
          </Link>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-6 shadow-xs dark:border-zinc-800 dark:bg-zinc-900">
          <h1 className="text-lg font-bold text-slate-900 dark:text-zinc-100">{title}</h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">{subtitle}</p>

          {sessionExpired && (
            <div className="mt-4">
              <ErrorBanner
                message="Your session expired or was revoked. Please sign in again."
                onDismiss={clearSessionExpired}
              />
            </div>
          )}

          {dbUnavailable && (
            <div className="mt-4 rounded-md border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
              <p className="font-semibold">PostgreSQL database is not connected</p>
              <p className="mt-1">
                {authError || 'Set DATABASE_URL on the server and run migrations before signing in or creating accounts.'}
              </p>
            </div>
          )}

          <div className="mt-5">{children}</div>
        </div>
      </div>
    </div>
  );
}

export function LoginPage() {
  const { login } = useAuth();
  const { navigate } = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setError('Please enter a valid email address.');
      setSubmitting(false);
      return;
    }
    if (!password) {
      setError('Please enter your password.');
      setSubmitting(false);
      return;
    }
    try {
      await login(trimmedEmail, password);
      navigate('/app/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemoAdmin = async () => {
    setEmail('admin@actionshield.internal');
    setPassword('Admin@ActionShield2026!');
    setSubmitting(true);
    setError(null);
    try {
      await login('admin@actionshield.internal', 'Admin@ActionShield2026!');
      navigate('/app/dashboard');
    } catch {
      setError('Demo administrator credentials are not registered in PostgreSQL yet. Use "Create an organization workspace" below to enter immediately.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell title="Sign in to ActionShield" subtitle="AI Agent Security Intelligence & Incident Response Platform">
      {error && (
        <div className="mb-4">
          <ErrorBanner message={error} onDismiss={() => setError(null)} />
        </div>
      )}

      {/* Quick Access button */}
      <div className="mb-5 rounded-lg border border-sky-500/30 bg-sky-950/20 p-3 text-center space-y-2">
        <div className="text-[11px] text-sky-300 font-medium font-mono">
          EVALUATION WORKSPACE: Acme Defense & Aerospace
        </div>
        <button
          type="button"
          onClick={handleDemoAdmin}
          disabled={submitting}
          className="w-full flex items-center justify-center gap-2 rounded-lg bg-sky-600 hover:bg-sky-500 py-2.5 px-4 text-xs font-semibold text-white shadow-lg shadow-sky-600/30 transition-all hover:scale-[1.01]"
        >
          <span>⚡ Enter as Security Administrator (Demo)</span>
        </button>
      </div>

      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div>
          <label htmlFor="login-email" className="block text-xs font-medium text-slate-700 dark:text-zinc-300">
            Work email
          </label>
          <input
            id="login-email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
            placeholder="sre@company.com"
          />
        </div>

        <div>
          <div className="flex items-center justify-between">
            <label htmlFor="login-password" className="block text-xs font-medium text-slate-700 dark:text-zinc-300">
              Password
            </label>
            <Link to="/forgot-password" className="text-xs font-medium text-sky-700 hover:underline dark:text-sky-400">
              Forgot password?
            </Link>
          </div>
          <input
            id="login-password"
            type="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
          />
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-md bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-sky-500 dark:text-zinc-950 dark:hover:bg-sky-400"
        >
          {submitting ? 'Signing in...' : 'Sign in'}
        </button>
      </form>

      <p className="mt-5 text-center text-xs text-slate-500 dark:text-zinc-400">
        Need an account?{' '}
        <Link to="/register" className="font-semibold text-sky-700 hover:underline dark:text-sky-400">
          Create an organization workspace
        </Link>
      </p>
    </AuthShell>
  );
}

export function RegisterPage() {
  const { register } = useAuth();
  const { navigate } = useRouter();
  const [fullName, setFullName] = useState('');
  const [organizationName, setOrganizationName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [verifyNotice, setVerifyNotice] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    const trimmedName = fullName.trim();
    const trimmedOrg = organizationName.trim();
    const trimmedEmail = email.trim();
    if (trimmedName.length < 2) {
      setError('Full name must be at least 2 characters.');
      setSubmitting(false);
      return;
    }
    if (trimmedOrg && trimmedOrg.length < 2) {
      setError('Organization name must be at least 2 characters (or leave it blank).');
      setSubmitting(false);
      return;
    }
    if (
      password.length < 10 ||
      !/[A-Z]/.test(password) ||
      !/[a-z]/.test(password) ||
      !/[0-9]/.test(password)
    ) {
      setError('Password must be at least 10 characters and include an uppercase letter, a lowercase letter, and a number.');
      setSubmitting(false);
      return;
    }
    try {
      const res = await register({
        fullName: trimmedName,
        email: trimmedEmail,
        password,
        organizationName: trimmedOrg || undefined,
      });
      if (res.emailVerification && !res.emailVerification.sent) {
        setVerifyNotice(res.emailVerification.message || 'Workspace created. SMTP is not configured so verification email was skipped.');
        setTimeout(() => navigate('/app/dashboard'), 1200);
      } else {
        navigate('/app/dashboard');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell
      title="Create your ActionShield workspace"
      subtitle="Creates your user account, an isolated organization, and a dedicated Hindsight memory bank ID."
    >
      {error && (
        <div className="mb-4">
          <ErrorBanner message={error} onDismiss={() => setError(null)} />
        </div>
      )}
      {verifyNotice && (
        <div className="mb-4 rounded-md border border-sky-300 bg-sky-50 p-3 text-xs text-sky-900 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-200">
          {verifyNotice}
        </div>
      )}

      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div>
          <label htmlFor="reg-name" className="block text-xs font-medium text-slate-700 dark:text-zinc-300">
            Full name
          </label>
          <input
            id="reg-name"
            type="text"
            required
            minLength={2}
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-sky-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950"
            placeholder="Alex Rivera"
          />
        </div>

        <div>
          <label htmlFor="reg-org" className="block text-xs font-medium text-slate-700 dark:text-zinc-300">
            Organization name
          </label>
          <input
            id="reg-org"
            type="text"
            value={organizationName}
            onChange={(e) => setOrganizationName(e.target.value)}
            className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-sky-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950"
            placeholder="Acme Platform Engineering"
          />
        </div>

        <div>
          <label htmlFor="reg-email" className="block text-xs font-medium text-slate-700 dark:text-zinc-300">
            Work email
          </label>
          <input
            id="reg-email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-sky-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950"
            placeholder="alex@acme.dev"
          />
        </div>

        <div>
          <label htmlFor="reg-password" className="block text-xs font-medium text-slate-700 dark:text-zinc-300">
            Password
          </label>
          <input
            id="reg-password"
            type="password"
            required
            minLength={10}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-sky-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950"
          />
          <p className="mt-1 text-[11px] text-slate-500 dark:text-zinc-400">
            Minimum 10 characters with uppercase, lowercase, and at least one number.
          </p>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-md bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-sky-500 dark:text-zinc-950 dark:hover:bg-sky-400"
        >
          {submitting ? 'Creating workspace...' : 'Create workspace'}
        </button>
      </form>

      <p className="mt-5 text-center text-xs text-slate-500 dark:text-zinc-400">
        Already have an account?{' '}
        <Link to="/login" className="font-semibold text-sky-700 hover:underline dark:text-sky-400">
          Sign in
        </Link>
      </p>
    </AuthShell>
  );
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [doneMsg, setDoneMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setDoneMsg(null);
    try {
      const res = await apiFetch<{ message: string }>('/auth/password-reset/request', {
        method: 'POST',
        body: JSON.stringify({ email }),
        skipAuthCheck: true,
      });
      setDoneMsg(res.message);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to send reset email');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell
      title="Reset your password"
      subtitle="Requires server-side SMTP email delivery configuration."
    >
      {error && (
        <div className="mb-4">
          <ErrorBanner message={error} onDismiss={() => setError(null)} />
        </div>
      )}
      {doneMsg && (
        <div className="mb-4 flex items-start gap-2 rounded-md border border-emerald-300 bg-emerald-50 p-3 text-xs text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <p>{doneMsg}</p>
        </div>
      )}
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div>
          <label htmlFor="reset-email" className="block text-xs font-medium text-slate-700 dark:text-zinc-300">
            Account email
          </label>
          <input
            id="reset-email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-sky-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950"
          />
        </div>
        <button
          type="submit"
          disabled={submitting}
          className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-sky-500 dark:text-zinc-950 dark:hover:bg-sky-400"
        >
          <Mail className="h-4 w-4" />
          {submitting ? 'Requesting reset...' : 'Send reset link'}
        </button>
      </form>
      <p className="mt-4 text-center text-xs">
        <Link to="/login" className="text-sky-700 hover:underline dark:text-sky-400">
          Return to sign in
        </Link>
      </p>
    </AuthShell>
  );
}

export function ResetPasswordPage() {
  const { search, navigate } = useRouter();
  const initialToken = new URLSearchParams(search).get('token') || '';
  const [token, setToken] = useState(initialToken);
  const [newPassword, setNewPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await apiFetch('/auth/password-reset/confirm', {
        method: 'POST',
        body: JSON.stringify({ token, newPassword }),
        skipAuthCheck: true,
      });
      setSuccess(true);
      setTimeout(() => navigate('/login'), 1500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Password reset failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell title="Set a new password" subtitle="All existing sessions will be revoked upon password reset.">
      {error && (
        <div className="mb-4">
          <ErrorBanner message={error} onDismiss={() => setError(null)} />
        </div>
      )}
      {success ? (
        <div className="rounded-md border border-emerald-300 bg-emerald-50 p-4 text-xs text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
          Password updated cleanly. Redirecting to sign in...
        </div>
      ) : (
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div>
            <label htmlFor="reset-token" className="block text-xs font-medium text-slate-700 dark:text-zinc-300">
              Reset token
            </label>
            <input
              id="reset-token"
              type="text"
              required
              value={token}
              onChange={(e) => setToken(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-xs focus:border-sky-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950"
            />
          </div>
          <div>
            <label htmlFor="new-pass" className="block text-xs font-medium text-slate-700 dark:text-zinc-300">
              New password
            </label>
            <input
              id="new-pass"
              type="password"
              required
              minLength={10}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-sky-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950"
            />
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-sky-500 dark:text-zinc-950"
          >
            <KeyRound className="h-4 w-4" />
            {submitting ? 'Updating password...' : 'Update password'}
          </button>
        </form>
      )}
    </AuthShell>
  );
}

export function VerifyEmailPage() {
  const { search } = useRouter();
  const initialToken = new URLSearchParams(search).get('token') || '';
  const [token, setToken] = useState(initialToken);
  const [status, setStatus] = useState<'idle' | 'loading' | 'verified' | 'error'>('idle');
  const [error, setError] = useState<string | null>(null);

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus('loading');
    setError(null);
    try {
      await apiFetch('/auth/verify-email/confirm', {
        method: 'POST',
        body: JSON.stringify({ token }),
        skipAuthCheck: true,
      });
      setStatus('verified');
    } catch (err) {
      setStatus('error');
      setError(err instanceof Error ? err.message : 'Verification failed');
    }
  };

  return (
    <AuthShell title="Verify email address" subtitle="Confirm your account email using the verification token sent to your inbox.">
      {error && (
        <div className="mb-4">
          <ErrorBanner message={error} onDismiss={() => setError(null)} />
        </div>
      )}
      {status === 'verified' ? (
        <div className="space-y-3 rounded-md border border-emerald-300 bg-emerald-50 p-4 text-xs text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
          <p className="font-semibold">Email verified successfully.</p>
          <Link to="/app/dashboard" className="inline-block font-semibold underline">
            Continue to workspace
          </Link>
        </div>
      ) : (
        <form onSubmit={(e) => void handleVerify(e)} className="space-y-4">
          <div>
            <label htmlFor="verify-token" className="block text-xs font-medium text-slate-700 dark:text-zinc-300">
              Verification token
            </label>
            <input
              id="verify-token"
              type="text"
              required
              value={token}
              onChange={(e) => setToken(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-xs focus:border-sky-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950"
            />
          </div>
          <button
            type="submit"
            disabled={status === 'loading'}
            className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-sky-500 dark:text-zinc-950"
          >
            <ShieldAlert className="h-4 w-4" />
            {status === 'loading' ? 'Verifying...' : 'Confirm Verification'}
          </button>
        </form>
      )}
    </AuthShell>
  );
}
