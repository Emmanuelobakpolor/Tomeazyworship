import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ChevronLeft,
  ChevronRight,
  Church,
  Eraser,
  ExternalLink,
  Monitor,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Square,
  TriangleAlert,
  Tv,
  Undo2,
  X,
} from 'lucide-react';
import { db } from '../lib/db';
import { useLive, type LiveItem } from '../lib/live';
import { saveTheme, usePrefs } from '../lib/settings';
import { itemIsMissing, itemSlides, itemTitle, newKey } from '../lib/slides';
import { useSlideContext } from '../lib/useSlideContext';
import { supportsScreenDetails } from '../lib/display';
import type { ProgrammeItem, Theme } from '../lib/types';
import { Button, Modal, Select } from '../components/ui';
import { SlideThumb } from '../components/SlideView';
import { AddItemPanel } from '../components/AddItemPanel';
import { VoiceButton, VoiceStrip, useVoiceScripture } from '../components/VoiceScripture';
import type { NewItem } from '../components/AddToProgramme';
import { ITEM_COLORS, ITEM_ICONS } from './ProgrammeEditor';

function isTyping(e: KeyboardEvent) {
  const t = e.target as HTMLElement | null;
  return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
}

export default function LivePage() {
  const live = useLive();
  const prefs = usePrefs();
  const ctx = useSlideContext();
  const programmes = useLiveQuery(() => db.programmes.orderBy('date').reverse().toArray(), []);
  const programme = useLiveQuery(() => (live.programmeId ? db.programmes.get(live.programmeId) : undefined), [live.programmeId]);
  const items = programme?.items ?? [];
  const [previewKey, setPreviewKey] = useState<string | null>(null);
  const [previewIndex, setPreviewIndex] = useState(0);
  const [adding, setAdding] = useState(false);
  const voice = useVoiceScripture(ctx.theme);

  // Build slides for every programme item once per data change.
  const slidesByKey = useMemo(() => {
    const m = new Map<string, LiveItem>();
    for (const it of items) m.set(it.key, { key: it.key, title: itemTitle(it, ctx), slides: itemSlides(it, ctx) });
    return m;
  }, [items, ctx]);

  // Default preview to the first item.
  useEffect(() => {
    if (items.length && (!previewKey || !slidesByKey.has(previewKey))) {
      setPreviewKey(items[0].key);
      setPreviewIndex(0);
    }
  }, [items, previewKey, slidesByKey]);

  // Keep the live item fresh if its content is edited while it is on screen.
  const { liveItem, refreshLiveItem } = live;
  useEffect(() => {
    if (!liveItem) return;
    const fresh = slidesByKey.get(liveItem.key);
    if (fresh && JSON.stringify(fresh.slides) !== JSON.stringify(liveItem.slides)) refreshLiveItem(fresh);
  }, [slidesByKey, liveItem, refreshLiveItem]);

  const preview = previewKey ? slidesByKey.get(previewKey) ?? null : null;
  const liveIdxInProgramme = live.liveItem ? items.findIndex((i) => i.key === live.liveItem!.key) : -1;

  const sendPreviewLive = useCallback(
    (index = previewIndex) => {
      if (!preview) return;
      live.goLive(preview, index);
      // Move preview to the following item, like a cue list.
      const pos = items.findIndex((i) => i.key === preview.key);
      if (pos >= 0 && pos < items.length - 1) {
        setPreviewKey(items[pos + 1].key);
        setPreviewIndex(0);
      }
    },
    [preview, previewIndex, live, items],
  );

  const goNext = useCallback(() => {
    if (live.next()) return;
    if (!prefs.autoAdvanceItems || liveIdxInProgramme < 0) return;
    const nextItem = items[liveIdxInProgramme + 1];
    if (!nextItem) return;
    const li = slidesByKey.get(nextItem.key);
    if (!li) return;
    live.goLive(li, 0);
    const after = items[liveIdxInProgramme + 2];
    if (after) {
      setPreviewKey(after.key);
      setPreviewIndex(0);
    }
  }, [live, prefs.autoAdvanceItems, liveIdxInProgramme, items, slidesByKey]);

  const goPrev = useCallback(() => {
    if (live.prev()) return;
    if (!prefs.autoAdvanceItems || liveIdxInProgramme <= 0) return;
    const prevItem = items[liveIdxInProgramme - 1];
    const li = prevItem && slidesByKey.get(prevItem.key);
    if (li) live.goLive(li, li.slides.length - 1);
  }, [live, prefs.autoAdvanceItems, liveIdxInProgramme, items, slidesByKey]);

  // Keyboard & presentation-clicker shortcuts.
  const handlers = useRef({ goNext, goPrev, sendPreviewLive });
  handlers.current = { goNext, goPrev, sendPreviewLive };
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (isTyping(e) || e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key;
      if (['ArrowRight', 'ArrowDown', 'PageDown', ' '].includes(k)) handlers.current.goNext();
      else if (['ArrowLeft', 'ArrowUp', 'PageUp'].includes(k)) handlers.current.goPrev();
      else if (k === 'b' || k === 'B' || k === '.') live.toggleMode('black');
      else if (k === 'c' || k === 'C') live.toggleMode('clear');
      else if (k === 'l' || k === 'L') live.toggleMode('logo');
      else if (k === 'Escape') live.restore();
      else if (k === 'Enter') handlers.current.sendPreviewLive();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [live]);

  async function addItem(it: NewItem) {
    if (!programme) return;
    const item = { ...it, key: newKey() } as ProgrammeItem;
    await db.programmes.update(programme.id!, { items: [...programme.items, item], updatedAt: Date.now() });
    setPreviewKey(item.key);
    setPreviewIndex(0);
    setAdding(false);
  }

  const liveVideo = live.liveSlide?.kind === 'media' && live.liveSlide.mediaKind === 'video';
  const modeLabel = { live: 'LIVE', black: 'BLACKOUT', clear: 'CLEARED', logo: 'LOGO' }[live.mode];

  return (
    <div className="flex h-full flex-col bg-slate-950">
      {/* Top bar: programme + projector */}
      <div className="flex flex-wrap items-center gap-3 border-b border-slate-800 bg-slate-900 px-4 py-2.5">
        <Select
          value={live.programmeId ?? ''}
          onChange={(e) => {
            const id = e.target.value ? Number(e.target.value) : null;
            live.setProgrammeId(id);
            setPreviewKey(null);
            if (id) void db.programmes.update(id, { openedAt: Date.now() });
          }}
          className="w-72"
          aria-label="Programme"
        >
          <option value="">— Select a service programme —</option>
          {programmes?.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} ({p.date})
            </option>
          ))}
        </Select>
        <VoiceButton voice={voice} />
        <div className="flex-1" />
        <ProjectorControls />
      </div>

      <VoiceStrip voice={voice} />

      {live.projectorStatus === 'display-lost' && (
        <div className="flex items-center gap-3 bg-amber-500/15 px-4 py-2 text-sm text-amber-200">
          <TriangleAlert size={16} /> The projector display was disconnected. Reconnect the cable, then
          <Button size="sm" onClick={live.openProjector}>
            Reopen on projector
          </Button>
        </div>
      )}

      <div className="flex min-h-0 flex-1">
        {/* Schedule */}
        <div className="flex w-72 shrink-0 flex-col border-r border-slate-800 bg-slate-900/60">
          <div className="flex items-center justify-between px-3 py-2 text-xs font-semibold tracking-wide text-slate-400 uppercase">
            Programme
            {programme && (
              <button onClick={() => setAdding(true)} className="flex items-center gap-1 rounded px-1.5 py-0.5 text-brand-300 normal-case hover:bg-slate-800">
                <Plus size={14} /> Add
              </button>
            )}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
            {!programme && (
              <div className="p-4 text-sm text-slate-500">
                Choose a programme above, or <Link to="/programmes" className="text-brand-300">create one</Link>. You can also present directly from the Bible, Songs or Media pages.
              </div>
            )}
            {items.map((it, i) => {
              const Icon = ITEM_ICONS[it.type];
              const isLive = live.liveItem?.key === it.key;
              const isPrev = previewKey === it.key;
              return (
                <button
                  key={it.key}
                  onClick={() => {
                    setPreviewKey(it.key);
                    setPreviewIndex(0);
                  }}
                  onDoubleClick={() => {
                    const li = slidesByKey.get(it.key);
                    if (li) live.goLive(li, 0);
                  }}
                  className={`mb-1 flex w-full items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-sm ${
                    isLive ? 'border-red-500/70 bg-red-500/15' : isPrev ? 'border-brand-500/70 bg-brand-500/15' : 'border-transparent hover:bg-slate-800'
                  }`}
                >
                  <span className="w-4 text-right text-[11px] text-slate-500">{i + 1}</span>
                  <Icon size={15} className={ITEM_COLORS[it.type]} />
                  <span className="min-w-0 flex-1 truncate text-slate-100">{slidesByKey.get(it.key)?.title}</span>
                  {itemIsMissing(it, ctx) && <TriangleAlert size={14} className="text-red-400" />}
                  {isLive && <span className="rounded bg-red-600 px-1 text-[10px] font-bold text-white">LIVE</span>}
                </button>
              );
            })}
          </div>
          <div className="border-t border-slate-800 p-3 text-[11px] leading-relaxed text-slate-500">
            <b className="text-slate-400">Shortcuts:</b> → / Space next · ← previous · Enter send preview live · B black · C clear · L logo · Esc restore
          </div>
        </div>

        {/* Preview */}
        <Pane
          title="Preview"
          subtitle={preview?.title}
          accent="brand"
          big={<SlideThumb slide={preview?.slides[previewIndex] ?? null} theme={ctx.theme} className="rounded-lg ring-2 ring-brand-500/60" />}
          action={
            <div className="flex items-center gap-3">
              <TextSizeControl kind={preview?.slides[previewIndex]?.kind} theme={ctx.theme} />
              <Button variant="primary" onClick={() => sendPreviewLive()} disabled={!preview}>
                Go live <ChevronRight size={16} />
              </Button>
            </div>
          }
        >
          {preview?.slides.map((s, i) => (
            <SlideCell
              key={i}
              label={s.label}
              active={i === previewIndex}
              color="brand"
              onClick={() => setPreviewIndex(i)}
              onDoubleClick={() => sendPreviewLive(i)}
            >
              <SlideThumb slide={s} theme={ctx.theme} />
            </SlideCell>
          ))}
        </Pane>

        {/* Live */}
        <Pane
          title={modeLabel}
          subtitle={live.liveItem?.title}
          accent={live.mode === 'live' ? 'red' : 'amber'}
          big={
            <SlideThumb
              slide={live.liveSlide}
              theme={ctx.theme}
              mode={live.mode}
              className={`rounded-lg ring-2 ${live.mode === 'live' ? 'ring-red-500/70' : 'ring-amber-400/70'}`}
            />
          }
          action={
            live.liveItem && (
              <span className="text-xs text-slate-400">
                Slide {live.liveIndex + 1} / {live.liveItem.slides.length}
              </span>
            )
          }
        >
          {live.liveItem?.slides.map((s, i) => (
            <SlideCell key={i} label={s.label} active={i === live.liveIndex} color="red" onClick={() => live.showSlide(i)}>
              <SlideThumb slide={s} theme={ctx.theme} />
            </SlideCell>
          ))}
          {!live.liveItem && <div className="col-span-full p-6 text-center text-sm text-slate-500">Nothing is live. Pick an item and press “Go live”.</div>}
        </Pane>
      </div>

      {/* Control bar */}
      <div className="flex flex-wrap items-center gap-2 border-t border-slate-800 bg-slate-900 px-4 py-3">
        <Button size="lg" onClick={goPrev} title="Previous (←)">
          <ChevronLeft size={20} /> Prev
        </Button>
        <Button size="lg" variant="primary" onClick={goNext} title="Next (→ / Space)">
          Next <ChevronRight size={20} />
        </Button>
        <div className="mx-2 h-8 w-px bg-slate-700" />
        <ModeButton active={live.mode === 'black'} onClick={() => live.toggleMode('black')} title="Black screen (B)">
          <Square size={18} fill="currentColor" /> Black
        </ModeButton>
        <ModeButton active={live.mode === 'clear'} onClick={() => live.toggleMode('clear')} title="Clear text, keep background (C)">
          <Eraser size={18} /> Clear
        </ModeButton>
        <ModeButton active={live.mode === 'logo'} onClick={() => live.toggleMode('logo')} title="Show church logo (L)">
          <Church size={18} /> Logo
        </ModeButton>
        <Button size="lg" variant={live.mode !== 'live' ? 'live' : 'secondary'} onClick={live.restore} disabled={live.mode === 'live'} title="Restore (Esc)">
          <Undo2 size={18} /> Restore
        </Button>
        {liveVideo && (
          <>
            <div className="mx-2 h-8 w-px bg-slate-700" />
            <span className="text-xs text-slate-400">Video:</span>
            <Button onClick={() => live.videoCommand('play')}>
              <Play size={16} /> Play
            </Button>
            <Button onClick={() => live.videoCommand('pause')}>
              <Pause size={16} /> Pause
            </Button>
            <Button onClick={() => live.videoCommand('restart')}>
              <RotateCcw size={16} /> Restart
            </Button>
          </>
        )}
      </div>

      <Modal open={adding} onClose={() => setAdding(false)} title="Add to this programme">
        <div className="h-[60vh]">
          <AddItemPanel onAdd={addItem} />
        </div>
      </Modal>
    </div>
  );
}

