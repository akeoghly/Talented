import { useQuery } from '@tanstack/react-query';
import { api } from './api';
import type { ThreadSummary } from './types';

/**
 * The inbox and its badge. Notifications bring new messages straight away; this is the
 * fallback, and it stops while the app is in the background (lib/network.ts). Asking more
 * often would use up the free hosting several times faster (docs/LOAD.md).
 */
export function useThreads() {
  return useQuery({ queryKey: ['threads'], queryFn: () => api<ThreadSummary[]>('/threads'), refetchInterval: 60_000 });
}

export function useUnread(): number {
  const { data } = useThreads();
  return (data ?? []).reduce((n, t) => n + (t.unread ? 1 : 0), 0);
}
