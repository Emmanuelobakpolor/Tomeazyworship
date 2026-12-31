/**
 * Offline-first sync with the TOM Worship server (Railway + Postgres).
 *
 * - Every local write is captured by Dexie hooks and queued in an "outbox" (localStorage).
 * - push(): uploads queued records (and media files) — server keeps the newest edit (last writer wins).
 * - pull(): downloads everything changed on the server since the last pull.
 * - The app never waits for the network: it always reads and writes the local database.
 */
import Dexie, { type Transaction } from 'dexie';
import { db } from './db';
import { releaseMediaUrl, setRemoteMediaFetcher } from './media';

export const SYNCED_TABLES = ['users', 'songs', 'categories', 'announcements', 'media', 'programmes', 'settings'] as const;
type SyncedTable = (typeof SYNCED_TABLES)[number];
const SYNCED_SETTINGS = new Set(['theme', 'prefs']);

export const DEFAULT_SERVER_URL = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/+$/, '') ?? '';

// ---------------------------------------------------------------------------------------------
// Ids: globally unique numbers, so records made on different computers never collide.
// (Date-based high bits + random low bits; stays below Number.MAX_SAFE_INTEGER until ~2100.)
export function newId(): number {
  const rand = crypto.getRandomValues(new Uint16Array(1))[0] & 0x7ff;
  return Date.now() * 2048 + rand;
}

// ---------------------------------------------------------------------------------------------
// Config & outbox (per computer, so they live in localStorage, not in the synced database).
interface SyncConfig {
  serverUrl: string;
  token: string;
  user: { id: string; username: string; displayName: string; role: string };
  lastRev: number;
  connectedAt: number;
}
const CONFIG_KEY = 'tom.sync';
const OUTBOX_KEY = 'tom.outbox';
const UPLOADED_KEY = 'tom.uploadedMedia';

export function getSyncConfig(): SyncConfig | null {
  try {
    return JSON.parse(localStorage.getItem(CONFIG_KEY) ?? 'null');
  } catch {
    return null;
  }
}
function saveConfig(c: SyncConfig | null) {
  if (c) localStorage.setItem(CONFIG_KEY, JSON.stringify(c));
  else localStorage.removeItem(CONFIG_KEY);
}

type Outbox = Record<string, number>; // "table:id" -> time it was marked
function readOutbox(): Outbox {
  try {
    return JSON.parse(localStorage.getItem(OUTBOX_KEY) ?? '{}');
  } catch {
    return {};
  }
}
function writeOutbox(o: Outbox) {
  localStorage.setItem(OUTBOX_KEY, JSON.stringify(o));
}
function readUploaded(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(UPLOADED_KEY) ?? '{}');
  } catch {
    return {};
  }
}

// ---------------------------------------------------------------------------------------------
// Hooks: capture local changes. Writes made while applying server data are marked "remote".
const remoteTx = new WeakSet<object>();
function isRemote(tx: Transaction | undefined): boolean {
  for (let t: Transaction | undefined = tx; t; t = t.parent) if (remoteTx.has(t)) return true;
  const cur = Dexie.currentTransaction;
  return !!cur && remoteTx.has(cur);
}

const pendingByTx = new WeakMap<object, string[]>();
function markDirty(tx: Transaction, key: string) {
  if (!getSyncConfig()) return; // not connected: nothing to send
  let list = pendingByTx.get(tx);
  if (!list) {
    list = [];
    pendingByTx.set(tx, list);
    const keys = list;
    tx.on('complete', () => {
      const o = readOutbox();
      const now = Date.now();
      for (const k of keys) o[k] = now;
      writeOutbox(o);
      engine.notifyLocalChange();
    });
  }
  list.push(key);
}

