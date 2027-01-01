export type Role = 'admin' | 'operator';

export interface User {
  id?: number;
  username: string;
  displayName: string;
  role: Role;
  passwordHash: string;
  salt: string;
  createdAt: number;
  /** Last time this person signed in on any computer (synced). */
  lastLoginAt?: number;
}

export interface Category {
  id?: number;
  name: string;
}

export interface Song {
  id?: number;
  title: string;
  author: string;
  number?: string; // hymn number, e.g. "123"
  categoryId?: number | null;
  /** Lyrics text. Sections are separated by blank lines; an optional label line ("Verse 1", "Chorus") starts a section. */
  lyrics: string;
  favorite: boolean;
  updatedAt: number;
}

export interface Announcement {
  id?: number;
  title: string;
  description: string;
  favorite: boolean;
  updatedAt: number;
}

export type MediaKind = 'image' | 'video';

export interface MediaItem {
  id?: number;
  name: string;
  kind: MediaKind;
  mime: string;
  size: number;
  category: string; // free-form folder, e.g. "Backgrounds"
  isBackground: boolean;
  /** The file itself. Missing only briefly, while a synced computer is still downloading it. */
  blob?: Blob;
  createdAt: number;
}

export interface ScriptureRef {
  book: number; // 0-based
  chapter: number; // 1-based
  verses: number[]; // 1-based, sorted
  version?: string; // Bible version id; missing = KJV (older programmes)
}

export type ProgrammeItem =
  | { key: string; type: 'song'; songId: number; backgroundId?: number | null }
  | { key: string; type: 'scripture'; ref: ScriptureRef; backgroundId?: number | null }
  | { key: string; type: 'announcement'; announcementId: number; backgroundId?: number | null }
  | { key: string; type: 'media'; mediaId: number; backgroundId?: number | null };

export interface Programme {
  id?: number;
  name: string;
  date: string; // yyyy-mm-dd
  items: ProgrammeItem[];
  updatedAt: number;
  openedAt?: number;
}

export interface Theme {
  churchName: string;
  logoId: number | null;
  fontFamily: string;
  fontSize: number; // px at 1920 width (song lyrics)
  scriptureFontSize: number; // px at 1920 width (Bible verses)
  footerFontSize: number; // px at 1920 width (reference / song title line at the bottom)
  textColor: string;
  titleColor: string;
  backgroundColor: string;
  backgroundId: number | null; // image or video media id
  backgroundDim: number; // 0-80 (% darkening over background media)
  aspectRatio: '16:9' | '4:3';
  textAlign: 'left' | 'center' | 'right';
  textShadow: boolean;
  uppercase: boolean;
  linesPerSlide: number; // max lyric lines per slide
  repeatChorus: boolean; // a chorus written once is shown after every verse
  versesPerSlide: number; // scripture verses per slide
  showSlideFooter: boolean; // show song title / scripture reference
  watermark: boolean; // small logo in a corner of every slide
  watermarkOpacity: number; // 5-100 (%)
  watermarkPosition: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
}

export const DEFAULT_THEME: Theme = {
  churchName: 'RCCG Tabernacle of Mercy',
  logoId: null,
  fontFamily: '"Inter Variable", Inter, "Segoe UI", system-ui, sans-serif',
  fontSize: 80,
  scriptureFontSize: 72,
  footerFontSize: 40,
  textColor: '#ffffff',
  titleColor: '#f2c14e',
  backgroundColor: '#1b1050',
  backgroundId: null,
  backgroundDim: 35,
  aspectRatio: '16:9',
  textAlign: 'center',
  textShadow: true,
  uppercase: false,
  linesPerSlide: 4,
  repeatChorus: true,
  versesPerSlide: 1,
  showSlideFooter: true,
  watermark: true,
  watermarkOpacity: 30,
  watermarkPosition: 'bottom-right',
};

/** A fully resolved slide, ready to render on any screen. */
export interface Slide {
  kind: 'lyrics' | 'scripture' | 'announcement' | 'media' | 'logo';
  label?: string; // "Verse 1", "John 3:16"
  title?: string; // announcement title
  text: string;
  footer?: string;
  mediaId?: number; // for media slides
  mediaKind?: MediaKind;
  backgroundId?: number | null; // override of theme background
}
