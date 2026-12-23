import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Redirect, router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowRight } from 'lucide-react-native';
import type { Role } from '@talented/core';
import { homeFor, useAuth } from '@/lib/auth';
import { Body, Button, ErrorText, Small } from '@/ui/kit';
import { colors, fonts } from '@/ui/theme';

const BANDS: Array<{ role: Role; title: string; sub: string; bg: string; fg: string }> = [
  { role: 'talent', title: 'I’m talent', sub: 'Find paid castings and apply in two taps', bg: colors.primary, fg: '#FFFFFF' },
  { role: 'agency', title: 'I run an agency', sub: 'Your roster, submissions and bookings', bg: colors.ink, fg: '#FFFFFF' },
  { role: 'company', title: 'I’m hiring', sub: 'Post a casting, get verified applicants', bg: colors.coral, fg: colors.ink },
];

/** Demo sign-in exists only in a development app talking to a local API; servers refuse it (F1). */
const DEMO = !process.env.EXPO_PUBLIC_APP_ENV;

export default function Welcome() {
  const { me, role, demoSignIn } = useAuth();
  const [busy, setBusy] = useState<Role | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (me) {
    if (!role) return <Redirect href="/setup" />;
    return <Redirect href={homeFor(role) as never} />;
  }

  const demo = async (r: Role) => {
    setBusy(r); setError(null);
    try { await demoSignIn(r); } catch (e) { setError(e instanceof Error ? e.message : 'Couldn’t sign in'); } finally { setBusy(null); }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.paper }}>
      <View style={{ paddingHorizontal: 24, paddingTop: 28, paddingBottom: 20 }}>
        <Text style={st.word} accessibilityRole="header">Talented</Text>
        <Body style={{ color: colors.muted, marginTop: 6 }}>Castings, agencies and talent in Singapore. One verified place.</Body>
      </View>
      <View style={{ flex: 1 }}>
        {BANDS.map((b) => (
          <Pressable key={b.role} onPress={() => router.push({ pathname: '/sign-in', params: { as: b.role } })}
            accessibilityRole="button"
            style={({ pressed }) => [st.band, { backgroundColor: b.bg, opacity: pressed ? 0.92 : 1 }]}>
            <View style={{ flex: 1 }}>
              <Text style={[st.bandTitle, { color: b.fg }]}>{b.title}</Text>
              <Text style={[st.bandSub, { color: b.fg }]}>{busy === b.role ? 'Signing in…' : b.sub}</Text>
            </View>
            <ArrowRight aria-hidden size={26} color={b.fg} strokeWidth={1.75} />
          </Pressable>
        ))}
      </View>
      {DEMO ? <View style={{ padding: 20, gap: 10 }}>
        <ErrorText>{error}</ErrorText>
        <Small>Trying it out? Open a demo account:</Small>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button small kind="outline" title="Talent" busy={busy === 'talent'} onPress={() => demo('talent')} style={{ flex: 1 }} />
          <Button small kind="outline" title="Agency" busy={busy === 'agency'} onPress={() => demo('agency')} style={{ flex: 1 }} />
          <Button small kind="outline" title="Company" busy={busy === 'company'} onPress={() => demo('company')} style={{ flex: 1 }} />
        </View>
      </View> : null}
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  word: { fontFamily: fonts.heading, fontSize: 44, lineHeight: 48, letterSpacing: -1.5, color: colors.primary },
  band: { flex: 1, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 24, gap: 16 },
  bandTitle: { fontFamily: fonts.heading, fontSize: 30, lineHeight: 34, letterSpacing: -0.6 },
  bandSub: { fontFamily: fonts.body, fontSize: 15, marginTop: 4, opacity: 0.9 },
});
