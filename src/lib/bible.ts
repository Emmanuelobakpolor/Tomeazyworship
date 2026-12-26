import type { ScriptureRef } from './types';

export interface BibleBook {
  n: string; // name
  c: string[][]; // chapters -> verses
}

export interface BibleVersion {
  id: string;
  abbr: string;
  name: string;
  year: string;
  style: 'Traditional' | 'Modern' | 'Literal';
}

/** Public-domain translations bundled with the app (all work offline). */
export const BIBLE_VERSIONS: BibleVersion[] = [
  { id: 'kjv', abbr: 'KJV', name: 'King James Version', year: '1769', style: 'Traditional' },
  { id: 'bsb', abbr: 'BSB', name: 'Berean Standard Bible', year: '2022', style: 'Modern' },
  { id: 'nheb', abbr: 'NHEB', name: 'New Heart English Bible', year: '2010', style: 'Modern' },
  { id: 'asv', abbr: 'ASV', name: 'American Standard Version', year: '1901', style: 'Traditional' },
  { id: 'webster', abbr: 'WBT', name: 'Webster Bible', year: '1833', style: 'Traditional' },
  { id: 'darby', abbr: 'DBY', name: 'Darby Translation', year: '1890', style: 'Literal' },
  { id: 'ylt', abbr: 'YLT', name: "Young's Literal Translation", year: '1898', style: 'Literal' },
];

export const DEFAULT_VERSION = 'kjv';

export function versionInfo(id: string | undefined): BibleVersion {
  return BIBLE_VERSIONS.find((v) => v.id === (id ?? DEFAULT_VERSION)) ?? BIBLE_VERSIONS[0];
}

const promises = new Map<string, Promise<BibleBook[]>>();
const cache = new Map<string, BibleBook[]>();
const listeners = new Set<() => void>();

