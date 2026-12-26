import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowDown, ArrowLeft, ArrowUp, BookOpen, ChevronDown, ChevronRight, Copy, GripVertical, Image as ImageIcon, Megaphone, MonitorPlay, Music, Trash2, TriangleAlert } from 'lucide-react';
import { db } from '../lib/db';
import { useLive } from '../lib/live';
import { BIBLE_VERSIONS, BOOK_NAMES, parseReference } from '../lib/bible';
import { itemIsMissing, itemSlides, itemTitle, newKey } from '../lib/slides';
import { useSlideContext } from '../lib/useSlideContext';
import type { Programme, ProgrammeItem, ScriptureRef } from '../lib/types';
import { Badge, Button, Card, Input, PageHeader, Select, confirmAction } from '../components/ui';
import { SlideThumb } from '../components/SlideView';
import { AddItemPanel } from '../components/AddItemPanel';
import { duplicateProgramme } from './ProgrammesPage';

export const ITEM_ICONS = { song: Music, scripture: BookOpen, announcement: Megaphone, media: ImageIcon } as const;
export const ITEM_COLORS = { song: 'text-brand-300', scripture: 'text-amber-300', announcement: 'text-sky-300', media: 'text-rose-300' } as const;

export default function ProgrammeEditor() {
  const { id } = useParams();
  const pid = Number(id);
  const nav = useNavigate();
  const live = useLive();
  const programme = useLiveQuery(() => db.programmes.get(pid), [pid]);
  const ctx = useSlideContext();
  const [expanded, setExpanded] = useState<string | null>(null);
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [overKey, setOverKey] = useState<string | null>(null);

  if (programme === undefined) return <div className="p-8 text-slate-400">Loading…</div>;
  if (programme === null) return <div className="p-8 text-slate-400">Programme not found. <Link className="text-brand-300" to="/programmes">Back to programmes</Link></div>;

  const p = programme as Programme;
  const backgrounds = [...ctx.media.values()].filter((m) => m.isBackground);

  async function save(patch: Partial<Programme>) {
    await db.programmes.update(pid, { ...patch, updatedAt: Date.now() });
  }
  const setItems = (items: ProgrammeItem[]) => save({ items });

  function move(from: number, to: number) {
    if (to < 0 || to >= p.items.length) return;
    const items = [...p.items];
    const [it] = items.splice(from, 1);
    items.splice(to, 0, it);
    void setItems(items);
  }

  function updateItem(key: string, patch: Partial<ProgrammeItem>) {
    void setItems(p.items.map((i) => (i.key === key ? ({ ...i, ...patch } as ProgrammeItem) : i)));
  }

  function present() {
    live.setProgrammeId(pid);
    void db.programmes.update(pid, { openedAt: Date.now() });
    nav('/live');
  }

  return (
    <div className="flex h-full flex-col p-6">
      <div className="mb-2">
        <Link to="/programmes" className="inline-flex items-center gap-1 text-sm text-slate-400 hover:text-white">
          <ArrowLeft size={14} /> All programmes
        </Link>
      </div>
      <PageHeader
        title="Programme builder"
        actions={
          <>
            <Button onClick={async () => nav(`/programmes/${await duplicateProgramme(p)}`)}>
              <Copy size={16} /> Duplicate
            </Button>
            <Button variant="live" onClick={present} disabled={!p.items.length}>
              <MonitorPlay size={16} /> Present
            </Button>
          </>
        }
      />
      <div className="mb-4 grid grid-cols-[1fr_200px] gap-3">
        <Input
          key={`name-${p.id}`}
          defaultValue={p.name}
          onBlur={(e) => e.target.value.trim() && e.target.value !== p.name && save({ name: e.target.value.trim() })}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          className="text-base font-semibold"
          aria-label="Programme name"
        />
        <Input type="date" value={p.date} onChange={(e) => save({ date: e.target.value })} aria-label="Service date" />
      </div>

      <div className="flex min-h-0 flex-1 gap-5">
        <Card className="flex min-w-0 flex-1 flex-col">
          <div className="flex items-center justify-between border-b border-slate-700 px-4 py-2.5 text-sm">
            <span className="font-semibold text-slate-200">Order of service</span>
            <span className="text-slate-500">{p.items.length} items · drag to reorder</span>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-2">
            {p.items.length === 0 && (
              <div className="p-10 text-center text-sm text-slate-500">Add songs, scripture, announcements and media from the panel on the right.</div>
            )}
            {p.items.map((item, idx) => {
              const Icon = ITEM_ICONS[item.type];
              const missing = itemIsMissing(item, ctx);
              const open = expanded === item.key;
              const slides = open ? itemSlides(item, ctx) : [];
              return (
                <div
                  key={item.key}
                  draggable
                  onDragStart={(e) => {
                    setDragKey(item.key);
                    e.dataTransfer.effectAllowed = 'move';
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setOverKey(item.key);
                  }}
                  onDragEnd={() => {
                    setDragKey(null);
                    setOverKey(null);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    const from = p.items.findIndex((i) => i.key === dragKey);
                    if (from >= 0 && from !== idx) move(from, idx);
                    setDragKey(null);
                    setOverKey(null);
                  }}
                  className={`mb-1.5 rounded-lg border bg-slate-800 ${overKey === item.key && dragKey !== item.key ? 'border-brand-400' : 'border-slate-700'} ${dragKey === item.key ? 'opacity-40' : ''}`}
                >
                  <div className="flex items-center gap-2 px-2 py-2">
                    <GripVertical size={16} className="cursor-grab text-slate-600" />
                    <span className="w-5 text-right text-xs text-slate-500">{idx + 1}</span>
                    <button onClick={() => setExpanded(open ? null : item.key)} className="text-slate-400 hover:text-white" aria-label="Toggle preview">
                      {open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                    </button>
                    <Icon size={16} className={ITEM_COLORS[item.type]} />
                    <span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-100">{itemTitle(item, ctx)}</span>
                    {missing && (
                      <Badge color="red">
                        <TriangleAlert size={11} /> Missing
                      </Badge>
                    )}
                    {item.backgroundId ? <Badge color="brand">Custom bg</Badge> : null}
                    <Button size="sm" variant="ghost" onClick={() => move(idx, idx - 1)} disabled={idx === 0} aria-label="Move up">
                      <ArrowUp size={14} />
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => move(idx, idx + 1)} disabled={idx === p.items.length - 1} aria-label="Move down">
                      <ArrowDown size={14} />
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        if (confirmAction(`Remove "${itemTitle(item, ctx)}" from this programme?`)) void setItems(p.items.filter((i) => i.key !== item.key));
                      }}
                      aria-label="Remove item"
                    >
                      <Trash2 size={14} />
                    </Button>
                  </div>
                  {open && (
                    <div className="border-t border-slate-700 p-3">
                      <div className="mb-3 flex flex-wrap items-end gap-3">
                        {item.type === 'scripture' && <ScriptureRefEditor value={item.ref} onChange={(ref) => updateItem(item.key, { ref })} />}
                        {item.type === 'song' && !missing && (
                          <Link to="/songs" className="text-xs text-brand-300 hover:underline">
                            Edit lyrics in Songs library →
                          </Link>
                        )}
                        {item.type !== 'media' && (
                          <label className="text-xs text-slate-400">
                            <span className="mb-1 block font-semibold uppercase">Background</span>
                            <Select
                              value={item.backgroundId ?? ''}
                              onChange={(e) => updateItem(item.key, { backgroundId: e.target.value ? Number(e.target.value) : null })}
                              className="w-56"
                            >
                              <option value="">Theme default</option>
                              {backgrounds.map((b) => (
                                <option key={b.id} value={b.id}>
                                  {b.name}
                                </option>
                              ))}
                            </Select>
                          </label>
                        )}
                      </div>
                      <div className="grid grid-cols-3 gap-2 lg:grid-cols-4">
                        {slides.map((s, i) => (
                          <div key={i}>
                            <SlideThumb slide={s} theme={ctx.theme} className="rounded ring-1 ring-slate-700" />
                            <div className="mt-0.5 truncate text-[10px] text-slate-500">{s.label}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </Card>
        <Card className="flex w-80 shrink-0 flex-col">
          <div className="border-b border-slate-700 px-4 py-2.5 text-sm font-semibold text-slate-200">Add to programme</div>
          <div className="min-h-0 flex-1">
            <AddItemPanel onAdd={(it) => setItems([...p.items, { ...it, key: newKey() } as ProgrammeItem])} />
          </div>
        </Card>
      </div>
    </div>
  );
}

function ScriptureRefEditor({ value, onChange }: { value: ScriptureRef; onChange: (r: ScriptureRef) => void }) {
  const [text, setText] = useState(() => {
    const v = value.verses;
    const contiguous = v.length > 0 && v[v.length - 1] - v[0] === v.length - 1;
    const verses = !v.length ? '' : contiguous ? `:${v[0]}${v.length > 1 ? '-' + v[v.length - 1] : ''}` : `:${v.join(',')}`;
    return `${BOOK_NAMES[value.book]} ${value.chapter}${verses}`;
  });
  const [err, setErr] = useState(false);
  function apply() {
    const r = parseReference(text.replace(/,.*$/, ''));
    if (!r) return setErr(true);
    setErr(false);
    const verses: number[] = [];
    if (r.verseStart) for (let v = r.verseStart; v <= (r.verseEnd ?? r.verseStart); v++) verses.push(v);
    onChange({ book: r.book, chapter: r.chapter, verses, version: value.version });
  }
  return (
    <label className="text-xs text-slate-400">
      <span className="mb-1 block font-semibold uppercase">Passage</span>
      <div className="flex gap-2">
        <Input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && apply()} className={`w-56 ${err ? 'border-red-500' : ''}`} />
        <Button size="sm" onClick={apply}>
          Update
        </Button>
        <Select value={value.version ?? 'kjv'} onChange={(e) => onChange({ ...value, version: e.target.value })} className="w-24" aria-label="Bible version">
          {BIBLE_VERSIONS.map((v) => (
            <option key={v.id} value={v.id}>
              {v.abbr}
            </option>
          ))}
        </Select>
      </div>
    </label>
  );
}
