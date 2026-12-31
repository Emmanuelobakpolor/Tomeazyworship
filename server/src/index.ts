import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { migrate, pool } from './db.js';
import {
  SignupError,
  authenticate,
  createAdminAccount,
  clearFailures,
  createSession,
  createSetupSession,
  deleteSession,
  findUserByUsername,
  isThrottled,
  recordFailure,
  safeEqual,
  sha256Hex,
  toAuthUser,
  userCount,
  verifyPassword,
  type AuthUser,
} from './auth.js';
import { pull, push, stats } from './sync.js';

const PORT = Number(process.env.PORT ?? 8080);
const MAX_JSON_BYTES = 25 * 1024 * 1024;
const MAX_MEDIA_BYTES = Number(process.env.MAX_MEDIA_MB ?? 200) * 1024 * 1024;
const ORIGINS = (process.env.CORS_ORIGIN ?? '*').split(',').map((s) => s.trim()).filter(Boolean);

class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

function cors(req: IncomingMessage, res: ServerResponse) {
  const origin = req.headers.origin;
  if (ORIGINS.includes('*')) res.setHeader('Access-Control-Allow-Origin', '*');
  else if (origin && ORIGINS.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Max-Age', '86400');
}

function send(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

async function readBody(req: IncomingMessage, limit: number): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > limit) throw new HttpError(413, `Upload too large (limit ${Math.round(limit / 1024 / 1024)} MB)`);
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks);
}

async function readJson<T = Record<string, unknown>>(req: IncomingMessage): Promise<T> {
  const buf = await readBody(req, MAX_JSON_BYTES);
  try {
    return JSON.parse(buf.toString('utf8') || '{}') as T;
  } catch {
    throw new HttpError(400, 'Invalid JSON');
  }
}

function clientIp(req: IncomingMessage): string {
  const fwd = req.headers['x-forwarded-for'];
  return (Array.isArray(fwd) ? fwd[0] : fwd)?.split(',')[0].trim() || req.socket.remoteAddress || 'unknown';
}

async function requireAuth(req: IncomingMessage): Promise<{ user: AuthUser; token: string }> {
  const a = await authenticate(req.headers.authorization);
  if (!a) throw new HttpError(401, 'Please sign in again');
  return a;
}

