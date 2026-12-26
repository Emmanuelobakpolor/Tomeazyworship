import { useEffect, useState } from 'react';
import { Cloud, CloudOff, Loader2, RefreshCw, TriangleAlert } from 'lucide-react';
import { DEFAULT_SERVER_URL, engine, type SyncStatus } from '../lib/sync';
import { Button, Field, Input, confirmAction } from './ui';

export function useSyncStatus(): SyncStatus {
  const [s, setS] = useState(engine.status);
  useEffect(() => engine.subscribe(setS), []);
  return s;
}

function timeAgo(t: number | null): string {
  if (!t) return 'never';
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  return new Date(t).toLocaleString();
}

/** Small status line for the sidebar. Hidden when this computer isn't connected. */
export function SyncIndicator() {
  const s = useSyncStatus();
  const [, tick] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => tick((n) => n + 1), 30_000);
    return () => window.clearInterval(t);
  }, []);
  if (s.state === 'disconnected') return null;
  const { icon, text, cls } =
    s.state === 'syncing'
      ? { icon: <Loader2 size={13} className="animate-spin" />, text: 'Syncing…', cls: 'text-slate-400' }
      : s.state === 'offline'
        ? { icon: <CloudOff size={13} />, text: s.pending ? `Offline · ${s.pending} to send` : 'Offline · working locally', cls: 'text-amber-300/90' }
        : s.state === 'error'
          ? { icon: <TriangleAlert size={13} />, text: 'Sync problem', cls: 'text-red-300' }
          : { icon: <Cloud size={13} />, text: `Synced ${timeAgo(s.lastSync)}`, cls: 'text-slate-500' };
  return (
    <button
      onClick={() => void engine.syncNow()}
      title={s.error ?? 'Sync now'}
      className={`flex w-full items-center gap-1.5 rounded-md px-2 py-1 text-left text-[11px] hover:bg-slate-800 ${cls}`}
    >
      {icon} <span className="truncate">{text}</span>
    </button>
  );
}

type Step = 'url' | 'upload' | 'download';

/**
 * Connect this computer to the church server.
 * `fresh` = used from the first-run screen (no local data yet): only "download" is offered.
 */
