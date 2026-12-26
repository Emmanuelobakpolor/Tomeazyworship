import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Check, Search } from 'lucide-react';
import { db } from '../lib/db';
import { importHymns, loadHymnLibrary, type LibraryHymn } from '../lib/hymns';
import { useTheme } from '../lib/settings';
import { songSlides } from '../lib/slides';
import { Badge, Button, Input, Modal } from './ui';
import { SlideThumb } from './SlideView';

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/** Browse the bundled public-domain hymns and copy them into the song library. */
export function HymnLibraryModal({ onClose }: { onClose: () => void }) {
  const theme = useTheme();
  const [hymns, setHymns] = useState<LibraryHymn[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [focus, setFocus] = useState<LibraryHymn | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const titles = useLiveQuery(async () => new Set((await db.songs.toArray()).map((s) => norm(s.title))), []);

  useEffect(() => {
    loadHymnLibrary()
      .then((h) => {
        setHymns(h);
        setFocus(h[0] ?? null);
      })
      .catch((e: Error) => setError(e.message));
  }, []);

  const list = useMemo(() => {
    const ql = q.trim().toLowerCase();
    return (hymns ?? []).filter((h) => !ql || h.title.toLowerCase().includes(ql) || h.author.toLowerCase().includes(ql) || h.lyrics.toLowerCase().includes(ql));
  }, [hymns, q]);

  const owned = (h: LibraryHymn) => titles?.has(norm(h.title)) ?? false;
  const notOwned = (hymns ?? []).filter((h) => !owned(h));

  function toggle(h: LibraryHymn) {
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(h.number)) n.delete(h.number);
      else n.add(h.number);
      return n;
    });
  }

  async function doImport(items: LibraryHymn[]) {
    setBusy(true);
    try {
      const r = await importHymns(items);
      setResult(`Added ${r.added} hymn${r.added === 1 ? '' : 's'} to your library${r.skipped ? ` (${r.skipped} already there)` : ''}.`);
      setPicked(new Set());
    } finally {
      setBusy(false);
    }
  }

  const slides = useMemo(() => (focus ? songSlides({ ...focus, favorite: false, updatedAt: 0 }, theme) : []), [focus, theme]);

  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={`Hymn library${hymns ? ` · ${hymns.length} public-domain hymns` : ''}`}
      footer={
        <>
          {result && (
            <span className="mr-auto flex items-center gap-1.5 text-sm text-emerald-300">
              <Check size={16} /> {result}
            </span>
          )}
          <Button onClick={() => doImport(notOwned)} disabled={busy || !notOwned.length}>
            Add all ({notOwned.length})
          </Button>
          <Button variant="primary" onClick={() => doImport((hymns ?? []).filter((h) => picked.has(h.number)))} disabled={busy || !picked.size}>
            Add selected ({picked.size})
          </Button>
        </>
      }
    >
      {error && <div className="text-red-300">{error}</div>}
      {!hymns && !error && <div className="text-slate-400">Loading…</div>}
      {hymns && (
        <div className="grid h-[60vh] grid-cols-[1fr_300px] gap-4">
          <div className="flex min-h-0 flex-col">
            <div className="relative mb-2">
              <Search size={16} className="absolute top-2.5 left-3 text-slate-500" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search title, author or words…" className="pl-9" autoFocus />
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto rounded-lg border border-slate-700">
              {list.map((h) => {
                const have = owned(h);
                return (
                  <div
                    key={h.number}
                    onClick={() => setFocus(h)}
                    className={`flex cursor-pointer items-center gap-3 border-b border-slate-700/60 px-3 py-2 last:border-0 ${focus?.number === h.number ? 'bg-brand-600/20' : 'hover:bg-slate-700/40'}`}
                  >
                    <input
                      type="checkbox"
                      checked={picked.has(h.number)}
                      disabled={have}
                      onClick={(e) => e.stopPropagation()}
                      onChange={() => toggle(h)}
                      className="h-4 w-4 accent-brand-500"
                      aria-label={`Select ${h.title}`}
                    />
                    <span className="w-6 text-right text-xs text-slate-500">{h.number}</span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium text-slate-100">{h.title}</div>
                      <div className="truncate text-xs text-slate-500">{h.author}</div>
                    </div>
                    {have && <Badge color="emerald">In library</Badge>}
                  </div>
                );
              })}
              {!list.length && <div className="p-6 text-center text-sm text-slate-500">No hymns match.</div>}
            </div>
          </div>
          <div className="min-h-0 overflow-y-auto">
            {focus && (
              <>
                <div className="font-semibold text-white">{focus.title}</div>
                <div className="mb-3 text-xs text-slate-400">{focus.author}</div>
                <div className="space-y-2">
                  {slides.map((s, i) => (
                    <div key={i}>
                      <div className="mb-0.5 text-[10px] font-semibold text-slate-500 uppercase">{s.label}</div>
                      <SlideThumb slide={s} theme={theme} className="rounded ring-1 ring-slate-700" />
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
