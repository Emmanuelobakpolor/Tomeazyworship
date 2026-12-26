import { NavLink, Outlet } from 'react-router';
import { BookOpen, Image, LayoutDashboard, ListMusic, LogOut, Megaphone, MonitorPlay, Music, Settings, Tv, UsersRound } from 'lucide-react';
import { useAuth, ROLE_LABELS, can } from '../lib/auth';
import { useLive } from '../lib/live';
import { BrandMark, Watermark } from './Brand';
import { SyncIndicator } from './CloudSync';

const NAV = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/live', label: 'Live Presentation', icon: MonitorPlay },
  { to: '/programmes', label: 'Service Programmes', icon: ListMusic },
  { to: '/songs', label: 'Songs & Hymns', icon: Music },
  { to: '/bible', label: 'Bible', icon: BookOpen },
  { to: '/announcements', label: 'Announcements', icon: Megaphone },
  { to: '/media', label: 'Media Library', icon: Image },
  { to: '/users', label: 'Users & Access', icon: UsersRound, admin: true },
  { to: '/settings', label: 'Settings', icon: Settings },
];

export default function Layout() {
  const { user, logout } = useAuth();
  const live = useLive();
  return (
    <div className="flex h-screen overflow-hidden bg-slate-900 text-slate-100">
      <aside className="flex w-60 shrink-0 flex-col border-r border-slate-800 bg-slate-950">
        <div className="border-b border-slate-800/80 px-4 pt-5 pb-4">
          <BrandMark size="sm" />
        </div>
        <nav className="flex-1 space-y-0.5 px-3 pt-3">
          {NAV.filter((n) => !n.admin || can(user, 'manageUsers')).map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-brand-600/20 text-white shadow-[inset_3px_0_0_var(--color-emerald-500)]'
                    : 'text-slate-400 hover:bg-slate-800 hover:text-slate-100'
                }`
              }
            >
              <Icon size={18} />
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="mx-3 mb-3 rounded-lg border border-slate-800 bg-slate-900 p-3 text-xs">
          <div className="flex items-center gap-2">
            <Tv size={14} className={live.projectorStatus === 'connected' ? 'text-emerald-400' : live.projectorStatus === 'display-lost' ? 'text-amber-400' : 'text-slate-500'} />
            <span className="text-slate-300">
              {live.projectorStatus === 'connected' ? 'Projector connected' : live.projectorStatus === 'display-lost' ? 'Display disconnected' : 'Projector closed'}
            </span>
          </div>
          {live.mode !== 'live' && <div className="mt-1 font-semibold text-amber-300 uppercase">{live.mode} screen active</div>}
        </div>
        <div className="mx-3 -mt-2 mb-2">
          <SyncIndicator />
        </div>
        <div className="flex items-center gap-2 border-t border-slate-800 px-4 py-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-700 text-sm font-bold">
            {user?.displayName.charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-medium">{user?.displayName}</div>
            <div className="truncate text-[11px] text-slate-500">{user && ROLE_LABELS[user.role]}</div>
          </div>
          <button onClick={logout} className="rounded p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white" title="Log out" aria-label="Log out">
            <LogOut size={16} />
          </button>
        </div>
      </aside>
      <main className="relative min-w-0 flex-1 overflow-hidden">
        <Watermark size={620} opacity={0.03} className="-right-40 -bottom-40" />
        <div className="relative h-full overflow-y-auto">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
