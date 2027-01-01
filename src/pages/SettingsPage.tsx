import { useRef, useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Cloud, Download, HardDrive, KeyRound, Monitor, Palette, Plus, Shield, SlidersHorizontal, Upload } from 'lucide-react';
import { db } from '../lib/db';
import {
  ROLE_LABELS,
  can,
  changeOwnPassword,
  useAuth,
} from '../lib/auth';
import { FONT_OPTIONS, saveTheme, savePrefs, usePrefs, useTheme } from '../lib/settings';
import { importFiles } from '../lib/media';
import { backupFileName, createBackup, downloadBlob, restoreBackup } from '../lib/backup';
import { useLive } from '../lib/live';
import { BIBLE_VERSIONS } from '../lib/bible';
import { supportsScreenDetails } from '../lib/display';
import { useMediaMeta } from '../lib/useSlideContext';
import type { Slide, Theme } from '../lib/types';
import { Badge, Button, Card, Field, Input, PageHeader, Select, Toggle, confirmAction } from '../components/ui';
import { SlideThumb } from '../components/SlideView';
import { MediaThumb } from './MediaPage';
import { Seal } from '../components/Brand';
import { BRAND } from '../brand';
import { CloudSyncTab } from '../components/CloudSync';
import { VOICE_LANGUAGES, voiceSupported } from '../components/VoiceScripture';

type Tab = 'branding' | 'display' | 'preferences' | 'account' | 'sync' | 'backup';

