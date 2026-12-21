import { useState } from 'react';
import { Alert, Platform, View } from 'react-native';
import { router } from 'expo-router';
import { useMutation } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { saveTextFile } from '@/lib/download';
import { longDate } from '@/lib/format';
import { Body, Button, Divider, Field, H3, Label, Small } from '@/ui/kit';
import { colors } from '@/ui/theme';

const GRACE_DAYS = 14;

/** Shown wherever an account scheduled for deletion is used, with a one-tap cancel. */
export function DeletionBanner() {
  const { me, refresh } = useAuth();
  const cancel = useMutation({ mutationFn: () => api('/me/delete/cancel', { method: 'POST' }), onSuccess: () => refresh() });
  if (!me?.user.deletionRequestedAt) return null;
  const on = new Date(new Date(me.user.deletionRequestedAt).getTime() + GRACE_DAYS * 86400_000);
  return (
    <View style={{ backgroundColor: colors.coral50, borderRadius: 14, padding: 14, gap: 8 }}>
      <H3>Your account will be deleted on {longDate(on.toISOString().slice(0, 10))}</H3>
      <Small>Changed your mind? Cancel and everything stays as it is.</Small>
      <Button small kind="outline" title="Keep my account" busy={cancel.isPending} onPress={() => cancel.mutate()} />
    </View>
  );
}

/** "Your data" and "Delete account": required by Apple, Google and the PDPA (F14). */
export function DataAndDeletion() {
  const { me, refresh, signOut } = useAuth();
  const [confirming, setConfirming] = useState(false);
  const [word, setWord] = useState('');
  const [error, setError] = useState<string | null>(null);

  const download = useMutation({
    mutationFn: async () => {
      const data = await api<unknown>('/me/export');
      await saveTextFile(`talented-data-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(data, null, 2));
    },
    onError: (e) => setError(e instanceof ApiError ? e.message : 'Couldn’t prepare your data. Try again.'),
  });
  const remove = useMutation({
    mutationFn: () => api('/me/delete', { body: { confirm: 'DELETE' } }),
    onSuccess: async () => { setConfirming(false); setWord(''); await refresh(); },
    onError: (e) => setError(e instanceof ApiError ? e.message : 'Couldn’t schedule the deletion. Try again.'),
  });

  return (
    <View style={{ gap: 12 }}>
      <Label>Your data</Label>
      <Body style={{ color: colors.muted }}>Download a copy of everything talented holds about you.</Body>
      <Button kind="outline" title="Download my data" busy={download.isPending} onPress={() => { setError(null); download.mutate(); }} />
      <Divider />
      {me?.user.deletionRequestedAt ? <DeletionBanner /> : confirming ? (
        <View style={{ gap: 10 }}>
          <H3>Delete your account?</H3>
          <Small>
            Your profile, calendar, applications and devices are erased after {GRACE_DAYS} days. Until then you can cancel by signing in.
            Messages you sent show as “Message deleted”. Other devices are signed out now.
          </Small>
          <Field label="Type DELETE to confirm" value={word} onChangeText={setWord} autoCapitalize="characters" autoCorrect={false} />
          <Button kind="ink" title="Delete my account" disabled={word.trim() !== 'DELETE'} busy={remove.isPending} onPress={() => { setError(null); remove.mutate(); }} />
          <Button kind="ghost" title="Cancel" onPress={() => { setConfirming(false); setWord(''); }} />
        </View>
      ) : (
        <Button kind="ghost" title="Delete account" onPress={() => setConfirming(true)} />
      )}
      {error ? <Small style={{ color: colors.coral700 }}>{error}</Small> : null}
      <Divider />
      <Button kind="outline" title="Sign out" onPress={() => {
        if (Platform.OS === 'web') { void signOut(); return; }
        Alert.alert('Sign out?', undefined, [{ text: 'Cancel', style: 'cancel' }, { text: 'Sign out', onPress: () => { void signOut(); router.replace('/'); } }]);
      }} />
    </View>
  );
}
