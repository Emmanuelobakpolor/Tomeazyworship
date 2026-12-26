import type { BibleBook } from './bible';
import { BOOK_NAMES, formatRef, versionInfo } from './bible';
import type { Announcement, MediaItem, ProgrammeItem, ScriptureRef, Slide, Song, Theme } from './types';

export interface LyricSection {
  label: string;
  lines: string[];
}

const LABEL_RE = /^\s*\[?\s*(verse|chorus|refrain|bridge|pre-?chorus|tag|ending|intro|outro|coda|vamp)\s*(\d+)?\s*\]?\s*:?\s*$/i;

function titleCase(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
}

/** Split lyric text into labelled sections. Blank lines separate sections. */
export function parseLyrics(lyrics: string): LyricSection[] {
  const blocks = lyrics.replace(/\r\n?/g, '\n').split(/\n\s*\n/);
  const sections: LyricSection[] = [];
  let verseNo = 0;
  let pendingLabel: string | null = null;
  for (const block of blocks) {
    const lines = block.split('\n').map((l) => l.trimEnd()).filter((l) => l.trim() !== '');
    if (!lines.length) continue;
    let label: string | null = pendingLabel;
    pendingLabel = null;
    const m = lines[0].match(LABEL_RE);
    if (m) {
      lines.shift();
      label = `${titleCase(m[1])}${m[2] ? ' ' + m[2] : ''}`;
      if (/^verse$/i.test(m[1])) verseNo = m[2] ? parseInt(m[2], 10) : verseNo + 1;
      if (!lines.length) {
        // label on its own, followed by a blank line
        pendingLabel = label;
        continue;
      }
    }
    if (!label) {
      verseNo += 1;
      label = `Verse ${verseNo}`;
    }
    sections.push({ label, lines });
  }
  return sections;
}

/** Split lines into balanced chunks of at most `max` lines. */
function chunk(lines: string[], max: number): string[][] {
  if (max <= 0 || lines.length <= max) return [lines];
  const count = Math.ceil(lines.length / max);
  const size = Math.ceil(lines.length / count);
  const out: string[][] = [];
  for (let i = 0; i < lines.length; i += size) out.push(lines.slice(i, i + size));
  return out;
}

const CHORUS_RE = /^(chorus|refrain)\b/i;

/** If exactly one chorus is written, also sing it after every verse that isn't already followed by it. */
export function arrangeSections(sections: LyricSection[]): LyricSection[] {
  const choruses = sections.filter((s) => CHORUS_RE.test(s.label));
  if (choruses.length !== 1) return sections;
  const chorus = choruses[0];
  const out: LyricSection[] = [];
  sections.forEach((s, i) => {
    out.push(s);
    const next = sections[i + 1];
    const leadsIntoChorus = next && (next === chorus || /^pre-?chorus/i.test(next.label));
    if (/^(verse|pre-?chorus)\b/i.test(s.label) && !leadsIntoChorus) out.push(chorus);
  });
  return out;
}

export function songSlides(song: Song, theme: Theme): Slide[] {
  const parsed = parseLyrics(song.lyrics);
  const sections = theme.repeatChorus ? arrangeSections(parsed) : parsed;
  const slides: Slide[] = [];
  for (const s of sections) {
    const parts = chunk(s.lines, theme.linesPerSlide);
    parts.forEach((p, i) =>
      slides.push({
        kind: 'lyrics',
        label: parts.length > 1 ? `${s.label} (${i + 1}/${parts.length})` : s.label,
        text: p.join('\n'),
        footer: song.title,
      }),
    );
  }
  if (!slides.length) slides.push({ kind: 'lyrics', label: 'Title', text: song.title, footer: song.author });
  return slides;
}

