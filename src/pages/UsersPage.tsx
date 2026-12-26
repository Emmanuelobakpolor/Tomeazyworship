import { useCallback, useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Cloud, KeyRound, Laptop, LogOut, Plus, RefreshCw, ShieldCheck, Trash2, UserRound, Users } from 'lucide-react';
import { db } from '../lib/db';
import { MAX_ACCOUNTS, ROLE_LABELS, assertNotLastAdmin, createUser, setUserPassword, useAuth } from '../lib/auth';
import { engine, type ServerDevice } from '../lib/sync';
import type { Role, User } from '../lib/types';
import { Badge, Button, Card, Field, Input, Modal, PageHeader, Select, confirmAction } from '../components/ui';
import { useSyncStatus } from '../components/CloudSync';

function ago(t?: number | null): string {
  if (!t) return 'Never';
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 60) return 'Just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  if (s < 7 * 86400) return `${Math.round(s / 86400)} day${Math.round(s / 86400) === 1 ? '' : 's'} ago`;
  return new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

/** Online in the last 2 minutes (computers sync every 30 s while open). */
const isOnline = (d: ServerDevice) => Date.now() - d.lastSeen < 2 * 60_000;

function Stat({ icon, label, value, note }: { icon: React.ReactNode; label: string; value: string | number; note?: string }) {
  return (
    <Card className="p-4">
      <div className="flex items-center gap-2 text-xs font-medium tracking-wide text-slate-400 uppercase">
        {icon} {label}
      </div>
      <div className="mt-2 text-3xl leading-none font-semibold tabular-nums text-white">{value}</div>
      {note && <div className="mt-1.5 text-xs text-slate-500">{note}</div>}
    </Card>
  );
}

