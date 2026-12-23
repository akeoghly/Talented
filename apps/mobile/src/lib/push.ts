import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { useEffect } from 'react';
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { api } from './api';

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: true }),
});

/** Only paths inside the app, never an address: a notification's data isn't trusted to pick a site. */
const APP_PATH = /^\/(?!\/)[\w/-]{1,120}$/;

/** Opens the screen a tapped notification is about, and refreshes the inbox when one arrives while the app is open. */
export function useNotificationTaps(signedIn: boolean) {
  const qc = useQueryClient();
  useEffect(() => {
    if (Platform.OS === 'web' || !signedIn) return;
    const open = (r: Notifications.NotificationResponse | null) => {
      const link = r?.notification.request.content.data?.link;
      if (typeof link === 'string' && APP_PATH.test(link)) router.push(link as never);
      if (r) Notifications.clearLastNotificationResponse();
    };
    open(Notifications.getLastNotificationResponse());
    const taps = Notifications.addNotificationResponseReceivedListener(open);
    const arrivals = Notifications.addNotificationReceivedListener(() => {
      for (const key of ['threads', 'thread', 'my-applications', 'agency-today', 'org-castings']) void qc.invalidateQueries({ queryKey: [key] });
    });
    return () => { taps.remove(); arrivals.remove(); };
  }, [qc, signedIn]);
}

/**
 * Asks for permission and sends the Expo push token to the API. Needs a real
 * device and an EAS project id (set by `eas init`); quietly does nothing otherwise.
 */
export async function registerForPush(): Promise<void> {
  if (Platform.OS === 'web' || !Device.isDevice) return;
  const projectId = Constants.expoConfig?.extra?.eas?.projectId as string | undefined;
  if (!projectId) return;
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', { name: 'Castings and messages', importance: Notifications.AndroidImportance.HIGH });
  }
  const current = await Notifications.getPermissionsAsync();
  const granted = current.granted || (await Notifications.requestPermissionsAsync()).granted;
  if (!granted) return;
  const { data } = await Notifications.getExpoPushTokenAsync({ projectId });
  await api('/me/push-token', { body: { token: data, platform: Platform.OS } });
}