export function scriptureSlides(ref: ScriptureRef, bible: BibleBook[] | null, theme: Theme): Slide[] {
  const name = BOOK_NAMES[ref.book];
  if (!bible) return [{ kind: 'scripture', label: formatRef(ref), text: 'Loading scripture…', footer: formatRef(ref) }];
  const chapter = bible[ref.book]?.c[ref.chapter - 1];
  if (!chapter) return [{ kind: 'scripture', label: formatRef(ref), text: 'Passage not found.' }];
  const verses = ref.verses.length ? ref.verses : chapter.map((_, i) => i + 1);
  const per = Math.max(1, theme.versesPerSlide);
  const slides: Slide[] = [];
  for (let i = 0; i < verses.length; i += per) {
    const group = verses.slice(i, i + per).filter((v) => chapter[v - 1] !== undefined);
    if (!group.length) continue;
    const text = group.map((v) => (group.length > 1 ? `${v} ${chapter[v - 1]}` : chapter[v - 1])).join('\n');
    const first = group[0];
    const last = group[group.length - 1];
    const label = `${name} ${ref.chapter}:${first}${last !== first ? '-' + last : ''}`;
    slides.push({ kind: 'scripture', label, text, footer: `${label} (${versionInfo(ref.version).abbr})` });
  }
  return slides;
}

export function announcementSlides(a: Announcement): Slide[] {
  return [{ kind: 'announcement', label: a.title, title: a.title, text: a.description }];
}

export function mediaSlides(m: Pick<MediaItem, 'id' | 'name' | 'kind'>): Slide[] {
  return [{ kind: 'media', label: m.name, text: '', mediaId: m.id, mediaKind: m.kind }];
}

export interface SlideContext {
  songs: Map<number, Song>;
  announcements: Map<number, Announcement>;
  media: Map<number, Pick<MediaItem, 'id' | 'name' | 'kind'> & { isBackground?: boolean }>;
  /** Returns a loaded translation, or null while it loads. */
  getBible: (version?: string) => BibleBook[] | null;
  theme: Theme;
}

export function itemTitle(item: ProgrammeItem, ctx: SlideContext): string {
  switch (item.type) {
    case 'song':
      return ctx.songs.get(item.songId)?.title ?? 'Missing song';
    case 'scripture':
      return formatRef(item.ref);
    case 'announcement':
      return ctx.announcements.get(item.announcementId)?.title ?? 'Missing announcement';
    case 'media':
      return ctx.media.get(item.mediaId)?.name ?? 'Missing media';
  }
}

export function itemIsMissing(item: ProgrammeItem, ctx: SlideContext): boolean {
  switch (item.type) {
    case 'song':
      return !ctx.songs.has(item.songId);
    case 'announcement':
      return !ctx.announcements.has(item.announcementId);
    case 'media':
      return !ctx.media.has(item.mediaId);
    default:
      return false;
  }
}

export function itemSlides(item: ProgrammeItem, ctx: SlideContext): Slide[] {
  let slides: Slide[];
  switch (item.type) {
    case 'song': {
      const s = ctx.songs.get(item.songId);
      slides = s ? songSlides(s, ctx.theme) : [{ kind: 'lyrics', label: 'Missing', text: 'This song was deleted.' }];
      break;
    }
    case 'scripture':
      slides = scriptureSlides(item.ref, ctx.getBible(item.ref.version), ctx.theme);
      break;
    case 'announcement': {
      const a = ctx.announcements.get(item.announcementId);
      slides = a ? announcementSlides(a) : [{ kind: 'announcement', label: 'Missing', text: 'This announcement was deleted.' }];
      break;
    }
    case 'media': {
      const m = ctx.media.get(item.mediaId);
      slides = m ? mediaSlides(m) : [{ kind: 'announcement', label: 'Missing media', title: 'Missing media', text: 'The media file could not be found. Re-import it in the Media library.' }];
      break;
    }
  }
  if (item.backgroundId) slides = slides.map((s) => ({ ...s, backgroundId: item.backgroundId }));
  return slides;
}

export function newKey(): string {
  return crypto.randomUUID();
}
