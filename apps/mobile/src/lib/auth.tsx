import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { Role } from '@talented/core';
import { Platform } from 'react-native';
import { api, ApiError, clearSession, hasSession, saveSession, setOnSignedOut, type TokenPair } from './api';
import { clearExports } from './download';
import { registerForPush } from './push';
import { storage } from './storage';
import type { Me } from './types';

interface AuthState {
  ready: boolean;
  /** There's a session, but the account couldn't be loaded (no connection, or the server is down). */
  unreachable: boolean;
  me: Me | null;
  role: Role | null;
  requestCode(email: string): Promise<{ devCode?: string }>;
  verifyCode(email: string, code: string): Promise<void>;
  demoSignIn(role: Role): Promise<void>;
  refresh(): Promise<Me | null>;
  switchRole(role: Role): Promise<void>;
  signOut(): Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);
const LEGACY_TOKEN = 'talented.token';
const ROLE = 'talented.role';

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [ready, setReady] = useState(false);
  const [unreachable, setUnreachable] = useState(false);
  const [me, setMe] = useState<Me | null>(null);
  const [role, setRole] = useState<Role | null>(null);

  const load = useCallback(async (): Promise<Me | null> => {
    try {
      const next = await api<Me>('/me');
      setMe(next);
      setUnreachable(false);
      const saved = (await storage.get(ROLE)) as Role | null;
      setRole(saved && next.user.roles.includes(saved) ? saved : next.user.roles[0] ?? null);
      return next;
    } catch (e) {
      // Only an ended session signs the person out; being offline doesn't.
      if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
        await clearSession();
        setMe(null);
        setRole(null);
        setUnreachable(false);
      } else {
        setUnreachable(true);
      }
      return null;
    }
  }, []);

  const forget = useCallback(() => { setMe(null); setRole(null); setUnreachable(false); qc.clear(); }, [qc]);

  useEffect(() => {
    setOnSignedOut(forget);
    (async () => {
      try { clearExports(); } catch { /* the cache folder can't be read; nothing to clean */ }
      await storage.remove(LEGACY_TOKEN); // 30-day tokens from the MVP are no longer accepted.
      if (await hasSession()) await load();
      setReady(true);
    })();
    return () => setOnSignedOut(null);
  }, [load, forget]);

  const start = useCallback(async (pair: TokenPair) => {
    await saveSession(pair);
    qc.clear();
    const next = await load();
    if (next) registerForPush().catch(() => undefined);
  }, [load, qc]);

  const value = useMemo<AuthState>(() => ({
    ready, unreachable, me, role,
    requestCode: (email) => api('/auth/code', { body: { email } }),
    verifyCode: async (email, code) => start(await api<TokenPair>('/auth/verify', { body: { email, code, deviceLabel: deviceLabel() } })),
    demoSignIn: async (r) => {
      await storage.set(ROLE, r);
      await start(await api<TokenPair>('/auth/demo', { body: { role: r } }));
    },
    refresh: load,
    switchRole: async (r) => { await storage.set(ROLE, r); setRole(r); qc.clear(); },
    signOut: async () => {
      await api('/auth/sign-out', { method: 'POST' }).catch(() => undefined);
      await clearSession();
      await storage.remove(ROLE);
      qc.clear();
      setMe(null);
      setRole(null);
    },
  }), [ready, unreachable, me, role, start, load, qc]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

function deviceLabel() {
  return Platform.OS === 'ios' ? 'iPhone' : Platform.OS === 'android' ? 'Android phone' : 'Web browser';
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth outside AuthProvider');
  return ctx;
}

export function homeFor(role: Role | null): string {
  if (role === 'agency') return '/today';
  if (role === 'company') return '/company-castings';
  return '/castings';
}
