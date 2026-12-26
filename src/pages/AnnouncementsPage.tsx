import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { Megaphone, MonitorPlay, Pencil, Plus, Star, Trash2 } from 'lucide-react';
import { db } from '../lib/db';
import { useTheme } from '../lib/settings';
import { announcementSlides } from '../lib/slides';
import { useLive } from '../lib/live';
import type { Announcement } from '../lib/types';
import { Button, Card, EmptyState, Field, Input, Modal, PageHeader, Textarea, confirmAction } from '../components/ui';
import { SlideThumb } from '../components/SlideView';
import { AddToProgrammeButton } from '../components/AddToProgramme';

export default function AnnouncementsPage() {
  const theme = useTheme();
  const live = useLive();
  const nav = useNavigate();
  const items = useLiveQuery(() => db.announcements.orderBy('updatedAt').reverse().toArray(), []);
  const [editing, setEditing] = useState<Announcement | null>(null);
  const [onlyFav, setOnlyFav] = useState(false);

  const list = (items ?? []).filter((a) => !onlyFav || a.favorite);

  async function remove(a: Announcement) {
    if (!confirmAction(`Delete announcement "${a.title}"?`)) return;
    await db.announcements.delete(a.id!);
  }

  return (
    <div className="p-6">
      <PageHeader
        title="Announcements"
        subtitle="Church notices to display before, during or after the service."
        actions={
          <>
            <Button variant={onlyFav ? 'primary' : 'secondary'} onClick={() => setOnlyFav((v) => !v)}>
              <Star size={16} /> Favourites
            </Button>
            <Button variant="primary" onClick={() => setEditing({ title: '', description: '', favorite: false, updatedAt: 0 })}>
              <Plus size={16} /> New announcement
            </Button>
          </>
        }
      />
      {items && list.length === 0 && (
        <EmptyState icon={<Megaphone size={32} />} title={onlyFav ? 'No favourite announcements' : 'No announcements yet'}>
          Create an announcement to show it on the projector.
        </EmptyState>
      )}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {list.map((a) => (
          <Card key={a.id} className="overflow-hidden">
            <SlideThumb slide={announcementSlides(a)[0]} theme={theme} />
            <div className="p-4">
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold text-white">{a.title}</div>
                  <div className="line-clamp-2 text-sm text-slate-400">{a.description}</div>
                </div>
                <button
                  onClick={() => db.announcements.update(a.id!, { favorite: !a.favorite })}
                  className={a.favorite ? 'text-amber-400' : 'text-slate-500 hover:text-slate-300'}
                  aria-label="Toggle favourite"
                >
                  <Star size={16} fill={a.favorite ? 'currentColor' : 'none'} />
                </button>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="live"
                  onClick={() => {
                    live.goLive({ key: `adhoc-ann-${a.id}`, title: a.title, slides: announcementSlides(a) });
                    nav('/live');
                  }}
                >
                  <MonitorPlay size={14} /> Present
                </Button>
                <Button size="sm" onClick={() => setEditing(a)}>
                  <Pencil size={14} /> Edit
                </Button>
                <AddToProgrammeButton size="sm" item={{ type: 'announcement', announcementId: a.id! }} />
                <Button size="sm" variant="ghost" onClick={() => remove(a)} aria-label="Delete">
                  <Trash2 size={14} />
                </Button>
              </div>
            </div>
          </Card>
        ))}
      </div>
      {editing && <AnnouncementEditor value={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function AnnouncementEditor({ value, onClose }: { value: Announcement; onClose: () => void }) {
  const theme = useTheme();
  const [draft, setDraft] = useState(value);
  const [error, setError] = useState<string | null>(null);
  async function save() {
    if (!draft.title.trim()) return setError('Please enter a title.');
    const rec = { ...draft, title: draft.title.trim(), updatedAt: Date.now() };
    if (rec.id) await db.announcements.put(rec);
    else await db.announcements.add(rec);
    onClose();
  }
  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={value.id ? 'Edit announcement' : 'New announcement'}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={save}>
            Save announcement
          </Button>
        </>
      }
    >
      <div className="grid gap-5 md:grid-cols-2">
        <div className="space-y-4">
          <Field label="Title">
            <Input autoFocus value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} placeholder="e.g. Midweek Bible Study" />
          </Field>
          <Field label="Description">
            <Textarea
              rows={8}
              value={draft.description}
              onChange={(e) => setDraft({ ...draft, description: e.target.value })}
              placeholder="Wednesday 6pm in the main hall. All are welcome!"
            />
          </Field>
          {error && <div className="text-sm text-red-300">{error}</div>}
        </div>
        <div>
          <div className="mb-1.5 text-xs font-semibold text-slate-400 uppercase">Preview</div>
          <SlideThumb slide={announcementSlides(draft)[0]} theme={theme} className="rounded-lg ring-1 ring-slate-700" />
        </div>
      </div>
    </Modal>
  );
}
