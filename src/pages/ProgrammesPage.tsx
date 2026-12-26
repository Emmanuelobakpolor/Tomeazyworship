import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { Calendar, Copy, ListMusic, MonitorPlay, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { db } from '../lib/db';
import { useLive } from '../lib/live';
import { newKey } from '../lib/slides';
import type { Programme } from '../lib/types';
import { formatDate, parseDateInput, toDateInput } from '../lib/dates';
import { Button, Card, EmptyState, Input, PageHeader, confirmAction } from '../components/ui';

function nextSunday(): string {
  const d = new Date();
  d.setDate(d.getDate() + ((7 - d.getDay()) % 7));
  return toDateInput(d);
}

export async function createProgramme(name?: string): Promise<number> {
  const date = nextSunday();
  return (await db.programmes.add({
    name: name ?? `Sunday Service — ${formatDate(date)}`,
    date,
    items: [],
    updatedAt: Date.now(),
  })) as number;
}

export async function duplicateProgramme(p: Programme): Promise<number> {
  const { id: _id, ...rest } = p;
  return (await db.programmes.add({
    ...rest,
    name: `${p.name} (copy)`,
    items: p.items.map((i) => ({ ...i, key: newKey() })),
    updatedAt: Date.now(),
    openedAt: undefined,
  })) as number;
}

export default function ProgrammesPage() {
  const nav = useNavigate();
  const live = useLive();
  const programmes = useLiveQuery(() => db.programmes.orderBy('date').reverse().toArray(), []);
  const [q, setQ] = useState('');
  const list = (programmes ?? []).filter((p) => p.name.toLowerCase().includes(q.toLowerCase()));

  async function remove(p: Programme) {
    if (!confirmAction(`Delete programme "${p.name}"? Songs and media are not deleted.`)) return;
    await db.programmes.delete(p.id!);
    if (live.programmeId === p.id) live.setProgrammeId(null);
  }

  return (
    <div className="mx-auto max-w-5xl p-6">
      <PageHeader
        title="Service Programmes"
        subtitle="Plan the order of service: songs, scripture, announcements and media."
        actions={
          <Button variant="primary" onClick={async () => nav(`/programmes/${await createProgramme()}`)}>
            <Plus size={16} /> New programme
          </Button>
        }
      />
      <div className="relative mb-4">
        <Search size={16} className="absolute top-2.5 left-3 text-slate-500" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search programmes" className="pl-9" />
      </div>
      {programmes && list.length === 0 && (
        <EmptyState icon={<ListMusic size={32} />} title="No programmes">
          Create one to start planning a service.
        </EmptyState>
      )}
      <div className="space-y-2">
        {list.map((p) => (
          <Card key={p.id} className="flex items-center gap-4 px-4 py-3">
            <div className="flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-lg bg-slate-700/70 text-center leading-none">
              <span className="text-[10px] text-slate-400 uppercase">{p.date ? formatDate(p.date, { month: 'short' }) : ''}</span>
              <span className="text-lg font-bold text-white">{parseDateInput(p.date)?.getDate() ?? '—'}</span>
            </div>
            <div className="min-w-0 flex-1 cursor-pointer" onClick={() => nav(`/programmes/${p.id}`)}>
              <div className="truncate font-semibold text-white">{p.name}</div>
              <div className="flex items-center gap-1.5 text-xs text-slate-400">
                <Calendar size={12} /> {p.date} · {p.items.length} items · updated {new Date(p.updatedAt).toLocaleString()}
              </div>
            </div>
            <Button
              size="sm"
              variant="live"
              onClick={() => {
                live.setProgrammeId(p.id!);
                void db.programmes.update(p.id!, { openedAt: Date.now() });
                nav('/live');
              }}
            >
              <MonitorPlay size={14} /> Present
            </Button>
            <Button size="sm" onClick={() => nav(`/programmes/${p.id}`)}>
              <Pencil size={14} /> Edit
            </Button>
            <Button size="sm" onClick={async () => nav(`/programmes/${await duplicateProgramme(p)}`)} title="Duplicate">
              <Copy size={14} />
            </Button>
            <Button size="sm" variant="ghost" onClick={() => remove(p)} title="Delete">
              <Trash2 size={14} />
            </Button>
          </Card>
        ))}
      </div>
    </div>
  );
}
