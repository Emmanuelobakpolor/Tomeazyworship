import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { HardDrive, Image as ImageIcon, MonitorPlay, Play, Trash2, Upload, Video } from 'lucide-react';
import { db } from '../lib/db';
import { can, useAuth } from '../lib/auth';
import { useLive } from '../lib/live';
import { ACCEPTED_MEDIA, formatBytes, importFiles, releaseMediaUrl, useMediaUrl } from '../lib/media';
import { saveTheme, useTheme } from '../lib/settings';
import { mediaSlides } from '../lib/slides';
import { useMediaMeta, type MediaMeta } from '../lib/useSlideContext';
import { Badge, Button, Card, EmptyState, Field, Input, Modal, PageHeader, Toggle, confirmAction } from '../components/ui';
import { AddToProgrammeButton } from '../components/AddToProgramme';

export function MediaThumb({ id, className = '' }: { id: number; className?: string }) {
  const m = useMediaUrl(id);
  if (m.status === 'missing') return <div className={`flex items-center justify-center bg-slate-900 text-xs text-red-300 ${className}`}>Missing</div>;
  if (m.status !== 'ready') return <div className={`bg-slate-900 ${className}`} />;
  return m.kind === 'image' ? (
    <img src={m.url} alt="" className={`object-cover ${className}`} draggable={false} />
  ) : (
    <video src={`${m.url}#t=0.5`} className={`object-cover ${className}`} muted preload="metadata" />
  );
}

type Filter = 'all' | 'image' | 'video' | 'bg';

export default function MediaPage() {
  const media = useMediaMeta();
  const { user } = useAuth();
  const theme = useTheme();
  const live = useLive();
  const nav = useNavigate();
  const [filter, setFilter] = useState<Filter>('all');
  const [category, setCategory] = useState('all');
  const [dragOver, setDragOver] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [preview, setPreview] = useState<MediaMeta | null>(null);
  const [usage, setUsage] = useState<{ used: number; quota: number } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    navigator.storage?.estimate?.().then((e) => setUsage({ used: e.usage ?? 0, quota: e.quota ?? 0 }));
  }, [media?.length]);

  const categories = useMemo(() => Array.from(new Set((media ?? []).map((m) => m.category))).sort(), [media]);
  const list = (media ?? [])
    .filter((m) => (filter === 'all' ? true : filter === 'bg' ? m.isBackground : m.kind === filter))
    .filter((m) => category === 'all' || m.category === category)
    .sort((a, b) => b.createdAt - a.createdAt);

  async function doImport(files: FileList | File[]) {
    setBusy('Importing…');
    const res = await importFiles(files, { isBackground: filter === 'bg', category: category !== 'all' ? category : undefined });
    setBusy(null);
    if (res.skipped.length) alert(`Skipped unsupported files:\n${res.skipped.join('\n')}`);
  }

  async function remove(m: MediaMeta) {
    const uses = await db.programmes.filter((p) => p.items.some((i) => (i.type === 'media' && i.mediaId === m.id) || i.backgroundId === m.id)).count();
    const isThemeBg = theme.backgroundId === m.id || theme.logoId === m.id;
    if (!confirmAction(`Delete "${m.name}"?${uses ? ` It is used in ${uses} programme(s).` : ''}${isThemeBg ? ' It is used by your theme.' : ''}`)) return;
    await db.media.delete(m.id!);
    releaseMediaUrl(m.id!);
    if (theme.backgroundId === m.id) await saveTheme({ backgroundId: null });
    if (theme.logoId === m.id) await saveTheme({ logoId: null });
    setPreview(null);
  }

  return (
    <div
      className="min-h-full p-6"
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={(e) => e.currentTarget === e.target && setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        if (e.dataTransfer.files.length) void doImport(e.dataTransfer.files);
      }}
    >
      <PageHeader
        title="Media Library"
        subtitle="Images, videos and slide backgrounds — stored on this computer."
        actions={
          <>
            {usage && (
              <span className="flex items-center gap-1.5 text-xs text-slate-400">
                <HardDrive size={14} /> {formatBytes(usage.used)} used of {formatBytes(usage.quota)}
              </span>
            )}
            <input ref={fileRef} type="file" multiple accept={ACCEPTED_MEDIA} className="hidden" onChange={(e) => e.target.files && doImport(e.target.files).then(() => (e.target.value = ''))} />
            <Button variant="primary" onClick={() => fileRef.current?.click()} disabled={!!busy}>
              <Upload size={16} /> {busy ?? (filter === 'bg' ? 'Import backgrounds' : 'Import media')}
            </Button>
          </>
        }
      />
      <div className="mb-5 flex flex-wrap items-center gap-2">
        {(
          [
            ['all', 'All'],
            ['image', 'Images'],
            ['video', 'Videos'],
            ['bg', 'Backgrounds'],
          ] as [Filter, string][]
        ).map(([k, l]) => (
          <Button key={k} size="sm" variant={filter === k ? 'primary' : 'secondary'} onClick={() => setFilter(k)}>
            {l}
          </Button>
        ))}
        <div className="mx-2 h-5 w-px bg-slate-700" />
        <select value={category} onChange={(e) => setCategory(e.target.value)} className="rounded-lg border border-slate-600 bg-slate-800 px-2.5 py-1 text-xs">
          <option value="all">All folders</option>
          {categories.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </div>

      {dragOver && (
        <div className="pointer-events-none fixed inset-0 z-40 m-4 flex items-center justify-center rounded-3xl border-4 border-dashed border-brand-400 bg-brand-950/70 text-2xl font-bold text-brand-200">
          Drop files to import
        </div>
      )}

      {media && list.length === 0 && (
        <EmptyState icon={<ImageIcon size={32} />} title="No media here yet">
          Click Import or drag image and video files (JPG, PNG, WebP, MP4, WebM) onto this page.
        </EmptyState>
      )}

      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-5">
        {list.map((m) => (
          <Card key={m.id} className="group cursor-pointer overflow-hidden hover:ring-2 hover:ring-brand-500">
            <div className="relative aspect-video" onClick={() => setPreview(m)}>
              <MediaThumb id={m.id!} className="absolute inset-0 h-full w-full" />
              {m.kind === 'video' && (
                <div className="absolute inset-0 flex items-center justify-center">
                  <div className="rounded-full bg-black/50 p-2">
                    <Play size={18} />
                  </div>
                </div>
              )}
              <div className="absolute top-1.5 left-1.5 flex gap-1">
                {m.isBackground && <Badge color="brand">Background</Badge>}
                {theme.backgroundId === m.id && <Badge color="emerald">Default</Badge>}
                {theme.logoId === m.id && <Badge color="amber">Logo</Badge>}
              </div>
            </div>
            <div className="p-2.5" onClick={() => setPreview(m)}>
              <div className="truncate text-sm font-medium text-slate-100">{m.name}</div>
              <div className="flex items-center gap-1 text-[11px] text-slate-500">
                {m.kind === 'image' ? <ImageIcon size={11} /> : <Video size={11} />} {m.category} · {formatBytes(m.size)}
              </div>
            </div>
          </Card>
        ))}
      </div>

      {preview && (
        <MediaDetails
          m={preview}
          onClose={() => setPreview(null)}
          onDelete={() => remove(preview)}
          isDefaultBg={theme.backgroundId === preview.id}
          canBrand={can(user, 'manageBranding')}
          onPresent={() => {
            live.goLive({ key: `adhoc-media-${preview.id}`, title: preview.name, slides: mediaSlides(preview) });
            nav('/live');
          }}
          categories={categories}
        />
      )}
    </div>
  );
}

