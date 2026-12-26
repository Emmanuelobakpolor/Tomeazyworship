import { useEffect, useState } from 'react';
import { db } from './db';
import type { MediaItem } from './types';

/** Object-URL cache so thumbnails and the live view share one URL per media item. */
const urlCache = new Map<number, { url: string; kind: MediaItem['kind'] }>();
const pending = new Map<number, Promise<{ url: string; kind: MediaItem['kind'] } | null>>();

/** Set by the sync engine: downloads a media file from the church server when it isn't on this computer yet. */
let remoteFetcher: ((id: number) => Promise<Blob | null>) | null = null;
export function setRemoteMediaFetcher(fn: (id: number) => Promise<Blob | null>) {
  remoteFetcher = fn;
}

export function getMediaUrl(id: number): Promise<{ url: string; kind: MediaItem['kind'] } | null> {
  const hit = urlCache.get(id);
  if (hit) return Promise.resolve(hit);
  let p = pending.get(id);
  if (!p) {
    p = db.media.get(id).then(async (m) => {
      if (!m) {
        pending.delete(id);
        return null;
      }
      const blob = m.blob ?? (remoteFetcher ? await remoteFetcher(id).catch(() => null) : null);
      pending.delete(id);
      if (!blob) return null;
      const entry = { url: URL.createObjectURL(blob), kind: m.kind };
      urlCache.set(id, entry);
      return entry;
    });
    pending.set(id, p);
  }
  return p;
}

export function releaseMediaUrl(id: number) {
  const hit = urlCache.get(id);
  if (hit) URL.revokeObjectURL(hit.url);
  urlCache.delete(id);
}

export type MediaUrlState =
  | { status: 'none' }
  | { status: 'loading' }
  | { status: 'missing' }
  | { status: 'ready'; url: string; kind: MediaItem['kind'] };

export function useMediaUrl(id: number | null | undefined): MediaUrlState {
  const [state, setState] = useState<MediaUrlState>(() => {
    if (!id) return { status: 'none' };
    const hit = urlCache.get(id);
    return hit ? { status: 'ready', ...hit } : { status: 'loading' };
  });
  useEffect(() => {
    if (!id) {
      setState({ status: 'none' });
      return;
    }
    let alive = true;
    const hit = urlCache.get(id);
    if (hit) setState({ status: 'ready', ...hit });
    else {
      setState({ status: 'loading' });
      getMediaUrl(id)
        .then((r) => alive && setState(r ? { status: 'ready', ...r } : { status: 'missing' }))
        .catch(() => alive && setState({ status: 'missing' }));
    }
    return () => {
      alive = false;
    };
  }, [id]);
  return state;
}

export const ACCEPTED_MEDIA = 'image/png,image/jpeg,image/gif,image/webp,image/svg+xml,image/avif,video/mp4,video/webm,video/ogg,video/quicktime';

export function mediaKindOf(file: File): MediaItem['kind'] | null {
  if (file.type.startsWith('image/')) return 'image';
  if (file.type.startsWith('video/')) return 'video';
  return null;
}

export async function importFiles(files: FileList | File[], opts: { category?: string; isBackground?: boolean } = {}) {
  const results: { added: number; skipped: string[] } = { added: 0, skipped: [] };
  for (const file of Array.from(files)) {
    const kind = mediaKindOf(file);
    if (!kind) {
      results.skipped.push(file.name);
      continue;
    }
    await db.media.add({
      name: file.name.replace(/\.[^.]+$/, ''),
      kind,
      mime: file.type,
      size: file.size,
      category: opts.category ?? (opts.isBackground ? 'Backgrounds' : kind === 'image' ? 'Images' : 'Videos'),
      isBackground: !!opts.isBackground,
      blob: file,
      createdAt: Date.now(),
    });
    results.added++;
  }
  return results;
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(0)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  return `${(n / 1024 ** 3).toFixed(2)} GB`;
}
