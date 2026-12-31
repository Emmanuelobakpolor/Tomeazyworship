import { useEffect, useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import { Loader2, UserPlus } from 'lucide-react';
import { createUser, useAuth } from '../lib/auth';
import { db } from '../lib/db';
import { seedStarterContent } from '../lib/seed';
import { saveTheme } from '../lib/settings';
import { DEFAULT_SERVER_URL, engine, getSyncConfig } from '../lib/sync';
import { Button, Field, Input, Toggle } from '../components/ui';
import { useSyncStatus } from '../components/CloudSync';
import { AuthShell } from './LoginPage';
import { BRAND } from '../brand';

/**
 * /signup — create an administrator account.
 * With a church server: any number of admins can sign up with the church sign-up code.
 * Without one: sets up a library on this computer only (first run).
 */
export default function SignupPage() {
  const { ready, needsSetup, refresh, login } = useAuth();
  const nav = useNavigate();
  const sync = useSyncStatus();
  const server = DEFAULT_SERVER_URL || getSyncConfig()?.serverUrl || '';

  const [churchName, setChurchName] = useState<string>(BRAND.orgName);
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [code, setCode] = useState('');
  const [samples, setSamples] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // null = still checking; true = no church library on the server yet (this will be the first account)
  const [serverEmpty, setServerEmpty] = useState<boolean | null>(server ? null : true);
  const [replacesLocal, setReplacesLocal] = useState(false);

  useEffect(() => {
    if (!server) return;
    engine
      .serverStatus(server)
      .then((st) => setServerEmpty(!st.initialized))
      .catch(() => setServerEmpty(false));
    // A computer with its own (unsynced) library will switch to the church's library.
    if (!getSyncConfig()) void db.users.count().then((n) => setReplacesLocal(n > 0));
  }, [server]);

  // Local-only installs: sign-up is the one-time setup.
  if (!server && ready && !needsSetup && !busy) return <Navigate to="/login" replace />;

  const first = serverEmpty === true;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (password !== confirm) return setError('Passwords do not match.');
    setBusy(true);
    try {
      const name = churchName.trim() || BRAND.orgName;
      if (!server) {
        await createUser({ username, displayName: displayName || 'Administrator', role: 'admin', password });
        if (samples) await seedStarterContent(name);
        else await saveTheme({ churchName: name });
      } else {
        // First account on an empty server: prepare the starter library so it is uploaded with the account.
        if (first && (await db.songs.count()) === 0 && (await db.programmes.count()) === 0) {
          if (samples) await seedStarterContent(name);
          else await saveTheme({ churchName: name });
        }
        await engine.signup({ serverUrl: server, code, username, displayName, password });
      }
      await refresh();
      if (!(await login(username, password))) throw new Error('Account created, but signing in failed. Try signing in.');
      nav('/', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell subtitle={first && !server ? "Welcome — let's get set up" : 'Create an admin account'}>
      <form onSubmit={submit} className="space-y-4">
        {first && (
          <>
            <Field label="Church name">
              <Input value={churchName} onChange={(e) => setChurchName(e.target.value)} placeholder="e.g. RCCG Tabernacle of Mercy" disabled={busy} />
            </Field>
            <div className="border-t border-slate-800 pt-4 text-xs font-semibold tracking-wider text-slate-400 uppercase">Your account</div>
          </>
        )}
        <Field label="Your name">
          <Input autoFocus value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="e.g. Pastor John" required disabled={busy} />
        </Field>
        <Field label="Username" hint="Letters, numbers, dots or dashes. Used to sign in.">
          <Input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required disabled={busy} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Password">
            <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" required disabled={busy} />
          </Field>
          <Field label="Confirm">
            <Input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" required disabled={busy} />
          </Field>
        </div>
        {server && (
          <Field label="Church sign-up code" hint="Ask your church administrator. It stops strangers from creating admin accounts.">
            <Input value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" required disabled={busy} />
          </Field>
        )}
        {first && <Toggle checked={samples} onChange={setSamples} label="Add the hymn library (76 hymns) and a sample service" />}
        {replacesLocal && !first && (
          <p className="rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
            This computer will switch to the church’s shared library. Its current songs and settings will be replaced.
          </p>
        )}
        {error && <div className="rounded-lg bg-red-500/15 px-3 py-2 text-sm text-red-300">{error}</div>}
        <Button type="submit" variant="primary" size="lg" className="w-full" disabled={busy || serverEmpty === null}>
          {busy ? <Loader2 size={16} className="animate-spin" /> : <UserPlus size={16} />}
          {busy ? (sync.progress ?? 'Creating your account…') : 'Create account'}
        </Button>
      </form>
      {(server || !needsSetup) && (
        <p className="mt-6 text-sm text-slate-400">
          Already have an account?{' '}
          <Link to="/login" className="font-medium text-brand-300 hover:text-white">
            Sign in
          </Link>
        </p>
      )}
    </AuthShell>
  );
}