function MediaDetails({
  m,
  onClose,
  onDelete,
  onPresent,
  isDefaultBg,
  canBrand,
  categories,
}: {
  m: MediaMeta;
  onClose: () => void;
  onDelete: () => void;
  onPresent: () => void;
  isDefaultBg: boolean;
  canBrand: boolean;
  categories: string[];
}) {
  const url = useMediaUrl(m.id);
  const [name, setName] = useState(m.name);
  const [category, setCategory] = useState(m.category);
  const [isBg, setIsBg] = useState(m.isBackground);

  async function save() {
    await db.media.update(m.id!, { name: name.trim() || m.name, category: category.trim() || m.category, isBackground: isBg });
    onClose();
  }

  return (
    <Modal
      open
      wide
      title={m.name}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" className="mr-auto text-red-300" onClick={onDelete}>
            <Trash2 size={16} /> Delete
          </Button>
          <Button variant="live" onClick={onPresent}>
            <MonitorPlay size={16} /> Present now
          </Button>
          <Button variant="primary" onClick={save}>
            Save
          </Button>
        </>
      }
    >
      <div className="grid gap-5 md:grid-cols-[1fr_280px]">
        <div className="flex aspect-video items-center justify-center overflow-hidden rounded-lg bg-black">
          {url.status === 'ready' &&
            (url.kind === 'image' ? <img src={url.url} alt="" className="max-h-full max-w-full object-contain" /> : <video src={url.url} controls className="max-h-full max-w-full" />)}
          {url.status === 'missing' && <div className="text-red-300">The media file is missing.</div>}
        </div>
        <div className="space-y-4">
          <Field label="Name">
            <Input value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label="Folder">
            <Input value={category} onChange={(e) => setCategory(e.target.value)} list="media-cats" />
            <datalist id="media-cats">
              {categories.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </Field>
          <Toggle checked={isBg} onChange={setIsBg} label="Use as slide background" />
          {canBrand && (
            <Button className="w-full" onClick={() => saveTheme({ backgroundId: isDefaultBg ? null : m.id! })}>
              {isDefaultBg ? 'Remove as default background' : 'Set as default background'}
            </Button>
          )}
          <AddToProgrammeButton item={{ type: 'media', mediaId: m.id! }} />
          <div className="text-xs text-slate-500">
            {m.mime} · {formatBytes(m.size)} · imported {new Date(m.createdAt).toLocaleDateString()}
          </div>
        </div>
      </div>
    </Modal>
  );
}
