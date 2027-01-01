/**
 * Recognise a Bible verse from its words, e.g. a preacher quoting
 * "for God so loved the world that he gave his only begotten son" → John 3:16.
 *
 * Both the Bible text and the speech are reduced to their key words ("loved" and "loveth" both
 * become "lov"); every pair of neighbouring key words is indexed. The verse that shares the most
 * pairs with what was said wins, if the match is strong enough.
 */
import type { BibleBook } from './bible';

const STOP = new Set(
  (
    'a an the and or but nor so yet for of to in into on upon at by with from as than then there here that this these those ' +
    'it its is are was were be been being am art have has hath had do does doth did not no neither ' +
    'i me my mine we us our ours you your yours ye thee thou thy thine he him his she her hers they them their theirs ' +
    'who whom whose which what when where why how all any also even if unto shall will would should may might must can could ' +
    'let lest out up o oh now one'
  ).split(' '),
);

const ARCHAIC: Record<string, string> = {
  saith: 'say', said: 'say', says: 'say', spake: 'speak', spoke: 'speak', spoken: 'speak', gave: 'give', given: 'give',
  came: 'come', went: 'go', gone: 'go', knew: 'know', known: 'know', seen: 'see', saw: 'see', made: 'make', took: 'take',
  taken: 'take', brought: 'bring', sent: 'send', found: 'find', heard: 'hear', wrought: 'work', slew: 'slay', slain: 'slay',
  sware: 'swear', begat: 'beget', begotten: 'beget', children: 'child', men: 'man', women: 'woman',
  everlasting: 'eternal', eternal: 'eternal', whosoever: 'whoever', whoever: 'whoever',
};

/** Reduce a word to a rough stem so KJV and modern forms meet ("believeth", "believes", "believe" → "believ"). */
function stem(w: string): string {
  if (ARCHAIC[w]) return ARCHAIC[w];
  let s = w;
  if (s.length > 5 && /(eth|est)$/.test(s)) s = s.slice(0, -3);
  else if (s.length > 5 && s.endsWith('ing')) s = s.slice(0, -3);
  else if (s.length > 4 && s.endsWith('ed')) s = s.slice(0, -2);
  else if (s.length > 4 && s.endsWith('es')) s = s.slice(0, -2);
  else if (s.length > 3 && s.endsWith('s') && !s.endsWith('ss')) s = s.slice(0, -1);
  if (s.length > 4 && s.endsWith('e')) s = s.slice(0, -1);
  return s;
}

