import { useMemo, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { BookOpen, MonitorPlay, Search, X } from 'lucide-react';
import { BIBLE_VERSIONS, BOOK_NAMES, formatRef, parseReference, searchText, versionInfo, type SearchHit } from '../lib/bible';
import { savePrefs, usePrefs, useTheme } from '../lib/settings';
import { scriptureSlides } from '../lib/slides';
import { useBible } from '../lib/useSlideContext';
import { useLive } from '../lib/live';
import type { ScriptureRef } from '../lib/types';
import { Button, Card, Input, PageHeader, Select } from '../components/ui';
import { SlideThumb } from '../components/SlideView';
import { AddToProgrammeButton } from '../components/AddToProgramme';

export default function BiblePage() {
  const prefs = usePrefs();
  const [chosen, setChosen] = useState<string | null>(null);
  const version = chosen ?? prefs.bibleVersion;
  const { bible, error } = useBible(version);
  const theme = useTheme();
  const live = useLive();
  const nav = useNavigate();
  const [book, setBook] = useState(42); // John
  const [chapter, setChapter] = useState(3);
  const [selected, setSelected] = useState<number[]>([16]);
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const lastClick = useRef<number | null>(null);
  const verseRefs = useRef<Record<number, HTMLDivElement | null>>({});

  const verses = bible?.[book]?.c[chapter - 1] ?? [];
  const chapterCount = bible?.[book]?.c.length ?? 0;
  const ref: ScriptureRef | null = selected.length ? { book, chapter, verses: selected, version } : null;
  const slides = useMemo(
    () => (selected.length ? scriptureSlides({ book, chapter, verses: selected, version }, bible, theme) : []),
    [book, chapter, selected, version, bible, theme],
  );

  function goTo(b: number, c: number, sel: number[] = []) {
    setBook(b);
    setChapter(c);
    setSelected(sel);
    lastClick.current = null;
    if (sel[0]) setTimeout(() => verseRefs.current[sel[0]]?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 50);
  }

  function search(e: FormEvent) {
    e.preventDefault();
    setMsg(null);
    if (!bible || !query.trim()) return;
    const r = parseReference(query);
    if (r) {
      const maxCh = bible[r.book].c.length;
      if (r.chapter < 1 || r.chapter > maxCh) return setMsg(`${BOOK_NAMES[r.book]} has ${maxCh} chapters.`);
      const vcount = bible[r.book].c[r.chapter - 1].length;
      let sel: number[] = [];
      if (r.verseStart) {
        const end = Math.min(r.verseEnd ?? r.verseStart, vcount);
        if (r.verseStart > vcount) return setMsg(`${BOOK_NAMES[r.book]} ${r.chapter} has ${vcount} verses.`);
        for (let v = r.verseStart; v <= end; v++) sel.push(v);
      }
      setHits(null);
      goTo(r.book, r.chapter, sel);
      return;
    }
    const res = searchText(bible, query);
    setHits(res);
    if (!res.length) setMsg('No verses found.');
  }

  function clickVerse(v: number, shift: boolean) {
    if (shift && lastClick.current) {
      const [a, b] = [Math.min(lastClick.current, v), Math.max(lastClick.current, v)];
      const range = Array.from({ length: b - a + 1 }, (_, i) => a + i);
      setSelected((s) => Array.from(new Set([...s, ...range])).sort((x, y) => x - y));
    } else {
      setSelected((s) => (s.includes(v) ? s.filter((x) => x !== v) : [...s, v].sort((x, y) => x - y)));
    }
    lastClick.current = v;
  }

  function presentNow() {
    if (!ref) return;
    live.goLive({ key: `adhoc-${Date.now()}`, title: formatRef(ref), slides }, 0);
    nav('/live');
  }

  if (error) return <div className="p-8 text-red-300">{error}</div>;

  return (
    <div className="flex h-full flex-col p-6">
      <PageHeader title={`Bible — ${versionInfo(version).name}`} subtitle="Search by reference (e.g. “John 3:16-18”, “Ps 23”, “1 Cor 13:4”) or by words." />
      <form onSubmit={search} className="mb-4 flex gap-2">
        <Select
          value={version}
          onChange={(e) => {
            setChosen(e.target.value);
            setHits(null);
          }}
          className="w-64"
          aria-label="Bible version"
        >
          {BIBLE_VERSIONS.map((v) => (
            <option key={v.id} value={v.id}>
              {v.abbr} — {v.name}
            </option>
          ))}
        </Select>
        <div className="relative flex-1">
          <Search size={16} className="absolute top-2.5 left-3 text-slate-500" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="John 3:16  ·  Romans 8  ·  “the Lord is my shepherd”" className="pl-9" />
        </div>
        <Button type="submit" variant="primary" disabled={!bible}>
          Search
        </Button>
      </form>
      {msg && <div className="mb-3 text-sm text-amber-300">{msg}</div>}
      {version !== prefs.bibleVersion && (
        <div className="mb-3 text-xs text-slate-400">
          Your default version is {versionInfo(prefs.bibleVersion).abbr}.{' '}
          <button className="text-brand-300 hover:underline" onClick={() => savePrefs({ bibleVersion: version })}>
            Make {versionInfo(version).abbr} the default
          </button>
        </div>
      )}

      {!bible ? (
        <div className="flex flex-1 items-center justify-center text-slate-400">Loading the {versionInfo(version).abbr} Bible…</div>
      ) : (
        <div className="flex min-h-0 flex-1 gap-4">
          {/* Books */}
          <Card className="w-48 shrink-0 overflow-y-auto p-1.5">
            {BOOK_NAMES.map((n, i) => (
              <div key={n}>
                {(i === 0 || i === 39) && (
                  <div className="px-2.5 pt-2 pb-1 text-[10px] font-bold tracking-wider text-slate-500 uppercase">{i === 0 ? 'Old Testament' : 'New Testament'}</div>
                )}
                <button
                  onClick={() => goTo(i, 1)}
                  className={`block w-full rounded-md px-2.5 py-1 text-left text-sm ${book === i ? 'bg-brand-600/30 text-brand-200' : 'text-slate-300 hover:bg-slate-700/50'}`}
                >
                  {n}
                </button>
              </div>
            ))}
          </Card>

          {/* Chapters + verses or search hits */}
          <Card className="flex min-w-0 flex-1 flex-col">
            {hits ? (
              <>
                <div className="flex items-center justify-between border-b border-slate-700 px-4 py-2.5">
                  <div className="text-sm text-slate-300">
                    {hits.length}
                    {hits.length >= 200 ? '+' : ''} results for “{query}”
                  </div>
                  <Button size="sm" variant="ghost" onClick={() => setHits(null)}>
                    <X size={14} /> Close results
                  </Button>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto p-2">
                  {hits.map((h) => (
                    <button
                      key={`${h.book}-${h.chapter}-${h.verse}`}
                      onClick={() => {
                        setHits(null);
                        goTo(h.book, h.chapter, [h.verse]);
                      }}
                      className="block w-full rounded-lg px-3 py-2 text-left hover:bg-slate-700/50"
                    >
                      <div className="text-xs font-semibold text-brand-300">
                        {BOOK_NAMES[h.book]} {h.chapter}:{h.verse}
                      </div>
                      <div className="text-sm text-slate-300">{h.text}</div>
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <>
                <div className="border-b border-slate-700 px-4 py-3">
                  <div className="mb-2 flex items-center gap-2 font-semibold text-white">
                    <BookOpen size={16} /> {BOOK_NAMES[book]} {chapter}
                  </div>
                  <div className="flex max-h-24 flex-wrap gap-1 overflow-y-auto">
                    {Array.from({ length: chapterCount }, (_, i) => i + 1).map((c) => (
                      <button
                        key={c}
                        onClick={() => goTo(book, c)}
                        className={`h-7 min-w-8 rounded-md px-1.5 text-xs font-medium ${c === chapter ? 'bg-brand-600 text-white' : 'bg-slate-700/60 text-slate-300 hover:bg-slate-600'}`}
                      >
                        {c}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto p-2 select-none">
                  <div className="px-2 pb-2 text-xs text-slate-500">Click verses to select · Shift-click to select a range</div>
                  {verses.map((t, i) => {
                    const v = i + 1;
                    const on = selected.includes(v);
                    return (
                      <div
                        key={v}
                        ref={(el) => {
                          verseRefs.current[v] = el;
                        }}
                        onClick={(e) => clickVerse(v, e.shiftKey)}
                        className={`flex cursor-pointer gap-3 rounded-lg px-3 py-1.5 ${on ? 'bg-brand-600/25 ring-1 ring-brand-500/50' : 'hover:bg-slate-700/40'}`}
                      >
                        <span className={`w-6 shrink-0 text-right text-xs leading-6 font-bold ${on ? 'text-brand-300' : 'text-slate-500'}`}>{v}</span>
                        <span className="text-[15px] leading-6 text-slate-200">{t}</span>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </Card>

          {/* Preview */}
          <Card className="flex w-80 shrink-0 flex-col">
            <div className="border-b border-slate-700 px-4 py-3">
              <div className="text-sm font-semibold text-white">{ref ? formatRef(ref) : 'No verses selected'}</div>
              <div className="text-xs text-slate-500">{slides.length} slide(s)</div>
            </div>
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
              {slides.map((s, i) => (
                <SlideThumb key={i} slide={s} theme={theme} className="rounded-md ring-1 ring-slate-700" />
              ))}
            </div>
            <div className="space-y-2 border-t border-slate-700 p-3">
              <Button variant="live" className="w-full" disabled={!ref} onClick={presentNow}>
                <MonitorPlay size={16} /> Present now
              </Button>
              <div className="flex gap-2">
                <AddToProgrammeButton item={ref ? { type: 'scripture', ref } : null} />
                <Button variant="ghost" disabled={!ref} onClick={() => setSelected([])}>
                  Clear
                </Button>
              </div>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
