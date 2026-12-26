import { Link, useNavigate } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { BookOpen, Calendar, ChevronRight, Image, ListMusic, Megaphone, MonitorPlay, Music, Plus, Settings } from 'lucide-react';
import { db } from '../lib/db';
import { BIBLE_VERSIONS } from '../lib/bible';
import { useAuth } from '../lib/auth';
import { useLive } from '../lib/live';
import { useTheme } from '../lib/settings';
import { createProgramme } from './ProgrammesPage';
import { Button, Card, EmptyState } from '../components/ui';

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

export default function Dashboard() {
  const { user } = useAuth();
  const live = useLive();
  const theme = useTheme();
  const nav = useNavigate();
  const recent = useLiveQuery(() => db.programmes.orderBy('updatedAt').reverse().limit(6).toArray(), []);
  const counts = useLiveQuery(
    async () => ({
      songs: await db.songs.count(),
      programmes: await db.programmes.count(),
      announcements: await db.announcements.count(),
      media: await db.media.count(),
    }),
    [],
  );

  const tiles = [
    { to: '/programmes', label: 'Service Programmes', icon: ListMusic, count: counts?.programmes, unit: 'programmes', chip: 'bg-brand-600/20 text-brand-300' },
    { to: '/songs', label: 'Songs & Hymns', icon: Music, count: counts?.songs, unit: 'songs', chip: 'bg-emerald-600/20 text-emerald-300' },
    { to: '/bible', label: 'Bible', icon: BookOpen, count: BIBLE_VERSIONS.length, unit: 'versions', chip: 'bg-red-700/25 text-red-300' },
    { to: '/announcements', label: 'Announcements', icon: Megaphone, count: counts?.announcements, unit: 'notices', chip: 'bg-brand-600/20 text-brand-300' },
    { to: '/media', label: 'Media Library', icon: Image, count: counts?.media, unit: 'files', chip: 'bg-emerald-600/20 text-emerald-300' },
    { to: '/settings', label: 'Settings', icon: Settings, chip: 'bg-slate-600/30 text-slate-300' },
  ];

  async function newProgramme() {
    const id = await createProgramme();
    nav(`/programmes/${id}`);
  }

  return (
    <div className="mx-auto max-w-6xl p-8">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold tracking-[0.2em] text-emerald-400 uppercase">
            {new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
          </p>
          <h1 className="mt-2 font-display text-[44px] leading-none font-semibold text-white">{greeting()}, {user?.displayName}</h1>
          <p className="mt-2 text-sm text-slate-400">{theme.churchName}</p>
        </div>
        <div className="flex gap-2">
          <Button variant="primary" size="lg" onClick={newProgramme}>
            <Plus size={18} /> New service programme
          </Button>
          <Button variant="live" size="lg" onClick={() => nav('/live')}>
            <MonitorPlay size={18} /> Go to Live
          </Button>
        </div>
      </div>

      <div className="mb-10 grid grid-cols-2 gap-3 md:grid-cols-3">
        {tiles.map((t) => (
          <Link
            key={t.to}
            to={t.to}
            className="group flex items-center gap-4 rounded-xl border border-slate-700/70 bg-slate-800/50 p-4 transition-colors hover:border-slate-600 hover:bg-slate-800"
          >
            <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg ${t.chip}`}>
              <t.icon size={20} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="font-medium text-slate-100">{t.label}</div>
              <div className="text-xs text-slate-500">{t.count !== undefined ? `${t.count} ${t.count === 1 ? t.unit.replace(/s$/, '') : t.unit}` : 'Theme, users, backup'}</div>
            </div>
            <ChevronRight size={16} className="text-slate-600 transition-transform group-hover:translate-x-0.5 group-hover:text-slate-400" />
          </Link>
        ))}
      </div>

      <h2 className="mb-3 text-xs font-semibold tracking-[0.18em] text-slate-400 uppercase">Recent service programmes</h2>
      {recent && recent.length === 0 && (
        <EmptyState icon={<ListMusic size={32} />} title="No programmes yet">
          Create your first service programme to get started.
        </EmptyState>
      )}
      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        {recent?.map((p) => (
          <Card key={p.id} className="flex flex-col p-4">
            <div className="font-semibold text-white">{p.name}</div>
            <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-400">
              <Calendar size={12} /> {p.date || '—'} · {p.items.length} {p.items.length === 1 ? 'item' : 'items'}
            </div>
            <div className="mt-4 flex gap-2">
              <Button size="sm" onClick={() => nav(`/programmes/${p.id}`)}>
                Edit
              </Button>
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
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
