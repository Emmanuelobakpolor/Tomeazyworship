import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTheme } from './settings';
import type { Slide, Theme } from './types';
import { BRAND } from '../brand';
import {
  detectScreens,
  getSavedScreenId,
  openProjectorWindow,
  saveScreenId,
  supportsScreenDetails,
  type ScreenInfo,
} from './display';

export type LiveMode = 'live' | 'black' | 'clear' | 'logo';

export interface VideoCommand {
  action: 'play' | 'pause' | 'restart';
  nonce: number;
}

/** Everything the projector needs to render — sent over BroadcastChannel. */
export interface OutputState {
  slide: Slide | null;
  mode: LiveMode;
  theme: Theme;
  video: VideoCommand | null;
}

export type ChannelMessage =
  | { type: 'state'; state: OutputState }
  | { type: 'hello' }
  | { type: 'ping' }
  | { type: 'close' }
  | { type: 'heartbeat'; fullscreen: boolean; width: number; height: number }
  | { type: 'bye' };

export const CHANNEL_NAME = 'parishworship-live';
const STATE_KEY = 'pw.outputState';

export function readStoredOutput(): OutputState | null {
  try {
    const raw = localStorage.getItem(STATE_KEY);
    return raw ? (JSON.parse(raw) as OutputState) : null;
  } catch {
    return null;
  }
}

export interface LiveItem {
  key: string; // programme item key, or an ad-hoc key
  title: string;
  slides: Slide[];
}

export type ProjectorStatus = 'closed' | 'connected' | 'display-lost';

interface LiveCtx {
  programmeId: number | null;
  setProgrammeId(id: number | null): void;
  liveItem: LiveItem | null;
  liveIndex: number;
  liveSlide: Slide | null;
  mode: LiveMode;
  goLive(item: LiveItem, index?: number): void;
  /** Replace the live item's slides (e.g. after an edit) without changing mode. */
  refreshLiveItem(item: LiveItem): void;
  showSlide(index: number): void;
  next(): boolean; // returns false at end of item
  prev(): boolean;
  setMode(mode: LiveMode): void;
  toggleMode(mode: Exclude<LiveMode, 'live'>): void;
  restore(): void;
  videoCommand(action: VideoCommand['action']): void;
  // projector window
  projectorStatus: ProjectorStatus;
  projectorInfo: { fullscreen: boolean; width: number; height: number } | null;
  openProjector(): void;
  closeProjector(): void;
  screens: ScreenInfo[];
  selectedScreenId: string | null;
  selectScreen(id: string | null): void;
  refreshScreens(): Promise<void>;
  screensError: string | null;
}

const Ctx = createContext<LiveCtx | null>(null);

