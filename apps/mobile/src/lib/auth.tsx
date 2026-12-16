import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { Role } from '@talented/core';
import { api, setApiToken } from './api';
import { registerForPush } from './push';
import { storage } from './storage';
import type { Me } from './types';

interface AuthState {
  ready: boolean;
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
const TOKEN = 'talented.token';
const ROLE = 'talented.role';

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [ready, setReady] = useState(false);
  const [me, setMe] = useState<Me | null>(null);
  const [role, setRole] = useState<Role | null>(null);

  const load = useCallback(async (): Promise<Me | null> => {
    try {
      const next = await api<Me>('/me');
      setMe(next);
      const saved = (await storage.get(ROLE)) as Role | null;
      setRole(saved && next.user.roles.includes(saved) ? saved : next.user.roles[0] ?? null);
      return next;
    } catch {
      setApiToken(null);
      await storage.remove(TOKEN);
      setMe(null);
      setRole(null);
      return null;
    }
  }, []);

  useEffect(() => {
    (async () => {
      const token = await storage.get(TOKEN);
      if (token) {
        setApiToken(token);
        await load();
      }
      setReady(true);
    })();
  }, [load]);

  const start = useCallback(async (token: string) => {
    setApiToken(token);
    await storage.set(TOKEN, token);
    qc.clear();
    const next = await load();
    if (next) registerForPush().catch(() => undefined);
  }, [load, qc]);

  const value = useMemo<AuthState>(() => ({
    ready, me, role,
    requestCode: (email) => api('/auth/code', { body: { email } }),
    verifyCode: async (email, code) => start((await api<{ token: string }>('/auth/verify', { body: { email, code } })).token),
    demoSignIn: async (r) => {
      await storage.set(ROLE, r);
      await start((await api<{ token: string }>('/auth/demo', { body: { role: r } })).token);
    },
    refresh: load,
    switchRole: async (r) => { await storage.set(ROLE, r); setRole(r); qc.clear(); },
    signOut: async () => {
      setApiToken(null);
      await storage.remove(TOKEN);
      await storage.remove(ROLE);
      qc.clear();
      setMe(null);
      setRole(null);
    },
  }), [ready, me, role, start, load, qc]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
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
