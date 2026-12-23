import { FlatList, Pressable, RefreshControl, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react-native';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import type { OrgCasting } from '@/lib/types';
import { closesLabel } from '@/lib/format';
import { Body, Button, Divider, Empty, ErrorView, Loading, Pill, Row, Small } from './kit';
import { colors, type } from './theme';

export function PendingBanner() {
  const { me } = useAuth();
  if (!me?.org || me.org.verification === 'verified') return null;
  return (
    <View style={{ backgroundColor: colors.primary50, borderRadius: 14, padding: 14, gap: 4 }}>
      <Text style={type.bodyMedium}>We’re checking {me.org.name} against ACRA</Text>
      <Small>Usually within one working day. You can look around; posting and messaging open once you’re verified.</Small>
    </View>
  );
}

/** Castings the signed-in organisation has posted, with applicant counts. */
export function OrgCastingList({ header }: { header?: React.ReactElement }) {
  const { me } = useAuth();
  const q = useQuery({ queryKey: ['org-castings'], queryFn: () => api<OrgCasting[]>('/org/castings') });
  const verified = me?.org?.verification === 'verified';
  return (
    <FlatList
      data={q.data ?? []}
      keyExtractor={(c) => c.id}
      refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { q.refetch(); }} tintColor={colors.primary} />}
      ListHeaderComponent={
        <View style={{ gap: 14, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 8 }}>
          {header}
          <PendingBanner />
          <Button title="Post a casting" icon={<Plus size={20} color="#FFF" />} disabled={!verified} onPress={() => router.push('/post')} />
          {q.isLoading ? <Loading /> : q.error && !q.data ? <ErrorView error={q.error} retry={q.refetch} /> : null}
        </View>
      }
      ItemSeparatorComponent={() => <Divider style={{ marginHorizontal: 20 }} />}
      renderItem={({ item: c }) => {
        const closes = closesLabel(c.closesAt);
        return (
          <Pressable onPress={() => router.push(`/applicants/${c.id}`)} style={{ paddingHorizontal: 20, paddingVertical: 16, gap: 8 }} accessibilityRole="button">
            <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={type.h3} numberOfLines={1}>{c.title}</Text>
                <Small numberOfLines={1}>{c.clientName ? `For ${c.clientName} · ` : ''}{c.roles.length} role{c.roles.length > 1 ? 's' : ''} · {c.status === 'open' ? closes.text : 'Closed'}</Small>
              </View>
              {c.counts.new ? <Pill text={`${c.counts.new} new`} tone="violet" /> : null}
            </Row>
            <Row gap={20}>
              <Count n={c.counts.total} label="applicants" />
              <Count n={c.counts.shortlisted} label="shortlisted" />
            </Row>
          </Pressable>
        );
      }}
      ListEmptyComponent={q.isLoading || q.error ? undefined : <View style={{ paddingHorizontal: 20 }}><Empty title="No castings yet" body="Post one in about three minutes. Set the fee, dates and usage up front and you’ll get better applicants." /></View>}
    />
  );
}

function Count({ n, label }: { n: number; label: string }) {
  return (
    <Row gap={6} style={{ alignItems: 'baseline' }}>
      <Text style={[type.fee, { fontSize: 20 }]}>{n}</Text>
      <Body style={{ color: colors.muted, fontSize: 13 }}>{label}</Body>
    </Row>
  );
}
