import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { db } from './db';
import { hashPassword, verifyPassword } from './crypto';
import type { Role, User } from './types';

export const MAX_ACCOUNTS = 5;
const SESSION_KEY = 'pw.session';

export type Permission = 'manageUsers' | 'manageBranding' | 'manageBackup' | 'manageSettings' | 'editContent' | 'present';

const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  admin: ['manageUsers', 'manageBranding', 'manageBackup', 'manageSettings', 'editContent', 'present'],
  operator: ['editContent', 'present'],
};

export const ROLE_LABELS: Record<Role, string> = {
  admin: 'Administrator',
  operator: 'Presentation Operator',
};

export function can(user: User | null | undefined, p: Permission): boolean {
  return !!user && ROLE_PERMISSIONS[user.role].includes(p);
}

interface AuthCtx {
  user: User | null;
  ready: boolean;
  needsSetup: boolean;
  login(username: string, password: string): Promise<boolean>;
  logout(): void;
  refresh(): Promise<void>;
}

const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [needsSetup, setNeedsSetup] = useState(false);

  const refresh = useCallback(async () => {
    const count = await db.users.count();
    setNeedsSetup(count === 0);
    const id = Number(sessionStorage.getItem(SESSION_KEY));
    if (id) {
      const u = await db.users.get(id);
      setUser(u ?? null);
      if (!u) sessionStorage.removeItem(SESSION_KEY);
    } else setUser(null);
    setReady(true);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const login = useCallback(async (username: string, password: string) => {
    const u = await db.users.where('username').equals(username.trim().toLowerCase()).first();
    if (!u || !(await verifyPassword(password, u.passwordHash, u.salt))) return false;
    sessionStorage.setItem(SESSION_KEY, String(u.id));
    const lastLoginAt = Date.now();
    await db.users.update(u.id!, { lastLoginAt });
    setUser({ ...u, lastLoginAt });
    return true;
  }, []);

  const logout = useCallback(() => {
    sessionStorage.removeItem(SESSION_KEY);
    setUser(null);
  }, []);

  return <Ctx.Provider value={{ user, ready, needsSetup, login, logout, refresh }}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth outside AuthProvider');
  return c;
}

export function validatePassword(pw: string): string | null {
  if (pw.length < 6) return 'Password must be at least 6 characters.';
  return null;
}

export async function createUser(input: { username: string; displayName: string; role: Role; password: string }) {
  const username = input.username.trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,32}$/.test(username)) throw new Error('Username must be 3–32 characters: letters, numbers, dot, dash or underscore.');
  const pwErr = validatePassword(input.password);
  if (pwErr) throw new Error(pwErr);
  const { hash, salt } = await hashPassword(input.password);
  return db.transaction('rw', db.users, async () => {
    if ((await db.users.count()) >= MAX_ACCOUNTS) throw new Error(`A maximum of ${MAX_ACCOUNTS} accounts is allowed.`);
    if (await db.users.where('username').equals(username).count()) throw new Error('That username is already taken.');
    return db.users.add({
      username,
      displayName: input.displayName.trim() || username,
      role: input.role,
      passwordHash: hash,
      salt,
      createdAt: Date.now(),
    });
  });
}

export async function setUserPassword(userId: number, password: string) {
  const err = validatePassword(password);
  if (err) throw new Error(err);
  const { hash, salt } = await hashPassword(password);
  await db.users.update(userId, { passwordHash: hash, salt });
}

export async function changeOwnPassword(user: User, current: string, next: string) {
  if (!(await verifyPassword(current, user.passwordHash, user.salt))) throw new Error('Current password is incorrect.');
  await setUserPassword(user.id!, next);
}

/** Prevent removing or demoting the last administrator. */
export async function assertNotLastAdmin(userId: number) {
  const admins = await db.users.where('id').notEqual(userId).filter((u) => u.role === 'admin').count();
  if (admins === 0) throw new Error('There must be at least one administrator account.');
}
