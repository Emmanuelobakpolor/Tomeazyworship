import { db } from './db';

export interface LibraryHymn {
  number: string;
  title: string;
  author: string;
  lyrics: string;
}

let promise: Promise<LibraryHymn[]> | null = null;

/** Parse the bundled public-domain hymn collection (public/hymns.txt, precached for offline use). */
export function parseHymnFile(text: string): LibraryHymn[] {
  return text
    .replace(/\r\n?/g, '\n')
    .split(/^# /m)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p, i) => {
      const lines = p.split('\n');
      const title = lines[0].trim();
      const hasAuthor = lines[1]?.startsWith('@ ');
      return {
        number: String(i + 1),
        title,
        author: hasAuthor ? lines[1].slice(2).trim() : '',
        lyrics: lines.slice(hasAuthor ? 2 : 1).join('\n').trim(),
      };
    });
}

export function loadHymnLibrary(): Promise<LibraryHymn[]> {
  if (!promise) {
    promise = fetch(`${import.meta.env.BASE_URL}hymns.txt`)
      .then((r) => {
        if (!r.ok) throw new Error(`Could not load the hymn library (${r.status})`);
        return r.text();
      })
      .then(parseHymnFile)
      .catch((e) => {
        promise = null;
        throw e;
      });
  }
  return promise;
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/** Add hymns to the song library, skipping titles that already exist. Returns ids in input order (existing ids for skipped ones). */
export async function importHymns(hymns: LibraryHymn[]): Promise<{ added: number; skipped: number; ids: number[] }> {
  return db.transaction('rw', db.songs, db.categories, async () => {
    let cat = await db.categories.where('name').equals('Hymns').first();
    const catId = cat?.id ?? ((await db.categories.add({ name: 'Hymns' })) as number);
    const existing = new Map((await db.songs.toArray()).map((s) => [norm(s.title), s.id!]));
    const ids: number[] = [];
    let added = 0;
    const now = Date.now();
    for (const h of hymns) {
      const hit = existing.get(norm(h.title));
      if (hit) {
        ids.push(hit);
        continue;
      }
      const id = (await db.songs.add({
        title: h.title,
        author: h.author,
        number: h.number,
        categoryId: catId,
        lyrics: h.lyrics,
        favorite: false,
        updatedAt: now,
      })) as number;
      existing.set(norm(h.title), id);
      ids.push(id);
      added++;
    }
    return { added, skipped: hymns.length - added, ids };
  });
}
