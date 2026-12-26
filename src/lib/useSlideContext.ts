import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from './db';
import { DEFAULT_VERSION, getBibleSync, loadBible, onBibleLoaded, type BibleBook } from './bible';
import { useTheme } from './settings';
import type { SlideContext } from './slides';
import type { Announcement, MediaItem, Song } from './types';

export function useBible(version: string = DEFAULT_VERSION): { bible: BibleBook[] | null; error: string | null } {
  const [bible, setBible] = useState<BibleBook[] | null>(() => getBibleSync(version));
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    setError(null);
    const hit = getBibleSync(version);
    setBible(hit);
    if (!hit)
      loadBible(version)
        .then((b) => alive && setBible(b))
        .catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [version]);
  return { bible, error };
}

/** Re-renders whenever any translation finishes loading; getBible() starts loading on demand. */
function useBibleGetter(): (version?: string) => BibleBook[] | null {
  const [tick, setTick] = useState(0);
  useEffect(() => onBibleLoaded(() => setTick((t) => t + 1)), []);
  return useCallback(
    (version?: string) => {
      void tick; // new function identity after each load, so memoised slides rebuild
      const b = getBibleSync(version);
      if (!b) void loadBible(version).catch(() => {});
      return b;
    },
    [tick],
  );
}

export type MediaMeta = Pick<MediaItem, 'id' | 'name' | 'kind' | 'category' | 'isBackground' | 'size' | 'mime' | 'createdAt'>;

export function useMediaMeta(): MediaMeta[] | undefined {
  return useLiveQuery(async () => {
    const all = await db.media.toArray();
    return all.map(({ blob: _b, ...m }) => m);
  }, []);
}

/** Everything needed to turn programme items into slides. */
export function useSlideContext(): SlideContext & { loaded: boolean } {
  const theme = useTheme();
  const getBible = useBibleGetter();
  const songs = useLiveQuery(() => db.songs.toArray(), []);
  const anns = useLiveQuery(() => db.announcements.toArray(), []);
  const media = useMediaMeta();
  return useMemo(
    () => ({
      theme,
      getBible,
      songs: new Map((songs ?? []).map((s: Song) => [s.id!, s])),
      announcements: new Map((anns ?? []).map((a: Announcement) => [a.id!, a])),
      media: new Map((media ?? []).map((m) => [m.id!, m])),
      loaded: !!songs && !!anns && !!media,
    }),
    [theme, getBible, songs, anns, media],
  );
}
