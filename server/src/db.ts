import pg from 'pg';

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error('DATABASE_URL is not set. On Railway, add a Postgres database and reference its DATABASE_URL.');
  process.exit(1);
}

// Railway's private network (postgres.railway.internal) needs no TLS; its public proxy does.
const needsSsl = process.env.PGSSL === 'true' || /proxy\.rlwy\.net|sslmode=require/.test(connectionString);

export const pool = new pg.Pool({
  connectionString,
  ssl: needsSsl ? { rejectUnauthorized: false } : undefined,
  max: Number(process.env.PG_POOL_MAX ?? 8),
});

pool.on('error', (err) => console.error('Postgres pool error:', err.message));

/** Create tables on start-up (idempotent). */
export async function migrate() {
  await pool.query(`
    CREATE SEQUENCE IF NOT EXISTS record_rev;

    -- Every synced row (songs, programmes, users, settings…) lives here as JSON.
    CREATE TABLE IF NOT EXISTS records (
      collection TEXT    NOT NULL,
      id         TEXT    NOT NULL,
      data       JSONB,
      mt         BIGINT  NOT NULL,              -- client modification time (ms), last writer wins
      deleted    BOOLEAN NOT NULL DEFAULT FALSE, -- tombstone so deletes reach other computers
      rev        BIGINT  NOT NULL,              -- server change counter used by pull
      PRIMARY KEY (collection, id)
    );
    CREATE INDEX IF NOT EXISTS records_rev_idx ON records (rev);
    CREATE INDEX IF NOT EXISTS records_username_idx ON records ((lower(data->>'username'))) WHERE collection = 'users';

    -- Image and video files.
    CREATE TABLE IF NOT EXISTS media_blobs (
      id         TEXT PRIMARY KEY,
      mime       TEXT NOT NULL,
      size       INTEGER NOT NULL,
      data       BYTEA NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    -- Device sign-in tokens (only a SHA-256 hash is stored).
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id    TEXT NOT NULL,
      label      TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      last_seen  TIMESTAMPTZ NOT NULL DEFAULT now(),
      expires_at TIMESTAMPTZ NOT NULL
    );
  `);
}
