// Multi-display support using the Window Management API (Chrome / Edge 100+).
// Falls back to a normal pop-up window the operator drags onto the projector.

export interface ScreenInfo {
  id: string; // stable-ish key built from label + position
  label: string;
  left: number;
  top: number;
  width: number;
  height: number;
  isPrimary: boolean;
  isInternal: boolean;
}

interface DetailedScreen extends Screen {
  label: string;
  left: number;
  top: number;
  availLeft: number;
  availTop: number;
  isPrimary: boolean;
  isInternal: boolean;
}

interface ScreenDetails extends EventTarget {
  screens: DetailedScreen[];
  currentScreen: DetailedScreen;
}

declare global {
  interface Window {
    getScreenDetails?: () => Promise<ScreenDetails>;
  }
}

export const supportsScreenDetails = typeof window !== 'undefined' && typeof window.getScreenDetails === 'function';

let details: ScreenDetails | null = null;

function toInfo(s: DetailedScreen, i: number): ScreenInfo {
  const label = s.label || (s.isPrimary ? 'Primary display' : `Display ${i + 1}`);
  return {
    id: `${label}@${s.left},${s.top}`,
    label,
    left: s.left,
    top: s.top,
    width: s.width,
    height: s.height,
    isPrimary: s.isPrimary,
    isInternal: s.isInternal,
  };
}

/** Prompts for the window-management permission on first call. */
export async function detectScreens(onChange?: (screens: ScreenInfo[]) => void): Promise<ScreenInfo[]> {
  if (!supportsScreenDetails) {
    return [
      {
        id: 'current',
        label: 'Current display',
        left: 0,
        top: 0,
        width: window.screen.width,
        height: window.screen.height,
        isPrimary: true,
        isInternal: false,
      },
    ];
  }
  if (!details) {
    details = await window.getScreenDetails!();
  }
  if (onChange) {
    details.addEventListener('screenschange', () => onChange(details!.screens.map(toInfo)));
  }
  return details.screens.map(toInfo);
}

const SCREEN_KEY = 'pw.projectorScreen';

export function getSavedScreenId(): string | null {
  return localStorage.getItem(SCREEN_KEY);
}

export function saveScreenId(id: string | null) {
  if (id) localStorage.setItem(SCREEN_KEY, id);
  else localStorage.removeItem(SCREEN_KEY);
}

export function outputUrl(): string {
  const base = window.location.href.split('#')[0];
  return `${base}#/output`;
}

export function openProjectorWindow(screen: ScreenInfo | null): Window | null {
  const url = outputUrl();
  let features = 'popup';
  if (screen && supportsScreenDetails && !screen.isPrimary) {
    // Chrome can open the pop-up full screen on the chosen display once permission is granted.
    features = `popup,left=${screen.left},top=${screen.top},width=${screen.width},height=${screen.height},fullscreen`;
  } else if (screen) {
    features = `popup,left=${screen.left + 40},top=${screen.top + 40},width=960,height=${Math.round(960 * 9 / 16)}`;
  } else {
    features = 'popup,width=960,height=540';
  }
  return window.open(url, 'parishworship-projector', features);
}
