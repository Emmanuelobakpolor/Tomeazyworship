import { useLiveQuery } from 'dexie-react-hooks';
import { db } from './db';
import { DEFAULT_THEME, type Theme } from './types';

export async function getTheme(): Promise<Theme> {
  const row = await db.settings.get('theme');
  return { ...DEFAULT_THEME, ...((row?.value as Partial<Theme>) ?? {}) };
}

export async function saveTheme(patch: Partial<Theme>): Promise<void> {
  await db.transaction('rw', db.settings, async () => {
    const current = await getTheme();
    await db.settings.put({ key: 'theme', value: { ...current, ...patch } });
  });
}

export function useTheme(): Theme {
  return useLiveQuery(getTheme, [], DEFAULT_THEME);
}

export interface Preferences {
  autoAdvanceItems: boolean; // Next at end of item moves to the next programme item
  confirmDeletes: boolean;
  bibleVersion: string; // default translation for new scripture items
  voiceLang: string; // speech recognition accent, e.g. en-NG
  voiceAutoLive: boolean; // a Bible reference heard by voice goes straight to the screen
  voiceAutoQuote: boolean; // a quoted verse (words, no reference) also goes straight to the screen
}

export const DEFAULT_PREFS: Preferences = { autoAdvanceItems: true, confirmDeletes: true, bibleVersion: 'kjv', voiceLang: 'en-NG', voiceAutoLive: true, voiceAutoQuote: false };

export async function getPrefs(): Promise<Preferences> {
  const row = await db.settings.get('prefs');
  return { ...DEFAULT_PREFS, ...((row?.value as Partial<Preferences>) ?? {}) };
}

export async function savePrefs(patch: Partial<Preferences>): Promise<void> {
  const current = await getPrefs();
  await db.settings.put({ key: 'prefs', value: { ...current, ...patch } });
}

export function usePrefs(): Preferences {
  return useLiveQuery(getPrefs, [], DEFAULT_PREFS);
}

export const FONT_OPTIONS: { label: string; value: string }[] = [
  { label: 'Inter (clean, modern)', value: '"Inter Variable", Inter, "Segoe UI", system-ui, sans-serif' },
  { label: 'Cormorant Garamond (elegant serif)', value: '"Cormorant Garamond", Georgia, serif' },
  { label: 'Arial', value: 'Arial, Helvetica, sans-serif' },
  { label: 'Verdana', value: 'Verdana, Geneva, sans-serif' },
  { label: 'Trebuchet MS', value: '"Trebuchet MS", sans-serif' },
  { label: 'Georgia (serif)', value: 'Georgia, "Times New Roman", serif' },
  { label: 'Times New Roman', value: '"Times New Roman", Times, serif' },
  { label: 'Palatino', value: '"Palatino Linotype", Palatino, "Book Antiqua", serif' },
  { label: 'Impact (bold display)', value: 'Impact, "Arial Black", sans-serif' },
];