/** Subscribe to "a Bible version finished loading". */
export function onBibleLoaded(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Load a bundled translation (precached by the service worker for offline use). */
export function loadBible(version: string = DEFAULT_VERSION): Promise<BibleBook[]> {
  const id = versionInfo(version).id;
  let p = promises.get(id);
  if (!p) {
    p = fetch(`${import.meta.env.BASE_URL}bibles/${id}.json`)
      .then((r) => {
        if (!r.ok) throw new Error(`Could not load the ${versionInfo(id).abbr} Bible (${r.status})`);
        return r.json() as Promise<BibleBook[]>;
      })
      .then((b) => {
        cache.set(id, b);
        listeners.forEach((l) => l());
        return b;
      })
      .catch((e) => {
        promises.delete(id);
        throw e;
      });
    promises.set(id, p);
  }
  return p;
}

export function getBibleSync(version: string = DEFAULT_VERSION): BibleBook[] | null {
  return cache.get(versionInfo(version).id) ?? null;
}

export const BOOK_NAMES = [
  'Genesis', 'Exodus', 'Leviticus', 'Numbers', 'Deuteronomy', 'Joshua', 'Judges', 'Ruth', '1 Samuel', '2 Samuel',
  '1 Kings', '2 Kings', '1 Chronicles', '2 Chronicles', 'Ezra', 'Nehemiah', 'Esther', 'Job', 'Psalms', 'Proverbs',
  'Ecclesiastes', 'Song of Solomon', 'Isaiah', 'Jeremiah', 'Lamentations', 'Ezekiel', 'Daniel', 'Hosea', 'Joel',
  'Amos', 'Obadiah', 'Jonah', 'Micah', 'Nahum', 'Habakkuk', 'Zephaniah', 'Haggai', 'Zechariah', 'Malachi',
  'Matthew', 'Mark', 'Luke', 'John', 'Acts', 'Romans', '1 Corinthians', '2 Corinthians', 'Galatians', 'Ephesians',
  'Philippians', 'Colossians', '1 Thessalonians', '2 Thessalonians', '1 Timothy', '2 Timothy', 'Titus', 'Philemon',
  'Hebrews', 'James', '1 Peter', '2 Peter', '1 John', '2 John', '3 John', 'Jude', 'Revelation',
];

const EXTRA_ALIASES: Record<string, number> = {
  gen: 0, gn: 0, ex: 1, exo: 1, exod: 1, lev: 2, lv: 2, num: 3, nm: 3, deut: 4, dt: 4, josh: 5, jos: 5, judg: 6,
  jdg: 6, ru: 7, rth: 7, ps: 18, psa: 18, psalm: 18, pss: 18, prov: 19, pr: 19, prv: 19, eccl: 20, ecc: 20, qoh: 20,
  song: 21, sos: 21, songofsongs: 21, canticles: 21, isa: 22, is: 22, jer: 23, lam: 24, ezek: 25, eze: 25, dan: 26,
  dn: 26, hos: 27, jl: 28, am: 29, obad: 30, ob: 30, jon: 31, jnh: 31, mic: 32, nah: 33, hab: 34, zeph: 35, zep: 35,
  hag: 36, zech: 37, zec: 37, mal: 38, matt: 39, mt: 39, mk: 40, mrk: 40, lk: 41, luk: 41, jn: 42, jhn: 42, joh: 42,
  ac: 43, act: 43, rom: 44, rm: 44, gal: 47, eph: 48, phil: 49, php: 49, col: 50, phlm: 56, phm: 56, philem: 56,
  heb: 57, jas: 58, jm: 58, jud: 64, jude: 64, rev: 65, re: 65, revelations: 65,
};

function normalize(s: string): string {
  return s.toLowerCase().replace(/\bfirst\b|\bi\b(?=\s*[a-z])/g, '1').replace(/\bsecond\b|\bii\b/g, '2')
    .replace(/\bthird\b|\biii\b/g, '3').replace(/[^a-z0-9]/g, '');
}

/** Find a book index from user text such as "jn", "1 cor", "Psalm". */
export function findBook(input: string): number | null {
  const q = normalize(input);
  if (!q) return null;
  if (q in EXTRA_ALIASES) return EXTRA_ALIASES[q];
  const names = BOOK_NAMES.map((n) => normalize(n));
  const exact = names.indexOf(q);
  if (exact >= 0) return exact;
  // numbered book aliases such as "1cor", "2tim", "1jn"
  const m = q.match(/^([123])([a-z]+)$/);
  if (m) {
    const [, num, rest] = m;
    const idx = names.findIndex((n) => n.startsWith(num) && n.slice(1).startsWith(rest));
    if (idx >= 0) return idx;
    if (rest === 'jn' || rest === 'jhn') return { '1': 61, '2': 62, '3': 63 }[num as '1' | '2' | '3'];
  }
  const prefix = names.findIndex((n) => n.startsWith(q));
  return prefix >= 0 ? prefix : null;
}

export interface ParsedRef {
  book: number;
  chapter: number;
  verseStart?: number;
  verseEnd?: number;
}

/** Parse references like "John 3:16", "jn 3 16-18", "1 Cor 13", "Ps 23:1-6". */
export function parseReference(input: string): ParsedRef | null {
  const m = input.trim().match(/^((?:[123]|i{1,3}|first|second|third)?\s*[a-zA-Z][a-zA-Z .]*?)\s*(\d+)(?:\s*[:. ]\s*(\d+)(?:\s*[-–]\s*(\d+))?)?\s*$/i);
  if (!m) return null;
  const book = findBook(m[1]);
  if (book === null) return null;
  const chapter = parseInt(m[2], 10);
  const verseStart = m[3] ? parseInt(m[3], 10) : undefined;
  const verseEnd = m[4] ? parseInt(m[4], 10) : verseStart;
  return { book, chapter, verseStart, verseEnd };
}

/** "John 3:16-18", plus the version when it is not the default (or when withVersion is set). */
export function formatRef(ref: ScriptureRef, withVersion = false): string {
  const name = BOOK_NAMES[ref.book] ?? '?';
  const v = ref.version && ref.version !== DEFAULT_VERSION ? ref.version : withVersion ? DEFAULT_VERSION : null;
  const suffix = v ? ` (${versionInfo(v).abbr})` : '';
  if (!ref.verses.length) return `${name} ${ref.chapter}${suffix}`;
  // compress verse list into ranges: 1-3, 5, 7-8
  const parts: string[] = [];
  let start = ref.verses[0];
  let prev = start;
  for (let i = 1; i <= ref.verses.length; i++) {
    const v = ref.verses[i];
    if (v === prev + 1) {
      prev = v;
      continue;
    }
    parts.push(start === prev ? `${start}` : `${start}-${prev}`);
    start = v;
    prev = v;
  }
  return `${name} ${ref.chapter}:${parts.join(', ')}${suffix}`;
}

export interface SearchHit {
  book: number;
  chapter: number;
  verse: number;
  text: string;
}

export function searchText(bible: BibleBook[], query: string, limit = 200): SearchHit[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const hits: SearchHit[] = [];
  for (let b = 0; b < bible.length; b++) {
    const chapters = bible[b].c;
    for (let c = 0; c < chapters.length; c++) {
      const verses = chapters[c];
      for (let v = 0; v < verses.length; v++) {
        const t = verses[v].toLowerCase();
        if (words.every((w) => t.includes(w))) {
          hits.push({ book: b, chapter: c + 1, verse: v + 1, text: verses[v] });
          if (hits.length >= limit) return hits;
        }
      }
    }
  }
  return hits;
}
