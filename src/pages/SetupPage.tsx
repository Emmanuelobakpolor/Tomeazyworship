import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { createUser, useAuth } from '../lib/auth';
import { seedStarterContent } from '../lib/seed';
import { saveTheme } from '../lib/settings';
import { Button, Field, Input, Toggle } from '../components/ui';
import { AuthShell } from './LoginPage';
import { BRAND } from '../brand';
import { ConnectForm } from '../components/CloudSync';
import { Cloud } from 'lucide-react';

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

  if (ready && !needsSetup) return <Navigate to="/login" replace />;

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
          ← Back to setting up a new library
        </button>
      </AuthShell>
    );

  return (
    <AuthShell subtitle="Welcome — let's get set up">
      <button
        type="button"
        onClick={() => setJoining(true)}
        className="mb-5 flex w-full items-center gap-3 rounded-lg border border-slate-700 bg-slate-800/50 p-3 text-left text-sm hover:border-brand-400"
      >
        <Cloud size={18} className="shrink-0 text-brand-300" />
        <span>
          <span className="block font-medium text-white">Another computer is already set up?</span>
          <span className="text-slate-400">Connect to the church server and download everything.</span>
        </span>
      </button>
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
