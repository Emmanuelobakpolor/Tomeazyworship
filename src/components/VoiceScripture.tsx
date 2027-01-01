import { useCallback, useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Quote, Radio, X } from 'lucide-react';
import { formatRef, loadBible } from '../lib/bible';
import { useLive, type LiveItem } from '../lib/live';
import { savePrefs, usePrefs } from '../lib/settings';
import { scriptureSlides } from '../lib/slides';
import { findSpokenRefs, resolveSpokenRef } from '../lib/voiceRef';
import { bestQuote, getQuoteIndex, type QuoteIndex } from '../lib/quoteMatch';
import type { Theme } from '../lib/types';
import { Toggle } from './ui';

// The browser's speech recognition (Chrome / Edge). Not in TypeScript's DOM types yet.
interface SpeechResult {
  isFinal: boolean;
  0: { transcript: string };
}
interface SpeechEvent {
  resultIndex: number;
  results: ArrayLike<SpeechResult>;
}
interface Recognizer {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: SpeechEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
}
type RecognizerCtor = new () => Recognizer;
const SpeechRecognitionCtor: RecognizerCtor | undefined =
  typeof window !== 'undefined'
    ? ((window as unknown as { SpeechRecognition?: RecognizerCtor }).SpeechRecognition ??
      (window as unknown as { webkitSpeechRecognition?: RecognizerCtor }).webkitSpeechRecognition)
    : undefined;
export const voiceSupported = !!SpeechRecognitionCtor;

export const VOICE_LANGUAGES = [
  { id: 'en-NG', label: 'English (Nigeria)' },
  { id: 'en-GB', label: 'English (UK)' },
  { id: 'en-US', label: 'English (US)' },
  { id: 'en-GH', label: 'English (Ghana)' },
  { id: 'en-ZA', label: 'English (South Africa)' },
];

export interface Heard {
  id: number;
  /** 'ref' = the reference was said; 'quote' = the verse's words were said (a suggestion). */
  kind: 'ref' | 'quote';
  label: string;
  item: LiveItem;
  at: number;
}

/** Listens to the microphone and turns spoken Bible references into scripture slides. */
export function useVoiceScripture(theme: Theme) {
  const live = useLive();
  const prefs = usePrefs();
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [heard, setHeard] = useState<Heard[]>([]);
  const rec = useRef<Recognizer | null>(null);
  const wanted = useRef(false);
  const context = useRef<{ book: number; chapter: number } | null>(null);
  const last = useRef<{ label: string; at: number } | null>(null);
  const latest = useRef({ live, prefs, theme });
  latest.current = { live, prefs, theme };
  const quoteIndexes = useRef<QuoteIndex[]>([]);
  const recentWords = useRef<string[]>([]); // the last couple of sentences, for quotes split across pauses
  const suggested = useRef(new Map<string, number>()); // label -> when it was last suggested

  /** Index the Bible for quote matching: the presentation version, plus KJV and a modern one (BSB). */
  const prepareQuotes = useCallback(() => {
    const versions = [...new Set([latest.current.prefs.bibleVersion, 'kjv', 'bsb'])];
    void Promise.all(versions.map((v) => getQuoteIndex(v, () => loadBible(v)).catch(() => null))).then((list) => {
      quoteIndexes.current = list.filter((x): x is QuoteIndex => !!x);
    });
  }, []);

  const handleQuote = useCallback(async (text: string) => {
    recentWords.current = [...recentWords.current, text].slice(-2);
    if (!quoteIndexes.current.length) return;
    const m = bestQuote(quoteIndexes.current, recentWords.current.join(' '));
    if (!m) return;
    const { prefs: p, theme: t, live: l } = latest.current;
    const version = p.bibleVersion;
    const bible = await loadBible(version);
    const res = resolveSpokenRef({ book: m.book, chapter: m.chapter, verseStart: m.verse, heard: '' }, bible, version);
    if (!res) return;
    const label = formatRef({ ...res.ref, verses: [m.verse] }, version !== 'kjv');
    recentWords.current = []; // don't suggest the same words again
    const before = suggested.current.get(label);
    if (before && Date.now() - before < 60_000) return;
    suggested.current.set(label, Date.now());
    context.current = { book: m.book, chapter: m.chapter };
    const item: LiveItem = { key: `voice:${label}:${Date.now()}`, title: label, slides: scriptureSlides(res.ref, bible, t) };
    setHeard((h) => [{ id: Date.now(), kind: 'quote' as const, label, item, at: Date.now() }, ...h].slice(0, 6));
    if (p.voiceAutoQuote) l.goLive(item, 0);
  }, []);

  const handleText = useCallback(async (text: string) => {
    const refs = findSpokenRefs(text, context.current);
    if (!refs.length) return void handleQuote(text);
    recentWords.current = [];
    const spoken = refs[refs.length - 1]; // the last one mentioned wins
    const { prefs: p, theme: t, live: l } = latest.current;
    const version = p.bibleVersion;
    const bible = await loadBible(version);
    const res = resolveSpokenRef(spoken, bible, version);
    if (!res) return;
    context.current = { book: res.ref.book, chapter: res.ref.chapter };
    const label = formatRef(
      { ...res.ref, verses: spoken.verseStart === undefined ? [] : spoken.verseEnd ? res.ref.verses : [res.startVerse] },
      version !== 'kjv',
    );
    // The same reference repeated within a few seconds ("John 3:16… John 3:16") is shown once.
    if (last.current && last.current.label === label && Date.now() - last.current.at < 10_000) return;
    last.current = { label, at: Date.now() };
    const item: LiveItem = { key: `voice:${label}:${Date.now()}`, title: label, slides: scriptureSlides(res.ref, bible, t) };
    setHeard((h) => [{ id: Date.now(), kind: 'ref' as const, label, item, at: Date.now() }, ...h].slice(0, 6));
    if (p.voiceAutoLive) l.goLive(item, 0);
  }, [handleQuote]);

  const start = useCallback(() => {
    if (!SpeechRecognitionCtor) return;
    setError(null);
    prepareQuotes();
    const r = new SpeechRecognitionCtor();
    r.lang = latest.current.prefs.voiceLang;
    r.continuous = true;
    r.interimResults = true;
    r.onresult = (e) => {
      let partial = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) void handleText(res[0].transcript);
        else partial += res[0].transcript;
      }
      setInterim(partial);
    };
    r.onerror = (e) => {
      if (e.error === 'no-speech' || e.error === 'aborted') return;
      wanted.current = false;
      setListening(false);
      setError(
        e.error === 'not-allowed' || e.error === 'service-not-allowed'
          ? 'The microphone is blocked. Click the icon at the left of the address bar and allow the microphone.'
          : e.error === 'network'
            ? 'Voice needs an internet connection (Chrome sends the audio to Google to turn it into text).'
            : e.error === 'audio-capture'
              ? 'No microphone found. Plug one in or choose it in the computer’s sound settings.'
              : `Voice stopped (${e.error}).`,
      );
    };
    // Chrome stops after a pause or a minute: keep going while "Listen" is on.
    r.onend = () => {
      if (wanted.current) {
        try {
          r.start();
        } catch {
          /* already starting */
        }
      } else setListening(false);
    };
    rec.current = r;
    wanted.current = true;
    try {
      r.start();
      setListening(true);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [handleText, prepareQuotes]);

  const stop = useCallback(() => {
    wanted.current = false;
    rec.current?.stop();
    rec.current = null;
    setListening(false);
    setInterim('');
  }, []);

  // Stop listening when leaving the Live page.
  useEffect(() => () => {
    wanted.current = false;
    rec.current?.abort();
  }, []);

  // Restart with the new language if it is changed while listening.
  const lang = prefs.voiceLang;
  useEffect(() => {
    if (!wanted.current || !rec.current) return;
    rec.current.onend = null;
    rec.current.abort();
    start();
  }, [lang, start]);

  return { listening, interim, error, heard, start, stop, clearHeard: () => setHeard([]), show: (h: Heard) => live.goLive(h.item, 0) };
}