let hooksInstalled = false;
export function installSyncHooks() {
  if (hooksInstalled) return;
  hooksInstalled = true;
  for (const name of SYNCED_TABLES) {
    const table = db.table(name);
    const keyOf = (primKey: unknown, obj: Record<string, unknown> | undefined) =>
      name === 'settings' ? String(primKey ?? obj?.key) : String(primKey ?? obj?.id);
    const tracked = (key: string) => name !== 'settings' || SYNCED_SETTINGS.has(key);

    table.hook('creating', function (primKey, obj, tx) {
      if (isRemote(tx)) return undefined;
      const o = obj as Record<string, unknown>;
      let key = primKey;
      if (name !== 'settings' && (o.id === undefined || o.id === null)) {
        o.id = newId();
        key = o.id as number;
      }
      o._mt = Date.now();
      const k = keyOf(key, o);
      if (tracked(k)) markDirty(tx, `${name}:${k}`);
      return name !== 'settings' ? (o.id as number) : undefined;
    });
    table.hook('updating', function (_mods, primKey, obj, tx) {
      if (isRemote(tx)) return undefined;
      const k = keyOf(primKey, obj as Record<string, unknown>);
      if (tracked(k)) markDirty(tx, `${name}:${k}`);
      return { _mt: Date.now() };
    });
    table.hook('deleting', function (primKey, obj, tx) {
      if (isRemote(tx)) return;
      const k = keyOf(primKey, obj as Record<string, unknown>);
      if (tracked(k)) markDirty(tx, `${name}:${k}`);
    });
  }
}

/** Run a write transaction whose changes came from the server (not re-uploaded). */
async function remoteWrite<T>(fn: () => Promise<T>): Promise<T> {
  return db.transaction('rw', SYNCED_TABLES.map((t) => db.table(t)), async () => {
    const tx = Dexie.currentTransaction;
    if (tx) remoteTx.add(tx);
    return fn();
  });
}

// ---------------------------------------------------------------------------------------------
// HTTP
export class SyncError extends Error {
  constructor(message: string, public status = 0) {
    super(message);
  }
}

async function api<T>(serverUrl: string, path: string, opts: { method?: string; token?: string; body?: unknown; raw?: Blob; mime?: string } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${serverUrl}${path}`, {
      method: opts.method ?? (opts.body || opts.raw ? 'POST' : 'GET'),
      headers: {
        ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}),
        ...(opts.raw ? { 'Content-Type': opts.mime ?? 'application/octet-stream' } : opts.body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: opts.raw ?? (opts.body ? JSON.stringify(opts.body) : undefined),
    });
  } catch {
    throw new SyncError('Cannot reach the server. Check the internet connection and the server address.');
  }
  if (!res.ok) {
    const msg = await res
      .json()
      .then((j: { error?: string }) => j.error)
      .catch(() => null);
    throw new SyncError(msg ?? `Server error (${res.status})`, res.status);
  }
  return (res.headers.get('content-type')?.includes('json') ? res.json() : res.blob()) as Promise<T>;
}

function normalizeUrl(url: string): string {
  let u = url.trim().replace(/\/+$/, '');
  if (u && !/^https?:\/\//i.test(u)) u = `https://${u}`;
  return u;
}

// ---------------------------------------------------------------------------------------------
export type SyncState = 'disconnected' | 'idle' | 'syncing' | 'offline' | 'error';
export interface SyncStatus {
  state: SyncState;
  lastSync: number | null;
  pending: number;
  error: string | null;
  serverUrl: string | null;
  user: SyncConfig['user'] | null;
  progress: string | null;
}

interface RemoteChange {
  collection: SyncedTable;
  id: string;
  data: Record<string, unknown> | null;
  mt: number;
  deleted: boolean;
  rev: number;
}

class SyncEngine {
  private listeners = new Set<(s: SyncStatus) => void>();
  private timer: number | null = null;
  private debounce: number | null = null;
  private running: Promise<void> | null = null;
  private again = false;
  status: SyncStatus = {
    state: getSyncConfig() ? 'idle' : 'disconnected',
    lastSync: Number(localStorage.getItem('tom.lastSync')) || null,
    pending: Object.keys(readOutbox()).length,
    error: null,
    serverUrl: getSyncConfig()?.serverUrl ?? null,
    user: getSyncConfig()?.user ?? null,
    progress: null,
  };

  subscribe(fn: (s: SyncStatus) => void): () => void {
    this.listeners.add(fn);
    fn(this.status);
    return () => this.listeners.delete(fn);
  }
  private set(patch: Partial<SyncStatus>) {
    this.status = { ...this.status, ...patch, pending: Object.keys(readOutbox()).length };
    this.listeners.forEach((l) => l(this.status));
  }

