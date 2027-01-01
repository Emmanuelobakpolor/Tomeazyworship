/**
 * Finds Bible references in spoken text, e.g.
 *   "turn with me to John chapter three verse sixteen"   → John 3:16
 *   "Psalm twenty-three"                                 → Psalms 23
 *   "first Corinthians 13 verses 4 to 7"                 → 1 Corinthians 13:4-7
 *   "Romans 8:28", "Genesis 1 1"
 *   "verse seventeen" (after a reference)                → same chapter, verse 17
 */
import { BOOK_NAMES, type BibleBook } from './bible';
import type { ScriptureRef } from './types';

export interface SpokenRef {
  book: number;
  chapter: number;
  verseStart?: number;
  verseEnd?: number;
  /** Words that were matched, for display. */
  heard: string;
}

// ---- number words → digits ----------------------------------------------------------------
const UNITS: Record<string, number> = {
  zero: 0, oh: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
};
const TENS: Record<string, number> = { twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };

/** Convert "one hundred and nineteen" → "119", "twenty three" → "23", leaves other words alone. */
export function wordsToDigits(tokens: string[]): string[] {
  const out: string[] = [];
  let i = 0;
  while (i < tokens.length) {
    const t = tokens[i];
    if (!(t in UNITS) && !(t in TENS) && t !== 'hundred') {
      out.push(t);
      i++;
      continue;
    }
    // Read one number phrase.
    let total = 0;
    let cur = 0;
    let used = 0;
    let lastKind: 'unit' | 'ten' | 'teen' | 'hundred' | null = null;
    while (i < tokens.length) {
      const w = tokens[i];
      if (w in TENS && (lastKind === null || lastKind === 'hundred')) {
        cur += TENS[w];
        lastKind = 'ten';
      } else if (w in UNITS && (lastKind === null || lastKind === 'hundred' || (lastKind === 'ten' && UNITS[w] < 10))) {
        cur += UNITS[w];
        lastKind = UNITS[w] >= 10 ? 'teen' : 'unit';
      } else if (w === 'hundred' && lastKind !== 'hundred') {
        cur = (cur || 1) * 100;
        total += cur;
        cur = 0;
        lastKind = 'hundred';
      } else if (w === 'and' && lastKind === 'hundred' && i + 1 < tokens.length && (tokens[i + 1] in UNITS || tokens[i + 1] in TENS)) {
        // "one hundred and nineteen"
      } else break;
      used++;
      i++;
    }
    if (!used) {
      out.push(t);
      i++;
      continue;
    }
    out.push(String(total + cur));
  }
  return out;
}

// ---- book names as people say them --------------------------------------------------------
/** Spoken forms (lower case, space separated) → book index. Only full names, never abbreviations. */
const SPOKEN_BOOKS: [string, number][] = (() => {
  const list: [string, number][] = [];
  BOOK_NAMES.forEach((name, i) => {
    const n = name.toLowerCase();
    list.push([n, i]);
    const m = n.match(/^([123]) (.+)$/);
    if (m) {
      const words = { '1': ['first', 'one', '1st'], '2': ['second', 'two', '2nd'], '3': ['third', 'three', '3rd'] }[m[1] as '1' | '2' | '3'];
      for (const w of words) list.push([`${w} ${m[2]}`, i]);
    }
  });
  const extra: [string, number][] = [
    ['psalm', 18], ['the psalms', 18], ['the psalm', 18], ['song of songs', 21], ['songs of solomon', 21], ['the song of solomon', 21],
    ['revelations', 65], ['the revelation', 65], ['the book of revelation', 65], ['acts of the apostles', 43], ['the acts', 43],
    ['ecclesiastics', 20], ['phillipians', 49], ['philippines', 49], ['colossian', 50], ['galatian', 47], ['ephesian', 48],
    ['hebrew', 57], ['roman', 44], ['proverb', 19], ['lamentation', 24], ['deuteronomy', 4], ['first kings', 10], ['second kings', 11],
    ['saint john', 42], ['st john', 42], ['saint matthew', 39], ['saint mark', 40], ['saint luke', 41],
  ];
  return [...list, ...extra].sort((a, b) => b[0].split(' ').length - a[0].split(' ').length);
})();
/** Books whose name is also a common English word: need "chapter" or a verse to count. */
const AMBIGUOUS = new Set([17, 3, 40, 43, 7, 58]); // Job, Numbers, Mark, Acts, Ruth, James

function matchBook(tokens: string[], i: number): { book: number; len: number } | null {
  for (const [spoken, book] of SPOKEN_BOOKS) {
    const parts = spoken.split(' ');
    if (parts.every((p, k) => tokens[i + k] === p)) return { book, len: parts.length };
  }
  return null;
}

const isNum = (t: string | undefined) => !!t && /^\d+$/.test(t);
const RANGE_WORDS = new Set(['to', 'through', 'thru', 'till', 'until', '-', '–', 'and']);
const VERSE_WORDS = new Set(['verse', 'verses', 'vs', 'v']);
const SKIP_WORDS = new Set(['and', 'at', 'from', 'the']);