export default function SettingsPage() {
  const { user, logout, refresh } = useAuth();
  const tabs: { id: Tab; label: string; icon: typeof Palette; show: boolean }[] = [
    { id: 'branding', label: 'Branding & Theme', icon: Palette, show: can(user, 'manageBranding') },
    { id: 'display', label: 'Displays', icon: Monitor, show: true },
    { id: 'preferences', label: 'Preferences', icon: SlidersHorizontal, show: true },
    { id: 'account', label: 'My Account', icon: KeyRound, show: true },
    { id: 'sync', label: 'Cloud sync', icon: Cloud, show: can(user, 'manageBackup') },
    { id: 'backup', label: 'Backup & Restore', icon: HardDrive, show: can(user, 'manageBackup') },
  ];
  const visible = tabs.filter((t) => t.show);
  const [tab, setTab] = useState<Tab>(visible[0].id);

  return (
    <div className="mx-auto max-w-6xl p-6">
      <PageHeader title="Settings" />
      <div className="flex gap-6">
        <nav className="w-52 shrink-0 space-y-0.5">
          {visible.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium ${tab === t.id ? 'bg-slate-700 text-white' : 'text-slate-400 hover:bg-slate-800 hover:text-slate-100'}`}
            >
              <t.icon size={16} /> {t.label}
            </button>
          ))}
          {!can(user, 'manageSettings') && (
            <div className="mt-4 flex gap-2 rounded-lg bg-slate-800/60 p-3 text-xs text-slate-400">
              <Shield size={14} className="shrink-0" /> Some settings are only available to administrators.
            </div>
          )}
        </nav>
        <div className="min-w-0 flex-1">
          {tab === 'branding' && <BrandingTab />}
          {tab === 'display' && <DisplayTab />}
          {tab === 'preferences' && <PreferencesTab />}
          {tab === 'account' && <AccountTab />}
          {tab === 'sync' && (
            <CloudSyncTab
              onDownloaded={() => {
                // This computer now holds the church's accounts: sign in again with them.
                void refresh().then(logout);
              }}
            />
          )}
          {tab === 'backup' && <BackupTab />}
        </div>
      </div>
    </div>
  );
}

function Section({ title, children, description }: { title: string; description?: string; children: ReactNode }) {
  return (
    <Card className="mb-5 p-5">
      <h3 className="font-semibold text-white">{title}</h3>
      {description && <p className="mt-0.5 mb-4 text-sm text-slate-400">{description}</p>}
      {!description && <div className="mb-4" />}
      {children}
    </Card>
  );
}

const SAMPLE: Slide = { kind: 'lyrics', label: 'Verse 1', text: 'Amazing grace! How sweet the sound\nThat saved a wretch like me!\nI once was lost, but now am found;\nWas blind, but now I see.', footer: 'Amazing Grace' };
const SAMPLE_SCRIPTURE: Slide = { kind: 'scripture', label: 'John 3:16', text: 'For God so loved the world, that he gave his only begotten Son, that whosoever believeth in him should not perish, but have everlasting life.', footer: 'John 3:16 (KJV)' };

function BrandingTab() {
  const theme = useTheme();
  const media = useMediaMeta();
  const logoInput = useRef<HTMLInputElement>(null);
  const bgInput = useRef<HTMLInputElement>(null);
  const [name, setName] = useState<string | null>(null);
  const set = (p: Partial<Theme>) => void saveTheme(p);
  const backgrounds = (media ?? []).filter((m) => m.isBackground || m.id === theme.backgroundId);

  async function uploadLogo(files: FileList) {
    const before = await db.media.toCollection().primaryKeys();
    await importFiles(files, { category: 'Branding' });
    const after = await db.media.toCollection().primaryKeys();
    const added = after.find((k) => !before.includes(k));
    if (added) set({ logoId: added as number });
  }
  async function uploadBg(files: FileList) {
    const before = await db.media.toCollection().primaryKeys();
    await importFiles(files, { isBackground: true });
    const after = await db.media.toCollection().primaryKeys();
    const added = after.find((k) => !before.includes(k));
    if (added) set({ backgroundId: added as number });
  }

  return (
    <div className="grid gap-5 xl:grid-cols-[1fr_380px]">
      <div>
        <Section title="Church identity">
          <div className="grid gap-4 md:grid-cols-[1fr_auto]">
            <Field label="Church name">
              <Input value={name ?? theme.churchName} onChange={(e) => setName(e.target.value)} onBlur={() => name !== null && (set({ churchName: name.trim() || BRAND.orgName }), setName(null))} />
            </Field>
            <Field label="Logo">
              <div className="flex items-center gap-2">
                <div className="flex h-10 w-16 items-center justify-center overflow-hidden rounded bg-slate-900 ring-1 ring-slate-700">
                  {theme.logoId ? <MediaThumb id={theme.logoId} className="h-full w-full object-contain" /> : <Seal size={34} />}
                </div>
                <input ref={logoInput} type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files && uploadLogo(e.target.files)} />
                <Button size="sm" onClick={() => logoInput.current?.click()}>
                  <Upload size={14} /> Upload
                </Button>
                {theme.logoId && (
                  <Button size="sm" variant="ghost" onClick={() => set({ logoId: null })}>
                    Use RCCG seal
                  </Button>
                )}
              </div>
            </Field>
          </div>
        </Section>

        <Section title="Logo watermark" description="A small logo in the corner of every slide on the projector.">
          <div className="grid gap-4 md:grid-cols-3">
            <div className="pt-5">
              <Toggle checked={theme.watermark} onChange={(v) => set({ watermark: v })} label="Show watermark" />
            </div>
            <Field label="Position">
              <Select value={theme.watermarkPosition} onChange={(e) => set({ watermarkPosition: e.target.value as Theme['watermarkPosition'] })} disabled={!theme.watermark}>
                <option value="bottom-right">Bottom right</option>
                <option value="bottom-left">Bottom left</option>
                <option value="top-right">Top right</option>
                <option value="top-left">Top left</option>
              </Select>
            </Field>
            <Field label={`Opacity · ${theme.watermarkOpacity}%`}>
              <input
                type="range"
                min={5}
                max={100}
                value={theme.watermarkOpacity}
                onChange={(e) => set({ watermarkOpacity: Number(e.target.value) })}
                disabled={!theme.watermark}
                className="w-full accent-brand-500"
              />
            </Field>
          </div>
        </Section>

        <Section title="Text style">
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Font">
              <Select value={theme.fontFamily} onChange={(e) => set({ fontFamily: e.target.value })}>
                {FONT_OPTIONS.map((f) => (
                  <option key={f.value} value={f.value}>
                    {f.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={`Song text size · ${theme.fontSize}px`} hint="Text shrinks automatically when a slide is long.">
              <input type="range" min={40} max={180} step={2} value={theme.fontSize} onChange={(e) => set({ fontSize: Number(e.target.value) })} className="w-full accent-brand-500" />
            </Field>
            <Field label={`Scripture text size · ${theme.scriptureFontSize}px`} hint="Bible verses. Long passages still shrink to fit.">
              <input type="range" min={40} max={180} step={2} value={theme.scriptureFontSize} onChange={(e) => set({ scriptureFontSize: Number(e.target.value) })} className="w-full accent-brand-500" />
            </Field>
            <Field label={`Reference text size · ${theme.footerFontSize}px`} hint="The line at the bottom: “John 3:16 (KJV)” or the song title.">
              <input type="range" min={24} max={120} step={2} value={theme.footerFontSize} onChange={(e) => set({ footerFontSize: Number(e.target.value) })} className="w-full accent-brand-500" />
            </Field>
            <Field label="Text colour">
              <ColorInput value={theme.textColor} onChange={(v) => set({ textColor: v })} />
            </Field>
            <Field label="Title / reference colour">
              <ColorInput value={theme.titleColor} onChange={(v) => set({ titleColor: v })} />
            </Field>
            <Field label="Alignment">
              <Select value={theme.textAlign} onChange={(e) => set({ textAlign: e.target.value as Theme['textAlign'] })}>
                <option value="left">Left</option>
                <option value="center">Centre</option>
                <option value="right">Right</option>
              </Select>
            </Field>
            <div className="space-y-1 pt-5">
              <Toggle checked={theme.textShadow} onChange={(v) => set({ textShadow: v })} label="Text shadow" />
              <Toggle checked={theme.uppercase} onChange={(v) => set({ uppercase: v })} label="UPPERCASE lyrics" />
              <Toggle checked={theme.showSlideFooter} onChange={(v) => set({ showSlideFooter: v })} label="Show song title / reference" />
              <Toggle checked={theme.repeatChorus} onChange={(v) => set({ repeatChorus: v })} label="Repeat chorus after each verse" />
            </div>
          </div>
        </Section>

        <Section title="Background">
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Background colour" hint="Used when no background image or video is selected.">
              <ColorInput value={theme.backgroundColor} onChange={(v) => set({ backgroundColor: v })} />
            </Field>
            <Field label={`Darken background media · ${theme.backgroundDim}%`}>
              <input type="range" min={0} max={80} value={theme.backgroundDim} onChange={(e) => set({ backgroundDim: Number(e.target.value) })} className="w-full accent-brand-500" />
            </Field>
          </div>
          <div className="mt-4 mb-2 text-xs font-semibold text-slate-400 uppercase">Default background (image or video)</div>
          <div className="grid grid-cols-3 gap-2 md:grid-cols-5">
            <button onClick={() => set({ backgroundId: null })} className={`flex aspect-video items-center justify-center rounded-md text-xs ${theme.backgroundId === null ? 'ring-2 ring-brand-500' : 'ring-1 ring-slate-700'}`} style={{ background: theme.backgroundColor }}>
              Colour only
            </button>
            {backgrounds.map((m) => (
              <button key={m.id} onClick={() => set({ backgroundId: m.id! })} className={`relative aspect-video overflow-hidden rounded-md ${theme.backgroundId === m.id ? 'ring-2 ring-brand-500' : 'ring-1 ring-slate-700'}`}>
                <MediaThumb id={m.id!} className="absolute inset-0 h-full w-full" />
                {m.kind === 'video' && <span className="absolute right-1 bottom-1"><Badge color="sky">Video</Badge></span>}
              </button>
            ))}
            <input ref={bgInput} type="file" accept="image/*,video/*" className="hidden" onChange={(e) => e.target.files && uploadBg(e.target.files)} />
            <button onClick={() => bgInput.current?.click()} className="flex aspect-video flex-col items-center justify-center gap-1 rounded-md border border-dashed border-slate-600 text-xs text-slate-400 hover:border-brand-400 hover:text-brand-300">
              <Plus size={16} /> Import
            </button>
          </div>
        </Section>

        <Section title="Slides & projector">
          <div className="grid gap-4 md:grid-cols-3">
            <Field label="Projector aspect ratio">
              <Select value={theme.aspectRatio} onChange={(e) => set({ aspectRatio: e.target.value as Theme['aspectRatio'] })}>
                <option value="16:9">16:9 widescreen (TVs, modern projectors)</option>
                <option value="4:3">4:3 standard (older projectors)</option>
              </Select>
            </Field>
            <Field label="Max lyric lines per slide">
              <Select value={theme.linesPerSlide} onChange={(e) => set({ linesPerSlide: Number(e.target.value) })}>
                {[2, 3, 4, 5, 6, 8, 0].map((n) => (
                  <option key={n} value={n}>
                    {n === 0 ? 'No limit (whole section)' : n}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Bible verses per slide">
              <Select value={theme.versesPerSlide} onChange={(e) => set({ versesPerSlide: Number(e.target.value) })}>
                {[1, 2, 3, 4].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        </Section>
      </div>
      <div className="space-y-3 xl:sticky xl:top-6 xl:self-start">
        <div className="text-xs font-semibold text-slate-400 uppercase">Live preview · {theme.aspectRatio}</div>
        <SlideThumb slide={SAMPLE} theme={theme} live className="rounded-lg ring-1 ring-slate-700" />
        <SlideThumb slide={SAMPLE_SCRIPTURE} theme={theme} className="rounded-lg ring-1 ring-slate-700" />
        <SlideThumb slide={null} mode="logo" theme={theme} className="rounded-lg ring-1 ring-slate-700" />
      </div>
    </div>
  );
}

function ColorInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="flex items-center gap-2">
      <input type="color" value={value} onChange={(e) => onChange(e.target.value)} className="h-9 w-12 cursor-pointer rounded border border-slate-600 bg-transparent" />
      <Input value={value} onChange={(e) => /^#[0-9a-f]{6}$/i.test(e.target.value) && onChange(e.target.value)} className="font-mono" />
    </div>
  );
}

function DisplayTab() {
  const live = useLive();
  return (
    <>
      <Section title="Projector display" description="Choose the screen the congregation sees. The operator console stays on this screen.">
        {!supportsScreenDetails && (
          <div className="mb-4 rounded-lg bg-amber-500/10 p-3 text-sm text-amber-200">
            This browser cannot list displays. Use Google Chrome or Microsoft Edge for automatic projector placement. Otherwise, open the projector window, drag it onto the projector screen and double-click it for full screen.
          </div>
        )}
        {supportsScreenDetails && (
          <div className="space-y-3">
            <Button onClick={live.refreshScreens}>
              <Monitor size={16} /> Detect displays
            </Button>
            {live.screensError && <div className="text-sm text-amber-300">{live.screensError}</div>}
            <div className="grid gap-2 md:grid-cols-2">
              {live.screens.map((s) => (
                <button
                  key={s.id}
                  onClick={() => live.selectScreen(s.id)}
                  className={`rounded-lg border p-3 text-left ${live.selectedScreenId === s.id ? 'border-brand-500 bg-brand-500/10' : 'border-slate-700 hover:border-slate-500'}`}
                >
                  <div className="font-medium text-white">{s.label}</div>
                  <div className="text-xs text-slate-400">
                    {s.width}×{s.height} · {s.isPrimary ? 'Primary (operator)' : 'External'}
                    {s.isInternal ? ' · built-in' : ''}
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="mt-5 flex gap-2">
          <Button variant="live" onClick={live.openProjector}>
            Open projector window
          </Button>
          <Button onClick={live.closeProjector}>Close projector window</Button>
        </div>
        <p className="mt-3 text-xs text-slate-500">Status: {live.projectorStatus === 'connected' ? 'connected' : live.projectorStatus === 'display-lost' ? 'display disconnected' : 'closed'}. If pop-ups are blocked, allow them for this site.</p>
      </Section>
    </>
  );
}

function PreferencesTab() {
  const prefs = usePrefs();
  return (
    <Section title="Presentation preferences">
      <Toggle checked={prefs.autoAdvanceItems} onChange={(v) => savePrefs({ autoAdvanceItems: v })} label="“Next” at the end of an item moves to the next programme item" />
      <div className="mt-4 max-w-md">
        <Field label="Default Bible version" hint="Used for new scripture items. Each item can still use a different version.">
          <Select value={prefs.bibleVersion} onChange={(e) => savePrefs({ bibleVersion: e.target.value })}>
            {BIBLE_VERSIONS.map((v) => (
              <option key={v.id} value={v.id}>
                {v.abbr} — {v.name} ({v.year}, {v.style.toLowerCase()})
              </option>
            ))}
          </Select>
        </Field>
      </div>
      {voiceSupported && (
        <div className="mt-6 border-t border-slate-700 pt-5">
          <h4 className="mb-1 text-sm font-semibold text-white">Voice (Live page → Listen)</h4>
          <p className="mb-4 text-xs text-slate-400">
            Listens for Bible references such as “John chapter 3 verse 16” and shows them. It also recognises quoted verses (“for God so loved the world…”) and suggests them. Uses the browser’s speech recognition, which needs
            internet: Chrome sends the audio to Google to turn it into text.
          </p>
          <div className="max-w-md space-y-4">
            <Field label="Accent">
              <Select value={prefs.voiceLang} onChange={(e) => savePrefs({ voiceLang: e.target.value })}>
                {VOICE_LANGUAGES.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Toggle checked={prefs.voiceAutoLive} onChange={(v) => savePrefs({ voiceAutoLive: v })} label="Show a heard reference on screen straight away (otherwise click it in the “Heard” list)" />
            <Toggle checked={prefs.voiceAutoQuote} onChange={(v) => savePrefs({ voiceAutoQuote: v })} label="Also show quoted verses straight away. Off: a quote only appears as a “Sounds like…” suggestion to click." />
          </div>
        </div>
      )}
    </Section>
  );
}

function AccountTab() {
  const { user, refresh } = useAuth();
  const [cur, setCur] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  async function save() {
    if (!user) return;
    if (next !== confirm) return setMsg({ ok: false, text: 'New passwords do not match.' });
    try {
      await changeOwnPassword(user, cur, next);
      await refresh();
      setCur('');
      setNext('');
      setConfirm('');
      setMsg({ ok: true, text: 'Password changed.' });
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    }
  }
  return (
    <Section title="Change password" description={`Signed in as ${user?.displayName} (@${user?.username}) · ${user && ROLE_LABELS[user.role]}`}>
      <div className="max-w-sm space-y-4">
        <Field label="Current password"><Input type="password" value={cur} onChange={(e) => setCur(e.target.value)} autoComplete="current-password" /></Field>
        <Field label="New password"><Input type="password" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" /></Field>
        <Field label="Confirm new password"><Input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" /></Field>
        {msg && <div className={`text-sm ${msg.ok ? 'text-emerald-300' : 'text-red-300'}`}>{msg.text}</div>}
        <Button variant="primary" onClick={save}>Change password</Button>
      </div>
    </Section>
  );
}

function BackupTab() {
  const { logout } = useAuth();
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const input = useRef<HTMLInputElement>(null);

  async function backup() {
    setMsg(null);
    try {
      const blob = await createBackup(setBusy);
      downloadBlob(blob, backupFileName());
      await db.settings.put({ key: 'lastBackup', value: Date.now() });
      setMsg({ ok: true, text: 'Backup downloaded. Keep it on a USB drive or another computer.' });
    } catch (e) {
      setMsg({ ok: false, text: `Backup failed: ${(e as Error).message}` });
    } finally {
      setBusy(null);
    }
  }

  async function restore(file: File) {
    setMsg(null);
    if (!confirmAction('Restoring replaces ALL songs, programmes, media, settings and user accounts on this computer with the backup. Continue?')) return;
    try {
      const m = await restoreBackup(file, setBusy);
      setMsg({ ok: true, text: `Restored backup from ${new Date(m.createdAt).toLocaleString()}. Please sign in again.` });
      setTimeout(logout, 1800);
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(null);
    }
  }

  const last = useLiveQuery(() => db.settings.get('lastBackup'), []);

  return (
    <>
      <Section title="Back up" description="Saves everything — songs, programmes, announcements, media files, settings and accounts — into one .zip file.">
        <Button variant="primary" onClick={backup} disabled={!!busy}>
          <Download size={16} /> {busy ?? 'Download backup'}
        </Button>
        <p className="mt-2 text-xs text-slate-500">Last backup: {last?.value ? new Date(last.value as number).toLocaleString() : 'never'}</p>
      </Section>
      <Section title="Restore" description="Replace the data on this computer with a backup file. Use this to recover data or move to a new computer.">
        <input ref={input} type="file" accept=".zip,application/zip" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void restore(f); }} />
        <Button variant="danger" onClick={() => input.current?.click()} disabled={!!busy}>
          <Upload size={16} /> Restore from backup…
        </Button>
      </Section>
      {msg && <div className={`rounded-lg p-3 text-sm ${msg.ok ? 'bg-emerald-500/10 text-emerald-300' : 'bg-red-500/10 text-red-300'}`}>{msg.text}</div>}
    </>
  );
}
