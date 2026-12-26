import { useEffect, useRef, useState } from 'react';
import { CHANNEL_NAME, readStoredOutput, type ChannelMessage, type OutputState } from '../lib/live';
import { ScaledStage, SlideContent } from '../components/SlideView';
import { DEFAULT_THEME } from '../lib/types';
import { BRAND } from '../brand';

/**
 * The congregation display. Runs in its own window (ideally full screen on the projector)
 * and renders whatever the operator console broadcasts.
 */
export default function OutputPage() {
  const [state, setState] = useState<OutputState>(() => readStoredOutput() ?? { slide: null, mode: 'logo', theme: DEFAULT_THEME, video: null });
  const [fullscreen, setFullscreen] = useState(!!document.fullscreenElement);
  const [connected, setConnected] = useState(false);
  const lastMsg = useRef(Date.now());

  useEffect(() => {
    document.title = `${BRAND.appName} — Projector`;
    const ch = new BroadcastChannel(CHANNEL_NAME);
    const beat = () =>
      ch.postMessage({
        type: 'heartbeat',
        fullscreen: !!document.fullscreenElement,
        width: window.screen.width,
        height: window.screen.height,
      } satisfies ChannelMessage);
    ch.onmessage = (e: MessageEvent<ChannelMessage>) => {
      const msg = e.data;
      lastMsg.current = Date.now();
      setConnected(true);
      if (msg.type === 'state') setState(msg.state);
      else if (msg.type === 'ping') beat();
      else if (msg.type === 'close') window.close();
    };
    ch.postMessage({ type: 'hello' } satisfies ChannelMessage);
    beat();
    const t = window.setInterval(beat, 2000);
    const bye = () => ch.postMessage({ type: 'bye' } satisfies ChannelMessage);
    window.addEventListener('beforeunload', bye);
    const fs = () => {
      setFullscreen(!!document.fullscreenElement);
      beat();
    };
    document.addEventListener('fullscreenchange', fs);
    // Succeeds without a click if the browser allows automatic full screen for this site.
    if (!document.fullscreenElement) void document.documentElement.requestFullscreen().catch(() => {});
    return () => {
      window.clearInterval(t);
      window.removeEventListener('beforeunload', bye);
      document.removeEventListener('fullscreenchange', fs);
      bye();
      ch.close();
    };
  }, []);

  // Hide the cursor on the projector.
  useEffect(() => {
    document.body.style.cursor = fullscreen ? 'none' : 'default';
    return () => {
      document.body.style.cursor = 'default';
    };
  }, [fullscreen]);

  function toggleFullscreen() {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen().catch(() => {});
  }

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'f' || e.key === 'F' || e.key === 'F11') {
        e.preventDefault();
        toggleFullscreen();
      }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);

  return (
    <div className="fixed inset-0 bg-black select-none" onClick={() => !fullscreen && toggleFullscreen()} onDoubleClick={() => fullscreen && toggleFullscreen()}>
      <ScaledStage aspect={state.theme.aspectRatio} fill>
        <SlideContent slide={state.slide} theme={state.theme} mode={state.mode} live video={state.video} />
      </ScaledStage>
      {!fullscreen && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/40">
          <div className="rounded-2xl bg-black/80 px-10 py-7 text-center text-white shadow-2xl ring-1 ring-white/15">
            <div className="text-2xl font-semibold">Click anywhere to go full screen</div>
            <div className="mt-2 text-sm text-white/60">
              {connected ? 'Connected to the operator' : 'Waiting for the operator…'} · or press F · double-click to exit full screen
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