export default function UsersPage() {
  const { user: me, refresh } = useAuth();
  const users = useLiveQuery(() => db.users.toArray(), []);
  const sync = useSyncStatus();
  const connected = sync.state !== 'disconnected';
  const [devices, setDevices] = useState<ServerDevice[] | null>(null);
  const [devError, setDevError] = useState<string | null>(null);
  const [loadingDevices, setLoadingDevices] = useState(false);
  const [creating, setCreating] = useState(false);
  const [resetFor, setResetFor] = useState<User | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadDevices = useCallback(async () => {
    if (!connected) return setDevices(null);
    setLoadingDevices(true);
    setDevError(null);
    try {
      setDevices(await engine.listDevices());
    } catch (e) {
      setDevError((e as Error).message);
    } finally {
      setLoadingDevices(false);
    }
  }, [connected]);

  useEffect(() => {
    void loadDevices();
    const t = window.setInterval(() => void loadDevices(), 60_000);
    return () => window.clearInterval(t);
  }, [loadDevices]);

  const list = [...(users ?? [])].sort((a, b) => (a.role === b.role ? a.displayName.localeCompare(b.displayName) : a.role === 'admin' ? -1 : 1));
  const admins = list.filter((u) => u.role === 'admin').length;
  const devicesFor = (u: User) => devices?.filter((d) => d.userId === String(u.id)) ?? [];
  const nameOf = (userId: string) => list.find((u) => String(u.id) === userId)?.displayName ?? 'Deleted account';
  const onlineNow = devices?.filter(isOnline).length ?? 0;

  async function changeRole(u: User, role: Role) {
    setError(null);
    try {
      if (u.role === 'admin' && role !== 'admin') await assertNotLastAdmin(u.id!);
      await db.users.update(u.id!, { role });
      if (u.id === me?.id) await refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function remove(u: User) {
    setError(null);
    if (u.id === me?.id) return setError('You cannot delete your own account while signed in.');
    try {
      if (u.role === 'admin') await assertNotLastAdmin(u.id!);
      if (!confirmAction(`Remove ${u.displayName} (@${u.username})? They will no longer be able to sign in on any computer.`)) return;
      await db.users.delete(u.id!);
      for (const d of devicesFor(u)) await engine.revokeDevice(d.id).catch(() => {});
      void loadDevices();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function rename(u: User, displayName: string) {
    if (displayName.trim() && displayName !== u.displayName) {
      await db.users.update(u.id!, { displayName: displayName.trim() });
      if (u.id === me?.id) await refresh();
    }
  }

  async function signOutDevice(d: ServerDevice) {
    if (!confirmAction(`Sign out "${d.label ?? 'this computer'}" (${nameOf(d.userId)})? It will stop syncing until someone signs it in again.`)) return;
    try {
      await engine.revokeDevice(d.id);
      await loadDevices();
    } catch (e) {
      setDevError((e as Error).message);
    }
  }

  return (
    <div className="mx-auto max-w-6xl p-6">
      <PageHeader
        title="Users & Access"
        subtitle="Who can sign in to TOM Worship, and which computers are connected."
        actions={
          <Button variant="primary" onClick={() => setCreating(true)} disabled={list.length >= MAX_ACCOUNTS}>
            <Plus size={16} /> Add person
          </Button>
        }
      />

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat icon={<Users size={14} />} label="People with access" value={list.length} note={`Up to ${MAX_ACCOUNTS} accounts`} />
        <Stat icon={<ShieldCheck size={14} />} label="Administrators" value={admins} note="Full control" />
        <Stat icon={<UserRound size={14} />} label="Operators" value={list.length - admins} note="Edit content and present" />
        <Stat
          icon={<Laptop size={14} />}
          label="Computers signed in"
          value={connected ? (devices?.length ?? '…') : '—'}
          note={connected ? `${onlineNow} online now` : 'Connect Cloud sync to see'}
        />
      </div>

      <Card className="mb-6 overflow-hidden">
        <div className="border-b border-slate-800 px-5 py-3.5">
          <h2 className="font-semibold text-white">People</h2>
        </div>
        <div className="hidden grid-cols-[minmax(0,1.6fr)_13rem_8rem_8rem_auto] gap-4 border-b border-slate-800 bg-slate-950/40 px-5 py-2 text-[11px] font-semibold tracking-wider text-slate-500 uppercase md:grid">
          <div>Name</div>
          <div>Role</div>
          <div>Last sign-in</div>
          <div>Computers</div>
          <div className="w-[7.5rem]" />
        </div>
        {list.map((u) => {
          const ds = devicesFor(u);
          return (
            <div key={u.id} className="grid grid-cols-1 items-center gap-3 border-b border-slate-800/70 px-5 py-3 last:border-0 md:grid-cols-[minmax(0,1.6fr)_13rem_8rem_8rem_auto] md:gap-4">
              <div className="flex min-w-0 items-center gap-3">
                <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-bold ${u.role === 'admin' ? 'bg-brand-600 text-white' : 'bg-slate-700 text-slate-200'}`}>
                  {u.displayName.charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <input
                    defaultValue={u.displayName}
                    onBlur={(e) => rename(u, e.target.value)}
                    className="w-full truncate bg-transparent font-medium text-white outline-none focus:underline"
                    aria-label="Display name"
                  />
                  <div className="truncate text-xs text-slate-500">
                    @{u.username}
                    {u.id === me?.id && <span className="ml-1.5 text-emerald-400">· you</span>}
                    <span className="ml-1.5">· added {ago(u.createdAt).toLowerCase()}</span>
                  </div>
                </div>
              </div>
              <Select value={u.role} onChange={(e) => changeRole(u, e.target.value as Role)} aria-label={`Role for ${u.username}`}>
                {(Object.keys(ROLE_LABELS) as Role[]).map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </Select>
              <div className="text-sm text-slate-300">{ago(u.lastLoginAt)}</div>
              <div className="text-sm">
                {!connected ? (
                  <span className="text-slate-600">—</span>
                ) : ds.length === 0 ? (
                  <span className="text-slate-500">None</span>
                ) : (
                  <span className="flex items-center gap-1.5 text-slate-300">
                    {ds.some(isOnline) && <span className="h-2 w-2 rounded-full bg-emerald-400" title="Online now" />}
                    {ds.length}
                  </span>
                )}
              </div>
              <div className="flex gap-1">
                <Button size="sm" onClick={() => setResetFor(u)} title="Reset password">
                  <KeyRound size={14} /> Password
                </Button>
                <Button size="sm" variant="ghost" onClick={() => remove(u)} aria-label={`Remove ${u.username}`} title="Remove access">
                  <Trash2 size={14} />
                </Button>
              </div>
            </div>
          );
        })}
        {error && <div className="border-t border-slate-800 px-5 py-3 text-sm text-red-300">{error}</div>}
      </Card>

      <Card className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5">
          <div>
            <h2 className="font-semibold text-white">Connected computers</h2>
            <p className="text-xs text-slate-500">Computers signed in to the church server. Signing one out stops it syncing.</p>
          </div>
          {connected && (
            <Button size="sm" variant="ghost" onClick={() => void loadDevices()} disabled={loadingDevices}>
              <RefreshCw size={14} className={loadingDevices ? 'animate-spin' : ''} /> Refresh
            </Button>
          )}
        </div>
        {!connected ? (
          <div className="flex items-center gap-3 px-5 py-6 text-sm text-slate-400">
            <Cloud size={18} className="text-slate-500" /> This computer isn’t connected to the church server. Connect it in Settings → Cloud sync to see every computer.
          </div>
        ) : devError ? (
          <div className="px-5 py-4 text-sm text-red-300">{devError}</div>
        ) : !devices ? (
          <div className="px-5 py-4 text-sm text-slate-500">Loading…</div>
        ) : devices.length === 0 ? (
          <div className="px-5 py-4 text-sm text-slate-500">No computers signed in.</div>
        ) : (
          devices.map((d) => (
            <div key={d.id} className="flex flex-wrap items-center gap-4 border-b border-slate-800/70 px-5 py-3 last:border-0">
              <Laptop size={18} className="shrink-0 text-slate-500" />
              <div className="min-w-48 flex-1">
                <div className="flex items-center gap-2 text-sm font-medium text-white">
                  {d.label ?? 'Computer'}
                  {d.current && <Badge color="brand">This computer</Badge>}
                </div>
                <div className="text-xs text-slate-500">
                  {nameOf(d.userId)} · signed in {new Date(d.createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}
                </div>
              </div>
              <div className="flex w-36 items-center gap-1.5 text-sm">
                <span className={`h-2 w-2 rounded-full ${isOnline(d) ? 'bg-emerald-400' : 'bg-slate-600'}`} />
                <span className={isOnline(d) ? 'text-emerald-300' : 'text-slate-400'}>{isOnline(d) ? 'Online now' : ago(d.lastSeen)}</span>
              </div>
              {d.current ? (
                <span className="w-24 text-right text-xs text-slate-600">—</span>
              ) : (
                <Button size="sm" variant="ghost" onClick={() => void signOutDevice(d)} className="w-24">
                  <LogOut size={14} /> Sign out
                </Button>
              )}
            </div>
          ))
        )}
      </Card>

      {creating && <CreateUserModal onClose={() => setCreating(false)} />}
      {resetFor && <ResetPasswordModal user={resetFor} onClose={() => setResetFor(null)} />}
    </div>
  );
}

function CreateUserModal({ onClose }: { onClose: () => void }) {
  const [f, setF] = useState({ displayName: '', username: '', password: '', role: 'operator' as Role });
  const [error, setError] = useState<string | null>(null);
  async function save() {
    try {
      await createUser(f);
      onClose();
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <Modal open title="Add a person" onClose={onClose} footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Add person</Button></>}>
      <div className="space-y-4">
        <Field label="Full name"><Input autoFocus value={f.displayName} onChange={(e) => setF({ ...f, displayName: e.target.value })} /></Field>
        <Field label="Username"><Input value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} autoComplete="off" /></Field>
        <Field label="Password" hint="At least 6 characters."><Input type="password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} autoComplete="new-password" /></Field>
        <Field label="Role">
          <Select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as Role })}>
            {(Object.keys(ROLE_LABELS) as Role[]).map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
          </Select>
        </Field>
        {error && <div className="text-sm text-red-300">{error}</div>}
      </div>
    </Modal>
  );
}

function ResetPasswordModal({ user, onClose }: { user: User; onClose: () => void }) {
  const [pw, setPw] = useState('');
  const [error, setError] = useState<string | null>(null);
  async function save() {
    try {
      await setUserPassword(user.id!, pw);
      onClose();
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <Modal open title={`Reset password for ${user.displayName}`} onClose={onClose} footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Set password</Button></>}>
      <Field label="New password"><Input autoFocus type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" /></Field>
      {error && <div className="mt-3 text-sm text-red-300">{error}</div>}
    </Modal>
  );
}