export function ConnectForm({ fresh, onConnected }: { fresh?: boolean; onConnected: (mode: 'upload' | 'download') => void }) {
  const [url, setUrl] = useState(DEFAULT_SERVER_URL);
  const [step, setStep] = useState<Step>('url');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const status = useSyncStatus();

  async function check() {
    setError(null);
    setBusy('Checking server…');
    try {
      const st = await engine.serverStatus(url);
      if (st.initialized) setStep('download');
      else if (fresh) setError('This server is empty. Set up this computer first, then connect it in Settings → Cloud sync to upload your data.');
      else if (!st.setupEnabled) setError('This server is empty but has no SETUP_CODE set. Add one in Railway → Variables, then try again.');
      else setStep('upload');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function connect() {
    setError(null);
    if (step === 'download' && !fresh && !confirmAction("This computer's songs, programmes, media and accounts will be replaced by the church server's data. Continue?")) return;
    setBusy(step === 'upload' ? 'Uploading this computer’s data…' : 'Downloading the church’s data…');
    try {
      await engine.connect({ serverUrl: url, username, password, setupCode: code, mode: step as 'upload' | 'download' });
      onConnected(step as 'upload' | 'download');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void (step === 'url' ? check() : connect());
      }}
      className="space-y-4"
    >
      <Field label="Server address" hint="Your Railway URL, for example https://tom-worship-server.up.railway.app">
        <Input value={url} onChange={(e) => { setUrl(e.target.value); setStep('url'); }} placeholder="https://…up.railway.app" required disabled={!!busy} />
      </Field>
      {step === 'upload' && (
        <>
          <p className="rounded-lg bg-brand-500/10 p-3 text-sm text-brand-200">
            The server is empty. Everything on this computer will be uploaded and become the church’s shared library.
          </p>
          <Field label="Setup code" hint="The SETUP_CODE you set in Railway. Only needed this once.">
            <Input value={code} onChange={(e) => setCode(e.target.value)} required disabled={!!busy} />
          </Field>
          <Field label="Your username and password on this computer" hint="Used to sign this computer in after the upload.">
            <div className="flex gap-2">
              <Input value={username} onChange={(e) => setUsername(e.target.value)} placeholder="Username" autoComplete="username" required disabled={!!busy} />
              <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password" autoComplete="current-password" required disabled={!!busy} />
            </div>
          </Field>
        </>
      )}
      {step === 'download' && (
        <Field label="Sign in with your church account" hint="The same username and password you use on the main computer.">
          <div className="flex gap-2">
            <Input value={username} onChange={(e) => setUsername(e.target.value)} placeholder="Username" autoComplete="username" required disabled={!!busy} />
            <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password" autoComplete="current-password" required disabled={!!busy} />
          </div>
        </Field>
      )}
      {error && <div className="rounded-lg bg-red-500/10 p-3 text-sm text-red-300">{error}</div>}
      <Button type="submit" variant="primary" disabled={!!busy}>
        {busy ? <Loader2 size={16} className="animate-spin" /> : <Cloud size={16} />}
        {busy ? (status.progress ?? busy) : step === 'url' ? 'Continue' : step === 'upload' ? 'Upload and connect' : 'Connect'}
      </Button>
    </form>
  );
}

/** Settings → Cloud sync */
export function CloudSyncTab({ onDownloaded }: { onDownloaded: () => void }) {
  const s = useSyncStatus();
  const [msg, setMsg] = useState<string | null>(null);

  if (s.state === 'disconnected')
    return (
      <div className="rounded-xl border border-slate-800 bg-slate-900 p-5">
        <h3 className="font-semibold text-white">Connect to the church server</h3>
        <p className="mt-0.5 mb-4 text-sm text-slate-400">
          Keeps songs, programmes, announcements, media and accounts the same on every computer, with a copy stored safely online. The app keeps
          working without internet and catches up when it’s back.
        </p>
        <ConnectForm
          onConnected={(mode) => {
            if (mode === 'download') onDownloaded();
            else setMsg('Connected. This computer’s library is now on the server.');
          }}
        />
        {msg && <p className="mt-3 text-sm text-emerald-300">{msg}</p>}
      </div>
    );

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-slate-800 bg-slate-900 p-5">
        <h3 className="font-semibold text-white">Connected</h3>
        <dl className="mt-3 grid grid-cols-[9rem_1fr] gap-y-2 text-sm">
          <dt className="text-slate-500">Server</dt>
          <dd className="truncate text-slate-200">{s.serverUrl}</dd>
          <dt className="text-slate-500">Signed in as</dt>
          <dd className="text-slate-200">{s.user?.displayName} ({s.user?.username})</dd>
          <dt className="text-slate-500">Last sync</dt>
          <dd className="text-slate-200">{timeAgo(s.lastSync)}</dd>
          <dt className="text-slate-500">Waiting to send</dt>
          <dd className="text-slate-200">{s.pending === 0 ? 'Nothing — all up to date' : `${s.pending} change${s.pending === 1 ? '' : 's'}`}</dd>
          <dt className="text-slate-500">Status</dt>
          <dd className={s.state === 'error' ? 'text-red-300' : s.state === 'offline' ? 'text-amber-300' : 'text-slate-200'}>
            {s.state === 'syncing' ? (s.progress ?? 'Syncing…') : s.state === 'offline' ? 'Offline — changes are saved on this computer' : s.state === 'error' ? s.error : 'OK'}
          </dd>
        </dl>
        <div className="mt-5 flex gap-2">
          <Button variant="primary" onClick={() => void engine.syncNow()} disabled={s.state === 'syncing'}>
            <RefreshCw size={16} className={s.state === 'syncing' ? 'animate-spin' : ''} /> Sync now
          </Button>
          <Button
            variant="ghost"
            onClick={() => {
              const warn = s.pending ? ` ${s.pending} change(s) have not been sent yet and will stay only on this computer.` : '';
              if (confirmAction(`Stop syncing this computer? Its data stays here.${warn}`)) void engine.disconnect();
            }}
          >
            <CloudOff size={16} /> Disconnect
          </Button>
        </div>
      </div>
      <p className="text-xs leading-relaxed text-slate-500">
        If two computers edit the same song at the same time, the most recent save wins. Media files are downloaded to every computer so
        services run without internet.
      </p>
    </div>
  );
}