export type VoiceState = ReturnType<typeof useVoiceScripture>;

export function VoiceButton({ voice }: { voice: VoiceState }) {
  if (!voiceSupported) return null;
  return (
    <button
      onClick={voice.listening ? voice.stop : voice.start}
      title={voice.listening ? 'Stop listening' : 'Listen for Bible references and show them'}
      className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
        voice.listening ? 'bg-red-600 text-white hover:bg-red-500' : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
      }`}
    >
      {voice.listening ? <MicOff size={15} /> : <Mic size={15} />}
      {voice.listening ? 'Stop listening' : 'Listen'}
    </button>
  );
}

/** The strip under the top bar while listening: what is being heard, and the passages found. */
export function VoiceStrip({ voice }: { voice: VoiceState }) {
  const prefs = usePrefs();
  if (!voice.listening && !voice.error && !voice.heard.length) return null;
  return (
    <div className="flex min-h-11 flex-wrap items-center gap-3 border-b border-slate-800 bg-slate-950/70 px-4 py-2 text-sm">
      {voice.error ? (
        <span className="text-amber-300">{voice.error}</span>
      ) : voice.listening ? (
        <span className="flex min-w-0 flex-1 items-center gap-2 text-slate-400">
          <span className="relative flex h-2.5 w-2.5 shrink-0">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-400 opacity-70" />
            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-red-500" />
          </span>
          <span className="truncate italic">{voice.interim || 'Listening for Bible references… e.g. “John chapter 3 verse 16”'}</span>
        </span>
      ) : (
        <span className="flex-1 text-slate-500">Voice is off.</span>
      )}
      {voice.heard.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-slate-500">Heard:</span>
          {voice.heard.map((h) => (
            <button
              key={h.id}
              onClick={() => voice.show(h)}
              title={h.kind === 'quote' ? 'Sounds like a quote from this verse. Click to show it.' : 'Show on screen'}
              className={
                h.kind === 'quote'
                  ? 'flex items-center gap-1 rounded-md border border-amber-400/40 bg-amber-500/10 px-2 py-0.5 text-xs font-medium text-amber-100 hover:bg-amber-500/25'
                  : 'flex items-center gap-1 rounded-md bg-brand-600/25 px-2 py-0.5 text-xs font-medium text-brand-100 hover:bg-brand-600/50'
              }
            >
              {h.kind === 'quote' ? <Quote size={11} /> : <Radio size={11} />}
              {h.kind === 'quote' && <span className="text-amber-300/80">Sounds like</span>} {h.label}
            </button>
          ))}
          <button onClick={voice.clearHeard} className="rounded p-0.5 text-slate-500 hover:text-white" aria-label="Clear heard list">
            <X size={13} />
          </button>
        </div>
      )}
      <div className="ml-auto">
        <Toggle checked={prefs.voiceAutoLive} onChange={(v) => savePrefs({ voiceAutoLive: v })} label="Show automatically" />
      </div>
    </div>
  );
}
