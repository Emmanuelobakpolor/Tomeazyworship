import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import { Loader2, Lock } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { Button, Field, Input } from '../components/ui';
import { BrandMark, Seal, Watermark } from '../components/Brand';
import { BRAND } from '../brand';
import { DEFAULT_SERVER_URL, engine, getSyncConfig } from '../lib/sync';
import { ConnectForm, useSyncStatus } from '../components/CloudSync';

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
  const { login, user, ready, needsSetup, refresh } = useAuth();
  const nav = useNavigate();
  const sync = useSyncStatus();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [otherServer, setOtherServer] = useState(false);
  const hasServer = !!DEFAULT_SERVER_URL || !!getSyncConfig();

  // A brand-new computer with no church server configured must set up a library first.
  if (ready && needsSetup && !hasServer) return <Navigate to="/signup" replace />;
  if (ready && user && !busy) return <Navigate to="/" replace />;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      let ok = !needsSetup && (await login(username, password));
      if (!ok && getSyncConfig()) {
        // The account may have been created on another computer: fetch the latest, then try again.
        await engine.syncNow();
        await refresh();
        ok = await login(username, password);
      } else if (!ok && needsSetup && DEFAULT_SERVER_URL) {
        // First time on this computer: sign in to the church server and download the library.
        const st = await engine.serverStatus(DEFAULT_SERVER_URL);
        if (!st.initialized) throw new Error('There is no church account yet. Create the first one on the Sign up page.');
        await engine.connect({ serverUrl: DEFAULT_SERVER_URL, username, password, mode: 'download' });
        ok = await login(username, password);
        await refresh();
      }
      if (ok) nav('/', { replace: true });
      else setError('Incorrect username or password.');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  if (otherServer)
    return (
      <AuthShell subtitle="Connect to a church server">
        <ConnectForm fresh onConnected={() => void refresh().then(() => setOtherServer(false))} />
        <button type="button" onClick={() => setOtherServer(false)} className="mt-4 text-sm text-slate-400 hover:text-white">
          ← Back to sign in
        </button>
      </AuthShell>
    );

  return (
    <AuthShell subtitle="Sign in">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Username">
          <Input autoFocus value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required disabled={busy} />
        </Field>
        <Field label="Password">
          <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required disabled={busy} />
        </Field>
        {error && <div className="rounded-lg bg-red-500/15 px-3 py-2 text-sm text-red-300">{error}</div>}
        <Button type="submit" variant="primary" size="lg" className="w-full" disabled={busy}>
          {busy ? <Loader2 size={16} className="animate-spin" /> : <Lock size={16} />}
          {busy ? (sync.progress ?? 'Signing in…') : 'Sign in'}
        </Button>
        {needsSetup && hasServer && (
          <p className="text-xs leading-relaxed text-slate-500">
            First time on this computer? Signing in downloads the church’s songs, programmes and media, so it can take a minute.
          </p>
        )}
      </form>
      {hasServer && (
        <p className="mt-6 text-sm text-slate-400">
          New administrator?{' '}
          <Link to="/signup" className="font-medium text-brand-300 hover:text-white">
            Create an account
          </Link>
        </p>
      )}
      {needsSetup && (
        <button type="button" onClick={() => setOtherServer(true)} className="mt-3 text-xs text-slate-500 hover:text-slate-300">
          Use a different server address
        </button>
      )}
    </AuthShell>
  );
}