function Pane({
  title,
  subtitle,
  accent,
  big,
  action,
  children,
}: {
  title: string;
  subtitle?: string;
  accent: 'brand' | 'red' | 'amber';
  big: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  const dot = { brand: 'bg-brand-500', red: 'bg-red-500 animate-pulse', amber: 'bg-amber-400' }[accent];
  return (
    <div className="flex min-w-0 flex-1 flex-col border-r border-slate-800 last:border-r-0">
      <div className="p-4 pb-3">
        <div className="mb-2 flex items-center gap-2">
          <span className={`h-2.5 w-2.5 rounded-full ${dot}`} />
          <span className="text-xs font-bold tracking-wider text-slate-300 uppercase">{title}</span>
          <span className="min-w-0 flex-1 truncate text-sm text-slate-400">{subtitle}</span>
          {action}
        </div>
        {big}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
        <div className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-2">{children}</div>
      </div>
    </div>
  );
}

function SlideCell({
  label,
  active,
  color,
  onClick,
  onDoubleClick,
  children,
}: {
  label?: string;
  active: boolean;
  color: 'brand' | 'red';
  onClick: () => void;
  onDoubleClick?: () => void;
  children: React.ReactNode;
}) {
  const ring = active ? (color === 'red' ? 'ring-2 ring-red-500' : 'ring-2 ring-brand-500') : 'ring-1 ring-slate-700 hover:ring-slate-500';
  return (
    <button onClick={onClick} onDoubleClick={onDoubleClick} className="text-left">
      <div className={`overflow-hidden rounded ${ring}`}>{children}</div>
      <div className={`mt-0.5 truncate text-[10px] ${active ? 'font-semibold text-slate-200' : 'text-slate-500'}`}>{label}</div>
    </button>
  );
}

function ModeButton({ active, children, ...rest }: { active: boolean; children: React.ReactNode; onClick: () => void; title: string }) {
  return (
    <button
      {...rest}
      className={`inline-flex items-center gap-2 rounded-lg px-5 py-3 text-base font-medium transition-colors ${
        active ? 'bg-amber-500 text-slate-950' : 'bg-slate-700 text-slate-100 hover:bg-slate-600'
      }`}
    >
      {children}
    </button>
  );
}

function ProjectorControls() {
  const live = useLive();
  const connected = live.projectorStatus === 'connected';
  return (
    <div className="flex items-center gap-2">
      {supportsScreenDetails ? (
        <>
          <Monitor size={16} className="text-slate-400" />
          {live.screens.length ? (
            <Select value={live.selectedScreenId ?? ''} onChange={(e) => live.selectScreen(e.target.value || null)} className="w-56 py-1.5" aria-label="Projector display">
              <option value="">Choose projector display…</option>
              {live.screens.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label} ({s.width}×{s.height}){s.isPrimary ? ' · primary' : ''}
                </option>
              ))}
            </Select>
          ) : (
            <Button size="sm" onClick={live.refreshScreens}>
              Detect displays
            </Button>
          )}
        </>
      ) : (
        <span className="max-w-64 text-xs text-slate-500">Drag the projector window onto the projector screen, then double-click it for full screen.</span>
      )}
      {live.screensError && <span className="max-w-60 text-xs text-amber-300">{live.screensError}</span>}
      <span className={`flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-semibold ${connected ? 'bg-emerald-500/15 text-emerald-300' : 'bg-slate-800 text-slate-400'}`}>
        <Tv size={14} />
        {connected
          ? `Projector on${live.projectorInfo ? ` · ${live.projectorInfo.width}×${live.projectorInfo.height}${live.projectorInfo.fullscreen ? ' full screen' : ''}` : ''}`
          : 'Projector off'}
      </span>
      {connected ? (
        <Button size="sm" variant="ghost" onClick={live.closeProjector} title="Close projector window">
          <X size={14} /> Close
        </Button>
      ) : null}
      <Button size="sm" variant={connected ? 'secondary' : 'live'} onClick={live.openProjector}>
        <ExternalLink size={14} /> {connected ? 'Reopen' : 'Open projector'}
      </Button>
    </div>
  );
}

