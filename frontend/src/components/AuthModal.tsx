import { KeyRound, ShieldCheck, UserPlus, X } from 'lucide-react';
import { FormEvent, useEffect, useRef, useState } from 'react';
import { useTrainStore } from '../store/useTrainStore';

export function AuthModal() {
  const isOpen = useTrainStore((s) => s.isAuthModalOpen);
  const setOpen = useTrainStore((s) => s.setAuthModalOpen);
  const login = useTrainStore((s) => s.login);
  const register = useTrainStore((s) => s.register);
  const demoLogin = useTrainStore((s) => s.demoLogin);

  const dialogRef = useRef<HTMLDialogElement>(null);
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (isOpen && !dlg.open) {
      setError(null);
      dlg.showModal();
    } else if (!isOpen && dlg.open) {
      dlg.close();
    }
  }, [isOpen]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (mode === 'login') {
        await login(email, password);
      } else {
        await register(email, fullName, password);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemo = async () => {
    setError(null);
    setSubmitting(true);
    try {
      await demoLogin();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Demo login failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="auth-dialog-title"
      onCancel={(e) => {
        e.preventDefault();
        setOpen(false);
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) setOpen(false);
      }}
      className="m-auto w-full max-w-md rounded-lg border border-[#E2DDD3] bg-[#FFFFFF] p-0 text-[#18181B]"
    >
      <div className="flex items-center justify-between border-b border-[#E2DDD3] bg-[#F7F5F0] px-5 py-3.5">
        <div>
          <h1 id="auth-dialog-title" className="text-base font-bold text-[#18181B]">
            Sign in to reserve seats
          </h1>
          <p className="text-xs text-[#57534E]">
            Authenticated sessions own 5-minute seat holds and confirmed PNRs.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="Close sign in dialog"
          className="rounded p-1 text-[#57534E] hover:bg-[#E2DDD3]/60 hover:text-[#18181B]"
        >
          <X className="h-4 w-4" strokeWidth={1.5} />
        </button>
      </div>

      <div className="space-y-4 p-5">
        <div className="rounded-md border border-[#1E3A5F]/20 bg-[#F7F5F0] p-3.5">
          <div className="mb-2 flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1E3A5F]">
              <ShieldCheck className="h-4 w-4" strokeWidth={1.5} />
              Instant Evaluator Access
            </span>
            <span className="tabular-mono text-[11px] text-[#57534E]">demo@railview.in</span>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={handleDemo}
            className="w-full rounded-md bg-[#1E3A5F] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#162C49] disabled:opacity-60"
          >
            Continue as Demo Traveler (1-Click)
          </button>
        </div>

        <div className="grid grid-cols-2 rounded-md border border-[#E2DDD3] bg-[#EFECE6] p-0.5 text-xs font-semibold">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`rounded py-1.5 transition-colors ${
              mode === 'login' ? 'bg-white text-[#18181B]' : 'text-[#57534E] hover:text-[#18181B]'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError(null);
            }}
            className={`rounded py-1.5 transition-colors ${
              mode === 'register'
                ? 'bg-white text-[#18181B]'
                : 'text-[#57534E] hover:text-[#18181B]'
            }`}
          >
            Create Account
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded border border-[#B91C1C]/30 bg-[#FEF2F2] px-3 py-2 text-xs font-medium text-[#B91C1C]"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          {mode === 'register' && (
            <div>
              <label htmlFor="auth-name" className="mb-1 block text-xs font-semibold text-[#18181B]">
                Full Name
              </label>
              <input
                id="auth-name"
                type="text"
                required
                minLength={2}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Priya Nair"
                className="w-full rounded-md border border-[#E2DDD3] bg-white px-3 py-2 text-sm text-[#18181B] focus:border-[#1E3A5F] focus:outline-none"
              />
            </div>
          )}

          <div>
            <label htmlFor="auth-email" className="mb-1 block text-xs font-semibold text-[#18181B]">
              Email Address
            </label>
            <input
              id="auth-email"
              type="email"
              required
              autoFocus
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="passenger@example.com"
              className="w-full rounded-md border border-[#E2DDD3] bg-white px-3 py-2 text-sm text-[#18181B] focus:border-[#1E3A5F] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="auth-password"
              className="mb-1 block text-xs font-semibold text-[#18181B]"
            >
              Password
            </label>
            <input
              id="auth-password"
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 6 characters"
              className="w-full rounded-md border border-[#E2DDD3] bg-white px-3 py-2 text-sm text-[#18181B] focus:border-[#1E3A5F] focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-[#1E3A5F] bg-white px-4 py-2 text-xs font-semibold text-[#1E3A5F] transition-colors hover:bg-[#F7F5F0] disabled:opacity-60"
          >
            {mode === 'login' ? (
              <>
                <KeyRound className="h-3.5 w-3.5" strokeWidth={1.5} />
                Sign In with Email
              </>
            ) : (
              <>
                <UserPlus className="h-3.5 w-3.5" strokeWidth={1.5} />
                Register &amp; Continue
              </>
            )}
          </button>
        </form>
      </div>
    </dialog>
  );
}
