import { useEffect, useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { createUser, useAuth } from '../lib/auth';
import { seedStarterContent } from '../lib/seed';
import { saveTheme } from '../lib/settings';
import { Button, Field, Input, Toggle } from '../components/ui';
import { AuthShell } from './LoginPage';
import { BRAND } from '../brand';
import { ConnectForm, useSyncStatus } from '../components/CloudSync';
import { DEFAULT_SERVER_URL, engine } from '../lib/sync';
import { Loader2, Lock } from 'lucide-react';

export default function SetupPage() {
  const { ready, needsSetup, refresh, login } = useAuth();
  const nav = useNavigate();
  const [churchName, setChurchName] = useState<string>(BRAND.orgName);
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [samples, setSamples] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [joining, setJoining] = useState(false);
  // 'signin' = the church already has a library on the server; 'setup' = start a new one on this computer.
  const [mode, setMode] = useState<'signin' | 'setup'>(DEFAULT_SERVER_URL ? 'signin' : 'setup');
  const [siUser, setSiUser] = useState('');
  const [siPass, setSiPass] = useState('');
  const [siError, setSiError] = useState<string | null>(null);
  const [siBusy, setSiBusy] = useState(false);
  const sync = useSyncStatus();

  // Open on "Set up" only when the church server is reachable and still empty.
  useEffect(() => {
    if (!DEFAULT_SERVER_URL) return;
    engine
      .serverStatus(DEFAULT_SERVER_URL)
      .then((st) => !st.initialized && setMode('setup'))
      .catch(() => {});
  }, []);

  if (ready && !needsSetup && !siBusy) return <Navigate to="/login" replace />;

  async function signIn(e: FormEvent) {
    e.preventDefault();
    setSiError(null);
    setSiBusy(true);
    try {
      const st = await engine.serverStatus(DEFAULT_SERVER_URL);
      if (!st.initialized) throw new Error('There is no church library on the server yet. Choose “Set up” to create it.');
      await engine.connect({ serverUrl: DEFAULT_SERVER_URL, username: siUser, password: siPass, mode: 'download' });
      await login(siUser, siPass);
      await refresh();
      nav('/', { replace: true });
    } catch (err) {
      setSiError(err instanceof Error ? err.message : String(err));
    } finally {
      setSiBusy(false);
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (password !== confirm) return setError('Passwords do not match.');
    setBusy(true);
    try {
      await createUser({ username, displayName: displayName || 'Administrator', role: 'admin', password });
      const name = churchName.trim() || BRAND.orgName;
      if (samples) await seedStarterContent(name);
      else await saveTheme({ churchName: name });
      await refresh();
      await login(username, password);
      nav('/', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  if (joining)
    return (
      <AuthShell subtitle="Use the church’s existing library">
        <ConnectForm
          fresh
          onConnected={() => {
            void refresh().then(() => nav('/login', { replace: true }));
          }}
        />
        <button type="button" onClick={() => setJoining(false)} className="mt-4 text-sm text-slate-400 hover:text-white">
          ← Back
        </button>
      </AuthShell>
    );

  const tabs = DEFAULT_SERVER_URL ? (
    <div className="mb-6 grid grid-cols-2 rounded-lg border border-slate-700 bg-slate-800/50 p-1 text-sm font-medium" role="tablist">
      {(['signin', 'setup'] as const).map((m) => (
        <button
          key={m}
          type="button"
          role="tab"
          aria-selected={mode === m}
          onClick={() => setMode(m)}
          className={`rounded-md py-1.5 ${mode === m ? 'bg-brand-600 text-white shadow' : 'text-slate-400 hover:text-white'}`}
        >
          {m === 'signin' ? 'Sign in' : 'Set up'}
        </button>
      ))}
    </div>
  ) : null;

  if (mode === 'signin' && DEFAULT_SERVER_URL)
    return (
      <AuthShell subtitle="Sign in">
        {tabs}
        <form onSubmit={signIn} className="space-y-4">
          <Field label="Username">
            <Input autoFocus value={siUser} onChange={(e) => setSiUser(e.target.value)} autoComplete="username" required disabled={siBusy} />
          </Field>
          <Field label="Password">
            <Input type="password" value={siPass} onChange={(e) => setSiPass(e.target.value)} autoComplete="current-password" required disabled={siBusy} />
          </Field>
          {siError && <div className="rounded-lg bg-red-500/15 px-3 py-2 text-sm text-red-300">{siError}</div>}
          <Button type="submit" variant="primary" size="lg" className="w-full" disabled={siBusy}>
            {siBusy ? <Loader2 size={16} className="animate-spin" /> : <Lock size={16} />}
            {siBusy ? (sync.progress ?? 'Signing in…') : 'Sign in'}
          </Button>
          <p className="text-xs leading-relaxed text-slate-500">
            First time on this computer? Signing in downloads the church’s songs, programmes and media, so it can take a minute.
          </p>
        </form>
        <button type="button" onClick={() => setJoining(true)} className="mt-6 text-xs text-slate-500 hover:text-slate-300">
          Use a different server address
        </button>
      </AuthShell>
    );

  return (
    <AuthShell subtitle="Welcome — let's get set up">
      {tabs}
      {!tabs && (
      <button
        type="button"
        onClick={() => setJoining(true)}
        className="mb-5 flex w-full items-center gap-3 rounded-lg border border-slate-700 bg-slate-800/50 p-3 text-left text-sm hover:border-brand-400"
      >
        <Lock size={18} className="shrink-0 text-brand-300" />
        <span>
          <span className="block font-medium text-white">Another computer is already set up?</span>
          <span className="text-slate-400">Connect to the church server and download everything.</span>
        </span>
      </button>
      )}
      <form onSubmit={submit} className="space-y-4">
        <Field label="Church name">
          <Input autoFocus value={churchName} onChange={(e) => setChurchName(e.target.value)} placeholder="e.g. RCCG Tabernacle of Mercy" />
        </Field>
        <div className="border-t border-slate-800 pt-4 text-xs font-semibold tracking-wider text-slate-400 uppercase">Administrator account</div>
        <Field label="Your name">
          <Input value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="e.g. Pastor John" />
        </Field>
        <Field label="Username">
          <Input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Password">
            <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" required />
          </Field>
          <Field label="Confirm">
            <Input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" required />
          </Field>
        </div>
        <Toggle checked={samples} onChange={setSamples} label="Add the hymn library (76 hymns) and a sample service" />
        {error && <div className="rounded-lg bg-red-500/15 px-3 py-2 text-sm text-red-300">{error}</div>}
        <Button type="submit" variant="primary" size="lg" className="w-full" disabled={busy}>
          {busy ? 'Setting up…' : 'Create account & start'}
        </Button>
      </form>
    </AuthShell>
  );
}