/** Quick A− / A+ for the selected kind of slide: the verse or lyric text, and the reference line below it. */
function TextSizeControl({ kind, theme }: { kind?: string; theme: Theme }) {
  if (kind !== 'scripture' && kind !== 'lyrics') return null;
  return (
    <div className="flex items-center gap-1.5">
      <SizeStepper
        label={kind === 'scripture' ? 'Verse' : 'Song'}
        title={kind === 'scripture' ? 'Scripture text size' : 'Song text size'}
        value={kind === 'scripture' ? theme.scriptureFontSize : theme.fontSize}
        min={40}
        max={180}
        step={8}
        onChange={(v) => void saveTheme(kind === 'scripture' ? { scriptureFontSize: v } : { fontSize: v })}
      />
      {theme.showSlideFooter && (
        <SizeStepper
          label="Ref"
          title={kind === 'scripture' ? 'Size of the reference line (e.g. John 3:16)' : 'Size of the song title line'}
          value={theme.footerFontSize}
          min={24}
          max={120}
          step={6}
          onChange={(v) => void saveTheme({ footerFontSize: v })}
        />
      )}
    </div>
  );
}

function SizeStepper({ label, title, value, min, max, step, onChange }: { label: string; title: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void }) {
  const set = (d: number) => onChange(Math.max(min, Math.min(max, value + d)));
  return (
    <div className="flex items-center rounded-lg border border-slate-700 bg-slate-800/60" title={title}>
      <button onClick={() => set(-step)} disabled={value <= min} className="px-2 py-1.5 text-sm font-semibold text-slate-300 hover:text-white disabled:opacity-40" aria-label={`Smaller ${label.toLowerCase()} text`}>
        A<span className="text-[10px]">−</span>
      </button>
      <span className="min-w-12 border-x border-slate-700 px-1.5 text-center text-xs text-slate-400 tabular-nums">
        {label} {value}
      </span>
      <button onClick={() => set(step)} disabled={value >= max} className="px-2 py-1.5 text-base font-semibold text-slate-300 hover:text-white disabled:opacity-40" aria-label={`Bigger ${label.toLowerCase()} text`}>
        A<span className="text-xs">+</span>
      </button>
    </div>
  );
}