async function route(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? '/', 'http://local');
  const path = url.pathname.replace(/\/+$/, '') || '/';
  const method = req.method ?? 'GET';

  if (method === 'GET' && (path === '/' || path === '/api/health')) {
    await pool.query('SELECT 1');
    return send(res, 200, { ok: true, service: 'tom-worship-server' });
  }

  if (method === 'GET' && path === '/api/status') {
    return send(res, 200, { ok: true, initialized: (await userCount()) > 0, setupEnabled: !!process.env.SETUP_CODE });
  }

  // First computer only: the server is empty, so prove ownership with SETUP_CODE and upload everything.
  if (method === 'POST' && path === '/api/auth/setup') {
    const ip = clientIp(req);
    if (isThrottled(ip)) throw new HttpError(429, 'Too many attempts. Wait 15 minutes.');
    const { code } = await readJson<{ code?: string }>(req);
    if (!process.env.SETUP_CODE) throw new HttpError(403, 'SETUP_CODE is not set on the server.');
    if ((await userCount()) > 0) throw new HttpError(409, 'This server is already set up. Sign in instead.');
    if (!code || !safeEqual(String(code), process.env.SETUP_CODE)) {
      recordFailure(ip);
      throw new HttpError(403, 'Wrong setup code.');
    }
    clearFailures(ip);
    return send(res, 200, { token: await createSetupSession() });
  }

  // Self sign-up for administrators. Protected by the church sign-up code (SETUP_CODE).
  if (method === 'POST' && path === '/api/auth/signup') {
    const ip = clientIp(req);
    if (isThrottled(ip)) throw new HttpError(429, 'Too many attempts. Wait 15 minutes.');
    const b = await readJson<{ code?: string; username?: string; displayName?: string; password?: string; device?: string }>(req);
    if (!process.env.SETUP_CODE) throw new HttpError(403, 'Sign-up is turned off on this server. Ask an administrator to add you.');
    if (!b.code || !safeEqual(String(b.code), process.env.SETUP_CODE)) {
      recordFailure(ip);
      throw new HttpError(403, 'Wrong church sign-up code.');
    }
    const wasEmpty = (await userCount()) === 0;
    let rec;
    try {
      rec = await createAdminAccount({ username: String(b.username ?? ''), displayName: String(b.displayName ?? ''), password: String(b.password ?? '') });
    } catch (e) {
      if (e instanceof SignupError) throw new HttpError(e.status, e.message);
      throw e;
    }
    clearFailures(ip);
    const token = await createSession(rec.id, b.device ? String(b.device).slice(0, 80) : null);
    return send(res, 200, { token, user: toAuthUser(rec.id, rec.data), wasEmpty });
  }

  if (method === 'POST' && path === '/api/auth/login') {
    const ip = clientIp(req);
    if (isThrottled(ip)) throw new HttpError(429, 'Too many failed sign-ins. Wait 15 minutes.');
    const { username, password, device } = await readJson<{ username?: string; password?: string; device?: string }>(req);
    const rec = username ? await findUserByUsername(String(username)) : undefined;
    const ok =
      !!rec && !!password && (await verifyPassword(String(password), String(rec.data.passwordHash), String(rec.data.salt)));
    if (!ok) {
      recordFailure(ip);
      throw new HttpError(401, 'Incorrect username or password.');
    }
    clearFailures(ip);
    const token = await createSession(rec.id, device ? String(device).slice(0, 80) : null);
    return send(res, 200, { token, user: toAuthUser(rec.id, rec.data) });
  }

  if (method === 'GET' && path === '/api/auth/me') {
    const { user } = await requireAuth(req);
    return send(res, 200, { user });
  }

  if (method === 'POST' && path === '/api/auth/logout') {
    const { token } = await requireAuth(req);
    await deleteSession(token);
    return send(res, 200, { ok: true });
  }

  if (method === 'GET' && path === '/api/sync/pull') {
    await requireAuth(req);
    const since = Math.max(0, Number(url.searchParams.get('since') ?? 0) || 0);
    const limit = Math.min(1000, Math.max(1, Number(url.searchParams.get('limit') ?? 500) || 500));
    return send(res, 200, await pull(since, limit));
  }

  if (method === 'POST' && path === '/api/sync/push') {
    const { user } = await requireAuth(req);
    const body = await readJson<{ changes?: unknown[] }>(req);
    if (!Array.isArray(body.changes)) throw new HttpError(400, 'changes must be an array');
    if (body.changes.length > 1000) throw new HttpError(413, 'Send at most 1000 changes at a time');
    return send(res, 200, await push(user, body.changes));
  }

  // --- Admin: which computers are signed in to the server ---------------------------------
  if (method === 'GET' && path === '/api/admin/devices') {
    const { user, token } = await requireAuth(req);
    if (user.role !== 'admin') throw new HttpError(403, 'Only administrators can see this');
    const r = await pool.query(
      `SELECT substr(token_hash, 1, 16) AS id, token_hash = $1 AS current, user_id, label, created_at, last_seen
         FROM sessions WHERE expires_at > now() AND user_id <> 'setup' ORDER BY last_seen DESC`,
      [sha256Hex(token)],
    );
    return send(res, 200, {
      devices: r.rows.map((d) => ({
        id: d.id,
        current: d.current,
        userId: d.user_id,
        label: d.label,
        createdAt: new Date(d.created_at).getTime(),
        lastSeen: new Date(d.last_seen).getTime(),
      })),
    });
  }

  const device = path.match(/^\/api\/admin\/devices\/([0-9a-f]{16})$/);
  if (device && method === 'DELETE') {
    const { user } = await requireAuth(req);
    if (user.role !== 'admin') throw new HttpError(403, 'Only administrators can do this');
    await pool.query(`DELETE FROM sessions WHERE substr(token_hash, 1, 16) = $1`, [device[1]]);
    return send(res, 200, { ok: true });
  }

  if (method === 'GET' && path === '/api/stats') {
    await requireAuth(req);
    return send(res, 200, await stats());
  }

  const media = path.match(/^\/api\/media\/([A-Za-z0-9_-]{1,64})$/);
  if (media) {
    await requireAuth(req);
    const id = media[1];
    if (method === 'PUT') {
      const mime = String(req.headers['content-type'] ?? 'application/octet-stream').slice(0, 100);
      if (!/^(image|video)\//.test(mime)) throw new HttpError(415, 'Only images and videos can be uploaded');
      const data = await readBody(req, MAX_MEDIA_BYTES);
      await pool.query(
        `INSERT INTO media_blobs (id, mime, size, data) VALUES ($1, $2, $3, $4)
         ON CONFLICT (id) DO UPDATE SET mime = EXCLUDED.mime, size = EXCLUDED.size, data = EXCLUDED.data, updated_at = now()`,
        [id, mime, data.length, data],
      );
      return send(res, 200, { ok: true, size: data.length });
    }
    if (method === 'GET') {
      const r = await pool.query('SELECT mime, data FROM media_blobs WHERE id = $1', [id]);
      if (!r.rowCount) throw new HttpError(404, 'Media file not found on the server');
      const { mime, data } = r.rows[0] as { mime: string; data: Buffer };
      res.writeHead(200, { 'Content-Type': mime, 'Content-Length': data.length, 'Cache-Control': 'private, max-age=31536000, immutable' });
      return res.end(data);
    }
    if (method === 'DELETE') {
      await pool.query('DELETE FROM media_blobs WHERE id = $1', [id]);
      return send(res, 200, { ok: true });
    }
  }

  throw new HttpError(404, 'Not found');
}

const server = createServer(async (req, res) => {
  cors(req, res);
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    return res.end();
  }
  try {
    await route(req, res);
  } catch (e) {
    if (e instanceof HttpError) return send(res, e.status, { error: e.message });
    console.error(e);
    if (!res.headersSent) send(res, 500, { error: 'Server error' });
  }
});

await migrate();
server.listen(PORT, () => {
  console.log(`TOM Worship server listening on :${PORT}`);
  if (!process.env.SETUP_CODE) console.warn('SETUP_CODE is not set: the first computer will not be able to upload its data.');
  if (ORIGINS.includes('*')) console.warn('CORS_ORIGIN is not set: any website may call this API (sign-in is still required).');
});

const shutdown = () => server.close(() => pool.end().then(() => process.exit(0)));
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
