import { useMemo, useState, type FormEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { BookOpen, Image as ImageIcon, Megaphone, Music, Plus, Search } from 'lucide-react';
import { db } from '../lib/db';
import { BIBLE_VERSIONS, BOOK_NAMES, formatRef, parseReference } from '../lib/bible';
import { usePrefs } from '../lib/settings';
import { useBible, useMediaMeta } from '../lib/useSlideContext';
import type { NewItem } from './AddToProgramme';
import { Input } from './ui';
import { MediaThumb } from '../pages/MediaPage';

type Tab = 'songs' | 'scripture' | 'announcements' | 'media';

/** Library picker used by the programme builder and the live view. */
export function AddItemPanel({ onAdd }: { onAdd: (item: NewItem) => void }) {
  const [tab, setTab] = useState<Tab>('songs');
  const [q, setQ] = useState('');
  const songs = useLiveQuery(() => db.songs.orderBy('title').toArray(), []);
  const anns = useLiveQuery(() => db.announcements.orderBy('updatedAt').reverse().toArray(), []);
  const media = useMediaMeta();
  const prefs = usePrefs();
  const [chosenVersion, setChosenVersion] = useState<string | null>(null);
  const version = chosenVersion ?? prefs.bibleVersion;
  const { bible } = useBible(version);
  const [refError, setRefError] = useState<string | null>(null);

  const ql = q.trim().toLowerCase();
  const songList = useMemo(
    () =>
      (songs ?? [])
        .filter((s) => !ql || s.title.toLowerCase().includes(ql) || s.lyrics.toLowerCase().includes(ql) || s.number === ql)
        .sort((a, b) => Number(b.favorite) - Number(a.favorite)),
    [songs, ql],
  );

  function addScripture(e: FormEvent) {
    e.preventDefault();
    setRefError(null);
    const r = parseReference(q);
    if (!r || !bible) return setRefError('Type a reference like “John 3:16-18” or “Psalm 23”.');
    const chapter = bible[r.book].c[r.chapter - 1];
    if (!chapter) return setRefError(`${BOOK_NAMES[r.book]} has ${bible[r.book].c.length} chapters.`);
    const verses: number[] = [];
    const start = r.verseStart ?? 1;
    const end = Math.min(r.verseEnd ?? (r.verseStart ? r.verseStart : chapter.length), chapter.length);
    for (let v = start; v <= end; v++) verses.push(v);
    if (!verses.length) return setRefError('Those verses do not exist.');
    onAdd({ type: 'scripture', ref: { book: r.book, chapter: r.chapter, verses, version } });
    setQ('');
  }

  const parsed = tab === 'scripture' ? parseReference(q) : null;

  const tabs: [Tab, string, typeof Music][] = [
    ['songs', 'Songs', Music],
    ['scripture', 'Scripture', BookOpen],
    ['announcements', 'Notices', Megaphone],
    ['media', 'Media', ImageIcon],
  ];

  const row = 'flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-brand-600/25 group';

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex gap-1 border-b border-slate-700 p-2">
        {tabs.map(([k, l, Icon]) => (
          <button
            key={k}
            onClick={() => {
              setTab(k);
              setQ('');
              setRefError(null);
            }}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-semibold ${tab === k ? 'bg-brand-600 text-white' : 'text-slate-400 hover:bg-slate-700'}`}
          >
            <Icon size={14} /> {l}
          </button>
        ))}
      </div>
      <form className="p-2" onSubmit={tab === 'scripture' ? addScripture : (e) => e.preventDefault()}>
        <div className="relative">
          <Search size={15} className="absolute top-2.5 left-3 text-slate-500" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={tab === 'scripture' ? 'e.g. John 3:16-18 then Enter' : 'Search…'}
            className="pl-9"
          />
        </div>
        {tab === 'scripture' && (
          <select
            value={version}
            onChange={(e) => setChosenVersion(e.target.value)}
            className="mt-2 w-full rounded-lg border border-slate-600 bg-slate-900/70 px-2.5 py-1.5 text-xs text-slate-200"
            aria-label="Bible version"
          >
            {BIBLE_VERSIONS.map((v) => (
              <option key={v.id} value={v.id}>
                {v.abbr} — {v.name}
              </option>
            ))}
          </select>
        )}
        {tab === 'scripture' && (
          <div className="mt-2 text-xs text-slate-400">
            {refError ? (
              <span className="text-amber-300">{refError}</span>
            ) : parsed ? (
              <button type="submit" className="text-brand-300 hover:underline">
                + Add {BOOK_NAMES[parsed.book]} {parsed.chapter}
                {parsed.verseStart ? `:${parsed.verseStart}${parsed.verseEnd !== parsed.verseStart ? '-' + parsed.verseEnd : ''}` : ' (whole chapter)'}
              </button>
            ) : (
              'Type a Bible reference and press Enter. For detailed verse picking use the Bible page.'
            )}
          </div>
        )}
      </form>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        {tab === 'songs' &&
          songList.map((s) => (
            <button key={s.id} className={row} onClick={() => onAdd({ type: 'song', songId: s.id! })}>
              <Music size={14} className="shrink-0 text-brand-300" />
              <span className="min-w-0 flex-1 truncate text-slate-200">
                {s.favorite && '★ '}
                {s.title}
              </span>
              <Plus size={14} className="text-slate-500 opacity-0 group-hover:opacity-100" />
            </button>
          ))}
        {tab === 'scripture' && (
          <div className="space-y-1 pt-1 text-xs text-slate-500">
            <div className="px-1 font-semibold uppercase">Popular passages</div>
            {[
              { book: 18, chapter: 23, verses: [1, 2, 3, 4, 5, 6] },
              { book: 42, chapter: 3, verses: [16, 17] },
              { book: 44, chapter: 8, verses: [28] },
              { book: 49, chapter: 4, verses: [13] },
              { book: 22, chapter: 40, verses: [31] },
              { book: 19, chapter: 3, verses: [5, 6] },
              { book: 45, chapter: 13, verses: [4, 5, 6, 7] },
              { book: 18, chapter: 91, verses: [1, 2] },
            ].map((ref) => (
              <button key={formatRef(ref)} className={row} onClick={() => onAdd({ type: 'scripture', ref: { ...ref, version } })}>
                <BookOpen size={14} className="shrink-0 text-amber-300" />
                <span className="flex-1 text-slate-200">{formatRef(ref)}</span>
                <Plus size={14} className="text-slate-500 opacity-0 group-hover:opacity-100" />
              </button>
            ))}
          </div>
        )}
        {tab === 'announcements' &&
          (anns ?? [])
            .filter((a) => !ql || a.title.toLowerCase().includes(ql))
            .map((a) => (
              <button key={a.id} className={row} onClick={() => onAdd({ type: 'announcement', announcementId: a.id! })}>
                <Megaphone size={14} className="shrink-0 text-sky-300" />
                <span className="min-w-0 flex-1 truncate text-slate-200">{a.title}</span>
                <Plus size={14} className="text-slate-500 opacity-0 group-hover:opacity-100" />
              </button>
            ))}
        {tab === 'media' && (
          <div className="grid grid-cols-2 gap-2">
            {(media ?? [])
              .filter((m) => !ql || m.name.toLowerCase().includes(ql))
              .map((m) => (
                <button key={m.id} onClick={() => onAdd({ type: 'media', mediaId: m.id! })} className="overflow-hidden rounded-md bg-slate-900 text-left ring-brand-500 hover:ring-2">
                  <MediaThumb id={m.id!} className="aspect-video w-full" />
                  <div className="truncate px-1.5 py-1 text-[11px] text-slate-300">{m.name}</div>
                </button>
              ))}
          </div>
        )}
      </div>
    </div>
  );
}
