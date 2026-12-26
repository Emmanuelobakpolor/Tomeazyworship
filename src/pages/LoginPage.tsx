import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { Lock } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { Button, Field, Input } from '../components/ui';
import { BrandMark, Seal, Watermark } from '../components/Brand';
import { BRAND } from '../brand';

export function AuthShell({ children, subtitle }: { children: React.ReactNode; subtitle: string }) {
  return (
    <div className="flex min-h-screen bg-slate-900 text-slate-100">
      {/* Brand panel */}
      <aside className="relative hidden w-[44%] max-w-[620px] flex-col justify-between overflow-hidden bg-brand-950 p-12 lg:flex">
        <Watermark size={760} opacity={0.06} className="-right-56 -bottom-52" />
        <div className="relative h-1 w-16 rounded-full bg-emerald-500" />
        <div className="relative">
          <Seal size={112} />
          <h1 className="mt-8 font-display text-[64px] leading-[0.95] font-semibold text-white">{BRAND.appName}</h1>
          <div className="mt-4 text-[13px] font-semibold tracking-[0.3em] text-emerald-400 uppercase">{BRAND.orgLine}</div>
          <p className="mt-10 max-w-sm font-display text-[22px] leading-snug text-brand-100/80 italic">
            “O come, let us worship and bow down: let us kneel before the LORD our maker.”
          </p>
          <p className="mt-2 text-xs tracking-[0.2em] text-brand-200/60 uppercase">Psalm 95:6</p>
        </div>
        <div className="relative text-xs text-brand-200/50">Works fully offline · Your data stays on this computer</div>
      </aside>

      {/* Form */}
      <main className="relative flex flex-1 items-center justify-center overflow-hidden p-6">
        <div className="w-full max-w-sm">
          <div className="mb-8 lg:hidden">
            <BrandMark size="md" />
          </div>
          <h2 className="text-2xl font-semibold text-white">{subtitle}</h2>
          <div className="mt-1 mb-7 h-0.5 w-10 rounded-full bg-brand-500" />
          {children}
        </div>
      </main>
    </div>
  );
}

export default function LoginPage() {
  const { login, user, ready, needsSetup } = useAuth();
  const nav = useNavigate();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (ready && needsSetup) return <Navigate to="/setup" replace />;
  if (ready && user) return <Navigate to="/" replace />;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const ok = await login(username, password);
    setBusy(false);
    if (ok) nav('/', { replace: true });
    else setError('Incorrect username or password.');
  }

  return (
    <AuthShell subtitle="Sign in">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Username">
          <Input autoFocus value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required />
        </Field>
        <Field label="Password">
          <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
        </Field>
        {error && <div className="rounded-lg bg-red-500/15 px-3 py-2 text-sm text-red-300">{error}</div>}
        <Button type="submit" variant="primary" size="lg" className="w-full" disabled={busy}>
          <Lock size={16} /> {busy ? 'Signing in…' : 'Sign in'}
        </Button>
      </form>
    </AuthShell>
  );
}
