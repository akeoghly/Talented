import { useQuery } from '@tanstack/react-query';
import { api } from './api';
import type { ThreadSummary } from './types';

export function useThreads() {
  return useQuery({ queryKey: ['threads'], queryFn: () => api<ThreadSummary[]>('/threads'), refetchInterval: 20_000 });
}

export function useUnread(): number {
  const { data } = useThreads();
  return (data ?? []).reduce((n, t) => n + (t.unread ? 1 : 0), 0);
}
