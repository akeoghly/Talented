import { useSyncExternalStore } from 'react';
import { AppState, Platform } from 'react-native';
import { focusManager, onlineManager } from '@tanstack/react-query';
import * as Network from 'expo-network';

/**
 * Tells React Query when the phone gets its connection back, so what's on screen
 * refreshes by itself. A connection that exists but doesn't reach us still shows as
 * an ordinary error with a "Try again" button (lib/api.ts).
 */
const usable = (s: Network.NetworkState) => s.isConnected !== false && s.isInternetReachable !== false;

onlineManager.setEventListener((setOnline) => {
  Network.getNetworkStateAsync().then((s) => setOnline(usable(s))).catch(() => undefined);
  const sub = Network.addNetworkStateListener((s) => setOnline(usable(s)));
  return () => sub.remove();
});

/** Stops polling while the app is in the background, and refreshes when it comes back. Browsers do this themselves. */
if (Platform.OS !== 'web') {
  focusManager.setEventListener((setFocused) => {
    const sub = AppState.addEventListener('change', (state) => setFocused(state === 'active'));
    return () => sub.remove();
  });
}

export function useOnline(): boolean {
  return useSyncExternalStore((cb) => onlineManager.subscribe(cb), () => onlineManager.isOnline(), () => true);
}