  start() {
    window.addEventListener('online', () => this.syncSoon(500));
    window.addEventListener('offline', () => getSyncConfig() && this.set({ state: 'offline' }));
    document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && this.syncSoon(500));
    if (this.timer) window.clearInterval(this.timer);
    this.timer = window.setInterval(() => this.syncSoon(0), 30_000);
    this.syncSoon(1000);
  }

  notifyLocalChange() {
    this.set({});
    this.syncSoon(1500);
  }

  syncSoon(ms: number) {
    if (!getSyncConfig()) return;
    if (this.debounce) window.clearTimeout(this.debounce);
    this.debounce = window.setTimeout(() => void this.syncNow().catch(() => {}), ms);
  }

  /** Push local changes, then pull server changes. Safe to call repeatedly. */
  async syncNow(): Promise<void> {
    if (!getSyncConfig()) return;
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.running = (async () => {
      do {
        this.again = false;
        if (!navigator.onLine) {
          this.set({ state: 'offline' });
          return;
        }
        this.set({ state: 'syncing', error: null });
        try {
          await this.push();
          await this.pull();
          await this.downloadMissingMedia();
          localStorage.setItem('tom.lastSync', String(Date.now()));
          this.set({ state: 'idle', lastSync: Date.now(), progress: null });
        } catch (e) {
          const err = e as SyncError;
          this.set({ state: err.status === 0 ? 'offline' : 'error', error: err.message, progress: null });
          if (err.status === 401) this.set({ error: 'This computer was signed out of the server. Reconnect in Settings → Cloud sync.' });
          return;
        }
      } while (this.again);
    })().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async push() {
    const cfg = getSyncConfig()!;
    const outbox = readOutbox();
    const keys = Object.keys(outbox);
    if (!keys.length) return;
    const uploaded = readUploaded();
    for (let i = 0; i < keys.length; i += 200) {
      const batch = keys.slice(i, i + 200);
      const changes = [];
      for (const key of batch) {
        const sep = key.indexOf(':');
        const table = key.slice(0, sep) as SyncedTable;
        const rawId = key.slice(sep + 1);
        const id = table === 'settings' ? rawId : Number(rawId);
        const rec = (await db.table(table).get(id)) as Record<string, unknown> | undefined;
        if (rec && table === 'media') {
          const blob = rec.blob as Blob | undefined;
          // Upload the file once (re-upload if it changed size).
          if (blob && uploaded[rawId] !== blob.size) {
            this.set({ progress: `Uploading ${String(rec.name)}…` });
            await api(cfg.serverUrl, `/api/media/${rawId}`, { method: 'PUT', token: cfg.token, raw: blob, mime: String(rec.mime) });
            uploaded[rawId] = blob.size;
            localStorage.setItem(UPLOADED_KEY, JSON.stringify(uploaded));
          }
        }
        let data: Record<string, unknown> | null = null;
        if (rec) {
          const { blob: _blob, ...rest } = rec;
          data = rest;
        }
        changes.push({ collection: table, id: rawId, data, deleted: !rec, mt: Number(rec?._mt) || outbox[key] || Date.now() });
      }
      this.set({ progress: `Uploading changes (${Math.min(i + batch.length, keys.length)} of ${keys.length})…` });
      const res = await api<{ rejected: { collection: string; id: string; reason: string }[] }>(cfg.serverUrl, '/api/sync/push', {
        token: cfg.token,
        body: { changes },
      });
      // Remove what was sent, unless it was edited again while we were uploading.
      const now = readOutbox();
      for (const key of batch) if (now[key] === outbox[key]) delete now[key];
      writeOutbox(now);
      if (res.rejected.length) console.warn('Server rejected changes:', res.rejected);
    }
  }

  private async pull() {
    const cfg = getSyncConfig()!;
    let since = cfg.lastRev;
    for (;;) {
      const page = await api<{ changes: RemoteChange[]; rev: number; more: boolean }>(cfg.serverUrl, `/api/sync/pull?since=${since}&limit=500`, {
        token: cfg.token,
      });
      if (page.changes.length) {
        this.set({ progress: `Downloading changes…` });
        await this.apply(page.changes);
      }
      since = page.rev;
      saveConfig({ ...getSyncConfig()!, lastRev: since });
      if (!page.more) break;
    }
  }

  private async apply(changes: RemoteChange[]) {
    const outbox = readOutbox();
    const released: number[] = [];
    await remoteWrite(async () => {
      for (const c of changes) {
        if (!SYNCED_TABLES.includes(c.collection)) continue;
        const table = db.table(c.collection);
        const id = c.collection === 'settings' ? c.id : Number(c.id);
        const key = `${c.collection}:${c.id}`;
        if (outbox[key]) {
          // This computer has an unsent edit: keep whichever is newer.
          const local = (await table.get(id)) as Record<string, unknown> | undefined;
          const localMt = Number(local?._mt) || outbox[key];
          if (localMt > c.mt) continue;
        }
        if (c.deleted) {
          await table.delete(id);
          if (c.collection === 'media') released.push(id as number);
          continue;
        }
        const data = { ...(c.data ?? {}) };
        if (c.collection === 'media') {
          const local = (await table.get(id)) as { blob?: Blob; size?: number } | undefined;
          if (local?.blob && local.blob.size === Number(data.size)) data.blob = local.blob;
          else released.push(id as number);
        }
        if (c.collection === 'users') {
          // Same username created separately on two computers: the server's copy wins.
          await table.where('username').equals(String(data.username)).and((u: { id?: number }) => u.id !== id).delete();
        }
        await table.put(data);
        if (outbox[key]) {
          const o = readOutbox();
          delete o[key];
          writeOutbox(o);
        }
      }
    });
    released.forEach(releaseMediaUrl);
  }

  /** Make sure every media file is on this computer, so Sunday works without internet. */
  private async downloadMissingMedia() {
    const missing = (await db.media.toArray()).filter((m) => !m.blob);
    for (let i = 0; i < missing.length; i++) {
      this.set({ progress: `Downloading media ${i + 1} of ${missing.length}…` });
      await this.fetchMedia(missing[i].id!);
    }
  }

  async fetchMedia(id: number): Promise<Blob | null> {
    const cfg = getSyncConfig();
    if (!cfg) return null;
    const rec = await db.media.get(id);
    if (!rec) return null;
    if (rec.blob) return rec.blob;
    try {
      const blob = await api<Blob>(cfg.serverUrl, `/api/media/${id}`, { token: cfg.token });
      const typed = blob.type ? blob : new Blob([blob], { type: rec.mime });
      await remoteWrite(async () => {
        await db.media.update(id, { blob: typed });
      });
      const up = readUploaded();
      up[String(id)] = typed.size;
      localStorage.setItem(UPLOADED_KEY, JSON.stringify(up));
      return typed;
    } catch (e) {
      if ((e as SyncError).status === 404) return null;
      throw e;
    }
  }

  // ---- connecting -------------------------------------------------------------------------
  async serverStatus(url: string) {
    return api<{ initialized: boolean; setupEnabled: boolean }>(normalizeUrl(url), '/api/status');
  }

  /**
   * Connect this computer.
   * - Empty server: uploads everything on this computer (needs the server's SETUP_CODE).
   * - Server with data: replaces this computer's data with the server's.
   */
  async connect(opts: { serverUrl: string; username: string; password: string; setupCode?: string; mode: 'upload' | 'download' }) {
    const serverUrl = normalizeUrl(opts.serverUrl);
    const device = deviceName();
    if (opts.mode === 'upload') {
      const { token } = await api<{ token: string }>(serverUrl, '/api/auth/setup', { body: { code: opts.setupCode } });
      // Upload everything with the temporary setup session.
      saveConfig({ serverUrl, token, user: { id: 'setup', username: 'setup', displayName: 'Setup', role: 'admin' }, lastRev: 0, connectedAt: Date.now() });
      await this.markEverythingDirty();
      localStorage.removeItem(UPLOADED_KEY);
      try {
        await this.push();
      } catch (e) {
        saveConfig(null);
        throw e;
      }
    }
    const login = await api<{ token: string; user: SyncConfig['user'] }>(serverUrl, '/api/auth/login', {
      body: { username: opts.username, password: opts.password, device },
    });
    if (opts.mode === 'download') {
      await remoteWrite(async () => {
        for (const t of SYNCED_TABLES) await db.table(t).clear();
      });
      writeOutbox({});
      localStorage.removeItem(UPLOADED_KEY);
    }
    saveConfig({ serverUrl, token: login.token, user: login.user, lastRev: opts.mode === 'upload' ? getSyncConfig()?.lastRev ?? 0 : 0, connectedAt: Date.now() });
    this.set({ state: 'idle', serverUrl, user: login.user, error: null });
    if (opts.mode === 'download') {
      await this.pull();
      this.set({ progress: null });
    }
    await this.syncNow();
  }

  /**
   * Create a new administrator account on the church server and connect this computer.
   * - First account on an empty server: this computer's library is uploaded and becomes the church's.
   * - Server already has a library: this computer downloads it (unless it is already connected).
   */
  async signup(opts: { serverUrl: string; code: string; username: string; displayName: string; password: string }) {
    const serverUrl = normalizeUrl(opts.serverUrl);
    const existing = getSyncConfig();
    const r = await api<{ token: string; user: SyncConfig['user']; wasEmpty: boolean }>(serverUrl, '/api/auth/signup', {
      body: { code: opts.code, username: opts.username, displayName: opts.displayName, password: opts.password, device: deviceName() },
    });
    if (existing && existing.serverUrl === serverUrl) {
      // Already synced with this server: just fetch the new account. Keep this computer's own sign-in.
      await api(serverUrl, '/api/auth/logout', { token: r.token, method: 'POST' }).catch(() => {});
      await this.syncNow();
      return r;
    }
    if (r.wasEmpty) {
      saveConfig({ serverUrl, token: r.token, user: r.user, lastRev: 0, connectedAt: Date.now() });
      await this.markEverythingDirty();
      localStorage.removeItem(UPLOADED_KEY);
    } else {
      await remoteWrite(async () => {
        for (const t of SYNCED_TABLES) await db.table(t).clear();
      });
      writeOutbox({});
      localStorage.removeItem(UPLOADED_KEY);
      saveConfig({ serverUrl, token: r.token, user: r.user, lastRev: 0, connectedAt: Date.now() });
    }
    this.set({ state: 'idle', serverUrl, user: r.user, error: null });
    await this.push();
    await this.pull();
    this.set({ progress: null });
    await this.syncNow();
    return r;
  }

  async disconnect() {
    const cfg = getSyncConfig();
    if (cfg) await api(cfg.serverUrl, '/api/auth/logout', { token: cfg.token, method: 'POST' }).catch(() => {});
    saveConfig(null);
    writeOutbox({});
    this.set({ state: 'disconnected', serverUrl: null, user: null, error: null, progress: null });
  }

  // ---- admin: computers signed in to the server ------------------------------------------
  async listDevices(): Promise<ServerDevice[]> {
    const cfg = getSyncConfig();
    if (!cfg) return [];
    return (await api<{ devices: ServerDevice[] }>(cfg.serverUrl, '/api/admin/devices', { token: cfg.token })).devices;
  }
  async revokeDevice(id: string) {
    const cfg = getSyncConfig();
    if (!cfg) return;
    await api(cfg.serverUrl, `/api/admin/devices/${id}`, { token: cfg.token, method: 'DELETE' });
  }

  private async markEverythingDirty() {
    const o: Outbox = {};
    const now = Date.now();
    for (const t of SYNCED_TABLES) {
      const keys = await db.table(t).toCollection().primaryKeys();
      for (const k of keys) if (t !== 'settings' || SYNCED_SETTINGS.has(String(k))) o[`${t}:${k}`] = now;
    }
    writeOutbox(o);
  }
}

export interface ServerDevice {
  id: string;
  current: boolean;
  userId: string;
  label: string | null;
  createdAt: number;
  lastSeen: number;
}

/** A readable name for this computer, e.g. "Chrome on Windows". */
export function deviceName(): string {
  const ua = navigator.userAgent;
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  const os = /Windows/.test(ua) ? 'Windows' : /iPhone|iPad/.test(ua) ? 'iPhone/iPad' : /Android/.test(ua) ? 'Android' : /Mac OS X/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'computer';
  return `${browser} on ${os}`;
}

export const engine = new SyncEngine();
setRemoteMediaFetcher((id) => engine.fetchMedia(id));

export function isSyncConnected(): boolean {
  return !!getSyncConfig();
}
