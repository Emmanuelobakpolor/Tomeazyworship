import Dexie, { type EntityTable } from 'dexie';
import type { Announcement, Category, MediaItem, Programme, Song, User } from './types';

export interface SettingRow {
  key: string;
  value: unknown;
}

export class ParishDB extends Dexie {
  users!: EntityTable<User, 'id'>;
  songs!: EntityTable<Song, 'id'>;
  categories!: EntityTable<Category, 'id'>;
  announcements!: EntityTable<Announcement, 'id'>;
  media!: EntityTable<MediaItem, 'id'>;
  programmes!: EntityTable<Programme, 'id'>;
  settings!: EntityTable<SettingRow, 'key'>;

  constructor() {
    super('parishworship');
    this.version(1).stores({
      users: '++id, &username',
      songs: '++id, title, categoryId, favorite, updatedAt',
      categories: '++id, &name',
      announcements: '++id, title, favorite, updatedAt',
      media: '++id, name, kind, category, isBackground, createdAt',
      programmes: '++id, name, date, updatedAt, openedAt',
      settings: '&key',
    });
  }
}

export const db = new ParishDB();

/** Ask the browser not to evict our data under storage pressure. */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (navigator.storage?.persist) {
      if (await navigator.storage.persisted()) return true;
      return await navigator.storage.persist();
    }
  } catch {
    /* ignore */
  }
  return false;
}