export function keyWords(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[’']s\b/g, '')
    .replace(/[^a-z\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 1 && !STOP.has(w))
    .map(stem);
}

export interface QuoteIndex {
  pairs: Map<string, number[]>; // "lov world" -> verse numbers (index into refs)
  refs: Int32Array; // 3 ints per verse: book, chapter, verse
  pairCount: Uint16Array; // how many pairs each verse has
}

export function buildQuoteIndex(bible: BibleBook[]): QuoteIndex {
  const pairs = new Map<string, number[]>();
  const refs: number[] = [];
  const counts: number[] = [];
  let n = 0;
  bible.forEach((book, b) =>
    book.c.forEach((chapter, c) =>
      chapter.forEach((text, v) => {
        const words = keyWords(text);
        const seen = new Set<string>();
        for (let i = 0; i + 1 < words.length; i++) {
          const key = `${words[i]} ${words[i + 1]}`;
          if (seen.has(key)) continue;
          seen.add(key);
          const list = pairs.get(key);
          if (list) list.push(n);
          else pairs.set(key, [n]);
        }
        refs.push(b, c + 1, v + 1);
        counts.push(seen.size);
        n++;
      }),
    ),
  );
  return { pairs, refs: Int32Array.from(refs), pairCount: Uint16Array.from(counts) };
}

export interface QuoteMatch {
  book: number;
  chapter: number;
  verse: number;
  /** 0–1: share of the verse's word pairs that were heard (or of what was heard, if shorter). */
  confidence: number;
  shared: number;
}

/** Best verse for the spoken words, or null if nothing matches well enough. */
export function matchQuote(index: QuoteIndex, spoken: string): QuoteMatch | null {
  const words = keyWords(spoken);
  if (words.length < 3) return null; // too short to tell ("Jesus wept")
  const heard = new Set<string>();
  for (let i = 0; i + 1 < words.length; i++) heard.add(`${words[i]} ${words[i + 1]}`);
  const hits = new Map<number, number>();
  for (const key of heard) {
    const list = index.pairs.get(key);
    if (!list || list.length > 400) continue; // very common phrases ("lord god") say little
    for (const v of list) hits.set(v, (hits.get(v) ?? 0) + 1);
  }
  let best = -1;
  let bestScore = 0;
  let bestShared = 0;
  let second = 0;
  let tiedTop = 0; // verses sharing as many pairs as the best
  for (const [v, shared] of hits) {
    if (shared < 2) continue;
    const confidence = shared / Math.max(1, Math.min(heard.size, index.pairCount[v]));
    const score = shared + confidence; // more shared pairs first, then the tighter fit
    if (shared > bestShared) tiedTop = 1;
    else if (shared === bestShared) tiedTop++;
    if (score > bestScore) {
      second = bestScore;
      bestScore = score;
      best = v;
      bestShared = shared;
    } else if (score > second) second = score;
  }
  if (best < 0) return null;
  const confidence = bestShared / Math.max(1, Math.min(heard.size, index.pairCount[best]));
  if (confidence < 0.5) return null;
  if (bestShared < 3) {
    // A short quote ("the Lord is my shepherd"): everything said must match, and only this verse.
    if (bestShared < heard.size || tiedTop > 1) return null;
  }
  // Two verses that match equally well (repeated wording): not sure enough.
  if (second && bestScore - second < 0.5 && bestShared < 5) return null;
  return { book: index.refs[best * 3], chapter: index.refs[best * 3 + 1], verse: index.refs[best * 3 + 2], confidence, shared: bestShared };
}

/** Same as buildQuoteIndex, but yields to the page between books so the screen never freezes. */
export async function buildQuoteIndexAsync(bible: BibleBook[]): Promise<QuoteIndex> {
  const parts: QuoteIndex[] = [];
  for (let b = 0; b < bible.length; b++) {
    const one = bible.map((book, i) => (i === b ? book : { ...book, c: [] }));
    parts.push(buildQuoteIndex(one));
    await new Promise((r) => setTimeout(r, 0));
  }
  // Merge the per-book indexes.
  const pairs = new Map<string, number[]>();
  const refs: number[] = [];
  const counts: number[] = [];
  let offset = 0;
  for (const p of parts) {
    for (const [k, list] of p.pairs) {
      const target = pairs.get(k);
      const shifted = list.map((v) => v + offset);
      if (target) target.push(...shifted);
      else pairs.set(k, shifted);
    }
    refs.push(...p.refs);
    counts.push(...p.pairCount);
    offset += p.pairCount.length;
  }
  return { pairs, refs: Int32Array.from(refs), pairCount: Uint16Array.from(counts) };
}

const cache = new Map<string, Promise<QuoteIndex>>();
/** Index for one Bible version, built once per session. */
export function getQuoteIndex(version: string, load: () => Promise<BibleBook[]>): Promise<QuoteIndex> {
  let p = cache.get(version);
  if (!p) {
    p = load().then(buildQuoteIndexAsync);
    cache.set(version, p);
  }
  return p;
}

/** Try several versions (what people quote from memory differs) and keep the strongest match. */
export function bestQuote(indexes: QuoteIndex[], spoken: string): QuoteMatch | null {
  let best: QuoteMatch | null = null;
  for (const idx of indexes) {
    const m = matchQuote(idx, spoken);
    if (m && (!best || m.shared + m.confidence > best.shared + best.confidence)) best = m;
  }
  return best;
}
