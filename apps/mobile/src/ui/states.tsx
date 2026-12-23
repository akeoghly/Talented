import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { ErrorBoundaryProps } from 'expo-router';
import * as Sentry from '@sentry/react-native';
import { CloudOff } from 'lucide-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useOnline } from '@/lib/network';
import { Body, Button, H1 } from './kit';
import { colors, fonts } from './theme';

/** A strip across the top while there's no connection. What was already loaded stays readable. */
export function OfflineBanner() {
  const online = useOnline();
  if (online) return null;
  return (
    <SafeAreaView edges={['top']} style={{ backgroundColor: colors.ink }}>
      <View role="alert" aria-live="polite" style={st.strip}>
        <CloudOff size={16} color="#FFF" />
        <Text style={st.text}>You’re offline. Showing what was last loaded.</Text>
      </View>
    </SafeAreaView>
  );
}

function FullScreen({ title, body, action, onAction }: { title: string; body: string; action: string; onAction(): Promise<unknown> }) {
  const [busy, setBusy] = useState(false);
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.paper }}>
      <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 14 }}>
        <H1>{title}</H1>
        <Body style={{ color: colors.muted }}>{body}</Body>
        <Button title={action} busy={busy} onPress={async () => { setBusy(true); try { await onAction(); } finally { setBusy(false); } }} />
      </View>
    </SafeAreaView>
  );
}

/** Signed in, but the account couldn't be loaded: say so, rather than look signed out. */
export function CantStart({ retry }: { retry(): Promise<unknown> }) {
  const online = useOnline();
  useEffect(() => { if (online) void retry(); }, [online, retry]);
  return <FullScreen title={online ? 'We can’t load your account' : 'You’re offline'} action="Try again" onAction={retry}
    body={online ? 'You’re still signed in. This is usually over in a minute.' : 'You’re still signed in. talented will open as soon as you’re back online.'} />;
}

/** Shown in place of a screen that crashed, so one fault doesn't close the app. */
export function CrashScreen({ error, retry }: ErrorBoundaryProps) {
  useEffect(() => { Sentry.captureException(error); }, [error]);
  return <FullScreen title="Something went wrong" action="Try again" onAction={retry}
    body="This screen stopped working. Nothing you’ve already sent is lost." />;
}

const st = StyleSheet.create({
  strip: { flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20, paddingVertical: 8 },
  text: { fontFamily: fonts.bodyMedium, fontSize: 13, color: '#FFF', flexShrink: 1 },
});
