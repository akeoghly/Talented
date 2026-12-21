import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

/**
 * Keychain / Keystore on devices; localStorage on web, where SecureStore isn't available.
 * On devices, items are readable only while the phone is unlocked and never leave it
 * in backups or device transfers. On web nothing secret is stored here: the refresh
 * token is in an HttpOnly cookie set by the API (F6).
 */
const secure: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };

export const storage = {
  async get(key: string): Promise<string | null> {
    if (Platform.OS === 'web') return globalThis.localStorage?.getItem(key) ?? null;
    return SecureStore.getItemAsync(key, secure);
  },
  async set(key: string, value: string): Promise<void> {
    if (Platform.OS === 'web') return globalThis.localStorage?.setItem(key, value);
    await SecureStore.setItemAsync(key, value, secure);
  },
  async remove(key: string): Promise<void> {
    if (Platform.OS === 'web') return globalThis.localStorage?.removeItem(key);
    await SecureStore.deleteItemAsync(key, secure);
  },
};