export function LiveProvider({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const [programmeId, setProgrammeId] = useState<number | null>(() => {
    const v = sessionStorage.getItem('pw.liveProgramme');
    return v ? Number(v) : null;
  });
  const [liveItem, setLiveItem] = useState<LiveItem | null>(null);
  const [liveIndex, setLiveIndex] = useState(0);
  const [mode, setModeState] = useState<LiveMode>('live');
  const [video, setVideo] = useState<VideoCommand | null>(null);
  const [projectorStatus, setProjectorStatus] = useState<ProjectorStatus>('closed');
  const [projectorInfo, setProjectorInfo] = useState<LiveCtx['projectorInfo']>(null);
  const [screens, setScreens] = useState<ScreenInfo[]>([]);
  const [selectedScreenId, setSelectedScreenId] = useState<string | null>(getSavedScreenId);
  const [screensError, setScreensError] = useState<string | null>(null);

  const channelRef = useRef<BroadcastChannel | null>(null);
  const winRef = useRef<Window | null>(null);
  const lastBeat = useRef(0);
  const stateRef = useRef<OutputState | null>(null);

  const liveSlide = liveItem?.slides[liveIndex] ?? null;

  const output: OutputState = useMemo(
    () => ({ slide: liveSlide, mode, theme, video }),
    [liveSlide, mode, theme, video],
  );

  // A video command only applies to the slide it was issued for.
  useEffect(() => setVideo(null), [liveSlide]);

  useEffect(() => {
    if (programmeId) sessionStorage.setItem('pw.liveProgramme', String(programmeId));
    else sessionStorage.removeItem('pw.liveProgramme');
  }, [programmeId]);

  // Broadcast every state change to the projector.
  useEffect(() => {
    stateRef.current = output;
    localStorage.setItem(STATE_KEY, JSON.stringify({ ...output, video: null }));
    channelRef.current?.postMessage({ type: 'state', state: output } satisfies ChannelMessage);
  }, [output]);

  useEffect(() => {
    const ch = new BroadcastChannel(CHANNEL_NAME);
    channelRef.current = ch;
    ch.onmessage = (e: MessageEvent<ChannelMessage>) => {
      const msg = e.data;
      if (msg.type === 'hello') {
        lastBeat.current = Date.now();
        setProjectorStatus('connected');
        if (stateRef.current) ch.postMessage({ type: 'state', state: { ...stateRef.current, video: null } } satisfies ChannelMessage);
      } else if (msg.type === 'heartbeat') {
        lastBeat.current = Date.now();
        setProjectorStatus((s) => (s === 'display-lost' ? s : 'connected'));
        setProjectorInfo({ fullscreen: msg.fullscreen, width: msg.width, height: msg.height });
      } else if (msg.type === 'bye') {
        lastBeat.current = 0;
        setProjectorStatus('closed');
        setProjectorInfo(null);
      }
    };
    // Ask any already-open projector to identify itself (e.g. after the operator reloads).
    ch.postMessage({ type: 'ping' } satisfies ChannelMessage);
    const t = window.setInterval(() => {
      if (lastBeat.current && Date.now() - lastBeat.current > 5000) {
        lastBeat.current = 0;
        setProjectorStatus('closed');
        setProjectorInfo(null);
      }
    }, 1500);
    return () => {
      window.clearInterval(t);
      ch.close();
      channelRef.current = null;
    };
  }, []);

  const refreshScreens = useCallback(async () => {
    try {
      setScreensError(null);
      const list = await detectScreens((updated) => {
        setScreens(updated);
        const saved = getSavedScreenId();
        if (saved && !updated.some((s) => s.id === saved) && lastBeat.current) {
          setProjectorStatus('display-lost');
        } else if (saved && updated.some((s) => s.id === saved)) {
          setProjectorStatus((st) => (st === 'display-lost' ? 'connected' : st));
        }
      });
      setScreens(list);
      // Auto-pick the first non-primary display if nothing chosen yet.
      if (!getSavedScreenId() || !list.some((s) => s.id === getSavedScreenId())) {
        const ext = list.find((s) => !s.isPrimary);
        if (ext) {
          saveScreenId(ext.id);
          setSelectedScreenId(ext.id);
        }
      }
    } catch (e) {
      setScreensError(
        e instanceof Error && e.name === 'NotAllowedError'
          ? 'Permission to detect displays was denied. Allow "Window management" in the browser site settings.'
          : 'Could not detect displays.',
      );
    }
  }, []);

  // Detect silently if permission was granted before.
  useEffect(() => {
    if (!supportsScreenDetails || !navigator.permissions) return;
    navigator.permissions
      .query({ name: 'window-management' as PermissionName })
      .then((p) => {
        if (p.state === 'granted') void refreshScreens();
      })
      .catch(() => {});
  }, [refreshScreens]);

  const selectScreen = useCallback((id: string | null) => {
    saveScreenId(id);
    setSelectedScreenId(id);
  }, []);

  const openProjector = useCallback(() => {
    const screen = screens.find((s) => s.id === selectedScreenId) ?? null;
    if (winRef.current && !winRef.current.closed) winRef.current.close();
    winRef.current = openProjectorWindow(screen);
    if (!winRef.current) alert(`The projector window was blocked. Please allow pop-ups for ${BRAND.appName}.`);
  }, [screens, selectedScreenId]);

  const closeProjector = useCallback(() => {
    channelRef.current?.postMessage({ type: 'close' } satisfies ChannelMessage);
    if (winRef.current && !winRef.current.closed) winRef.current.close();
    winRef.current = null;
  }, []);

  const goLive = useCallback((item: LiveItem, index = 0) => {
    setLiveItem(item);
    setLiveIndex(Math.max(0, Math.min(index, item.slides.length - 1)));
    setModeState((m) => (m === 'black' ? m : 'live'));
  }, []);

  const refreshLiveItem = useCallback((item: LiveItem) => {
    setLiveItem((cur) => (cur && cur.key === item.key ? item : cur));
    setLiveIndex((i) => Math.max(0, Math.min(i, item.slides.length - 1)));
  }, []);

  const showSlide = useCallback(
    (index: number) => {
      if (!liveItem) return;
      setLiveIndex(Math.max(0, Math.min(index, liveItem.slides.length - 1)));
      setModeState((m) => (m === 'black' ? m : 'live'));
    },
    [liveItem],
  );

  const next = useCallback(() => {
    if (!liveItem || liveIndex >= liveItem.slides.length - 1) return false;
    setLiveIndex(liveIndex + 1);
    setModeState((m) => (m === 'black' ? m : 'live'));
    return true;
  }, [liveItem, liveIndex]);

  const prev = useCallback(() => {
    if (!liveItem || liveIndex <= 0) return false;
    setLiveIndex(liveIndex - 1);
    setModeState((m) => (m === 'black' ? m : 'live'));
    return true;
  }, [liveItem, liveIndex]);

  const setMode = useCallback((m: LiveMode) => setModeState(m), []);
  const toggleMode = useCallback((m: Exclude<LiveMode, 'live'>) => setModeState((cur) => (cur === m ? 'live' : m)), []);
  const restore = useCallback(() => setModeState('live'), []);
  const videoCommand = useCallback((action: VideoCommand['action']) => setVideo({ action, nonce: Date.now() }), []);

  const value: LiveCtx = {
    programmeId,
    setProgrammeId,
    liveItem,
    liveIndex,
    liveSlide,
    mode,
    goLive,
    refreshLiveItem,
    showSlide,
    next,
    prev,
    setMode,
    toggleMode,
    restore,
    videoCommand,
    projectorStatus,
    projectorInfo,
    openProjector,
    closeProjector,
    screens,
    selectedScreenId,
    selectScreen,
    refreshScreens,
    screensError,
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useLive(): LiveCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('useLive outside LiveProvider');
  return c;
}
