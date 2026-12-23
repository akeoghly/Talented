import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight, UserCog } from 'lucide-react-native';
import { DeletionBanner } from '@/ui/account';
import { api } from '@/lib/api';
import type { AgencyToday } from '@/lib/types';
import { closesLabel } from '@/lib/format';
import { Divider, Empty, ErrorView, H1, H2, Label, Loading, Pill, Portrait, Row, Small } from '@/ui/kit';
import { PendingBanner } from '@/ui/org';
import { colors, type } from '@/ui/theme';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function Today() {
  const q = useQuery({ queryKey: ['agency-today'], queryFn: () => api<AgencyToday>('/agency/today') });
  const d = q.data;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.paper }} edges={['top']}>
      <ScrollView contentContainerStyle={{ paddingBottom: 32 }}
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { q.refetch(); }} tintColor={colors.primary} />}>
        <View style={{ paddingHorizontal: 20, paddingTop: 12, gap: 14 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <View style={{ gap: 2 }}>
              <Small>{d?.agency.name ?? ' '}</Small>
              <H1>Today</H1>
            </View>
            <Pressable onPress={() => router.push('/account')} accessibilityRole="button" accessibilityLabel="Account and data"
              style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' }}>
              <UserCog size={22} color={colors.ink} strokeWidth={1.75} />
            </Pressable>
          </Row>
          <DeletionBanner />
          <PendingBanner />
        </View>
        {q.isLoading ? <Loading /> : !d ? <ErrorView error={q.error} retry={q.refetch} /> : (
          <>
            <Row gap={0} style={{ marginHorizontal: 20, marginTop: 16, backgroundColor: colors.surface, borderRadius: 16 }}>
              <Stat n={d.needsReply.length} label="need you" accent />
              <View style={{ width: 1, alignSelf: 'stretch', backgroundColor: colors.line }} />
              <Stat n={d.inProgress} label="in progress" />
              <View style={{ width: 1, alignSelf: 'stretch', backgroundColor: colors.line }} />
              <Stat n={d.newCastings.length} label="to submit" />
            </Row>

            <View style={{ paddingHorizontal: 20, marginTop: 24, gap: 4 }}>
              <H2>Needs you</H2>
              <Small>Callbacks to arrange and direct applications linked to you.</Small>
            </View>
            {d.needsReply.length === 0 ? (
              <View style={{ paddingHorizontal: 20 }}><Empty title="All clear" body="Nothing waiting on you right now." /></View>
            ) : d.needsReply.map((n, i) => (
              <View key={n.applicationId}>
                {i ? <Divider style={{ marginLeft: 76 }} /> : null}
                <Pressable onPress={() => router.push(`/talent/${n.talent.id}`)} style={{ flexDirection: 'row', gap: 12, paddingHorizontal: 20, paddingVertical: 12, alignItems: 'center' }} accessibilityRole="button">
                  <Portrait tone={n.talent.tone} uri={n.talent.photo} size={44} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={type.bodyMedium}>{n.talent.name}</Text>
                    <Small numberOfLines={1}>{n.roleName} · {n.castingTitle}</Small>
                  </View>
                  <Pill text={n.kind === 'callback' ? 'Callback' : 'Applied direct'} tone={n.kind === 'callback' ? 'coral' : 'violet'} />
                </Pressable>
              </View>
            ))}

            <View style={{ paddingHorizontal: 20, marginTop: 24, gap: 4 }}>
              <H2>Open to submissions</H2>
              <Small>Castings from other posters you can submit your roster to.</Small>
            </View>
            {d.newCastings.length === 0 ? <View style={{ paddingHorizontal: 20 }}><Empty title="Nothing new" body="Castings open to agencies show up here as they’re posted." /></View> : d.newCastings.map((c, i) => {
              const closes = closesLabel(c.closesAt);
              return (
                <View key={c.id}>
                  {i ? <Divider style={{ marginHorizontal: 20 }} /> : null}
                  <Pressable onPress={() => router.push(`/casting/${c.id}`)} style={{ flexDirection: 'row', paddingHorizontal: 20, paddingVertical: 14, alignItems: 'center', gap: 12 }} accessibilityRole="button">
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={type.h3} numberOfLines={1}>{c.title}</Text>
                      <Small numberOfLines={1}>{c.posterName} · {c.roles.map((r) => r.name).join(', ')}</Small>
                    </View>
                    {closes.urgent ? <Pill text={closes.text} tone="coral" /> : <Small>{closes.text.replace('Closes ', '')}</Small>}
                    <ChevronRight size={18} color={colors.muted} />
                  </Pressable>
                </View>
              );
            })}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function Stat({ n, label, accent }: { n: number; label: string; accent?: boolean }) {
  return (
    <View style={{ flex: 1, padding: 14, gap: 2 }}>
      <Text style={[type.fee, { fontSize: 26, color: accent && n ? colors.primary : colors.ink }]}>{n}</Text>
      <Label>{label}</Label>
    </View>
  );
}
