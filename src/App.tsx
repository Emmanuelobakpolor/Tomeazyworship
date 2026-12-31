import type { ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { AuthProvider, can, useAuth, type Permission } from './lib/auth';
import { LiveProvider } from './lib/live';
import Layout from './components/Layout';
import LoginPage from './pages/LoginPage';
import SignupPage from './pages/SignupPage';
import { DEFAULT_SERVER_URL, getSyncConfig } from './lib/sync';
import Dashboard from './pages/Dashboard';
import SongsPage from './pages/SongsPage';
import BiblePage from './pages/BiblePage';
import AnnouncementsPage from './pages/AnnouncementsPage';
import MediaPage from './pages/MediaPage';
import ProgrammesPage from './pages/ProgrammesPage';
import ProgrammeEditor from './pages/ProgrammeEditor';
import LivePage from './pages/LivePage';
import SettingsPage from './pages/SettingsPage';
import UsersPage from './pages/UsersPage';
import OutputPage from './pages/OutputPage';

function Gate({ children }: { children: ReactNode }) {
  const { ready, needsSetup, user } = useAuth();
  if (!ready) return <div className="flex h-screen items-center justify-center bg-slate-900 text-slate-400">Loading…</div>;
  // New computer: sign in to the church server if there is one, otherwise set up a library here.
  if (needsSetup) return <Navigate to={DEFAULT_SERVER_URL || getSyncConfig() ? '/login' : '/signup'} replace />;
  if (!user) return <Navigate to="/login" replace />;
  return <LiveProvider>{children}</LiveProvider>;
}

export function RequirePermission({ permission, children }: { permission: Permission; children: ReactNode }) {
  const { user } = useAuth();
  if (!can(user, permission))
    return <div className="p-8 text-slate-400">You do not have permission to view this page. Ask an administrator.</div>;
  return <>{children}</>;
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* The projector output window needs no login: it only displays what the operator sends. */}
        <Route path="/output" element={<OutputPage />} />
        <Route
          path="/*"
          element={
            <AuthProvider>
              <Routes>
                <Route path="/signup" element={<SignupPage />} />
                <Route path="/setup" element={<Navigate to="/signup" replace />} />
                <Route path="/login" element={<LoginPage />} />
                <Route
                  element={
                    <Gate>
                      <Layout />
                    </Gate>
                  }
                >
                  <Route index element={<Dashboard />} />
                  <Route path="live" element={<LivePage />} />
                  <Route path="programmes" element={<ProgrammesPage />} />
                  <Route path="programmes/:id" element={<ProgrammeEditor />} />
                  <Route path="songs" element={<SongsPage />} />
                  <Route path="bible" element={<BiblePage />} />
                  <Route path="announcements" element={<AnnouncementsPage />} />
                  <Route path="media" element={<MediaPage />} />
                  <Route
                    path="users"
                    element={
                      <RequirePermission permission="manageUsers">
                        <UsersPage />
                      </RequirePermission>
                    }
                  />
                  <Route path="settings" element={<SettingsPage />} />
                  <Route path="*" element={<Navigate to="/" replace />} />
                </Route>
              </Routes>
            </AuthProvider>
          }
        />
      </Routes>
    </BrowserRouter>
  );
}
