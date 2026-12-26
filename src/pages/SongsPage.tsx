import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { BookMarked, FolderOpen, Music, Plus, Save, Search, Star, Trash2, X } from 'lucide-react';
import { db } from '../lib/db';
import { useTheme } from '../lib/settings';
import { songSlides } from '../lib/slides';
import type { Song } from '../lib/types';
import { Badge, Button, Card, EmptyState, Field, Input, Modal, PageHeader, Select, Textarea, confirmAction } from '../components/ui';
import { SlideThumb } from '../components/SlideView';
import { AddToProgrammeButton } from '../components/AddToProgramme';
import { HymnLibraryModal } from '../components/HymnLibrary';

const BLANK: Song = { title: '', author: '', number: '', categoryId: null, lyrics: '', favorite: false, updatedAt: 0 };

export default function SongsPage() {
  const theme = useTheme();
  const songs = useLiveQuery(() => db.songs.orderBy('title').toArray(), []);
  const categories = useLiveQuery(() => db.categories.orderBy('name').toArray(), []);
  const [query, setQuery] = useState('');
  const [cat, setCat] = useState<string>('all');
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [draft, setDraft] = useState<Song | null>(null);
  const [dirty, setDirty] = useState(false);
  const [catModal, setCatModal] = useState(false);
  const [hymnModal, setHymnModal] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (songs ?? []).filter((s) => {
      if (cat === 'fav' && !s.favorite) return false;
      if (cat !== 'all' && cat !== 'fav' && String(s.categoryId) !== cat) return false;
      if (!q) return true;
      return s.title.toLowerCase().includes(q) || s.lyrics.toLowerCase().includes(q) || s.number === q || s.author.toLowerCase().includes(q);
    });
  }, [songs, query, cat]);

  useEffect(() => {
    if (selectedId == null || dirty) return;
    const s = songs?.find((x) => x.id === selectedId);
    if (s) setDraft(s);
  }, [songs, selectedId, dirty]);

  function select(s: Song) {
    if (dirty && !confirmAction('Discard unsaved changes?')) return;
    setSelectedId(s.id!);
    setDraft(s);
    setDirty(false);
    setError(null);
  }

  function newSong() {
    if (dirty && !confirmAction('Discard unsaved changes?')) return;
    setSelectedId(null);
    setDraft({ ...BLANK, categoryId: cat !== 'all' && cat !== 'fav' ? Number(cat) : null });
    setDirty(false);
    setError(null);
  }

  function update(patch: Partial<Song>) {
    setDraft((d) => (d ? { ...d, ...patch } : d));
    setDirty(true);
  }

  async function save() {
    if (!draft) return;
    if (!draft.title.trim()) return setError('Please enter a song title.');
    if (!draft.lyrics.trim()) return setError('Please enter the lyrics.');
    const rec = { ...draft, title: draft.title.trim(), updatedAt: Date.now() };
    if (draft.id) await db.songs.put(rec);
    else {
      const id = await db.songs.add(rec);
      setSelectedId(id as number);
      setDraft({ ...rec, id: id as number });
    }
    setDirty(false);
    setError(null);
  }

  async function remove() {
    if (!draft?.id) return;
    const uses = await db.programmes.filter((p) => p.items.some((i) => i.type === 'song' && i.songId === draft.id)).count();
    if (!confirmAction(`Delete "${draft.title}"?${uses ? ` It is used in ${uses} programme(s).` : ''}`)) return;
    await db.songs.delete(draft.id);
    setDraft(null);
    setSelectedId(null);
    setDirty(false);
  }

  async function toggleFav(s: Song) {
    await db.songs.update(s.id!, { favorite: !s.favorite });
  }

  const slides = useMemo(() => (draft ? songSlides(draft, theme) : []), [draft, theme]);
  const catName = (id?: number | null) => categories?.find((c) => c.id === id)?.name;

  return (
    <div className="flex h-full flex-col p-6">
      <PageHeader
        title="Songs & Hymns"
        subtitle={`${songs?.length ?? 0} songs in your library`}
        actions={
          <>
            <Button onClick={() => setHymnModal(true)}>
              <BookMarked size={16} /> Hymn library
            </Button>
            <Button onClick={() => setCatModal(true)}>
              <FolderOpen size={16} /> Categories
            </Button>
            <Button variant="primary" onClick={newSong}>
              <Plus size={16} /> New song
            </Button>
          </>
        }
      />
      <div className="flex min-h-0 flex-1 gap-5">
        <Card className="flex w-80 shrink-0 flex-col">
          <div className="space-y-2 border-b border-slate-700 p-3">
            <div className="relative">
              <Search size={16} className="absolute top-2.5 left-3 text-slate-500" />
              <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search title, lyrics, number…" className="pl-9" />
            </div>
            <Select value={cat} onChange={(e) => setCat(e.target.value)}>
              <option value="all">All categories</option>
              <option value="fav">★ Favourites</option>
              {categories?.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-1.5">
            {filtered.length === 0 && <div className="p-6 text-center text-sm text-slate-500">No songs found.</div>}
            {filtered.map((s) => (
              <div
                key={s.id}
                onClick={() => select(s)}
                className={`group flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 ${selectedId === s.id ? 'bg-brand-600/25' : 'hover:bg-slate-700/50'}`}
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium text-slate-100">
                    {s.number && <span className="mr-1.5 text-slate-500">{s.number}.</span>}
                    {s.title}
                  </div>
                  <div className="truncate text-xs text-slate-500">{catName(s.categoryId) ?? 'Uncategorised'}</div>
                </div>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    void toggleFav(s);
                  }}
                  className={s.favorite ? 'text-amber-400' : 'text-slate-600 opacity-0 group-hover:opacity-100'}
                  aria-label="Toggle favourite"
                >
                  <Star size={15} fill={s.favorite ? 'currentColor' : 'none'} />
                </button>
              </div>
            ))}
          </div>
        </Card>

        {!draft ? (
          <div className="flex flex-1 items-center justify-center">
            <EmptyState icon={<Music size={36} />} title="Select a song or create a new one">
              Lyrics are split into slides automatically. Separate verses with a blank line and label them
              <br />
              with lines like <code className="text-slate-300">Verse 1</code>, <code className="text-slate-300">Chorus</code> or{' '}
              <code className="text-slate-300">Bridge</code>.
            </EmptyState>
          </div>
        ) : (
          <div className="flex min-h-0 min-w-0 flex-1 gap-5">
            <Card className="flex min-w-0 flex-1 flex-col p-5">
              <div className="grid grid-cols-6 gap-3">
                <div className="col-span-4">
                  <Field label="Title">
                    <Input value={draft.title} onChange={(e) => update({ title: e.target.value })} placeholder="Song title" />
                  </Field>
                </div>
                <div className="col-span-2">
                  <Field label="Hymn no.">
                    <Input value={draft.number ?? ''} onChange={(e) => update({ number: e.target.value })} />
                  </Field>
                </div>
                <div className="col-span-3">
                  <Field label="Author / Composer">
                    <Input value={draft.author} onChange={(e) => update({ author: e.target.value })} />
                  </Field>
                </div>
                <div className="col-span-3">
                  <Field label="Category">
                    <Select value={draft.categoryId ?? ''} onChange={(e) => update({ categoryId: e.target.value ? Number(e.target.value) : null })}>
                      <option value="">Uncategorised</option>
                      {categories?.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </Select>
                  </Field>
                </div>
              </div>
              <div className="mt-3 flex min-h-0 flex-1 flex-col">
                <Field label="Lyrics" hint="Blank line = new slide. Label lines: Verse 1, Chorus, Bridge, Pre-Chorus, Tag, Ending.">
                  <Textarea
                    value={draft.lyrics}
                    onChange={(e) => update({ lyrics: e.target.value })}
                    className="h-[46vh] resize-none font-mono text-[13px] leading-relaxed"
                    placeholder={'Verse 1\nAmazing grace, how sweet the sound\n...\n\nChorus\n...'}
                  />
                </Field>
              </div>
              {error && <div className="mt-3 rounded-lg bg-red-500/15 px-3 py-2 text-sm text-red-300">{error}</div>}
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <Button variant="primary" onClick={save} disabled={!dirty && !!draft.id}>
                  <Save size={16} /> {draft.id ? 'Save changes' : 'Save song'}
                </Button>
                {draft.id && <AddToProgrammeButton item={{ type: 'song', songId: draft.id }} />}
                {dirty && <Badge color="amber">Unsaved changes</Badge>}
                <div className="flex-1" />
                {draft.id && (
                  <Button variant="ghost" onClick={remove} className="text-red-300 hover:text-red-200">
                    <Trash2 size={16} /> Delete
                  </Button>
                )}
              </div>
            </Card>
            <Card className="flex w-80 shrink-0 flex-col">
              <div className="border-b border-slate-700 px-4 py-3 text-sm font-semibold text-slate-300">
                Slide preview <span className="font-normal text-slate-500">· {slides.length} slides</span>
              </div>
              <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
                {slides.map((s, i) => (
                  <div key={i}>
                    <div className="mb-1 text-[11px] font-semibold text-slate-400 uppercase">{s.label}</div>
                    <SlideThumb slide={s} theme={theme} className="rounded-md ring-1 ring-slate-700" />
                  </div>
                ))}
              </div>
            </Card>
          </div>
        )}
      </div>
      <CategoriesModal open={catModal} onClose={() => setCatModal(false)} />
      {hymnModal && <HymnLibraryModal onClose={() => setHymnModal(false)} />}
    </div>
  );
}

function CategoriesModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const categories = useLiveQuery(() => db.categories.orderBy('name').toArray(), []);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  async function add() {
    const n = name.trim();
    if (!n) return;
    try {
      await db.categories.add({ name: n });
      setName('');
      setError(null);
    } catch {
      setError('That category already exists.');
    }
  }
  async function remove(id: number) {
    if (!confirmAction('Delete this category? Songs in it will become uncategorised.')) return;
    await db.transaction('rw', db.categories, db.songs, async () => {
      await db.songs.where('categoryId').equals(id).modify({ categoryId: null });
      await db.categories.delete(id);
    });
  }
  async function rename(id: number, value: string) {
    if (value.trim()) await db.categories.update(id, { name: value.trim() }).catch(() => setError('That name is taken.'));
  }
  return (
    <Modal open={open} onClose={onClose} title="Song categories">
      <div className="mb-4 flex gap-2">
        <Input value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} placeholder="New category name" />
        <Button variant="primary" onClick={add}>
          <Plus size={16} /> Add
        </Button>
      </div>
      {error && <div className="mb-3 text-sm text-red-300">{error}</div>}
      <div className="space-y-1.5">
        {categories?.map((c) => (
          <div key={c.id} className="flex items-center gap-2">
            <Input defaultValue={c.name} onBlur={(e) => rename(c.id!, e.target.value)} />
            <Button variant="ghost" onClick={() => remove(c.id!)} aria-label="Delete category">
              <X size={16} />
            </Button>
          </div>
        ))}
      </div>
    </Modal>
  );
}
