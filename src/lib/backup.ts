import { isSyncConnected } from './sync';
import JSZip from 'jszip';
import { db } from './db';
import { releaseMediaUrl } from './media';
import type { MediaItem } from './types';
import { BRAND } from '../brand';

const FORMAT = 'parishworship-backup';
const FORMAT_VERSION = 1;

interface Manifest {
  format: string;
  version: number;
  createdAt: string;
  counts: Record<string, number>;
}

/** Back up every table plus media files into a single .zip. */
export async function createBackup(onProgress?: (msg: string) => void): Promise<Blob> {
  const zip = new JSZip();
  onProgress?.('Reading database…');
  const [users, songs, categories, announcements, programmes, settings, media] = await Promise.all([
    db.users.toArray(),
    db.songs.toArray(),
    db.categories.toArray(),
    db.announcements.toArray(),
    db.programmes.toArray(),
    db.settings.toArray(),
    db.media.toArray(),
  ]);
  const mediaMeta = media.map(({ blob: _blob, ...rest }) => ({ ...rest, file: `media/${rest.id}` }));
  const data = { users, songs, categories, announcements, programmes, settings, media: mediaMeta };
  const manifest: Manifest = {
    format: FORMAT,
    version: FORMAT_VERSION,
    createdAt: new Date().toISOString(),
    counts: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v.length])),
  };
  zip.file('manifest.json', JSON.stringify(manifest, null, 2));
  zip.file('data.json', JSON.stringify(data));
  media.forEach((m, i) => {
    onProgress?.(`Adding media ${i + 1} of ${media.length}…`);
    if (m.blob) zip.file(`media/${m.id}`, m.blob, { binary: true, compression: 'STORE' });
  });
  onProgress?.('Compressing…');
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } });
}

export function backupFileName(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${BRAND.appName.replace(/\s+/g, '')}-backup-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.zip`;
}

export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Replace all local data with the backup's contents. All-or-nothing. */
export async function restoreBackup(file: File, onProgress?: (msg: string) => void): Promise<Manifest> {
  if (isSyncConnected())
    throw new Error('This computer is connected to the church server. Disconnect it in Settings → Cloud sync before restoring a backup, so the restore does not overwrite everyone else.');
  onProgress?.('Opening backup…');
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(file);
  } catch {
    throw new Error(`This file is not a valid ${BRAND.appName} backup (.zip).`);
  }
  const manifestFile = zip.file('manifest.json');
  const dataFile = zip.file('data.json');
  if (!manifestFile || !dataFile) throw new Error('Backup is missing manifest.json or data.json.');
  const manifest = JSON.parse(await manifestFile.async('string')) as Manifest;
  if (manifest.format !== FORMAT) throw new Error(`This file is not a ${BRAND.appName} backup.`);
  if (manifest.version > FORMAT_VERSION) throw new Error(`This backup was made by a newer version of ${BRAND.appName}.`);
  const data = JSON.parse(await dataFile.async('string'));
  if (!Array.isArray(data.users) || data.users.length === 0) throw new Error('Backup contains no user accounts; refusing to restore.');

  // Read all media first so a broken archive fails before anything is deleted.
  const media: MediaItem[] = [];
  const metas = (data.media ?? []) as (Omit<MediaItem, 'blob'> & { file: string })[];
  for (let i = 0; i < metas.length; i++) {
    const { file: path, ...meta } = metas[i];
    onProgress?.(`Reading media ${i + 1} of ${metas.length}…`);
    const entry = zip.file(path);
    if (!entry) continue; // reported as missing media later
    const buf = await entry.async('arraybuffer');
    media.push({ ...meta, blob: new Blob([buf], { type: meta.mime }) });
  }

  onProgress?.('Restoring records…');
  const oldMedia = await db.media.toCollection().primaryKeys();
  await db.transaction('rw', [db.users, db.songs, db.categories, db.announcements, db.programmes, db.settings, db.media], async () => {
    await Promise.all([
      db.users.clear(),
      db.songs.clear(),
      db.categories.clear(),
      db.announcements.clear(),
      db.programmes.clear(),
      db.settings.clear(),
      db.media.clear(),
    ]);
    await db.users.bulkAdd(data.users);
    await db.songs.bulkAdd(data.songs ?? []);
    await db.categories.bulkAdd(data.categories ?? []);
    await db.announcements.bulkAdd(data.announcements ?? []);
    await db.programmes.bulkAdd(data.programmes ?? []);
    await db.settings.bulkAdd(data.settings ?? []);
    await db.media.bulkAdd(media);
  });
  oldMedia.forEach((id) => releaseMediaUrl(id as number));
  return manifest;
}
