import { useState } from 'react';
import { KeyboardAvoidingView, Platform, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useAuth } from '@/lib/auth';
import { Body, Button, Field, H1, Screen, Small, TopBar } from '@/ui/kit';
import { colors } from '@/ui/theme';
import { LegalLink } from '@/ui/legal';

const LEAD: Record<string, string> = {
  talent: 'We’ll send a 6-digit code. No password to remember.',
  agency: 'Use your work email. We verify every agency against ACRA before it can post.',
  company: 'Use your work email. We verify every company against ACRA before it can post.',
};

export default function SignIn() {
  const { as } = useLocalSearchParams<{ as?: string }>();
  const { requestCode, verifyCode } = useAuth();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [devCode, setDevCode] = useState<string | null>(null);

  const send = async () => {
    setBusy(true); setError(null);
    try {
      const res = await requestCode(email.trim());
      setSent(true);
      if (res.devCode) { setDevCode(res.devCode); setCode(res.devCode); }
    } catch (e) { setError(e instanceof Error ? e.message : 'Couldn’t send the code'); } finally { setBusy(false); }
  };
  const verify = async () => {
    setBusy(true); setError(null);
    try { await verifyCode(email.trim(), code.trim()); } catch (e) { setError(e instanceof Error ? e.message : 'That code didn’t work'); setBusy(false); }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen footer={
        sent
          ? <Button title="Sign in" onPress={verify} busy={busy} disabled={code.trim().length !== 6} />
          : <Button title="Send code" onPress={send} busy={busy} disabled={!/^\S+@\S+\.\S+$/.test(email.trim())} />
      }>
        <TopBar />
        <View style={{ gap: 20 }}>
          <View style={{ gap: 8 }}>
            <H1>{sent ? 'Check your email' : 'Sign in or create an account'}</H1>
            <Body style={{ color: colors.muted }}>{sent ? `We sent a code to ${email.trim()}. It works for 10 minutes.` : LEAD[as ?? 'talent'] ?? LEAD.talent}</Body>
          </View>
          {sent ? (
            <Field label="6-digit code" value={code} onChangeText={setCode} keyboardType="number-pad" maxLength={6} autoFocus
              textContentType="oneTimeCode" autoComplete="one-time-code" error={error ?? undefined}
              hint={devCode ? 'Development build: the code is filled in for you.' : undefined} />
          ) : (
            <Field label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none"
              autoComplete="email" textContentType="emailAddress" autoFocus placeholder="you@example.com" error={error ?? undefined} />
          )}
          {sent ? <Button kind="ghost" small title="Use a different email" onPress={() => { setSent(false); setCode(''); setDevCode(null); }} /> : null}
          <Small>By continuing you confirm you are 18 or over. See our <LegalLink page="terms">terms</LegalLink> and <LegalLink page="privacy">privacy notice</LegalLink>.</Small>
        </View>
      </Screen>
    </KeyboardAvoidingView>
  );
}
