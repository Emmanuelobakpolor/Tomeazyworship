import { pool } from './db.js';
import type { AuthUser } from './auth.js';

export const COLLECTIONS = new Set(['users', 'songs', 'categories', 'announcements', 'media', 'programmes', 'settings']);
const SYNCED_SETTINGS = new Set(['theme', 'prefs']);
const MAX_RECORD_BYTES = 2 * 1024 * 1024;

export interface Change {
  collection: string;
  id: string;
  data: Record<string, unknown> | null;
  mt: number;
  deleted: boolean;
}

export interface Rejection {
  collection: string;
  id: string;
  reason: string;
}

function validate(c: unknown): Change | string {
  if (!c || typeof c !== 'object') return 'invalid change';
  const x = c as Record<string, unknown>;
  const collection = String(x.collection ?? '');
  const id = String(x.id ?? '');
  if (!COLLECTIONS.has(collection)) return `unknown collection "${collection}"`;
  if (!id || id.length > 64) return 'invalid id';
  if (collection === 'settings' && !SYNCED_SETTINGS.has(id)) return 'setting is not synced';
  const mt = Number(x.mt);
  if (!Number.isFinite(mt) || mt <= 0) return 'invalid modification time';
  const deleted = x.deleted === true;
  const data = deleted ? null : (x.data as Record<string, unknown>);
  if (!deleted && (!data || typeof data !== 'object' || Array.isArray(data))) return 'missing data';
  if (data && JSON.stringify(data).length > MAX_RECORD_BYTES) return 'record too large';
  if (data && 'blob' in data) delete data.blob; // files go through /api/media
  return { collection, id, data, mt, deleted };
}

/** Role rules, mirroring the app: operators edit content, admins manage users and branding. */
async function permission(user: AuthUser, c: Change, existing: Record<string, unknown> | undefined): Promise<string | null> {
  if (user.role === 'admin') return null;
  if (c.collection === 'settings' && c.id === 'theme') {
    // Operators may adjust text sizes from the Live page, but nothing else about the branding.
    const TEXT_SIZE = new Set(['fontSize', 'scriptureFontSize', 'footerFontSize']);
    const before = ((existing?.value ?? {}) as Record<string, unknown>) || {};
    const after = ((c.data?.value ?? {}) as Record<string, unknown>) || {};
    const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
    const onlySizes = !!existing && !c.deleted && [...keys].every((k) => TEXT_SIZE.has(k) || JSON.stringify(before[k]) === JSON.stringify(after[k]));
    if (!onlySizes) return 'only administrators can change branding';
  }
  if (c.collection === 'users') {
    if (c.id !== user.id || c.deleted) return 'only administrators can manage accounts';
    // An operator may update their own record (e.g. password) but not their role or username.
    if (!existing || c.data?.role !== existing.role || c.data?.username !== existing.username) return 'cannot change role or username';
  }
  return null;
}

export async function push(user: AuthUser, raw: unknown[]): Promise<{ accepted: number; rejected: Rejection[]; rev: number }> {
  const rejected: Rejection[] = [];
  let accepted = 0;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // Serialise writers so revision numbers are committed in order (pull never skips a change).
    await client.query('SELECT pg_advisory_xact_lock(4207)');
    for (const item of raw) {
      const c = validate(item);
      if (typeof c === 'string') {
        const x = (item ?? {}) as Record<string, unknown>;
        rejected.push({ collection: String(x.collection), id: String(x.id), reason: c });
        continue;
      }
      const cur = await client.query('SELECT data, mt FROM records WHERE collection = $1 AND id = $2', [c.collection, c.id]);
      const existing = cur.rows[0] as { data: Record<string, unknown> | null; mt: string } | undefined;
      const denied = await permission(user, c, existing?.data ?? undefined);
      if (denied) {
        rejected.push({ collection: c.collection, id: c.id, reason: denied });
        continue;
      }
      if (c.collection === 'users' && !c.deleted) {
        const dupe = await client.query(
          `SELECT id FROM records WHERE collection = 'users' AND NOT deleted AND id <> $1 AND lower(data->>'username') = lower($2)`,
          [c.id, String(c.data?.username ?? '')],
        );
        if (dupe.rowCount) {
          rejected.push({ collection: c.collection, id: c.id, reason: 'username already exists on the server' });
          continue;
        }
      }
      if (existing && Number(existing.mt) > c.mt) continue; // server copy is newer: keep it (client will pull it)
      await client.query(
        `INSERT INTO records (collection, id, data, mt, deleted, rev)
         VALUES ($1, $2, $3, $4, $5, nextval('record_rev'))
         ON CONFLICT (collection, id) DO UPDATE
           SET data = EXCLUDED.data, mt = EXCLUDED.mt, deleted = EXCLUDED.deleted, rev = EXCLUDED.rev`,
        [c.collection, c.id, c.data, c.mt, c.deleted],
      );
      if (c.collection === 'media' && c.deleted) await client.query('DELETE FROM media_blobs WHERE id = $1', [c.id]);
      accepted++;
    }
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
  return { accepted, rejected, rev: await currentRev() };
}

export async function currentRev(): Promise<number> {
  const r = await pool.query('SELECT coalesce(max(rev), 0)::bigint AS rev FROM records');
  return Number(r.rows[0].rev);
}

export async function pull(since: number, limit: number) {
  const r = await pool.query(
    'SELECT collection, id, data, mt, deleted, rev FROM records WHERE rev > $1 ORDER BY rev LIMIT $2',
    [since, limit + 1],
  );
  const rows = r.rows.slice(0, limit);
  return {
    changes: rows.map((x) => ({ collection: x.collection, id: x.id, data: x.data, mt: Number(x.mt), deleted: x.deleted, rev: Number(x.rev) })),
    rev: rows.length ? Number(rows[rows.length - 1].rev) : since,
    more: r.rows.length > limit,
  };
}

export async function stats() {
  const r = await pool.query(
    `SELECT collection, count(*)::int AS n FROM records WHERE NOT deleted GROUP BY collection ORDER BY collection`,
  );
  const m = await pool.query('SELECT count(*)::int AS n, coalesce(sum(size), 0)::bigint AS bytes FROM media_blobs');
  return {
    records: Object.fromEntries(r.rows.map((x) => [x.collection, x.n])),
    mediaFiles: m.rows[0].n as number,
    mediaBytes: Number(m.rows[0].bytes),
  };
}
