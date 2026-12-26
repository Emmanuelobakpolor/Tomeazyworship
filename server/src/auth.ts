import { createHash, pbkdf2, randomBytes, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { pool } from './db.js';

const pbkdf2Async = promisify(pbkdf2);
const SESSION_DAYS = Number(process.env.SESSION_DAYS ?? 180);
const SETUP_SESSION_MINUTES = 60;

export type Role = 'admin' | 'operator';
export interface AuthUser {
  id: string; // 'setup' for the one-time setup session
  username: string;
  displayName: string;
  role: Role;
}

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
export const sha256Hex = sha256;

/** Same scheme as the app: "pbkdf2$<iterations>$<hex>" with a hex salt (PBKDF2-SHA256, 32 bytes). */
export async function verifyPassword(password: string, stored: string, saltHex: string): Promise<boolean> {
  const [scheme, iter, hex] = String(stored).split('$');
  if (scheme !== 'pbkdf2' || !iter || !hex) return false;
  const iterations = Number(iter);
  if (!Number.isInteger(iterations) || iterations < 10_000 || iterations > 5_000_000) return false;
  const derived = await pbkdf2Async(password, Buffer.from(saltHex, 'hex'), iterations, 32, 'sha256');
  const expected = Buffer.from(hex, 'hex');
  return expected.length === derived.length && timingSafeEqual(expected, derived);
}

export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(sha256(a));
  const y = Buffer.from(sha256(b));
  return timingSafeEqual(x, y);
}

export async function createSession(userId: string, label: string | null, minutes?: number): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  const ms = minutes ? minutes * 60_000 : SESSION_DAYS * 86_400_000;
  await pool.query('INSERT INTO sessions (token_hash, user_id, label, expires_at) VALUES ($1, $2, $3, $4)', [
    sha256(token),
    userId,
    label,
    new Date(Date.now() + ms),
  ]);
  return token;
}

export const createSetupSession = () => createSession('setup', 'initial setup', SETUP_SESSION_MINUTES);

export async function deleteSession(token: string) {
  await pool.query('DELETE FROM sessions WHERE token_hash = $1', [sha256(token)]);
}

export async function findUserByUsername(username: string) {
  const r = await pool.query(
    `SELECT id, data FROM records WHERE collection = 'users' AND NOT deleted AND lower(data->>'username') = lower($1) LIMIT 1`,
    [username.trim()],
  );
  return r.rows[0] as { id: string; data: Record<string, unknown> } | undefined;
}

export async function getUserRecord(id: string) {
  const r = await pool.query(`SELECT data FROM records WHERE collection = 'users' AND id = $1 AND NOT deleted`, [id]);
  return r.rows[0]?.data as Record<string, unknown> | undefined;
}

export function toAuthUser(id: string, data: Record<string, unknown>): AuthUser {
  return {
    id,
    username: String(data.username ?? ''),
    displayName: String(data.displayName ?? data.username ?? ''),
    role: data.role === 'admin' ? 'admin' : 'operator',
  };
}

/** Resolve a bearer token to the user it belongs to (role read fresh, so demotions apply at once). */
export async function authenticate(header: string | undefined): Promise<{ user: AuthUser; token: string } | null> {
  const m = header?.match(/^Bearer\s+(.+)$/i);
  if (!m) return null;
  const token = m[1].trim();
  const r = await pool.query(
    `UPDATE sessions SET last_seen = now() WHERE token_hash = $1 AND expires_at > now() RETURNING user_id`,
    [sha256(token)],
  );
  const userId = r.rows[0]?.user_id as string | undefined;
  if (!userId) return null;
  if (userId === 'setup') return { token, user: { id: 'setup', username: 'setup', displayName: 'Setup', role: 'admin' } };
  const data = await getUserRecord(userId);
  if (!data) return null; // account deleted
  return { token, user: toAuthUser(userId, data) };
}

export async function userCount(): Promise<number> {
  const r = await pool.query(`SELECT count(*)::int AS n FROM records WHERE collection = 'users' AND NOT deleted`);
  return r.rows[0].n as number;
}

// --- Simple in-memory login throttling (per IP) -------------------------------------------
const failures = new Map<string, { count: number; until: number }>();
export function isThrottled(ip: string): boolean {
  const f = failures.get(ip);
  return !!f && f.count >= 10 && f.until > Date.now();
}
export function recordFailure(ip: string) {
  const f = failures.get(ip);
  if (!f || f.until < Date.now()) failures.set(ip, { count: 1, until: Date.now() + 15 * 60_000 });
  else f.count++;
}
export function clearFailures(ip: string) {
  failures.delete(ip);
}
