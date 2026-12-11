import * as React from 'react';
import { useNavigate } from 'react-router-dom';
import { Lock, Mail, ShieldCheck, ArrowLeft } from 'lucide-react';
import { useAuth } from '@/app/providers/AuthProvider';
import { apiFetch, ApiClientError } from '@/api/client';
import { Button } from '@/components/ui/Button';
import { Input, Label } from '@/components/ui/FormControls';

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [mode, setMode] = React.useState<'login' | 'forgot'>('login');
  const [identifier, setIdentifier] = React.useState('owner@viaztyres.com');
  const [password, setPassword] = React.useState('Viaz@2026');
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [forgotMsg, setForgotMsg] = React.useState<string | null>(null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await login(identifier, password);
      navigate('/', { replace: true });
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to sign in');
    } finally {
      setLoading(false);
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setForgotMsg(null);
    setLoading(true);
    try {
      const res = await apiFetch<{ message: string }>('/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ identifier }),
      });
      setForgotMsg(res.message);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to process request');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#F5F6F7] px-4 pt-[calc(2rem+env(safe-area-inset-top))] pb-[calc(2rem+env(safe-area-inset-bottom))]">
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-card">
        <div className="flex items-center justify-between bg-[#141A21] px-6 py-4 text-white">
          <img src="/viaz-logo.png" alt="Viaz Tyres Limited" className="h-9 w-auto object-contain" />
          <div className="text-right">
            <p className="text-xs font-semibold text-white">Marketing ERP</p>
            <p className="text-[10px] uppercase tracking-wider text-[#FF6900]">Excellence Unbeatable</p>
          </div>
        </div>
        <div className="p-7">

        {mode === 'login' ? (
          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <Label htmlFor="identifier">Email or Phone Number</Label>
              <div className="relative mt-1">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#68717D]" />
                <Input
                  id="identifier"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="owner@viaztyres.com or 9825000001"
                  autoComplete="username"
                  className="pl-9"
                  required
                />
              </div>
            </div>
            <div>
              <Label htmlFor="password">Password</Label>
              <div className="relative mt-1">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#68717D]" />
                <Input
                  id="password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  autoComplete="current-password"
                  className="pl-9"
                  required
                />
              </div>
            </div>

            {error && (
              <div className="rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#B91C1C]">
                {error}
              </div>
            )}

            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? 'Signing in...' : 'Sign In to Console'}
            </Button>

            <div className="flex items-center justify-between pt-1 text-xs">
              <button
                type="button"
                onClick={() => {
                  setMode('forgot');
                  setError(null);
                }}
                className="font-medium text-[#F47721] hover:underline"
              >
                Forgot password?
              </button>
              <span className="flex items-center gap-1 text-[#68717D]">
                <ShieldCheck className="h-3.5 w-3.5" /> Role-based access
              </span>
            </div>

            <div className="mt-4 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-[11px] text-[#68717D]">
              <p className="font-semibold text-[#202832]">Quick-Fill Role (Password: Viaz@2026)</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {[
                  { label: 'Owner', email: 'owner@viaztyres.com' },
                  { label: 'Manager', email: 'manager@viaztyres.com' },
                  { label: 'Accounts', email: 'accounts@viaztyres.com' },
                  { label: 'Staff', email: 'arjun@viaztyres.com' },
                ].map((preset) => (
                  <button
                    key={preset.email}
                    type="button"
                    onClick={() => {
                      setIdentifier(preset.email);
                      setPassword('Viaz@2026');
                    }}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      identifier === preset.email
                        ? 'border-[#FF6900] bg-[#FFF3EA] text-[#C2530A]'
                        : 'border-[#E2E8F0] bg-white text-[#475569] hover:bg-[#F1F5F9]'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
          </form>
        ) : (
          <form onSubmit={handleForgot} className="space-y-4">
            <p className="text-xs text-[#68717D]">
              Enter your registered email or phone number to request password reset instructions.
            </p>
            <div>
              <Label htmlFor="forgot-id">Email or Phone</Label>
              <Input
                id="forgot-id"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="owner@viaztyres.com"
                className="mt-1"
                required
              />
            </div>
            {forgotMsg && (
              <div className="rounded-md border border-[#BBF7D0] bg-[#ECFDF5] px-3 py-2 text-xs text-[#15803D]">
                {forgotMsg}
              </div>
            )}
            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? 'Submitting...' : 'Request Reset'}
            </Button>
            <button
              type="button"
              onClick={() => setMode('login')}
              className="flex items-center gap-1 text-xs font-medium text-[#68717D] hover:text-[#202832]"
            >
              <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} /> Back to Sign In
            </button>
          </form>
        )}
        </div>
      </div>
      <p className="mt-4 text-center text-[11px] text-[#68717D]">
        Viaz Tyres Limited • 605, Shilp Business Gateway, Chharodi, Ahmedabad - 382481
      </p>
    </div>
  );
}