export function tokenize(text: string): string[] {
  const t = text
    .toLowerCase()
    .replace(/(\d+)\s*[:.]\s*(\d+)/g, '$1 verse $2') // "3:16"
    .replace(/(\d+)\s*[-–]\s*(\d+)/g, '$1 to $2') // "4-7"
    .replace(/(\d+)(st|nd|rd|th)\b/g, '$1')
    .replace(/[^a-z0-9\s-]/g, ' ')
    .replace(/-/g, ' ');
  const tokens = t.split(/\s+/).filter(Boolean);
  return wordsToDigits(tokens);
}

/**
 * Find every reference in the text, in order. `context` is the last reference shown, so that
 * "verse 17" or "chapter 4" on their own mean that book/chapter.
 */
export function findSpokenRefs(text: string, context?: { book: number; chapter: number } | null): SpokenRef[] {
  const tokens = tokenize(text);
  const found: SpokenRef[] = [];
  let ctx = context ?? null;
  for (let i = 0; i < tokens.length; i++) {
    const b = matchBook(tokens, i);
    if (b) {
      let j = i + b.len;
      let sawChapterWord = false;
      if (tokens[j] === 'chapter') {
        sawChapterWord = true;
        j++;
      }
      if (!isNum(tokens[j])) continue;
      const chapter = Number(tokens[j++]);
      const verse = readVerses(tokens, j);
      if (AMBIGUOUS.has(b.book) && !sawChapterWord && verse.start === undefined) continue;
      found.push({ book: b.book, chapter, verseStart: verse.start, verseEnd: verse.end, heard: tokens.slice(i, verse.next).join(' ') });
      ctx = { book: b.book, chapter };
      i = verse.next - 1;
      continue;
    }
    if (!ctx) continue;
    // Follow-ups within the current passage.
    if (VERSE_WORDS.has(tokens[i]) && isNum(tokens[i + 1])) {
      const verse = readVerses(tokens, i);
      if (verse.start !== undefined) {
        found.push({ book: ctx.book, chapter: ctx.chapter, verseStart: verse.start, verseEnd: verse.end, heard: tokens.slice(i, verse.next).join(' ') });
        i = verse.next - 1;
      }
    } else if (tokens[i] === 'chapter' && isNum(tokens[i + 1])) {
      const chapter = Number(tokens[i + 1]);
      const verse = readVerses(tokens, i + 2);
      found.push({ book: ctx.book, chapter, verseStart: verse.start, verseEnd: verse.end, heard: tokens.slice(i, verse.next).join(' ') });
      ctx = { book: ctx.book, chapter };
      i = verse.next - 1;
    }
  }
  return found;
}

/** After the chapter: "verse 16", "16", "verses 4 to 7", ": 16 - 18". */
function readVerses(tokens: string[], j: number): { start?: number; end?: number; next: number } {
  let k = j;
  while (SKIP_WORDS.has(tokens[k]) && (VERSE_WORDS.has(tokens[k + 1]) || isNum(tokens[k + 1]))) k++;
  const hadVerseWord = VERSE_WORDS.has(tokens[k]);
  if (hadVerseWord) k++;
  if (!isNum(tokens[k])) return { next: j };
  // A bare number straight after the chapter counts as the verse ("John 3 16").
  const start = Number(tokens[k++]);
  let end: number | undefined;
  if (RANGE_WORDS.has(tokens[k]) && (isNum(tokens[k + 1]) || (VERSE_WORDS.has(tokens[k + 1]) && isNum(tokens[k + 2])))) {
    if (VERSE_WORDS.has(tokens[k + 1])) k++;
    const e = Number(tokens[k + 1]);
    // "and" only joins verses when the second is close by ("verses 3 and 4")
    if (tokens[k] !== 'and' || (e > start && e - start <= 3)) {
      end = e;
      k += 2;
    }
  }
  return { start, end: end !== undefined && end >= start ? end : undefined, next: k };
}

/**
 * Check the reference against the Bible text and turn it into verses to show.
 * A single verse shows from that verse to the end of the chapter, so "Next" keeps reading.
 */
export function resolveSpokenRef(r: SpokenRef, bible: BibleBook[], version?: string): { ref: ScriptureRef; startVerse: number } | null {
  const book = bible[r.book];
  if (!book) return null;
  let chapter = r.chapter;
  let verseStart = r.verseStart;
  let verseEnd = r.verseEnd;
  // Speech sometimes runs chapter and verse together: "John 316" → 3:16.
  if (!book.c[chapter - 1] && verseStart === undefined) {
    const s = String(chapter);
    for (let cut = 1; cut < s.length; cut++) {
      const c = Number(s.slice(0, cut));
      const v = Number(s.slice(cut));
      if (book.c[c - 1]?.[v - 1] !== undefined && v > 0) {
        chapter = c;
        verseStart = v;
        break;
      }
    }
  }
  const verses = book.c[chapter - 1];
  if (!verses) return null;
  const count = verses.length;
  if (verseStart !== undefined && (verseStart < 1 || verseStart > count)) return null;
  const start = verseStart ?? 1;
  const end = verseEnd !== undefined ? Math.min(verseEnd, count) : count;
  const list: number[] = [];
  for (let v = start; v <= end; v++) list.push(v);
  return { ref: { book: r.book, chapter, verses: verseStart === undefined ? [] : list, version }, startVerse: start };
}
